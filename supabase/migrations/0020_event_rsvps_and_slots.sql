-- Bookable calendar: RSVPs and sign-up slots on events.
--
-- RSVP: anyone in the family can say Going / Maybe / Can't go on an event. Each person has one answer
-- per event and can only set or clear their own. Everyone in the family sees who's coming.
--
-- Sign-up slots: the host lists things people can claim on an event, like carpool turns, potluck dishes,
-- snack weeks or 15-minute 1:1s. Anyone in the family can claim an open slot or let go of their own.
-- Adding, renaming and removing slots follows the event's edit rule from 0018: adults and admins can
-- change any shared event's slots; kids and guests only the slots on events they created. Claiming goes
-- through claim_event_slot(), so two people tapping the same slot at once can't both get it, and nobody
-- can write a different person's name onto a slot.
--
-- Numbering: apply after 0019. The app checks whether these tables exist, so the app update is safe to
-- ship before this runs (RSVPs and slots just stay hidden in shared families until it's applied).

-- ---------- RSVPs ----------
create table if not exists public.event_rsvps (
  event_id uuid not null references public.events(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  status text not null check (status in ('going', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (event_id, member_id)
);
create index if not exists event_rsvps_family_idx on public.event_rsvps (family_id);

-- ---------- Sign-up slots ----------
create table if not exists public.event_slots (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  position int not null default 0,
  claimed_by uuid references public.members(id) on delete set null,
  claimed_at timestamptz,
  created_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists event_slots_event_idx on public.event_slots (event_id, position);
create index if not exists event_slots_family_idx on public.event_slots (family_id);

-- ---------- Helpers ----------
-- The row's family must be the event's family (so nobody can hang a row on another family's event).
create or replace function private.event_in_family(ev uuid, fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events e where e.id = ev and e.family_id = fam)
$$;

-- Same rule as the "edit events" policy in 0018: adults/admins any event, kids/guests their own.
create or replace function private.can_edit_event(ev uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.events e
    where e.id = ev and private.is_member(e.family_id)
      and (not private.is_limited_editor(e.family_id) or e.created_by = private.my_member_id(e.family_id))
  )
$$;
revoke execute on function private.event_in_family(uuid, uuid), private.can_edit_event(uuid) from public, anon;
grant execute on function private.event_in_family(uuid, uuid), private.can_edit_event(uuid) to authenticated;

-- ---------- RSVP policies: read all in your family, write only your own ----------
alter table public.event_rsvps enable row level security;
drop policy if exists "read rsvps" on public.event_rsvps;
drop policy if exists "rsvp for myself" on public.event_rsvps;
drop policy if exists "change my rsvp" on public.event_rsvps;
drop policy if exists "clear my rsvp" on public.event_rsvps;
create policy "read rsvps" on public.event_rsvps for select using (private.is_member(family_id));
create policy "rsvp for myself" on public.event_rsvps for insert
  with check (member_id = private.my_member_id(family_id) and private.event_in_family(event_id, family_id));
create policy "change my rsvp" on public.event_rsvps for update
  using (member_id = private.my_member_id(family_id))
  with check (member_id = private.my_member_id(family_id) and private.event_in_family(event_id, family_id));
create policy "clear my rsvp" on public.event_rsvps for delete using (member_id = private.my_member_id(family_id));

-- ---------- Slot policies ----------
alter table public.event_slots enable row level security;
drop policy if exists "read slots" on public.event_slots;
drop policy if exists "host adds slots" on public.event_slots;
drop policy if exists "host edits slots" on public.event_slots;
drop policy if exists "host removes slots" on public.event_slots;
create policy "read slots" on public.event_slots for select using (private.is_member(family_id));
-- New slots start open; claims only happen through claim_event_slot().
create policy "host adds slots" on public.event_slots for insert
  with check (private.event_in_family(event_id, family_id) and private.can_edit_event(event_id) and claimed_by is null);
create policy "host edits slots" on public.event_slots for update
  using (private.can_edit_event(event_id))
  with check (private.event_in_family(event_id, family_id) and private.can_edit_event(event_id));
create policy "host removes slots" on public.event_slots for delete using (private.can_edit_event(event_id));

-- Who may change claimed_by, whichever way the update arrives:
--   claim: an open slot, for yourself only;
--   let go: your own slot, or any slot on an event you can edit (the host freeing it).
-- Nobody can write another person's name onto a slot, and a slot never moves to another event.
create or replace function private.guard_slot_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid;
begin
  new.created_by := old.created_by;
  if auth.uid() is null then return new; end if; -- server-side jobs (service role)
  if new.event_id is distinct from old.event_id or new.family_id is distinct from old.family_id then
    raise exception 'A slot can''t move to another event' using errcode = '42501';
  end if;
  if new.claimed_by is distinct from old.claimed_by then
    me := private.my_member_id(old.family_id);
    if new.claimed_by is not null and not (old.claimed_by is null and new.claimed_by = me) then
      raise exception 'You can only claim an open slot for yourself' using errcode = '42501';
    end if;
    if new.claimed_by is null and not (old.claimed_by = me or private.can_edit_event(old.event_id)) then
      raise exception 'Only the person who claimed this slot (or the host) can free it' using errcode = '42501';
    end if;
    new.claimed_at := case when new.claimed_by is null then null else now() end;
  end if;
  return new;
end $$;
revoke execute on function private.guard_slot_update() from public, anon, authenticated;
drop trigger if exists event_slots_guard_update on public.event_slots;
create trigger event_slots_guard_update before update on public.event_slots
  for each row execute function private.guard_slot_update();

-- The server records who added a slot.
create or replace function private.set_slot_creator() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.created_by := private.my_member_id(new.family_id); end if;
  return new;
end $$;
revoke execute on function private.set_slot_creator() from public, anon, authenticated;
drop trigger if exists event_slots_set_creator on public.event_slots;
create trigger event_slots_set_creator before insert on public.event_slots
  for each row execute function private.set_slot_creator();

-- ---------- Claiming ----------
-- take = true: claim the slot if it's still open (returns false if someone got there first).
-- take = false: let go of your own slot; the host (anyone who can edit the event) may free anyone's.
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
      where id = slot_id and claimed_by is null;
  else
    update public.event_slots set claimed_by = null, claimed_at = null, updated_at = now()
      where id = slot_id and (claimed_by = me or private.can_edit_event(s.event_id));
  end if;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.claim_event_slot(uuid, boolean) from public, anon;
grant execute on function public.claim_event_slot(uuid, boolean) to authenticated;

-- ---------- Live updates ----------
-- Inserts and updates arrive through Realtime (filtered by family). Deletes touch the family row, like 0014.
drop trigger if exists event_rsvps_delete_pulse on public.event_rsvps;
create trigger event_rsvps_delete_pulse after delete on public.event_rsvps
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
drop trigger if exists event_slots_delete_pulse on public.event_slots;
create trigger event_slots_delete_pulse after delete on public.event_slots
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();

alter publication supabase_realtime add table public.event_rsvps, public.event_slots;
