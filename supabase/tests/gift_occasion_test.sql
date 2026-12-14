-- Optional occasion on gift groups (migration 0019): stored, length-limited, and protected by the
-- existing gift_groups policies (family reads; only the creator or an admin edits).
-- Every TEST line should end in 't'.
\set ON_ERROR_STOP 1
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','maria@x.com'),('22222222-2222-2222-2222-222222222222','dan@x.com'),
 ('33333333-3333-3333-3333-333333333333','leo@x.com'),
 ('99999999-9999-9999-9999-999999999999','stranger@x.com');
create temp table t(k text, v text); grant all on t to authenticated;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.sub', u, false); end $$;
create or replace function pg_temp.changed(stmt text) returns int language plpgsql as $$ declare n int; begin execute stmt; get diagnostics n = row_count; return n; end $$;
grant execute on function pg_temp.changed(text), pg_temp.as_user(text) to authenticated;

select 'TEST column exists and is optional', count(*) = 1 and bool_and(is_nullable = 'YES') as pass
  from information_schema.columns where table_schema = 'public' and table_name = 'gift_groups' and column_name = 'occasion_label';

set role authenticated;
-- Maria (admin) creates the family; Dan joins as a regular member
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'fam', public.create_family('The Riveras','Maria','🌻')::text;
insert into t select 'code', invite_code from families;
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select public.join_family((select v from t where k='code'),'Dan');
insert into t select 'dan', id::text from members where name = 'Dan';

-- Dan creates a birthday gift exchange with an occasion, and one without
insert into gift_groups (family_id,name,occasion,occasion_label,exchange_participant_ids,created_by)
  select (select v::uuid from t where k='fam'),'Birthday Gift Exchange','exchange','Birthday',array(select id from members),(select v::uuid from t where k='dan');
insert into gift_groups (family_id,name,occasion,exchange_participant_ids,created_by)
  select (select v::uuid from t where k='fam'),'Gift Exchange','exchange',array(select id from members),(select v::uuid from t where k='dan');
select 'TEST occasion saved on create', occasion_label = 'Birthday' as pass from gift_groups where name = 'Birthday Gift Exchange';
select 'TEST no occasion stays empty', occasion_label is null as pass from gift_groups where name = 'Gift Exchange';

-- Dan (creator) changes it to a custom occasion, then clears it
select 'TEST creator can change occasion', pg_temp.changed($$update gift_groups set occasion_label = 'Office party' where name = 'Gift Exchange'$$) = 1 as pass;
select 'TEST custom occasion saved', occasion_label = 'Office party' as pass from gift_groups where name = 'Gift Exchange';
select 'TEST creator can clear occasion', pg_temp.changed($$update gift_groups set occasion_label = null where name = 'Gift Exchange'$$) = 1 as pass;

-- every suggested occasion can be saved, including New Year’s (with its apostrophe) and Secret Santa
select 'TEST creator can set New Year’s occasion', pg_temp.changed($$update gift_groups set occasion_label = 'New Year’s' where name = 'Gift Exchange'$$) = 1 as pass;
select 'TEST New Year’s occasion saved', occasion_label = 'New Year’s' as pass from gift_groups where name = 'Gift Exchange';
select 'TEST creator can set Secret Santa occasion', pg_temp.changed($$update gift_groups set occasion_label = 'Secret Santa' where name = 'Gift Exchange'$$) = 1 as pass;
select 'TEST Secret Santa occasion saved', occasion_label = 'Secret Santa' as pass from gift_groups where name = 'Gift Exchange';
select 'TEST creator can set Holiday occasion', pg_temp.changed($$update gift_groups set occasion_label = 'Holiday' where name = 'Gift Exchange'$$) = 1 as pass;
select 'TEST Holiday occasion saved', occasion_label = 'Holiday' as pass from gift_groups where name = 'Gift Exchange';
update gift_groups set occasion_label = null where name = 'Gift Exchange';

-- length limit
do $$ begin
  begin
    update gift_groups set occasion_label = repeat('x', 41) where name = 'Gift Exchange';
    insert into t values ('long', 'allowed');
  exception when check_violation then insert into t values ('long', 'blocked'); end;
end $$;
select 'TEST occasion longer than 40 characters rejected', v = 'blocked' as pass from t where k = 'long';
update gift_groups set occasion_label = repeat('x', 40) where name = 'Gift Exchange';
select 'TEST 40 characters allowed', char_length(occasion_label) = 40 as pass from gift_groups where name = 'Gift Exchange';

-- Maria is an admin but didn't create Dan's group: admins can edit gift groups
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST admin can change occasion', pg_temp.changed($$update gift_groups set occasion_label = 'Baby shower' where name = 'Birthday Gift Exchange'$$) = 1 as pass;

-- Leo is in the family but is neither the creator nor an admin
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select public.join_family((select v from t where k='code'),'Leo');
select 'TEST family member sees the occasion', occasion_label = 'Baby shower' as pass from gift_groups where name = 'Birthday Gift Exchange';
select 'TEST member who is not creator or admin cannot change occasion', pg_temp.changed($$update gift_groups set occasion_label = 'Leo choice' where name = 'Birthday Gift Exchange'$$) = 0 as pass;

-- a stranger outside the family sees nothing and changes nothing
select pg_temp.as_user('99999999-9999-9999-9999-999999999999');
select 'TEST outsider cannot read occasions', count(*) = 0 as pass from gift_groups;
select 'TEST outsider cannot change occasion', pg_temp.changed($$update gift_groups set occasion_label = 'Hacked'$$) = 0 as pass;
reset role;
select 'TEST occasions unchanged by outsider', count(*) = 0 as pass from gift_groups where occasion_label = 'Hacked';
