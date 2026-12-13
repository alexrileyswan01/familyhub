-- Run after the migrations (and stubs.sql) on plain Postgres. Every printed line should end in 't'.
-- Checks migration 0014: deleting rows touches only that family's families.last_delete_at.
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111','a@x.com'),('b2222222-2222-2222-2222-222222222222','b@x.com');
create temp table pulse(k text, v text);
grant all on pulse to authenticated;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.sub', u, false); end $$;
set role authenticated;
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
insert into pulse select 'famA', public.create_family('Family A','Ann','🌻')::text;
select pg_temp.as_user('b2222222-2222-2222-2222-222222222222');
insert into pulse select 'famB', public.create_family('Family B','Bob','🌲')::text;

select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select 'TEST no pulse before any delete' as test, bool_and(last_delete_at is null) as pass from families;
insert into reminders (family_id, title, created_by) select v::uuid, 'r1', (select id from members where user_id = auth.uid()) from pulse where k = 'famA';
insert into reminders (family_id, title, created_by) select v::uuid, 'r2', (select id from members where user_id = auth.uid()) from pulse where k = 'famA';
select 'TEST insert does not pulse' as test, last_delete_at is null as pass from families where name = 'Family A';
delete from reminders;
select 'TEST delete pulses own family' as test, last_delete_at is not null as pass from families where name = 'Family A';
select pg_temp.as_user('b2222222-2222-2222-2222-222222222222');
select 'TEST other family not pulsed' as test, last_delete_at is null as pass from families where name = 'Family B';

-- deleting a whole family (cascade) must not error
reset role;
with d as (delete from families where name = 'Family B' returning 1) select 'TEST family cascade delete works' as test, count(*) = 1 as pass from d;
