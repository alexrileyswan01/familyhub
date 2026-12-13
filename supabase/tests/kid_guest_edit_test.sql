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
-- an old event with no recorded creator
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
select 'TEST leaving creator clears created_by', created_by is null as pass from events where title = 'Guest event 2';
select 'TEST adult edits event of departed member', pg_temp.changed(format('update events set notes = ''ok'' where title = %L', 'Guest event 2')) = 1 as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST kid cannot edit event of departed member', pg_temp.changed(format('update events set notes = ''no'' where title = %L', 'Guest event 2')) = 0 as pass;
