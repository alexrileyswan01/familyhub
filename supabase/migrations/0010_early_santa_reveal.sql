-- "Who's my Secret Santa?": if the organizer switches it on, from the day before the swap each
-- person can choose to see who's buying for them. Nobody's Santa is shown unless that person asks.
-- "The day before" is counted in US Eastern time, the app's home time zone.

alter table public.gift_groups add column exchange_early_reveal boolean not null default false;

-- Status for one person in one swap: whether peeking is on, from which day, and (only when asked
-- and allowed) who their Santa is.
create or replace function private.santa_for(p_group uuid, p_member uuid, p_reveal boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g gift_groups; opens date; available boolean; santa members;
begin
  select * into g from gift_groups where id = p_group;
  if not found or not g.exchange_early_reveal or g.date is null then
    return jsonb_build_object('enabled', false);
  end if;
  opens := g.date - 1;
  available := (now() at time zone 'America/New_York')::date >= opens;
  if p_reveal and available then
    select m.* into santa from gift_assignments a join members m on m.id = a.giver_id
      where a.group_id = p_group and a.receiver_id = p_member;
  end if;
  return jsonb_build_object('enabled', true, 'opens_on', opens, 'available', available)
    || case when santa.id is not null then jsonb_build_object('name', santa.name, 'emoji', santa.avatar_emoji) else '{}'::jsonb end;
end $$;
revoke all on function private.santa_for(uuid, uuid, boolean) from public, anon, authenticated;

-- In the app: reveal = false just checks the status; reveal = true asks to see your Santa.
create or replace function public.my_secret_santa(group_id uuid, reveal boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g gift_groups;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  return private.santa_for(g.id, private.my_member_id(g.family_id), $2);
end $$;

-- On the match link page (the token is the permission).
create or replace function public.my_secret_santa_by_link(token text, reveal boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l match_links;
begin
  select * into l from match_links where match_links.token = $1 and char_length($1) >= 20;
  if not found then return null; end if;
  return private.santa_for(l.group_id, l.giver_id, $2);
end $$;

revoke execute on function public.my_secret_santa(uuid, boolean) from public, anon;
grant execute on function public.my_secret_santa(uuid, boolean) to authenticated;
revoke execute on function public.my_secret_santa_by_link(text, boolean) from public;
grant execute on function public.my_secret_santa_by_link(text, boolean) to anon, authenticated;
