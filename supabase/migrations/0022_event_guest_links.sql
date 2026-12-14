-- Guest RSVP links (issue #35): people without Merrily can answer Going / Maybe / Can't go on one event
-- and take a sign-up slot, from a link the host shares. No account, no email.
--
-- How it stays safe:
--   * One random token per event (18 bytes = 144 bits). Only its sha256 hash is stored, so a database leak
--     doesn't reveal live links. The app shows the link once when it's made; "Reset link" makes a new one.
--     (Hash vs plain token like 0005 is Alex's call; hashing is the safer default.)
--   * The link is off until the host turns it on, stops working a day after the event ends (worked out from
--     the event itself, so moving the event moves it too), and can be turned off
--     or reset at any time. Reset keeps guest answers.
--   * Guests never get a member row (no member_id), so they never touch kid or permission logic.
--   * A guest's own answer is tied to a private edit key kept in their browser (also stored hashed), so a
--     guest can change or remove only their own answer.
--   * The page only gets a fixed allow-list: event title, time, slots (taken or open, never by whom),
--     counts, and guests' first names only if the host switches that on. Never notes, the family name,
--     member names, photos, gifts or other events.
--   * Limits: 20 guest writes a minute per link (the main limit), 30 a minute per IP as a second layer,
--     and 50 guests per event. Slot claims lock the row, so two guests can't take the last one.
--   * anon can run only the four guest functions below; it has no direct access to any table.
--
-- Numbering: apply after 0020 (it extends event_slots). Not applied to the live project: Alex reviews and
-- applies it himself. The app checks whether these tables exist and hides the guest link until they do.
-- Guest names are deleted 30 days after the event by purge_old_event_guests() (to be scheduled by Alex).

-- Fail with a clear message if 0020 (event_slots, event_rsvps) isn't there yet.
do $$ begin
  if to_regclass('public.event_slots') is null or to_regclass('public.event_rsvps') is null then
    raise exception 'Apply migration 0020 before 0022';
  end if;
end $$;

-- ---------- Tables ----------
create table if not exists public.event_guest_links (
  event_id uuid primary key references public.events(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  token_hash bytea not null unique,
  show_guest_list boolean not null default false,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists event_guest_links_family_idx on public.event_guest_links (family_id);

create table if not exists public.event_guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  status text not null check (status in ('going', 'maybe', 'no')),
  edit_key_hash bytea not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, edit_key_hash)
);
create index if not exists event_guests_family_idx on public.event_guests (family_id);

-- A slot can be taken by a member (claimed_by) or by a guest (claimed_by_guest), never both.
alter table public.event_slots add column if not exists claimed_by_guest uuid references public.event_guests(id) on delete set null;
do $$ begin
  alter table public.event_slots add constraint event_slots_one_claimer check (claimed_by is null or claimed_by_guest is null);
exception when duplicate_object then null; end $$;

-- Recent guest writes, for rate limits. Private schema: not reachable through the API.
create table if not exists private.event_guest_writes (
  token_hash bytea not null,
  ip text,
  at timestamptz not null default now()
);
create index if not exists event_guest_writes_token_idx on private.event_guest_writes (token_hash, at);
create index if not exists event_guest_writes_ip_idx on private.event_guest_writes (ip, at);
create index if not exists event_guest_writes_at_idx on private.event_guest_writes (at);
alter table private.event_guest_writes enable row level security; -- no policies: only the functions below touch it
revoke all on private.event_guest_writes from public, anon, authenticated;

-- ---------- Policies: family members can see links and guests; nobody writes them directly ----------
alter table public.event_guest_links enable row level security;
alter table public.event_guests enable row level security;
drop policy if exists "read guest links" on public.event_guest_links;
drop policy if exists "read guests" on public.event_guests;
create policy "read guest links" on public.event_guest_links for select using (private.is_member(family_id));
create policy "read guests" on public.event_guests for select using (private.is_member(family_id));
revoke all on public.event_guest_links, public.event_guests from anon;
-- Members only read; writes go through the functions below (TRUNCATE ignores RLS, so take it away too).
-- The hashes stay out of reach even for members: SELECT is granted column by column.
revoke all on public.event_guest_links, public.event_guests from authenticated;
grant select (event_id, family_id, show_guest_list, created_by, created_at) on public.event_guest_links to authenticated;
grant select (id, event_id, family_id, name, status, created_at, updated_at) on public.event_guests to authenticated;

-- 0020's insert policy, tightened: a new slot can't arrive already claimed by a guest either.
drop policy if exists "host adds slots" on public.event_slots;
create policy "host adds slots" on public.event_slots for insert
  with check (private.event_in_family(event_id, family_id) and private.can_edit_event(event_id)
              and claimed_by is null and claimed_by_guest is null);

-- ---------- Members and guests on the same slots ----------
-- 0020's guard, extended: a member can't claim a slot a guest holds, and only the host (anyone who can
-- edit the event) may free a guest's slot. Guests only change claimed_by_guest through the functions below.
create or replace function private.guard_slot_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid;
begin
  new.created_by := old.created_by;
  -- The guest functions mark their own writes with a transaction-local flag. Any other caller without a user
  -- is allowed only if it isn't an API request as anon/authenticated (so server jobs and the service role
  -- still work, and a plain anon request fails closed even if grants or RLS ever slip).
  if current_setting('merrily.guest_write', true) = '1' then return new; end if;
  if auth.uid() is null then
    if coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') in ('anon', 'authenticated') then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.event_id is distinct from old.event_id or new.family_id is distinct from old.family_id then
    raise exception 'A slot can''t move to another event' using errcode = '42501';
  end if;
  if new.claimed_by_guest is distinct from old.claimed_by_guest then
    if new.claimed_by_guest is not null or not private.can_edit_event(old.event_id) then
      raise exception 'Only the host can free a guest''s slot' using errcode = '42501';
    end if;
  end if;
  if new.claimed_by is distinct from old.claimed_by then
    me := private.my_member_id(old.family_id);
    if new.claimed_by is not null and not (old.claimed_by is null and old.claimed_by_guest is null and new.claimed_by = me) then
      raise exception 'You can only claim an open slot for yourself' using errcode = '42501';
    end if;
    if new.claimed_by is null and not (old.claimed_by = me or private.can_edit_event(old.event_id)) then
      raise exception 'Only the person who claimed this slot (or the host) can free it' using errcode = '42501';
    end if;
  end if;
  if new.claimed_by is distinct from old.claimed_by or new.claimed_by_guest is distinct from old.claimed_by_guest then
    new.claimed_at := case when new.claimed_by is null and new.claimed_by_guest is null then null else now() end;
  end if;
  return new;
end $$;
revoke execute on function private.guard_slot_update() from public, anon, authenticated;

-- 0020's claim, extended: a slot a guest holds isn't open, and the host freeing a slot frees a guest's too.
create or replace function public.claim_event_slot(slot_id uuid, take boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
declare s public.event_slots; me uuid; n int;
begin
  select * into s from public.event_slots where id = slot_id;
  if s.id is null or not private.is_member(s.family_id) then
    raise exception 'That slot is gone' using errcode = 'P0002';
  end if;
  me := private.my_member_id(s.family_id);
  if take then
    update public.event_slots set claimed_by = me, claimed_at = now(), updated_at = now()
      where id = slot_id and claimed_by is null and claimed_by_guest is null;
  else
    update public.event_slots set claimed_by = null, claimed_by_guest = null, claimed_at = null, updated_at = now()
      where id = slot_id and (claimed_by = me or private.can_edit_event(s.event_id));
  end if;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.claim_event_slot(uuid, boolean) from public, anon;
grant execute on function public.claim_event_slot(uuid, boolean) to authenticated;

-- ---------- Private helpers ----------
create or replace function private.guest_hash(secret text) returns bytea
language sql immutable set search_path = public, extensions as $$ select digest(secret, 'sha256') $$;

-- When a link stops working: one day after the event ends (or starts, if it has no end). Worked out from the
-- event every time, so moving the event moves the link's end too. Plain intervals, no time zones.
create or replace function private.guest_link_until(e public.events) returns timestamptz
language sql stable as $$ select coalesce(e.ends_at, e.starts_at) + interval '1 day' $$;

-- The live link for a token, or nothing (wrong, turned off, reset or past the event).
create or replace function private.guest_link(tok text) returns public.event_guest_links
language sql stable security definer set search_path = public, extensions as $$
  select l.* from public.event_guest_links l join public.events e on e.id = l.event_id
  where tok is not null and char_length(tok) between 20 and 64
    and l.token_hash = private.guest_hash(tok) and private.guest_link_until(e) > now()
$$;

-- Rate limits: 20 writes a minute per link (the real limit), 30 a minute per IP as a soft second layer.
-- The IP comes from a header the platform sets (cf-connecting-ip, x-real-ip), else the rightmost
-- x-forwarded-for entry (the one the proxy added, not whatever the client sent). Still never trusted alone.
-- Note: a write that fails later in the same call (e.g. "guest list is full") rolls its row back too.
create or replace function private.guest_write_ok(h bytea) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  headers text := nullif(current_setting('request.headers', true), '');
  h_json json := coalesce(headers, '{}')::json;
  xff text[] := string_to_array(coalesce(h_json->>'x-forwarded-for', ''), ',');
  caller_ip text := left(nullif(btrim(coalesce(h_json->>'cf-connecting-ip', h_json->>'x-real-ip',
                      xff[coalesce(array_length(xff, 1), 1)], '')), ''), 64);
begin
  if random() < 0.1 then delete from private.event_guest_writes where at < now() - interval '10 minutes'; end if;
  if (select count(*) from private.event_guest_writes w where w.token_hash = h and w.at > now() - interval '1 minute') >= 20 then return false; end if;
  if caller_ip is not null and (select count(*) from private.event_guest_writes w where w.ip = caller_ip and w.at > now() - interval '1 minute') >= 30 then return false; end if;
  insert into private.event_guest_writes (token_hash, ip) values (h, caller_ip);
  return true;
end $$;

-- Names: trimmed, control characters removed, 1-40 characters. The page shows them as plain text only.
create or replace function private.clean_guest_name(raw text) returns text
language sql immutable as $$ select left(btrim(regexp_replace(coalesce(raw, ''), '[[:cntrl:]]', '', 'g')), 40) $$;

revoke execute on function private.guest_link_until(public.events) from public, anon, authenticated;
revoke execute on function private.guest_hash(text), private.guest_link(text), private.guest_write_ok(bytea), private.clean_guest_name(text)
  from public, anon, authenticated;

-- ---------- The guest page (anon) ----------
-- What the page shows, from a fixed allow-list. edit_key (optional) marks the guest's own answer and slots.
create or replace function public.guest_event_view(token text, edit_key text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.event_guest_links; e public.events; me public.event_guests;
begin
  l := private.guest_link(token);
  if l.event_id is null then return null; end if;
  select * into e from public.events where id = l.event_id;
  if edit_key is not null and char_length(edit_key) between 20 and 64 then
    select * into me from public.event_guests g where g.event_id = l.event_id and g.edit_key_hash = private.guest_hash(edit_key);
  end if;
  return jsonb_build_object(
    'title', e.title,
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'all_day', e.all_day,
    'expires_at', private.guest_link_until(e),
    -- a stable, non-secret handle for this event, so a returning guest keeps their edit key after a Reset
    'ref', left(encode(private.guest_hash('merrily-guest-ref:' || e.id::text), 'hex'), 16),
    'going', (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'going')
             + (select count(*) from public.event_guests g where g.event_id = e.id and g.status = 'going'),
    'maybe', (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'maybe')
             + (select count(*) from public.event_guests g where g.event_id = e.id and g.status = 'maybe'),
    'slots', coalesce((select jsonb_agg(jsonb_build_object(
                'id', s.id, 'label', s.label,
                'taken', s.claimed_by is not null or s.claimed_by_guest is not null,
                'mine', me.id is not null and s.claimed_by_guest = me.id) order by s.position, s.label)
              from public.event_slots s where s.event_id = e.id), '[]'::jsonb),
    'guests', case when l.show_guest_list then coalesce((select jsonb_agg(split_part(g.name, ' ', 1) order by g.created_at)
              from public.event_guests g where g.event_id = e.id and g.status <> 'no'), '[]'::jsonb) else null end,
    'me', case when me.id is null then null else jsonb_build_object('name', me.name, 'status', me.status) end
  );
end $$;

-- Answer (or change your answer). A new edit key makes a new guest, up to 50 per event.
create or replace function public.guest_event_rsvp(token text, edit_key text, name text, status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l public.event_guest_links; clean text := private.clean_guest_name(name); kh bytea; n int;
begin
  l := private.guest_link(token);
  if l.event_id is null then raise exception 'This link has expired or was turned off' using errcode = 'P0002'; end if;
  if edit_key is null or char_length(edit_key) not between 20 and 64 then raise exception 'Please reload the page' using errcode = '22023'; end if;
  if status not in ('going', 'maybe', 'no') then raise exception 'Pick Going, Maybe or Can''t go' using errcode = '22023'; end if;
  if char_length(clean) < 1 then raise exception 'Please add your name' using errcode = '22023'; end if;
  if not private.guest_write_ok(l.token_hash) then raise exception 'Too many changes right now. Try again in a minute.' using errcode = '54000'; end if;
  kh := private.guest_hash(edit_key);
  update public.event_guests g set name = clean, status = guest_event_rsvp.status, updated_at = now()
    where g.event_id = l.event_id and g.edit_key_hash = kh;
  get diagnostics n = row_count;
  if n = 0 then
    perform 1 from public.event_guest_links where event_id = l.event_id for update; -- one new guest at a time per event
    if (select count(*) from public.event_guests g where g.event_id = l.event_id) >= 50 then
      raise exception 'This event''s guest list is full' using errcode = '54000';
    end if;
    insert into public.event_guests (event_id, family_id, name, status, edit_key_hash)
      values (l.event_id, l.family_id, clean, guest_event_rsvp.status, kh);
  elsif guest_event_rsvp.status = 'no' then
    -- "Can't go" lets go of any slot this guest took, so it opens up for someone else.
    perform set_config('merrily.guest_write', '1', true);
    update public.event_slots s set claimed_by_guest = null, claimed_at = null, updated_at = now()
      from public.event_guests g
      where g.event_id = l.event_id and g.edit_key_hash = kh and s.claimed_by_guest = g.id;
    perform set_config('merrily.guest_write', '', true);
  end if;
  return public.guest_event_view(token, edit_key);
end $$;

-- Take an open slot (up to 3 per guest), or let go of your own. Answer Going or Maybe first.
create or replace function public.guest_event_claim(token text, edit_key text, slot_id uuid, take boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
declare l public.event_guest_links; me uuid; my_status text; s public.event_slots;
begin
  l := private.guest_link(token);
  if l.event_id is null then raise exception 'This link has expired or was turned off' using errcode = 'P0002'; end if;
  select g.id, g.status into me, my_status from public.event_guests g where g.event_id = l.event_id and g.edit_key_hash = private.guest_hash(coalesce(edit_key, ''));
  if me is null then raise exception 'Add your name first' using errcode = '22023'; end if;
  if not private.guest_write_ok(l.token_hash) then raise exception 'Too many changes right now. Try again in a minute.' using errcode = '54000'; end if;
  select * into s from public.event_slots where id = slot_id and event_id = l.event_id for update; -- no double claims
  if s.id is null then return false; end if;
  if take then
    if s.claimed_by is not null or s.claimed_by_guest is not null then return false; end if;
    if my_status = 'no' then raise exception 'Change your answer to Going or Maybe to take a slot' using errcode = '22023'; end if;
    if (select count(*) from public.event_slots x where x.event_id = l.event_id and x.claimed_by_guest = me) >= 3 then
      raise exception 'You can take up to 3 slots' using errcode = '54000';
    end if;
    perform set_config('merrily.guest_write', '1', true);
    update public.event_slots set claimed_by_guest = me, claimed_at = now(), updated_at = now() where id = s.id;
  else
    if s.claimed_by_guest is distinct from me then return false; end if;
    perform set_config('merrily.guest_write', '1', true);
    update public.event_slots set claimed_by_guest = null, claimed_at = null, updated_at = now() where id = s.id;
  end if;
  perform set_config('merrily.guest_write', '', true); -- the flag only covers this function's own writes
  return true;
end $$;

-- "Remove me": delete your own answer (any slot you took opens up again).
create or replace function public.guest_event_remove_me(token text, edit_key text)
returns boolean language plpgsql security definer set search_path = public as $$
declare l public.event_guest_links; n int;
begin
  l := private.guest_link(token);
  if l.event_id is null then return false; end if;
  perform set_config('merrily.guest_write', '1', true); -- their slots open up (on delete set null)
  delete from public.event_guests g where g.event_id = l.event_id and g.edit_key_hash = private.guest_hash(coalesce(edit_key, ''));
  get diagnostics n = row_count;
  perform set_config('merrily.guest_write', '', true);
  return n > 0;
end $$;

revoke execute on function public.guest_event_view(text, text), public.guest_event_rsvp(text, text, text, text),
  public.guest_event_claim(text, text, uuid, boolean), public.guest_event_remove_me(text, text) from public;
grant execute on function public.guest_event_view(text, text), public.guest_event_rsvp(text, text, text, text),
  public.guest_event_claim(text, text, uuid, boolean), public.guest_event_remove_me(text, text) to anon, authenticated;

-- ---------- The host (signed-in family members who can edit the event) ----------
-- Turn the link on, or reset it. Returns the link token once; only its hash is kept. Guest answers stay.
create or replace function public.create_event_guest_link(event_id uuid, show_guest_list boolean default false)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare e public.events; tok text;
begin
  select * into e from public.events ev where ev.id = create_event_guest_link.event_id;
  if e.id is null or not private.can_edit_event(e.id) then
    raise exception 'Only the host can share a guest link' using errcode = '42501';
  end if;
  if private.guest_link_until(e) <= now() then raise exception 'This event is over' using errcode = '22023'; end if;
  tok := translate(encode(gen_random_bytes(18), 'base64'), '+/=', '-_');
  insert into public.event_guest_links (event_id, family_id, token_hash, show_guest_list, created_by)
    values (e.id, e.family_id, private.guest_hash(tok), coalesce(show_guest_list, false), private.my_member_id(e.family_id))
  on conflict on constraint event_guest_links_pkey do update set
    token_hash = excluded.token_hash, show_guest_list = excluded.show_guest_list,
    created_by = excluded.created_by, created_at = now();
  return tok;
end $$;

-- Turn the link off. delete_guests = true also removes every guest answer (and frees their slots).
create or replace function public.disable_event_guest_link(event_id uuid, delete_guests boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not private.can_edit_event(disable_event_guest_link.event_id) then
    raise exception 'Only the host can turn off the guest link' using errcode = '42501';
  end if;
  delete from public.event_guest_links l where l.event_id = disable_event_guest_link.event_id;
  if delete_guests then delete from public.event_guests g where g.event_id = disable_event_guest_link.event_id; end if;
end $$;

-- Remove one guest (spam, a wrong name). Their slots open up again.
create or replace function public.remove_event_guest(guest_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare ev uuid;
begin
  select g.event_id into ev from public.event_guests g where g.id = guest_id;
  if ev is null then return; end if;
  if not private.can_edit_event(ev) then raise exception 'Only the host can remove a guest' using errcode = '42501'; end if;
  delete from public.event_guests where id = guest_id;
end $$;

revoke execute on function public.create_event_guest_link(uuid, boolean), public.disable_event_guest_link(uuid, boolean),
  public.remove_event_guest(uuid) from public, anon;
grant execute on function public.create_event_guest_link(uuid, boolean), public.disable_event_guest_link(uuid, boolean),
  public.remove_event_guest(uuid) to authenticated;

-- ---------- Cleanup (service role only; Alex schedules it, e.g. daily with pg_cron) ----------
-- Guest names go 30 days after the event; links for those events go too. The 30-day promise on the guest
-- page is only true once this is scheduled.
create or replace function public.purge_old_event_guests()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform set_config('merrily.guest_write', '1', true);
  delete from public.event_guests g using public.events e
    where e.id = g.event_id and coalesce(e.ends_at, e.starts_at) < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from public.event_guest_links l using public.events e
    where e.id = l.event_id and coalesce(e.ends_at, e.starts_at) < now() - interval '30 days';
  delete from private.event_guest_writes where at < now() - interval '10 minutes';
  perform set_config('merrily.guest_write', '', true);
  return n;
end $$;
revoke execute on function public.purge_old_event_guests() from public, anon, authenticated;
grant execute on function public.purge_old_event_guests() to service_role;
