-- "Find a time" polls (issue #34, part 2): suggest a few dates, everyone votes, the host picks one.
--
-- How it works:
--   * Anyone in the family can start a poll with 2 to 8 date/time options (stored as timestamptz, so each
--     phone shows them in its own time zone). Votes are Yes or Maybe; no vote means can't make it.
--   * Everyone votes only as themselves, only while the poll is open (and before its deadline, if it has one).
--     Everyone in the family can see the votes.
--   * The host closes the poll by picking one option. If two options tie, the app asks the host to choose.
--     Closing creates the event. The people who voted Yes are put on the event as suggestions; nothing is
--     written to anyone's RSVP, so each person still confirms with their own Going / Maybe / Can't go.
--   * Host = whoever started the poll, or any adult/admin. Kids and guests manage only their own polls
--     (the same rule as events, 0018).
--   * Polls and options are written only through the functions below; direct inserts and updates are not
--     granted. Votes are written directly, but row-level security lets you write only your own.
--
-- Numbering: apply after 0020 (RSVPs). Not applied to the live project: Alex reviews and applies it himself.
-- The app checks whether these tables exist and hides "Find a time" until they do.

do $$ begin
  if to_regclass('public.event_rsvps') is null then raise exception 'Apply migration 0020 before 0021'; end if;
end $$;

-- ---------- Tables ----------
create table if not exists public.event_polls (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  duration_minutes int not null default 60 check (duration_minutes between 15 and 1440),
  status text not null default 'open' check (status in ('open', 'closed')),
  closes_at timestamptz,                      -- optional voting deadline
  event_id uuid references public.events(id) on delete set null, -- the event made when the poll closed
  chosen_option_id uuid,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists event_polls_family_idx on public.event_polls (family_id, created_at desc);

create table if not exists public.event_date_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.event_polls(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  starts_at timestamptz not null,
  all_day boolean not null default false,
  position int not null default 0,
  unique (poll_id, starts_at)
);
create index if not exists event_date_options_poll_idx on public.event_date_options (poll_id, position);
create index if not exists event_date_options_family_idx on public.event_date_options (family_id);
do $$ begin
  alter table public.event_polls add constraint event_polls_chosen_fk
    foreign key (chosen_option_id) references public.event_date_options(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.event_date_votes (
  option_id uuid not null references public.event_date_options(id) on delete cascade,
  poll_id uuid not null references public.event_polls(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  vote text not null check (vote in ('yes', 'maybe')),
  updated_at timestamptz not null default now(),
  primary key (option_id, member_id)
);
create index if not exists event_date_votes_poll_idx on public.event_date_votes (poll_id);
create index if not exists event_date_votes_family_idx on public.event_date_votes (family_id);

-- ---------- Helpers ----------
-- The poll is open for voting: not closed, and not past its deadline.
create or replace function private.poll_votable(opt uuid, pol uuid, fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_date_options o join public.event_polls p on p.id = o.poll_id
    where o.id = opt and o.poll_id = pol and o.family_id = fam and p.family_id = fam
      and p.status = 'open' and (p.closes_at is null or p.closes_at > now())
  )
$$;
-- Host rule: like events (0018), adults/admins manage any poll, kids and guests only their own.
create or replace function private.can_manage_poll(pol uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_polls p
    where p.id = pol and private.is_member(p.family_id)
      and (not private.is_limited_editor(p.family_id) or p.created_by = private.my_member_id(p.family_id))
  )
$$;
revoke execute on function private.poll_votable(uuid, uuid, uuid), private.can_manage_poll(uuid) from public, anon;
grant execute on function private.poll_votable(uuid, uuid, uuid), private.can_manage_poll(uuid) to authenticated;

-- ---------- Access: read your family's polls; write polls and options only through the functions ----------
revoke all on public.event_polls, public.event_date_options, public.event_date_votes from anon, authenticated;
grant select on public.event_polls, public.event_date_options, public.event_date_votes to authenticated;
grant insert, update, delete on public.event_date_votes to authenticated;

alter table public.event_polls enable row level security;
alter table public.event_date_options enable row level security;
alter table public.event_date_votes enable row level security;
drop policy if exists "read polls" on public.event_polls;
drop policy if exists "read poll options" on public.event_date_options;
drop policy if exists "read poll votes" on public.event_date_votes;
drop policy if exists "vote for myself" on public.event_date_votes;
drop policy if exists "change my vote" on public.event_date_votes;
drop policy if exists "clear my vote" on public.event_date_votes;
create policy "read polls" on public.event_polls for select using (private.is_member(family_id));
create policy "read poll options" on public.event_date_options for select using (private.is_member(family_id));
create policy "read poll votes" on public.event_date_votes for select using (private.is_member(family_id));
create policy "vote for myself" on public.event_date_votes for insert
  with check (member_id = private.my_member_id(family_id) and private.poll_votable(option_id, poll_id, family_id));
create policy "change my vote" on public.event_date_votes for update
  using (member_id = private.my_member_id(family_id))
  with check (member_id = private.my_member_id(family_id) and private.poll_votable(option_id, poll_id, family_id));
-- Results freeze at the deadline: after it you can't change or clear a vote either.
create policy "clear my vote" on public.event_date_votes for delete
  using (member_id = private.my_member_id(family_id) and private.poll_votable(option_id, poll_id, family_id));

-- ---------- Start a poll ----------
-- options: a JSON list like [{"starts_at": "2026-12-19T18:00:00Z", "all_day": false}, ...]
create or replace function public.create_event_poll(fam uuid, poll_title text, poll_options jsonb,
  poll_minutes int default 60, voting_closes timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid; pid uuid; o jsonb; n int;
begin
  if not private.is_member(fam) then raise exception 'Not part of this family' using errcode = '42501'; end if;
  me := private.my_member_id(fam);
  if char_length(btrim(coalesce(poll_title, ''))) not between 1 and 80 then raise exception 'Give the poll a short title' using errcode = '22023'; end if;
  if jsonb_typeof(poll_options) is distinct from 'array' then raise exception 'Pick a few times' using errcode = '22023'; end if;
  n := jsonb_array_length(poll_options);
  if n not between 2 and 8 then raise exception 'Pick 2 to 8 times' using errcode = '22023'; end if;
  if coalesce(poll_minutes, 60) not between 15 and 1440 then raise exception 'A poll''s event can last 15 minutes to a day' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('event_polls:' || fam::text)); -- so two people can't both slip past the cap below
  if (select count(*) from public.event_polls where family_id = fam and status = 'open') >= 10 then
    raise exception 'Close an open poll before starting another' using errcode = '54000';
  end if;
  if exists (select 1 from jsonb_array_elements(poll_options) e where (e->>'starts_at')::timestamptz <= now()) then
    raise exception 'Pick times in the future' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(poll_options) e where (e->>'starts_at')::timestamptz > now() + interval '400 days') then
    raise exception 'Pick times within the next year' using errcode = '22023';
  end if;
  if (select count(distinct (e->>'starts_at')::timestamptz) from jsonb_array_elements(poll_options) e) <> n then
    raise exception 'Each time can be listed once' using errcode = '22023';
  end if;
  if voting_closes is not null and (voting_closes <= now() or voting_closes > now() + interval '400 days') then
    raise exception 'The deadline has to be within the next year' using errcode = '22023';
  end if;
  insert into public.event_polls (family_id, title, duration_minutes, closes_at, created_by)
    values (fam, btrim(poll_title), coalesce(poll_minutes, 60), voting_closes, me) returning id into pid;
  insert into public.event_date_options (poll_id, family_id, starts_at, all_day, position)
    select pid, fam, (e.value->>'starts_at')::timestamptz, coalesce((e.value->>'all_day')::boolean, false), (e.ordinality - 1)::int
    from jsonb_array_elements(poll_options) with ordinality e;
  return pid;
end $$;

-- ---------- Close it: the host picks the time, the event is made ----------
-- Returns the new event's id. Yes voters are put on the event as suggestions; no RSVPs are written.
-- The event keeps the poll's creator (so a kid who planned it can still edit it), as 0018's trigger allows
-- when an adult/admin closes it; a kid closing their own poll is the creator anyway. If the creator has left,
-- whoever closes it becomes the creator.
create or replace function public.close_event_poll(poll_id uuid, option_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.event_polls; o public.event_date_options; eid uuid; yes_ids uuid[];
begin
  select * into p from public.event_polls x where x.id = close_event_poll.poll_id for update;
  if p.id is null or not private.is_member(p.family_id) then raise exception 'That poll is gone' using errcode = 'P0002'; end if;
  if not private.can_manage_poll(p.id) then raise exception 'Only the host can close this poll' using errcode = '42501'; end if;
  if p.status <> 'open' then raise exception 'This poll is already closed' using errcode = '22023'; end if;
  select * into o from public.event_date_options x where x.id = close_event_poll.option_id and x.poll_id = p.id;
  if o.id is null then raise exception 'Pick one of the poll''s times' using errcode = '22023'; end if;
  select coalesce(array_agg(v.member_id order by v.member_id), '{}') into yes_ids
    from public.event_date_votes v where v.option_id = o.id and v.vote = 'yes';
  insert into public.events (family_id, title, kind, starts_at, ends_at, all_day, assigned_member_ids, created_by)
    values (p.family_id, p.title, 'event', o.starts_at,
            case when o.all_day then null else o.starts_at + make_interval(mins => p.duration_minutes) end,
            o.all_day, yes_ids, p.created_by)
    returning id into eid;
  update public.event_polls set status = 'closed', chosen_option_id = o.id, event_id = eid, closed_at = now() where id = p.id;
  return eid;
end $$;

-- ---------- Delete a poll (open or closed; a closed poll's event stays) ----------
create or replace function public.delete_event_poll(poll_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.event_polls p where p.id = delete_event_poll.poll_id and private.is_member(p.family_id)) then
    raise exception 'That poll is gone' using errcode = 'P0002';
  end if;
  if not private.can_manage_poll(delete_event_poll.poll_id) then
    raise exception 'Only the host can delete this poll' using errcode = '42501';
  end if;
  delete from public.event_polls where id = delete_event_poll.poll_id;
end $$;

revoke execute on function public.create_event_poll(uuid, text, jsonb, int, timestamptz), public.close_event_poll(uuid, uuid),
  public.delete_event_poll(uuid) from public, anon;
grant execute on function public.create_event_poll(uuid, text, jsonb, int, timestamptz), public.close_event_poll(uuid, uuid),
  public.delete_event_poll(uuid) to authenticated;

-- ---------- Live updates ----------
-- Inserts and updates arrive through Realtime (filtered by family). Deletes touch the family row, like 0014.
drop trigger if exists event_polls_delete_pulse on public.event_polls;
create trigger event_polls_delete_pulse after delete on public.event_polls
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
drop trigger if exists event_date_votes_delete_pulse on public.event_date_votes;
create trigger event_date_votes_delete_pulse after delete on public.event_date_votes
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();

-- (re-runnable: a table that is already published is skipped)
do $$ declare t text; begin
  foreach t in array array['event_polls', 'event_date_options', 'event_date_votes'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
