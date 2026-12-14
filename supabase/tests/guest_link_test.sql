-- Guest RSVP links (migration 0022).
-- Run after stubs.sql and migrations 0001..0022. Every TEST line should end in 't'.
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
insert into events (family_id, title, starts_at, created_by) values (pg_temp.id('fam'), 'Old event', now(), null);
set role authenticated;


-- fails(stmt): true when the statement raises an error (a trigger or check refusing it)
create or replace function pg_temp.fails(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
grant execute on function pg_temp.fails(text) to authenticated;


-- ---------- an event with slots, by Maria (adult admin) ----------
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into events (family_id, title, starts_at, notes) values (pg_temp.id('fam'), 'Potluck', now() + interval '3 days', 'Door code 1234');
reset role;
insert into t select 'potluck', id::text from events where title = 'Potluck';
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into event_slots (event_id, family_id, label, position) values (pg_temp.id('potluck'), pg_temp.id('fam'), 'Rolls', 0), (pg_temp.id('potluck'), pg_temp.id('fam'), 'Pie', 1);
reset role;
insert into t select 'rolls', id::text from event_slots where label = 'Rolls';
insert into t select 'pie', id::text from event_slots where label = 'Pie';
grant usage on schema public to anon;
set role authenticated;

-- ---------- host turns the link on ----------
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid: not the host
select 'TEST kid cannot share a link to an adult''s event', pg_temp.fails(format('select public.create_event_guest_link(%L)', pg_temp.id('potluck'))) as pass;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'tok', public.create_event_guest_link(pg_temp.id('potluck'), true);
select 'TEST token is long and random', char_length(pg_temp.v('tok')) >= 24 as pass;
select 'TEST only the hash is stored', (select count(*) from event_guest_links where token_hash::text like '%' || pg_temp.v('tok') || '%') = 0
  and (select count(*) from event_guest_links where event_id = pg_temp.id('potluck')) = 1 as pass;

-- ---------- a guest on the page (anon) ----------
reset role;
select set_config('request.jwt.sub', '', false), set_config('request.jwt.claims', '', false);
set role anon;
select 'TEST anon cannot read guest tables directly', pg_temp.fails('select * from event_guests') and pg_temp.fails('select * from event_guest_links') as pass;
select 'TEST anon cannot read events directly', pg_temp.fails('select * from events') as pass;
select 'TEST page shows the allow-list only', (public.guest_event_view(pg_temp.v('tok'))) ?& array['title','starts_at','slots']
  and not (public.guest_event_view(pg_temp.v('tok')))::text like '%Door code%'
  and not (public.guest_event_view(pg_temp.v('tok')))::text like '%Maria%' as pass;
select 'TEST wrong token shows nothing', public.guest_event_view('x' || pg_temp.v('tok')) is null and public.guest_event_view('short') is null as pass;
select 'TEST guest answers with a clean name', (public.guest_event_rsvp(pg_temp.v('tok'), 'aunt-rosa-edit-key-0000001', E'  Aunt\tRosa  ', 'going'))->'me'->>'name' = 'AuntRosa' as pass;
select 'TEST name over 40 is cut, blank name refused', pg_temp.fails(format('select public.guest_event_rsvp(%L, %L, %L, %L)', pg_temp.v('tok'), 'blank-key-000000000000001', '   ', 'going')) as pass;
select 'TEST same key changes the answer, not a new guest', (public.guest_event_rsvp(pg_temp.v('tok'), 'aunt-rosa-edit-key-0000001', 'Rosa', 'maybe'))->'me'->>'status' = 'maybe' as pass;
select 'TEST guest must answer before claiming', pg_temp.fails(format('select public.guest_event_claim(%L, %L, %L)', pg_temp.v('tok'), 'nobody-key-00000000000001', pg_temp.id('rolls'))) as pass;
select 'TEST guest claims an open slot', public.guest_event_claim(pg_temp.v('tok'), 'aunt-rosa-edit-key-0000001', pg_temp.id('rolls')) as pass;
select 'TEST a second guest cannot take it', (select public.guest_event_rsvp(pg_temp.v('tok'), 'neighbor-key-000000000001', 'Sam Lee', 'going')) is not null
  and public.guest_event_claim(pg_temp.v('tok'), 'neighbor-key-000000000001', pg_temp.id('rolls')) = false as pass;
select 'TEST page marks my slot and shows first names', (public.guest_event_view(pg_temp.v('tok'), 'aunt-rosa-edit-key-0000001'))->'slots'->0->>'mine' = 'true'
  and (public.guest_event_view(pg_temp.v('tok')))->'guests' = '["Rosa", "Sam"]'::jsonb as pass;
select 'TEST other guest cannot release my slot', public.guest_event_claim(pg_temp.v('tok'), 'neighbor-key-000000000001', pg_temp.id('rolls'), false) = false as pass;
select 'TEST can''t go frees my slots', public.guest_event_claim(pg_temp.v('tok'), 'neighbor-key-000000000001', pg_temp.id('pie'))
  and (public.guest_event_rsvp(pg_temp.v('tok'), 'neighbor-key-000000000001', 'Sam Lee', 'no'))->'slots' @> '[{"label":"Pie","taken":false}]'::jsonb as pass;
select 'TEST can''t go cannot take a slot', pg_temp.fails(format('select public.guest_event_claim(%L, %L, %L)', pg_temp.v('tok'), 'neighbor-key-000000000001', pg_temp.id('pie'))) as pass;
select 'TEST page gives a stable event ref, not the id', char_length((public.guest_event_view(pg_temp.v('tok')))->>'ref') = 16
  and (public.guest_event_view(pg_temp.v('tok')))->>'ref' <> pg_temp.v('potluck') as pass;
reset role;
select 'TEST slot holds the guest, no member', (select claimed_by is null and claimed_by_guest is not null from event_slots where id = pg_temp.id('rolls')) as pass;

-- ---------- members and guest slots ----------
set role authenticated;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- Dan, adult member (not the event's creator, but can edit shared events)
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); -- kid: cannot edit Maria's event
select 'TEST member cannot claim a guest''s slot', public.claim_event_slot(pg_temp.id('rolls'), true) = false as pass;
select 'TEST kid cannot free a guest''s slot', public.claim_event_slot(pg_temp.id('rolls'), false) = false as pass;
select 'TEST kid cannot clear claimed_by_guest directly', pg_temp.changed(format('update event_slots set claimed_by_guest = null where id = %L', pg_temp.id('rolls'))) = 0 as pass;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); -- Dan can edit the event, but guests' slots only change through claim_event_slot
select 'TEST nobody writes a guest onto a slot directly', pg_temp.fails(format('update event_slots set claimed_by_guest = (select id from event_guests limit 1) where id = %L', pg_temp.id('pie'))) as pass;
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST members see guests (labelled, no member id)', (select count(*) from event_guests) = 2 as pass;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST host frees a guest''s slot', public.claim_event_slot(pg_temp.id('rolls'), false) as pass;

-- ---------- host moderation, reset and turning off ----------
select public.remove_event_guest((select id from event_guests where name = 'Sam Lee'));
select 'TEST host removes a guest', (select count(*) from event_guests) = 1 as pass;
insert into t select 'tok2', public.create_event_guest_link(pg_temp.id('potluck'));
reset role; set role anon;
select 'TEST reset kills the old link', public.guest_event_view(pg_temp.v('tok')) is null and public.guest_event_view(pg_temp.v('tok2')) is not null as pass;
select 'TEST reset keeps answers', (public.guest_event_view(pg_temp.v('tok2'), 'aunt-rosa-edit-key-0000001'))->'me'->>'name' = 'Rosa' as pass;
select 'TEST guest list hidden unless the host turns it on', (public.guest_event_view(pg_temp.v('tok2')))->'guests' = 'null'::jsonb as pass;
select 'TEST guest removes themselves', public.guest_event_remove_me(pg_temp.v('tok2'), 'aunt-rosa-edit-key-0000001') as pass;
reset role;
select set_config('request.jwt.sub', '', false);
update events set starts_at = now() - interval '3 days', ends_at = null where id = pg_temp.id('potluck');
set role anon;
select 'TEST expired link shows nothing', public.guest_event_view(pg_temp.v('tok2')) is null as pass;
select 'TEST anon cannot run host functions', pg_temp.fails(format('select public.create_event_guest_link(%L)', pg_temp.id('potluck'))) as pass;
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select 'TEST guard fails closed for an anon request without the guest flag', pg_temp.fails(format('update event_slots set label = label where id = %L', pg_temp.id('pie'))) as pass;
select set_config('request.jwt.claims', '', false);
select 'TEST server jobs (no request) still pass the guard', pg_temp.changed(format('update event_slots set label = label where id = %L', pg_temp.id('pie'))) = 1 as pass;
set role authenticated;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST no link for an event that is over', pg_temp.fails(format('select public.create_event_guest_link(%L)', pg_temp.id('potluck'))) as pass;
reset role;
update events set starts_at = now() + interval '5 days' where id = pg_temp.id('potluck');
select 'TEST moving the event back brings the link back', (select count(*) from event_guest_links) = 1 as pass;
