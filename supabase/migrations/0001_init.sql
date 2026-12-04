-- FamilyHub shared backend (Supabase / Postgres).
-- Every row belongs to a family. Row Level Security (RLS) lets a signed-in person see only
-- families they belong to. Gift spoilers are protected here, in the database, not just in the app:
--   * claims/purchases live in gift_claims, which the gift's recipient can never read
--   * Secret Santa draws live in gift_assignments, which only the giver can read

create extension if not exists pgcrypto;

-- ---------- Families & members ----------
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6)),
  created_at timestamptz not null default now()
);

-- A member is a person in the family. user_id is set once they sign in;
-- Grandma or a toddler can be a member without ever having an account.
create table public.members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  email text,
  role text not null default 'member' check (role in ('admin', 'member', 'kid')),
  avatar_emoji text not null default '🙂',
  avatar_color text not null default '#9C89B8',
  photo_path text, -- path in the "avatars" storage bucket
  birthday text check (birthday is null or birthday ~ '^(\d{4}-)?\d{2}-\d{2}$'),
  relationship text,
  interests text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (family_id, user_id)
);
create index on public.members (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 6)),
  channel text not null check (channel in ('link', 'code', 'email', 'sms')),
  sent_to text,
  role text not null default 'member' check (role in ('admin', 'member', 'kid')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired')),
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);

-- ---------- Calendar & reminders ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  kind text not null default 'event' check (kind in ('birthday', 'holiday', 'gift-deadline', 'event')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  assigned_member_ids uuid[] not null default '{}',
  notes text,
  created_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index on public.events (family_id, starts_at);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  due_at timestamptz,
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  assigned_member_id uuid references public.members(id) on delete set null,
  shared boolean not null default true, -- false = only the creator sees it
  completed boolean not null default false,
  created_by uuid not null references public.members(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index on public.reminders (family_id, due_at);

-- ---------- Gifting ----------
create table public.gift_groups (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  occasion text not null default 'other' check (occasion in ('birthday', 'holiday', 'exchange', 'other')),
  date date,
  emoji text not null default '🎁',
  member_ids uuid[] not null default '{}',
  recipient_ids uuid[] not null default '{}', -- who the gifts are for
  budget_cap numeric(10,2),
  -- exchange settings (null when this isn't a Secret Santa)
  exchange_participant_ids uuid[],
  exchange_exclusions jsonb, -- [[memberA, memberB], ...]
  exchange_drawn_at timestamptz,
  created_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.gift_ideas (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  group_id uuid references public.gift_groups(id) on delete cascade, -- null = personal wishlist
  for_member_id uuid not null references public.members(id) on delete cascade,
  title text not null,
  notes text,
  price_min numeric(10,2),
  price_max numeric(10,2),
  link text,
  retailer text check (retailer in ('amazon', 'target', 'other')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  added_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.gift_ideas (family_id, for_member_id);

-- Who's buying what. Kept apart from gift_ideas so the recipient can read their ideas but never these.
create table public.gift_claims (
  idea_id uuid primary key references public.gift_ideas(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  claimed_by uuid not null references public.members(id) on delete cascade,
  purchased boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Secret Santa results: written only by draw_exchange(), readable only by the giver.
create table public.gift_assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.gift_groups(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  giver_id uuid not null references public.members(id) on delete cascade,
  receiver_id uuid not null references public.members(id) on delete cascade,
  revealed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (group_id, giver_id)
);

-- ---------- Helpers used by the security rules ----------
-- SECURITY DEFINER so they can look at members without tripping members' own RLS (no recursion).
create or replace function public.my_member_id(fam uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where family_id = fam and user_id = auth.uid() limit 1
$$;

create or replace function public.is_member(fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where family_id = fam and user_id = auth.uid())
$$;

create or replace function public.is_admin(fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where family_id = fam and user_id = auth.uid() and role = 'admin')
$$;

-- Who a gift idea is for, looked up past RLS (a recipient can't see surprise ideas, but the
-- claim rules still need to know the idea is theirs so they can hide its claim too).
create or replace function public.idea_recipient(idea uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select for_member_id from public.gift_ideas where id = idea
$$;

-- ---------- Row Level Security ----------
alter table public.families enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.events enable row level security;
alter table public.reminders enable row level security;
alter table public.gift_groups enable row level security;
alter table public.gift_ideas enable row level security;
alter table public.gift_claims enable row level security;
alter table public.gift_assignments enable row level security;

-- Families: members read; admins rename. Creating/joining goes through the functions below.
create policy "members read family" on public.families for select using (public.is_member(id));
create policy "admins update family" on public.families for update using (public.is_admin(id));

-- Members: everyone in the family sees everyone. Admins add/edit/remove anyone; you can edit yourself.
create policy "read family members" on public.members for select using (public.is_member(family_id));
create policy "admins add members" on public.members for insert with check (public.is_admin(family_id));
create policy "edit self or admin" on public.members for update
  using (user_id = auth.uid() or public.is_admin(family_id));
create policy "admins remove members" on public.members for delete using (public.is_admin(family_id));

create policy "read invites" on public.invites for select using (public.is_member(family_id));
create policy "admins invite" on public.invites for insert with check (public.is_admin(family_id));
create policy "admins update invites" on public.invites for update using (public.is_admin(family_id));

-- Events: whole family reads and writes.
create policy "family events" on public.events for all
  using (public.is_member(family_id)) with check (public.is_member(family_id));

-- Reminders: shared ones for the family, personal ones only for their creator.
create policy "read reminders" on public.reminders for select
  using (public.is_member(family_id) and (shared or created_by = public.my_member_id(family_id)));
create policy "add reminders" on public.reminders for insert
  with check (public.is_member(family_id) and created_by = public.my_member_id(family_id));
create policy "edit reminders" on public.reminders for update
  using (public.is_member(family_id) and (shared or created_by = public.my_member_id(family_id)));
create policy "delete reminders" on public.reminders for delete
  using (public.is_member(family_id) and (shared or created_by = public.my_member_id(family_id)));

-- Gift groups: family reads; family members create; creator or admin edit.
create policy "read gift groups" on public.gift_groups for select using (public.is_member(family_id));
create policy "add gift groups" on public.gift_groups for insert with check (public.is_member(family_id));
create policy "edit gift groups" on public.gift_groups for update
  using (created_by = public.my_member_id(family_id) or public.is_admin(family_id));
create policy "delete gift groups" on public.gift_groups for delete
  using (created_by = public.my_member_id(family_id) or public.is_admin(family_id));

-- Gift ideas: the recipient sees their own wishlist items (they may have added them) but not
-- surprise ideas others added for them in a group.
create policy "read gift ideas" on public.gift_ideas for select using (
  public.is_member(family_id) and (
    for_member_id <> coalesce(public.my_member_id(family_id), '00000000-0000-0000-0000-000000000000')
    or added_by = public.my_member_id(family_id)
  ));
create policy "add gift ideas" on public.gift_ideas for insert
  with check (public.is_member(family_id) and added_by = public.my_member_id(family_id));
create policy "edit own gift ideas" on public.gift_ideas for update
  using (added_by = public.my_member_id(family_id) or public.is_admin(family_id));
create policy "delete own gift ideas" on public.gift_ideas for delete
  using (added_by = public.my_member_id(family_id) or public.is_admin(family_id));

-- Claims: never visible to the gift's recipient.
create policy "read claims (not for me)" on public.gift_claims for select using (
  public.is_member(family_id) and public.idea_recipient(idea_id) is distinct from public.my_member_id(family_id));
create policy "claim a gift" on public.gift_claims for insert with check (
  claimed_by = public.my_member_id(family_id) and public.idea_recipient(idea_id) is distinct from public.my_member_id(family_id));
create policy "update my claim" on public.gift_claims for update using (claimed_by = public.my_member_id(family_id));
create policy "unclaim" on public.gift_claims for delete using (claimed_by = public.my_member_id(family_id));

-- Assignments: only the giver reads their own. No direct writes (draw_exchange does it).
create policy "giver reads own assignment" on public.gift_assignments for select
  using (giver_id = public.my_member_id(family_id));

-- ---------- Functions the app calls ----------
-- Create a family and make the caller its first admin.
create or replace function public.create_family(family_name text, my_name text, my_emoji text default '🙂')
returns uuid language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into families (name) values (family_name) returning id into fam;
  insert into members (family_id, user_id, name, role, avatar_emoji, email)
    values (fam, auth.uid(), my_name, 'admin', my_emoji, (select email from auth.users where id = auth.uid()));
  return fam;
end $$;

-- Join with a family code or an invite code. If an admin already added a member with this
-- person's email (e.g. "Dan"), the account is linked to that member instead of making a duplicate.
create or replace function public.join_family(code text, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fam uuid; inv invites; my_email text; existing uuid; join_role text := 'member';
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into inv from invites where invites.code = upper(join_family.code) and status = 'pending' and expires_at > now();
  if found then fam := inv.family_id; join_role := inv.role;
  else select id into fam from families where invite_code = upper(join_family.code);
  end if;
  if fam is null then raise exception 'We couldn’t find that code'; end if;
  if exists (select 1 from members where family_id = fam and user_id = auth.uid()) then return fam; end if;

  select email into my_email from auth.users where id = auth.uid();
  select id into existing from members where family_id = fam and user_id is null and lower(email) = lower(my_email) limit 1;
  if existing is not null then
    update members set user_id = auth.uid() where id = existing;
  else
    insert into members (family_id, user_id, name, role, email) values (fam, auth.uid(), my_name, join_role, my_email);
  end if;
  if inv.id is not null then update invites set status = 'accepted' where id = inv.id; end if;
  return fam;
end $$;

-- Secret Santa draw on the server: random derangement honoring exclusions, so no single phone
-- ever holds the full list. Returns how many people were matched.
create or replace function public.draw_exchange(group_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare g gift_groups; people uuid[]; shuffled uuid[]; n int; attempt int; ok boolean; i int; pair jsonb;
begin
  select * into g from gift_groups where id = draw_exchange.group_id;
  if not found or not public.is_member(g.family_id) then raise exception 'Not your group'; end if;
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

grant execute on function public.create_family(text, text, text), public.join_family(text, text), public.draw_exchange(uuid) to authenticated;

-- ---------- Live updates ----------
alter publication supabase_realtime add table public.members, public.events, public.reminders,
  public.gift_groups, public.gift_ideas, public.gift_claims;

-- ---------- Profile photos ----------
-- Private bucket; files live at avatars/<family_id>/<member_id>.jpg and only that family can read them.
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false) on conflict do nothing;
create policy "family reads avatars" on storage.objects for select
  using (bucket_id = 'avatars' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "family uploads avatars" on storage.objects for insert
  with check (bucket_id = 'avatars' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "family replaces avatars" on storage.objects for update
  using (bucket_id = 'avatars' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "family removes avatars" on storage.objects for delete
  using (bucket_id = 'avatars' and public.is_member(((storage.foldername(name))[1])::uuid));
