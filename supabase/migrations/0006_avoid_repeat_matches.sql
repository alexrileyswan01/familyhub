-- Avoid last year's matches: when names are drawn, nobody gets the same person they had in a
-- past season (a draw from roughly 2 months to 15 months ago). Same-season redraws don't count.
-- It's a preference, not a rule: if it makes the draw impossible (tiny groups), the draw still
-- happens and the app says a repeat couldn't be avoided.
--
-- Also: only the swap's organizer or a family admin can draw names (the app already hid the
-- button from everyone else; now the server checks too).

alter table public.gift_groups add column exchange_avoid_repeats boolean not null default true;

-- Past draws. Written only by draw_exchange; nobody reads it directly (no policies), so it can't
-- be used to work out who had whom.
create table public.match_history (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  giver_id uuid not null references public.members(id) on delete cascade,
  receiver_id uuid not null references public.members(id) on delete cascade,
  drawn_at timestamptz not null
);
create index match_history_family on public.match_history (family_id, drawn_at);
alter table public.match_history enable row level security;

-- Returns the number of people drawn, or minus that number if a repeat from last time couldn't be avoided.
create or replace function public.draw_exchange(group_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  g gift_groups; people uuid[]; shuffled uuid[]; n int; attempt int; ok boolean; i int; pair jsonb;
  past_g uuid[] := '{}'; past_r uuid[] := '{}'; avoiding boolean; fell_back boolean := false;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  if not (private.is_admin(g.family_id) or g.created_by = private.my_member_id(g.family_id)) then
    raise exception 'Only the person who set up this swap can draw names';
  end if;
  people := g.exchange_participant_ids;
  n := coalesce(array_length(people, 1), 0);
  if n < 2 then raise exception 'Add at least 2 people to draw names'; end if;

  -- Keep this swap's previous draw as history before replacing it, but only if it was a past season.
  insert into match_history (family_id, giver_id, receiver_id, drawn_at)
    select a.family_id, a.giver_id, a.receiver_id, a.created_at
    from gift_assignments a
    where a.group_id = g.id and a.created_at < now() - interval '60 days';

  if g.exchange_avoid_repeats then
    select coalesce(array_agg(x.gv), '{}'), coalesce(array_agg(x.rv), '{}') into past_g, past_r from (
      select h.giver_id gv, h.receiver_id rv from match_history h
        where h.family_id = g.family_id and h.drawn_at between now() - interval '450 days' and now() - interval '60 days'
      union
      select a.giver_id, a.receiver_id from gift_assignments a
        where a.family_id = g.family_id and a.group_id <> g.id
          and a.created_at between now() - interval '450 days' and now() - interval '60 days'
    ) x;
  end if;

  -- First try avoiding last time's matches; if that's impossible, draw without that preference.
  for pass in 1..2 loop
    avoiding := pass = 1 and array_length(past_g, 1) is not null;
    continue when pass = 1 and not avoiding;
    for attempt in 1..2000 loop
      select array_agg(p order by random()) into shuffled from unnest(people) p;
      ok := true;
      for i in 1..n loop
        if people[i] = shuffled[i] then ok := false; exit; end if;
        for pair in select * from jsonb_array_elements(coalesce(g.exchange_exclusions, '[]'::jsonb)) loop
          if (pair->>0)::uuid = people[i] and (pair->>1)::uuid = shuffled[i]
            or (pair->>1)::uuid = people[i] and (pair->>0)::uuid = shuffled[i] then ok := false; end if;
        end loop;
        exit when not ok;
        if avoiding and exists (select 1 from unnest(past_g, past_r) x(gv, rv) where gv = people[i] and rv = shuffled[i]) then
          ok := false; exit;
        end if;
      end loop;
      exit when ok;
    end loop;
    exit when ok;
    if avoiding then fell_back := true; end if;
  end loop;
  if not ok then raise exception 'Those exclusions make a fair draw impossible. Remove one and try again.'; end if;

  delete from gift_assignments a where a.group_id = g.id;
  for i in 1..n loop
    insert into gift_assignments (group_id, family_id, giver_id, receiver_id)
      values (g.id, g.family_id, people[i], shuffled[i]);
  end loop;
  update gift_groups set exchange_drawn_at = now() where id = g.id;
  return case when fell_back then -n else n end;
end $$;

revoke execute on function public.draw_exchange(uuid) from public, anon;
grant execute on function public.draw_exchange(uuid) to authenticated;
