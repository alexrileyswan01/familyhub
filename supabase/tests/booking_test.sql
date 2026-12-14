-- RSVPs and sign-up slots on events (migration 0020).
-- Run after stubs.sql and migrations 0001..0020. Every TEST line should end in 't'.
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


-- fails(stmt): true when the statement raises an error (a trigger or check refusing it)
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
grant execute on function pg_temp.fails(text) to authenticated;

-- ---------- events: one by Maria (adult admin), one by the kid ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into events (family_id, title, starts_at) values (pg_temp.id('fam'), 'Potluck', now() + interval '3 days');
reset role;
insert into t select 'potluck', id::text from events where title = 'Potluck';
set role authenticated;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
insert into events (family_id, title, starts_at) values (pg_temp.id('fam'), 'Lemonade stand', now() + interval '5 days');
reset role;
insert into t select 'stand', id::text from events where title = 'Lemonade stand';
set role authenticated;

-- ---------- RSVPs ----------
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- Dan
insert into event_rsvps (event_id, family_id, member_id, status) values (pg_temp.id('potluck'), pg_temp.id('fam'), pg_temp.id('dan'), 'going');
select 'TEST adult RSVPs for himself', count(*) = 1 as pass from event_rsvps where member_id = pg_temp.id('dan');
select 'TEST cannot RSVP for someone else', pg_temp.fails(format('insert into event_rsvps (event_id, family_id, member_id, status) values (%L, %L, %L, ''no'')', pg_temp.id('potluck'), pg_temp.id('fam'), pg_temp.id('maria'))) as pass;
select 'TEST status must be going/maybe/no', pg_temp.fails(format('update event_rsvps set status = ''yes'' where member_id = %L', pg_temp.id('dan'))) as pass;
select 'TEST adult changes own RSVP', pg_temp.changed(format('update event_rsvps set status = ''maybe'' where member_id = %L', pg_temp.id('dan'))) = 1 as pass;

select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid
insert into event_rsvps (event_id, family_id, member_id, status) values (pg_temp.id('potluck'), pg_temp.id('fam'), pg_temp.id('kid'), 'going');
select 'TEST kid RSVPs to an adult''s event', count(*) = 1 as pass from event_rsvps where member_id = pg_temp.id('kid');
select 'TEST kid sees everyone''s RSVPs', count(*) = 2 as pass from event_rsvps;
select 'TEST kid cannot change Dan''s RSVP', pg_temp.changed(format('update event_rsvps set status = ''no'' where member_id = %L', pg_temp.id('dan'))) = 0 as pass;
select 'TEST kid cannot clear Dan''s RSVP', pg_temp.changed(format('delete from event_rsvps where member_id = %L', pg_temp.id('dan'))) = 0 as pass;

select pg_temp.as_user('44444444-4444-4444-4444-444444444444'); -- guest
insert into event_rsvps (event_id, family_id, member_id, status) values (pg_temp.id('potluck'), pg_temp.id('fam'), pg_temp.id('guest'), 'no');
select 'TEST guest clears own RSVP', pg_temp.changed(format('delete from event_rsvps where member_id = %L', pg_temp.id('guest'))) = 1 as pass;

-- ---------- slots: who can add them ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111'); -- Maria hosts the potluck
insert into event_slots (event_id, family_id, label, position) values
  (pg_temp.id('potluck'), pg_temp.id('fam'), 'Main dish', 0),
  (pg_temp.id('potluck'), pg_temp.id('fam'), 'Dessert', 1),
  (pg_temp.id('potluck'), pg_temp.id('fam'), 'Drinks', 2);
select 'TEST host adds slots, credited to her', count(*) = 3 and bool_and(created_by = pg_temp.id('maria')) as pass from event_slots;
select 'TEST a new slot cannot start claimed', pg_temp.fails(format('insert into event_slots (event_id, family_id, label, claimed_by) values (%L, %L, ''Ice'', %L)', pg_temp.id('potluck'), pg_temp.id('fam'), pg_temp.id('dan'))) as pass;
select 'TEST empty slot label refused', pg_temp.fails(format('insert into event_slots (event_id, family_id, label) values (%L, %L, ''  '')', pg_temp.id('potluck'), pg_temp.id('fam'))) as pass;
reset role;
insert into t select 'main', id::text from event_slots where label = 'Main dish';
insert into t select 'dessert', id::text from event_slots where label = 'Dessert';
insert into t select 'drinks', id::text from event_slots where label = 'Drinks';
set role authenticated;

select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid
select 'TEST kid cannot add slots to an adult''s event', pg_temp.fails(format('insert into event_slots (event_id, family_id, label) values (%L, %L, ''Napkins'')', pg_temp.id('potluck'), pg_temp.id('fam'))) as pass;
insert into event_slots (event_id, family_id, label) values (pg_temp.id('stand'), pg_temp.id('fam'), 'Make signs');
select 'TEST kid adds slots to own event', count(*) = 1 as pass from event_slots where event_id = pg_temp.id('stand');
select 'TEST kid cannot rename adult''s slot', pg_temp.changed(format('update event_slots set label = ''hacked'' where id = %L', pg_temp.id('main'))) = 0 as pass;
select 'TEST kid cannot remove adult''s slot', pg_temp.changed(format('delete from event_slots where id = %L', pg_temp.id('main'))) = 0 as pass;

-- ---------- claiming ----------
select 'TEST kid claims an open slot', public.claim_event_slot(pg_temp.id('dessert'), true) as pass;
select 'TEST claim is in the kid''s name', claimed_by = pg_temp.id('kid') and claimed_at is not null as pass from event_slots where id = pg_temp.id('dessert');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- Dan
select 'TEST second claim on a taken slot returns false', public.claim_event_slot(pg_temp.id('dessert'), true) = false as pass;
select 'TEST an adult (who can edit every shared event) can free any slot', public.claim_event_slot(pg_temp.id('dessert'), false) as pass;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444'); -- guest
select 'TEST guest claims drinks', public.claim_event_slot(pg_temp.id('drinks'), true) as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid
select 'TEST kid cannot free the guest''s slot', public.claim_event_slot(pg_temp.id('drinks'), false) = false as pass;
select 'TEST kid cannot write a name onto a slot directly', pg_temp.changed(format('update event_slots set claimed_by = %L where id = %L', pg_temp.id('kid'), pg_temp.id('main'))) = 0 as pass;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select 'TEST guest lets go of own slot', public.claim_event_slot(pg_temp.id('drinks'), false) as pass;
select 'TEST freed slot is open again', claimed_by is null and claimed_at is null as pass from event_slots where id = pg_temp.id('drinks');

select pg_temp.as_user('11111111-1111-1111-1111-111111111111'); -- host
select 'TEST host cannot hand a slot to someone directly', pg_temp.fails(format('update event_slots set claimed_by = %L where id = %L', pg_temp.id('dan'), pg_temp.id('main'))) as pass;
select 'TEST host may claim for herself directly', pg_temp.changed(format('update event_slots set claimed_by = %L where id = %L', pg_temp.id('maria'), pg_temp.id('main'))) = 1 as pass;
select 'TEST host renames a slot', pg_temp.changed(format('update event_slots set label = ''Main dish (veggie)'' where id = %L', pg_temp.id('main'))) = 1 as pass;
select 'TEST host cannot move a slot to another event', pg_temp.fails(format('update event_slots set event_id = %L where id = %L', pg_temp.id('stand'), pg_temp.id('main'))) as pass;
select 'TEST created_by never changes', pg_temp.changed(format('update event_slots set created_by = %L where id = %L', pg_temp.id('dan'), pg_temp.id('main'))) = 1
  and (select created_by from event_slots where id = pg_temp.id('main')) = pg_temp.id('maria') as pass;

-- ---------- another family can't see or touch any of it ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
reset role;
insert into auth.users (id, email) values ('77777777-7777-7777-7777-777777777777', 'other@x.com');
set role authenticated;
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
select public.create_family('Others', 'Olga', 'x');
select 'TEST other family sees no RSVPs', count(*) = 0 as pass from event_rsvps;
select 'TEST other family sees no slots', count(*) = 0 as pass from event_slots;
select 'TEST other family cannot claim', pg_temp.fails(format('select public.claim_event_slot(%L, true)', pg_temp.id('drinks'))) as pass;
select 'TEST other family cannot hang an RSVP on our event', pg_temp.fails(format(
  'insert into event_rsvps (event_id, family_id, member_id, status) select %L, family_id, id, ''going'' from members where name = ''Olga''', pg_temp.id('potluck'))) as pass;

-- ---------- deleting the event takes its RSVPs and slots with it ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
delete from events where id = pg_temp.id('potluck');
select 'TEST event delete cascades', (select count(*) from event_rsvps) = 0 and (select count(*) from event_slots where event_id = pg_temp.id('potluck')) = 0 as pass;
