-- Private match links: family members without the app (kids, grandparents) can see who they
-- drew in a gift swap by opening a link, with no account.
--
-- Each giver in a swap gets one long random token. The token is the only key: opening it shows
-- that one person's match and the receiver's wishlist, nothing else about the family.

create table public.match_links (
  token text primary key,
  group_id uuid not null references public.gift_groups(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  giver_id uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  unique (group_id, giver_id)
);
-- No policies on purpose: nobody reads this table directly, only the two functions below.
alter table public.match_links enable row level security;

-- For the organizer (or a family admin): make sure everyone in the draw has a link, and list them.
-- Returns names and links, never who drew whom, so sending links doesn't spoil anything.
create or replace function public.match_links_for(group_id uuid)
returns table (member_id uuid, name text, token text, has_app boolean, opened boolean)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare g gift_groups;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  if not (private.is_admin(g.family_id) or g.created_by = private.my_member_id(g.family_id)) then
    raise exception 'Only the person who set up this swap can send match links';
  end if;
  if g.exchange_drawn_at is null then raise exception 'Draw names first, then send the links'; end if;

  -- 18 random bytes = 144 bits, written URL-safe (24 characters): impossible to guess.
  insert into match_links (token, group_id, family_id, giver_id)
    select translate(encode(gen_random_bytes(18), 'base64'), '+/=', '-_'), a.group_id, a.family_id, a.giver_id
    from gift_assignments a
    where a.group_id = g.id
  on conflict (group_id, giver_id) do nothing;

  return query
    select m.id, m.name, l.token, m.user_id is not null, l.opened_at is not null
    from match_links l
    join gift_assignments a on a.group_id = l.group_id and a.giver_id = l.giver_id
    join members m on m.id = l.giver_id
    where l.group_id = g.id
    order by (m.user_id is not null), m.name;
end $$;

-- For the link page (anyone holding the token, no sign-in): who you're buying for, and their wishlist.
-- Only the receiver's own wishlist items are shown, without anyone's claims.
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
    'wishlist', wishes);
end $$;

revoke execute on function public.match_links_for(uuid) from public, anon;
grant execute on function public.match_links_for(uuid) to authenticated;
-- Deliberately open to signed-out visitors: the 144-bit token is the permission.
revoke execute on function public.reveal_match(text) from public;
grant execute on function public.reveal_match(text) to anon, authenticated;
