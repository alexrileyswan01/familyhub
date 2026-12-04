-- Shopping progress for gift swaps: each giver marks "I got my gift" (in the app, or on their
-- match link page), and the organizer sees who's still shopping, never who has whom.

alter table public.gift_assignments add column bought_at timestamptz;

-- Giver, in the app: mark (or unmark) your own gift for this swap as bought.
create or replace function public.set_gift_bought(group_id uuid, bought boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare g gift_groups;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  update gift_assignments a set bought_at = case when $2 then coalesce(a.bought_at, now()) else null end
    where a.group_id = g.id and a.giver_id = private.my_member_id(g.family_id);
  return found;
end $$;

-- Giver, on the match link page (no sign-in): the token is the permission, same as reveal_match.
create or replace function public.mark_match_bought(token text, bought boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare l match_links;
begin
  if token is null or char_length(token) < 20 then return false; end if;
  select * into l from match_links where match_links.token = mark_match_bought.token;
  if not found then return false; end if;
  update gift_assignments a set bought_at = case when mark_match_bought.bought then coalesce(a.bought_at, now()) else null end
    where a.group_id = l.group_id and a.giver_id = l.giver_id;
  return found;
end $$;

-- Organizer (or a family admin): everyone in the draw and whether they've bought, plus their
-- match link if one was made (for nudging people without the app). No receivers, ever.
create or replace function public.exchange_progress(group_id uuid)
returns table (member_id uuid, name text, bought boolean, has_app boolean, token text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare g gift_groups;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  if not (private.is_admin(g.family_id) or g.created_by = private.my_member_id(g.family_id)) then
    raise exception 'Only the person who set up this swap can see shopping progress';
  end if;
  return query
    select m.id, m.name, a.bought_at is not null, m.user_id is not null, l.token
    from gift_assignments a
    join members m on m.id = a.giver_id
    left join match_links l on l.group_id = a.group_id and l.giver_id = a.giver_id
    where a.group_id = g.id
    order by (a.bought_at is not null), m.name;
end $$;

-- The link page also shows whether you've already marked your gift as bought.
create or replace function public.reveal_match(token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare l match_links; a gift_assignments; g gift_groups; giver members; receiver members; wishes jsonb;
begin
  if token is null or char_length(token) < 20 then return null; end if;
  select * into l from match_links where match_links.token = reveal_match.token;
  if not found then return null; end if;
  select * into a from gift_assignments where group_id = l.group_id and giver_id = l.giver_id;
  if not found then return null; end if; -- the swap was reset and not drawn again yet
  select * into g from gift_groups where id = l.group_id;
  select * into giver from members where id = l.giver_id;
  select * into receiver from members where id = a.receiver_id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', i.title, 'notes', i.notes, 'link', i.link, 'price_min', i.price_min, 'price_max', i.price_max, 'priority', i.priority)
      order by (i.priority = 'high') desc, i.created_at desc), '[]'::jsonb)
    into wishes
    from gift_ideas i
    where i.for_member_id = receiver.id and i.group_id is null;

  update match_links set opened_at = coalesce(opened_at, now()) where match_links.token = reveal_match.token;

  return jsonb_build_object(
    'giver', giver.name,
    'receiver', receiver.name,
    'receiver_emoji', receiver.avatar_emoji,
    'group', g.name,
    'group_emoji', g.emoji,
    'budget', g.budget_cap,
    'date', g.date,
    'bought', a.bought_at is not null,
    'wishlist', wishes);
end $$;

revoke execute on function public.set_gift_bought(uuid, boolean), public.exchange_progress(uuid) from public, anon;
grant execute on function public.set_gift_bought(uuid, boolean), public.exchange_progress(uuid) to authenticated;
revoke execute on function public.mark_match_bought(text, boolean) from public;
grant execute on function public.mark_match_bought(text, boolean) to anon, authenticated;
