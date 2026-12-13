-- Run after all migrations (and stubs.sql) on plain Postgres. Every printed row should have pass = true.
-- Checks migration 0015: server-made invite codes, and the grace period for a family's previous code.
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values
 ('a1111111-1111-1111-1111-111111111111','a@x.com'),('b2222222-2222-2222-2222-222222222222','b@x.com'),
 ('c3333333-3333-3333-3333-333333333333','c@x.com'),('d4444444-4444-4444-4444-444444444444','d@x.com');
create temp table codes(k text, v text);
grant all on codes to authenticated;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.sub', u, false); end $$;
set role authenticated;

select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
insert into codes select 'fam', public.create_family('Family A','Ann','🌻')::text;
select 'TEST new family code is 8 readable characters' as test, invite_code ~ '^[A-HJ-NP-Z2-9]{8}$' as pass from families;

-- create_invite: made on the server, admin only, joinable once
insert into codes select 'inv', (public.create_invite((select v::uuid from codes where k = 'fam'), 'sms', 'member', '+15551234567')).code;
select 'TEST invite code is 6 readable characters' as test, v ~ '^[A-HJ-NP-Z2-9]{6}$' as pass from codes where k = 'inv';
select 'TEST invite is saved as pending with a 7 day life' as test,
  status = 'pending' and sent_to = '+15551234567' and expires_at > now() + interval '6 days' and expires_at < now() + interval '8 days' as pass
  from invites where code = (select v from codes where k = 'inv');
select 'TEST two invites get different codes' as test,
  (public.create_invite((select v::uuid from codes where k = 'fam'), 'link')).code <> (select v from codes where k = 'inv') as pass;
do $$ begin begin perform public.create_invite((select v::uuid from codes where k = 'fam'), 'bogus'); insert into codes values ('bad', 'allowed'); exception when others then insert into codes values ('bad', 'blocked'); end; end $$;
select 'TEST unknown invite type rejected' as test, v = 'blocked' as pass from codes where k = 'bad';

select pg_temp.as_user('b2222222-2222-2222-2222-222222222222');
do $$ begin begin perform public.create_invite((select v::uuid from codes where k = 'fam'), 'link'); insert into codes values ('nonadmin', 'allowed'); exception when others then insert into codes values ('nonadmin', 'blocked'); end; end $$;
select 'TEST a stranger cannot create invites for the family' as test, v = 'blocked' as pass from codes where k = 'nonadmin';
select 'TEST invite code works to join' as test, public.join_family((select v from codes where k = 'inv'), 'Bea') is not null as pass;
select pg_temp.as_user('c3333333-3333-3333-3333-333333333333');
select 'TEST invite code is single use' as test, public.join_family((select v from codes where k = 'inv'), 'Cy') is null as pass;

-- Grace period for the previous family code (what migration 0015 sets for old 6-character codes)
reset role;
update families set legacy_invite_code = 'ABC234', legacy_invite_expires_at = now() + interval '14 days';
set role authenticated;
select pg_temp.as_user('c3333333-3333-3333-3333-333333333333');
select 'TEST previous family code still joins during the grace period' as test, public.join_family('abc-234', 'Cy') is not null as pass;
reset role;
update families set legacy_invite_expires_at = now() - interval '1 day';
set role authenticated;
select pg_temp.as_user('d4444444-4444-4444-4444-444444444444');
select 'TEST previous family code is refused after the grace period' as test, public.join_family('ABC234', 'Di') is null as pass;
reset role;
update families set legacy_invite_expires_at = now() + interval '14 days';
set role authenticated;
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select 'TEST a new family code is 8 readable characters' as test,
  public.new_family_code((select v::uuid from codes where k = 'fam')) ~ '^[A-HJ-NP-Z2-9]{8}$' as pass;
select 'TEST ...and ends the grace period at once' as test, legacy_invite_code is null and legacy_invite_expires_at is null as pass from families;
select pg_temp.as_user('d4444444-4444-4444-4444-444444444444');
select 'TEST old code no longer joins' as test, public.join_family('ABC234', 'Di') is null as pass;
