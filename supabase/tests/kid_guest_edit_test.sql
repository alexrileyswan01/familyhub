-- Kids and guests may only edit/delete events and reminders they created (migration 0018).
-- Every TEST line should end in 't'.
\set ON_ERROR_STOP 1
grant select, insert, update, delete on all tables in schema public to authenticated;
alter table auth.users add column if not exists is_anonymous boolean not null default false;

insert into auth.users (id, email, is_anonymous) values
 ('11111111-1111-1111-1111-111111111111','maria@x.com', false),  -- admin (adult)
 ('22222222-2222-2222-2222-222222222222','dan@x.com', false),    -- adult member
 ('33333333-3333-3333-3333-333333333333', null, true),           -- kid with an email-less account
 ('44444444-4444-4444-4444-444444444444', null, true),           -- guest (family code, role member)
 ('55555555-5555-5555-5555-555555555555', null, true),           -- guest who is an admin
 ('66666666-6666-6666-6666-666666666666','kim@x.com', false);    -- kid who signed in with email

create temp table t(k text primary key, v text); grant all on t to authenticated;
create or replace function pg_temp.as_user(u text) returns void language plpgsql security definer as $$ begin
  perform set_config('request.jwt.sub', u, false);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'is_anonymous', coalesce((select is_anonymous from auth.users where id = u::uuid), false))::text, false);
end $$;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v::uuid from t where t.k = key $$;
grant execute on function pg_temp.id(text), pg_temp.as_user(text) to authenticated;
-- how many rows a statement changed (0 = blocked by RLS)
create or replace function pg_temp.changed(stmt text) returns int language plpgsql as $$ declare n int; begin execute stmt; get diagnostics n = row_count; return n; end $$;
grant execute on function pg_temp.changed(text) to authenticated;

set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'fam', public.create_family('The Riveras','Maria','x')::text;
insert into t select 'code', invite_code from families;
insert into t select 'maria', id::text from members where name = 'Maria';
insert into members (family_id, name, role, user_id) values
  (pg_temp.id('fam'), 'Kid', 'kid', '33333333-3333-3333-3333-333333333333'),
  (pg_temp.id('fam'), 'Guest', 'member', '44444444-4444-4444-4444-444444444444'),
  (pg_temp.id('fam'), 'GuestAdmin', 'admin', '55555555-5555-5555-5555-555555555555'),
  (pg_temp.id('fam'), 'Kim', 'kid', '66666666-6666-6666-6666-666666666666');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select public.join_family((select v from t where k = 'code'), 'Dan');
reset role;
insert into t select 'dan', id::text from members where name = 'Dan';
insert into t select 'kid', id::text from members where name = 'Kid';
insert into t select 'guest', id::text from members where name = 'Guest';
insert into t select 'gadmin', id::text from members where name = 'GuestAdmin';
insert into t select 'kim', id::text from members where name = 'Kim';
-- an old event with no recorded creator (inserted as the server: no signed-in user, so created_by is left as given)
select set_config('request.jwt.sub', '', false), set_config('request.jwt.claims', '', false);
insert into events (family_id, title, starts_at, created_by) values (pg_temp.id('fam'), 'Old event', now(), null);
set role authenticated;

-- ---------- adults and admins create shared items ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into events (family_id, title, starts_at) values (pg_temp.id('fam'), 'Maria event', now());
insert into reminders (family_id, title, shared) values (pg_temp.id('fam'), 'Maria todo', true);
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into events (family_id, title, starts_at) values (pg_temp.id('fam'), 'Dan event', now());
insert into reminders (family_id, title, shared) values (pg_temp.id('fam'), 'Dan todo', true);
select 'TEST adult insert is credited to the adult', created_by = pg_temp.id('dan') as pass from events where title = 'Dan event';

-- ---------- kid ----------
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
-- tries to claim Maria as the creator
insert into events (family_id, title, starts_at, created_by) values (pg_temp.id('fam'), 'Kid event', now(), pg_temp.id('maria'));
insert into reminders (family_id, title, shared, created_by) values (pg_temp.id('fam'), 'Kid todo', true, pg_temp.id('kid'));
select 'TEST kid insert is credited to the kid, not the claimed creator', created_by = pg_temp.id('kid') as pass from events where title = 'Kid event';
select 'TEST kid reads every family event', count(*) = 4 as pass from events;
select 'TEST kid reads shared reminders', count(*) >= 3 as pass from reminders;
select 'TEST kid edits own event', pg_temp.changed(format('update events set title = ''Kid event 2'' where title = %L', 'Kid event')) = 1 as pass;
select 'TEST kid edits own reminder', pg_temp.changed(format('update reminders set completed = true where title = %L', 'Kid todo')) = 1 as pass;
select 'TEST kid cannot edit adult event', pg_temp.changed(format('update events set title = ''hacked'' where title = %L', 'Maria event')) = 0 as pass;
select 'TEST kid cannot edit adult reminder', pg_temp.changed(format('update reminders set completed = true where title = %L', 'Maria todo')) = 0 as pass;
select 'TEST kid cannot edit creatorless event', pg_temp.changed(format('update events set title = ''hacked'' where title = %L', 'Old event')) = 0 as pass;
select 'TEST kid cannot delete adult event', pg_temp.changed(format('delete from events where title = %L', 'Dan event')) = 0 as pass;
select 'TEST kid cannot delete adult reminder', pg_temp.changed(format('delete from reminders where title = %L', 'Dan todo')) = 0 as pass;
select 'TEST kid cannot take over an adult event by editing created_by', pg_temp.changed(format('update events set created_by = %L where title = %L', pg_temp.id('kid'), 'Maria event')) = 0 as pass;

-- kid with email is limited too
select pg_temp.as_user('66666666-6666-6666-6666-666666666666');
select 'TEST email kid cannot edit adult event', pg_temp.changed(format('update events set title = ''hacked'' where title = %L', 'Maria event')) = 0 as pass;

-- ---------- guest (role member, anonymous account) ----------
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
insert into events (family_id, title, starts_at) values (pg_temp.id('fam'), 'Guest event', now());
insert into reminders (family_id, title, shared) values (pg_temp.id('fam'), 'Guest todo', true);
select 'TEST guest edits own event', pg_temp.changed(format('update events set title = ''Guest event 2'' where title = %L', 'Guest event')) = 1 as pass;
select 'TEST guest cannot edit kid event', pg_temp.changed(format('update events set title = ''hacked'' where title = %L', 'Kid event 2')) = 0 as pass;
select 'TEST guest cannot edit adult event', pg_temp.changed(format('update events set title = ''hacked'' where title = %L', 'Dan event')) = 0 as pass;
select 'TEST guest cannot edit adult reminder', pg_temp.changed(format('update reminders set title = ''hacked'' where title = %L', 'Dan todo')) = 0 as pass;
select 'TEST guest cannot delete adult event', pg_temp.changed(format('delete from events where title = %L', 'Maria event')) = 0 as pass;
select 'TEST guest cannot delete kid reminder', pg_temp.changed(format('delete from reminders where title = %L', 'Kid todo')) = 0 as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST kid cannot edit guest event', pg_temp.changed(format('update events set title = ''hacked'' where title = %L', 'Guest event 2')) = 0 as pass;
select 'TEST kid cannot delete guest event', pg_temp.changed(format('delete from events where title = %L', 'Guest event 2')) = 0 as pass;

-- ---------- guest admin keeps admin access ----------
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select 'TEST guest admin edits adult event', pg_temp.changed(format('update events set notes = ''ok'' where title = %L', 'Maria event')) = 1 as pass;

-- ---------- adults keep full access ----------
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select 'TEST adult edits kid event', pg_temp.changed(format('update events set notes = ''ok'' where title = %L', 'Kid event 2')) = 1 as pass;
select 'TEST adult edits guest reminder', pg_temp.changed(format('update reminders set completed = true where title = %L', 'Guest todo')) = 1 as pass;
select 'TEST adult edits creatorless event', pg_temp.changed(format('update events set notes = ''ok'' where title = %L', 'Old event')) = 1 as pass;
select 'TEST adult edit keeps the original creator', created_by = pg_temp.id('kid') as pass from events where title = 'Kid event 2';
update events set created_by = pg_temp.id('dan') where title = 'Kid event 2';
select 'TEST created_by cannot be changed by an edit', created_by = pg_temp.id('kid') as pass from events where title = 'Kid event 2';
-- adult restores (Undo) a kid's deleted event: creator stays the kid
delete from events where title = 'Kid event 2';
insert into events (family_id, title, starts_at, created_by) values (pg_temp.id('fam'), 'Kid event 2', now(), pg_temp.id('kid'));
select 'TEST adult undo keeps kid as creator', created_by = pg_temp.id('kid') as pass from events where title = 'Kid event 2';
select 'TEST adult deletes guest event', pg_temp.changed(format('delete from events where title = %L', 'Guest event 2')) = 1 as pass;

select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST admin deletes kid reminder', pg_temp.changed(format('delete from reminders where title = %L', 'Kid todo')) = 1 as pass;

-- ---------- kids and guests can delete their own ----------
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST kid deletes own event', pg_temp.changed(format('delete from events where title = %L', 'Kid event 2')) = 1 as pass;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select 'TEST guest deletes own reminder', pg_temp.changed(format('delete from reminders where title = %L', 'Guest todo')) = 1 as pass;
-- guest undo of own delete
insert into events (family_id, title, starts_at, created_by) values (pg_temp.id('fam'), 'Guest event 2', now(), pg_temp.id('maria'));
select 'TEST guest undo is credited to the guest', created_by = pg_temp.id('guest') as pass from events where title = 'Guest event 2';

-- ---------- creator leaves: created_by cleared, adults still edit ----------
reset role;
delete from members where id = pg_temp.id('guest');
set role authenticated;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select 'TEST (setup) the creatorless event really has no creator', created_by is null as pass from events where title = 'Old event';
select 'TEST leaving creator clears created_by', created_by is null as pass from events where title = 'Guest event 2';
select 'TEST adult edits event of departed member', pg_temp.changed(format('update events set notes = ''ok'' where title = %L', 'Guest event 2')) = 1 as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST kid cannot edit event of departed member', pg_temp.changed(format('update events set notes = ''no'' where title = %L', 'Guest event 2')) = 0 as pass;

-- ---------- reminders assigned to a kid/guest: tick only ----------
reset role;
select set_config('request.jwt.sub', '', false), set_config('request.jwt.claims', '', false); -- as the server
delete from reminders;
insert into reminders (family_id, title, shared, completed, assigned_member_id, created_by, due_at) values
  (pg_temp.id('fam'), 'For Kid',   true, false, pg_temp.id('kid'),   pg_temp.id('dan'), '2026-12-20T09:00:00Z'),
  (pg_temp.id('fam'), 'For Kim',   true, false, pg_temp.id('kim'),   pg_temp.id('dan'), '2026-12-20T09:00:00Z'),
  (pg_temp.id('fam'), 'For Maria', true, false, pg_temp.id('maria'), pg_temp.id('dan'), '2026-12-20T09:00:00Z'),
  (pg_temp.id('fam'), 'For nobody', true, false, null,               pg_temp.id('dan'), '2026-12-20T09:00:00Z'),
  (pg_temp.id('fam'), 'For GuestM', true, false, pg_temp.id('gadmin'), pg_temp.id('dan'), '2026-12-20T09:00:00Z');
-- a guest (role member, anonymous): Guest was deleted above, so make a new one
insert into auth.users (id, email, is_anonymous) values ('77777777-7777-7777-7777-777777777777', null, true);
insert into members (family_id, name, role, user_id) values (pg_temp.id('fam'), 'Guest2', 'member', '77777777-7777-7777-7777-777777777777');
insert into t select 'guest2', id::text from members where name = 'Guest2';
insert into reminders (family_id, title, shared, completed, assigned_member_id, created_by, due_at)
  values (pg_temp.id('fam'), 'For Guest2', true, false, pg_temp.id('guest2'), pg_temp.id('dan'), '2026-12-20T09:00:00Z');
set role authenticated;

select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- Kid
select 'TEST assigned kid ticks it complete', pg_temp.changed(format('update reminders set completed = true, updated_at = now() where title = %L', 'For Kid')) = 1 as pass;
select 'TEST ...and it is now complete', completed as pass from reminders where title = 'For Kid';
select 'TEST assigned kid un-ticks it again', pg_temp.changed(format('update reminders set completed = false, updated_at = now() where title = %L', 'For Kid')) = 1 as pass;
select 'TEST ...and it is open again', not completed as pass from reminders where title = 'For Kid';
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
declare n int; begin execute stmt; get diagnostics n = row_count; return n = 0; exception when insufficient_privilege or others then return true; end $$;
grant execute on function pg_temp.refused(text) to authenticated;
select 'TEST assigned kid cannot rename it', pg_temp.refused(format('update reminders set title = ''x'' where title = %L', 'For Kid')) as pass;
select 'TEST assigned kid cannot move its due date', pg_temp.refused(format('update reminders set due_at = now() where title = %L', 'For Kid')) as pass;
select 'TEST assigned kid cannot reassign it', pg_temp.refused(format('update reminders set assigned_member_id = null where title = %L', 'For Kid')) as pass;
select 'TEST assigned kid cannot hand it to someone else', pg_temp.refused(format('update reminders set assigned_member_id = %L where title = %L', pg_temp.id('maria'), 'For Kid')) as pass;
select 'TEST assigned kid cannot change repeat', pg_temp.refused(format('update reminders set recurrence = ''daily'' where title = %L', 'For Kid')) as pass;
select 'TEST assigned kid cannot make it personal', pg_temp.refused(format('update reminders set shared = false where title = %L', 'For Kid')) as pass;
select 'TEST assigned kid cannot take over as creator', pg_temp.refused(format('update reminders set created_by = %L where title = %L', pg_temp.id('kid'), 'For Kid')) as pass;
select 'TEST assigned kid cannot move it to another family', pg_temp.refused(format('update reminders set family_id = %L where title = %L', gen_random_uuid(), 'For Kid')) as pass;
select 'TEST assigned kid cannot tick and rename in one go', pg_temp.refused(format('update reminders set completed = true, title = ''x'' where title = %L', 'For Kid')) as pass;
select 'TEST none of those changed anything', title = 'For Kid' and not completed and assigned_member_id = pg_temp.id('kid') and created_by = pg_temp.id('dan') and shared and recurrence = 'none' as pass from reminders where id = (select id from reminders where assigned_member_id = pg_temp.id('kid'));
select 'TEST assigned kid cannot delete it', pg_temp.changed(format('delete from reminders where title = %L', 'For Kid')) = 0 as pass;
select 'TEST kid cannot tick one assigned to a sibling', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For Kim')) = 0 as pass;
select 'TEST kid cannot tick one assigned to an adult', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For Maria')) = 0 as pass;
select 'TEST kid cannot tick an unassigned one', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For nobody')) = 0 as pass;
select 'TEST kid cannot delete another reminder', pg_temp.changed(format('delete from reminders where title = %L', 'For Kim')) = 0 as pass;

select pg_temp.as_user('66666666-6666-6666-6666-666666666666'); -- Kim, kid who signed in with email
select 'TEST assigned email-kid ticks it complete', pg_temp.changed(format('update reminders set completed = true, updated_at = now() where title = %L', 'For Kim')) = 1 as pass;
select 'TEST assigned email-kid cannot rename it', pg_temp.refused(format('update reminders set title = ''x'' where title = %L', 'For Kim')) as pass;
select 'TEST assigned email-kid cannot delete it', pg_temp.changed(format('delete from reminders where title = %L', 'For Kim')) = 0 as pass;
select 'TEST email-kid cannot tick the one assigned to Kid', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For Kid')) = 0 as pass;

select pg_temp.as_user('77777777-7777-7777-7777-777777777777'); -- guest
select 'TEST assigned guest ticks it complete', pg_temp.changed(format('update reminders set completed = true, updated_at = now() where title = %L', 'For Guest2')) = 1 as pass;
select 'TEST assigned guest un-ticks it', pg_temp.changed(format('update reminders set completed = false where title = %L', 'For Guest2')) = 1 as pass;
select 'TEST assigned guest cannot rename it', pg_temp.refused(format('update reminders set title = ''x'' where title = %L', 'For Guest2')) as pass;
select 'TEST assigned guest cannot reassign it', pg_temp.refused(format('update reminders set assigned_member_id = %L where title = %L', pg_temp.id('maria'), 'For Guest2')) as pass;
select 'TEST assigned guest cannot delete it', pg_temp.changed(format('delete from reminders where title = %L', 'For Guest2')) = 0 as pass;
select 'TEST guest cannot tick one assigned to a kid', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For Kid')) = 0 as pass;
select 'TEST guest cannot tick an unassigned one', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For nobody')) = 0 as pass;

-- A kid's OWN reminder is still fully editable (even after an adult re-assigns... not possible), and adults are unaffected
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
insert into reminders (family_id, title, shared, assigned_member_id) values (pg_temp.id('fam'), 'Kid own', true, pg_temp.id('maria'));
select 'TEST kid still fully edits own reminder', pg_temp.changed(format('update reminders set title = ''Kid own 2'', assigned_member_id = null where title = %L', 'Kid own')) = 1 as pass;
select 'TEST kid still deletes own reminder', pg_temp.changed(format('delete from reminders where title = %L', 'Kid own 2')) = 1 as pass;

select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- Dan, adult
select 'TEST adult still edits any field of a kid-assigned reminder', pg_temp.changed(format('update reminders set title = ''For Kid 2'', due_at = now(), assigned_member_id = %L where title = %L', pg_temp.id('kid'), 'For Kid')) = 1 as pass;
select 'TEST adult ticks someone else''s assigned reminder', pg_temp.changed(format('update reminders set completed = true where title = %L', 'For Maria')) = 1 as pass;
select 'TEST adult deletes a kid-assigned reminder', pg_temp.changed(format('delete from reminders where title = %L', 'For Kid 2')) = 1 as pass;
select pg_temp.as_user('55555555-5555-5555-5555-555555555555'); -- guest admin
select 'TEST guest admin edits any field', pg_temp.changed(format('update reminders set title = ''For Maria 2'' where title = %L', 'For Maria')) = 1 as pass;

-- service-role style jobs (no signed-in user) are not blocked by the guard
reset role;
select set_config('request.jwt.sub', '', false), set_config('request.jwt.claims', '', false);
select 'TEST server-side update is not blocked', pg_temp.changed(format('update reminders set title = ''For Guest2 renamed'' where title = %L', 'For Guest2')) = 1 as pass;
