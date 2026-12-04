-- Move the security-rule helpers out of the public API (Supabase only exposes the public schema),
-- and let only signed-in people call the three app actions.
-- Policies point at functions by internal id, so they keep working after the move.
create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.my_member_id(uuid) set schema private;
alter function public.is_member(uuid) set schema private;
alter function public.is_admin(uuid) set schema private;
alter function public.idea_recipient(uuid) set schema private;

revoke execute on function private.my_member_id(uuid), private.is_member(uuid), private.is_admin(uuid),
  private.idea_recipient(uuid) from public, anon;
grant execute on function private.my_member_id(uuid), private.is_member(uuid), private.is_admin(uuid),
  private.idea_recipient(uuid) to authenticated;

-- draw_exchange called the helper by name, so point it at the new home.
create or replace function public.draw_exchange(group_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare g gift_groups; people uuid[]; shuffled uuid[]; n int; attempt int; ok boolean; i int; pair jsonb;
begin
  select * into g from gift_groups where id = draw_exchange.group_id;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  people := g.exchange_participant_ids;
  n := coalesce(array_length(people, 1), 0);
  if n < 2 then raise exception 'Add at least 2 people to draw names'; end if;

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
    end loop;
    exit when ok;
  end loop;
  if not ok then raise exception 'Those exclusions make a fair draw impossible. Remove one and try again.'; end if;

  delete from gift_assignments where gift_assignments.group_id = draw_exchange.group_id;
  for i in 1..n loop
    insert into gift_assignments (group_id, family_id, giver_id, receiver_id)
      values (g.id, g.family_id, people[i], shuffled[i]);
  end loop;
  update gift_groups set exchange_drawn_at = now() where id = g.id;
  return n;
end $$;

revoke execute on function public.create_family(text, text, text), public.join_family(text, text),
  public.draw_exchange(uuid) from public, anon;
grant execute on function public.create_family(text, text, text), public.join_family(text, text),
  public.draw_exchange(uuid) to authenticated;
