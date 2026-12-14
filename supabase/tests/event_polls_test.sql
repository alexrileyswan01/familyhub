-- Find a time polls (migration 0021).
-- Run after stubs.sql and migrations 0001..0021. Every TEST line should end in 't'.
\set ON_ERROR_STOP 1
-- (like Supabase's default grants, but leaving out the poll tables: 0021 sets their grants itself)
do $$ declare r record; begin
  for r in select tablename from pg_tables where schemaname = 'public' and tablename not in ('event_polls', 'event_date_options', 'event_date_votes') loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tablename);
  end loop;
end $$;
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
create or replace function pg_temp.v(key text) returns text language sql as $$ select v from t where t.k = key $$;
grant execute on function pg_temp.id(text), pg_temp.v(text), pg_temp.as_user(text) to authenticated;
grant all on t to anon;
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


-- fails(stmt): true when the statement raises an error (a trigger, grant or check refusing it)
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
grant execute on function pg_temp.fails(text) to authenticated, anon;
grant execute on function pg_temp.id(text), pg_temp.v(text) to anon;

-- ---------- Maria (adult admin) starts a poll ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'poll', public.create_event_poll(pg_temp.id('fam'), '  Game night  ', jsonb_build_array(
  jsonb_build_object('starts_at', (now() + interval '3 days')::text), jsonb_build_object('starts_at', (now() + interval '4 days')::text),
  jsonb_build_object('starts_at', (now() + interval '5 days')::text, 'all_day', true)), 90)::text;
reset role;
insert into t select 'o1', id::text from event_date_options where position = 0;
insert into t select 'o2', id::text from event_date_options where position = 1;
insert into t select 'o3', id::text from event_date_options where position = 2;
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST poll saved with trimmed title and three options', (select title from event_polls) = 'Game night'
  and (select count(*) from event_date_options) = 3 and (select all_day from event_date_options where position = 2) as pass;
select 'TEST options are real timestamps with a time zone', (select data_type from information_schema.columns where table_name = 'event_date_options' and column_name = 'starts_at') = 'timestamp with time zone' as pass;
select 'TEST one option is not enough', pg_temp.fails(format('select public.create_event_poll(%L, ''x'', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2027-01-01T10:00:00Z"}]')) as pass;
select 'TEST nine options are too many', pg_temp.fails(format('select public.create_event_poll(%L, ''x'', (select jsonb_agg(jsonb_build_object(''starts_at'', now() + (g || '' days'')::interval)) from generate_series(1, 9) g))', pg_temp.id('fam'))) as pass;
select 'TEST past times refused', pg_temp.fails(format('select public.create_event_poll(%L, ''x'', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2001-01-01T10:00:00Z"},{"starts_at":"2027-01-01T10:00:00Z"}]')) as pass;
select 'TEST the same time twice refused', pg_temp.fails(format('select public.create_event_poll(%L, ''x'', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-01T10:00:00Z"}]')) as pass;
select 'TEST blank title refused', pg_temp.fails(format('select public.create_event_poll(%L, ''   '', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-02T10:00:00Z"}]')) as pass;
select 'TEST nobody writes polls or options directly', pg_temp.fails(format('insert into event_polls (family_id, title) values (%L, ''x'')', pg_temp.id('fam')))
  and pg_temp.fails(format('update event_polls set title = ''hacked'' where id = %L', pg_temp.id('poll')))
  and pg_temp.fails(format('insert into event_date_options (poll_id, family_id, starts_at) values (%L, %L, now())', pg_temp.id('poll'), pg_temp.id('fam')))
  and pg_temp.fails(format('delete from event_polls where id = %L', pg_temp.id('poll'))) as pass;

-- ---------- Voting: only as yourself ----------
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- Dan
insert into event_date_votes (option_id, poll_id, family_id, member_id, vote) values
  (pg_temp.id('o1'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('dan'), 'yes'),
  (pg_temp.id('o2'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('dan'), 'maybe');
select 'TEST Dan can vote for himself', (select count(*) from event_date_votes where member_id = pg_temp.id('dan')) = 2 as pass;
select 'TEST Dan cannot vote as Maria', pg_temp.fails(format('insert into event_date_votes values (%L, %L, %L, %L, ''yes'')', pg_temp.id('o3'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('maria'))) as pass;
select 'TEST a vote is Yes or Maybe only', pg_temp.fails(format('insert into event_date_votes values (%L, %L, %L, %L, ''no'')', pg_temp.id('o3'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('dan'))) as pass;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into event_date_votes (option_id, poll_id, family_id, member_id, vote) values
  (pg_temp.id('o1'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('maria'), 'yes'),
  (pg_temp.id('o2'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('maria'), 'yes');
select 'TEST Maria cannot change Dan''s vote', pg_temp.changed(format('update event_date_votes set vote = ''maybe'' where member_id = %L', pg_temp.id('dan'))) = 0 as pass;
select 'TEST Maria cannot clear Dan''s vote', pg_temp.changed(format('delete from event_date_votes where member_id = %L', pg_temp.id('dan'))) = 0 as pass;
select 'TEST I can change my own vote', pg_temp.changed(format('update event_date_votes set vote = ''maybe'', updated_at = now() where member_id = %L and option_id = %L', pg_temp.id('maria'), pg_temp.id('o2'))) = 1 as pass;
select 'TEST a vote cannot name another poll''s option', pg_temp.fails(format('insert into event_date_votes values (%L, %L, %L, %L, ''yes'')', pg_temp.id('o3'), gen_random_uuid(), pg_temp.id('fam'), pg_temp.id('maria'))) as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid
insert into event_date_votes (option_id, poll_id, family_id, member_id, vote) values (pg_temp.id('o1'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('kid'), 'yes');
select 'TEST kids vote too, and see everyone''s votes', (select count(*) from event_date_votes) = 5 as pass;
select pg_temp.as_user('44444444-4444-4444-4444-444444444444'); -- guest member
insert into event_date_votes (option_id, poll_id, family_id, member_id, vote) values (pg_temp.id('o3'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('guest'), 'maybe');
select 'TEST guests vote for themselves', (select count(*) from event_date_votes where member_id = pg_temp.id('guest')) = 1 as pass;

-- ---------- An outsider sees nothing ----------
reset role;
select set_config('request.jwt.sub', '', false), set_config('request.jwt.claims', '', false);
insert into auth.users (id, email, is_anonymous) values ('77777777-7777-7777-7777-777777777777', 'out@x.com', false);
set role authenticated;
select pg_temp.as_user('77777777-7777-7777-7777-777777777777');
insert into t select 'fam2', public.create_family('Others', 'Olly', 'x')::text;
select 'TEST another family sees no polls, options or votes', (select count(*) from event_polls) = 0 and (select count(*) from event_date_options) = 0 and (select count(*) from event_date_votes) = 0 as pass;
select 'TEST another family cannot vote, start, close or delete here', pg_temp.fails(format('insert into event_date_votes values (%L, %L, %L, %L, ''yes'')', pg_temp.id('o1'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('fam2')))
  and pg_temp.fails(format('select public.create_event_poll(%L, ''x'', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-02T10:00:00Z"}]'))
  and pg_temp.fails(format('select public.close_event_poll(%L, %L)', pg_temp.id('poll'), pg_temp.id('o1')))
  and pg_temp.fails(format('select public.delete_event_poll(%L)', pg_temp.id('poll'))) as pass;
reset role;
set role anon;
select 'TEST anon can do nothing with polls', pg_temp.fails('select * from event_polls') and pg_temp.fails(format('select public.close_event_poll(%L, %L)', pg_temp.id('poll'), pg_temp.id('o1'))) as pass;
reset role;

-- ---------- Closing: host picks, event is made, nothing written to RSVPs ----------
set role authenticated;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid isn't the host of Maria's poll
select 'TEST a kid cannot close or delete an adult''s poll', pg_temp.fails(format('select public.close_event_poll(%L, %L)', pg_temp.id('poll'), pg_temp.id('o1')))
  and pg_temp.fails(format('select public.delete_event_poll(%L)', pg_temp.id('poll'))) as pass;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST the option has to belong to the poll', pg_temp.fails(format('select public.close_event_poll(%L, %L)', pg_temp.id('poll'), gen_random_uuid())) as pass;
-- o1: Maria, Dan, Kid say yes. o2: Maria maybe, Dan maybe. A tie is the host's call: she can pick either.
insert into t select 'event', public.close_event_poll(pg_temp.id('poll'), pg_temp.id('o1'))::text;
select 'TEST poll is closed with its event and chosen time', (select status = 'closed' and event_id = pg_temp.id('event') and chosen_option_id = pg_temp.id('o1') and closed_at is not null from event_polls) as pass;
select 'TEST the event has the poll''s title, the chosen time and 90 minutes', (select title = 'Game night' and ends_at - starts_at = interval '90 minutes' and not all_day
  and starts_at = (select starts_at from event_date_options where id = pg_temp.id('o1')) from events where id = pg_temp.id('event')) as pass;
select 'TEST Yes voters are suggested (assigned), maybes are not', (select assigned_member_ids::text[] @> array[pg_temp.v('maria'), pg_temp.v('dan'), pg_temp.v('kid')] and cardinality(assigned_member_ids) = 3 from events where id = pg_temp.id('event')) as pass;
select 'TEST no RSVP was written for anyone', (select count(*) from event_rsvps where event_id = pg_temp.id('event')) = 0 as pass;
select 'TEST a person confirms with their own RSVP', (select count(*) from (select 1 from event_rsvps) x) = 0
  and pg_temp.changed(format('insert into event_rsvps (event_id, family_id, member_id, status) values (%L, %L, %L, ''going'')', pg_temp.id('event'), pg_temp.id('fam'), pg_temp.id('maria'))) = 1 as pass;
select 'TEST closing twice is refused', pg_temp.fails(format('select public.close_event_poll(%L, %L)', pg_temp.id('poll'), pg_temp.id('o2'))) as pass;
select 'TEST voting is over once closed', pg_temp.fails(format('insert into event_date_votes values (%L, %L, %L, %L, ''yes'')', pg_temp.id('o3'), pg_temp.id('poll'), pg_temp.id('fam'), pg_temp.id('maria')))
  and pg_temp.fails(format('update event_date_votes set vote = ''yes'' where member_id = %L and option_id = %L', pg_temp.id('maria'), pg_temp.id('o2')))
  and pg_temp.changed(format('delete from event_date_votes where member_id = %L', pg_temp.id('maria'))) = 0 as pass;
select public.delete_event_poll(pg_temp.id('poll'));
select 'TEST deleting the poll keeps the event', (select count(*) from events where id = pg_temp.id('event')) = 1
  and (select count(*) from event_date_votes) = 0 as pass;

-- ---------- Kids host their own; deadline; the open-poll cap ----------
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
insert into t select 'kidpoll', public.create_event_poll(pg_temp.id('fam'), 'Movie?', '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-02T10:00:00Z"}]'::jsonb, 120, now() + interval '1 day')::text;
reset role;
insert into t select 'ko1', id::text from event_date_options where poll_id = pg_temp.id('kidpoll') and position = 0;
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST an adult can close a kid''s poll', public.close_event_poll(pg_temp.id('kidpoll'), pg_temp.id('ko1')) is not null as pass;
select 'TEST the kid who planned it stays the event''s creator', (select created_by = pg_temp.id('kid') from events where title = 'Movie?') as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST the kid can still edit that event', pg_temp.changed('update events set notes = ''popcorn'' where title = ''Movie?''') = 1 as pass;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
insert into t select 'kidpoll2', public.create_event_poll(pg_temp.id('fam'), 'Pizza?', '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-02T10:00:00Z"}]'::jsonb, 60, now() + interval '1 day')::text;
reset role;
insert into t select 'kp2o', id::text from event_date_options where poll_id = pg_temp.id('kidpoll2') and position = 0;
insert into event_date_votes values (pg_temp.id('kp2o'), pg_temp.id('kidpoll2'), pg_temp.id('fam'), pg_temp.id('dan'), 'yes');
update event_polls set closes_at = now() - interval '1 minute' where id = pg_temp.id('kidpoll2');
set role authenticated;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select 'TEST no votes after the deadline', pg_temp.fails(format('insert into event_date_votes values (%L, %L, %L, %L, ''yes'')', pg_temp.id('kp2o'), pg_temp.id('kidpoll2'), pg_temp.id('fam'), pg_temp.id('dan'))) as pass;
select 'TEST nor can a vote be cleared after the deadline', pg_temp.changed(format('delete from event_date_votes where member_id = %L and poll_id = %L', pg_temp.id('dan'), pg_temp.id('kidpoll2'))) = 0 as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST the kid can close their own poll', public.close_event_poll(pg_temp.id('kidpoll2'), pg_temp.id('kp2o')) is not null as pass;
select public.delete_event_poll(pg_temp.id('kidpoll2'));
select 'TEST the kid can delete their own poll', (select count(*) from event_polls where id = pg_temp.id('kidpoll2')) = 0 as pass;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select count(public.create_event_poll(pg_temp.id('fam'), 'Poll ' || g, '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-02T10:00:00Z"}]'::jsonb)) from generate_series(1, 10) g;
select 'TEST times more than a year out are refused', pg_temp.fails(format('select public.create_event_poll(%L, ''x'', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2099-01-01T10:00:00Z"},{"starts_at":"2099-01-02T10:00:00Z"}]')) as pass;
select 'TEST a missing poll says so', pg_temp.fails(format('select public.delete_event_poll(%L)', gen_random_uuid())) as pass;
select 'TEST at most 10 open polls', pg_temp.fails(format('select public.create_event_poll(%L, ''one too many'', %L::jsonb)', pg_temp.id('fam'), '[{"starts_at":"2027-01-01T10:00:00Z"},{"starts_at":"2027-01-02T10:00:00Z"}]')) as pass;
reset role;
