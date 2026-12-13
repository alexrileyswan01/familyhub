-- Security checks: every line printed should end in 't' (pass).
\set ON_ERROR_STOP 1
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','maria@x.com'),('22222222-2222-2222-2222-222222222222','dan@x.com'),
 ('33333333-3333-3333-3333-333333333333','leo@x.com'),('44444444-4444-4444-4444-444444444444','rosa@x.com'),
 ('99999999-9999-9999-9999-999999999999','stranger@x.com');
create temp table t(k text, v text); grant all on t to authenticated;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.sub', u, false); end $$;
set role authenticated;

-- Maria creates the family
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t select 'fam', public.create_family('The Riveras','Maria','🌻')::text;
insert into t select 'code', invite_code from families;
insert into t select 'maria', id::text from members where name='Maria';
-- Maria pre-adds Leo by email (no account yet) and Ava the kid with no account
insert into members (family_id,name,email,role) select v::uuid,'Leo','LEO@x.com','member' from t where k='fam';
insert into members (family_id,name,role) select v::uuid,'Ava','kid' from t where k='fam';

-- Dan joins with the family code; Leo joins and should be linked to the member Maria made
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select public.join_family((select v from t where k='code'),'Dan');
insert into t select 'dan', id::text from members where name='Dan';
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select public.join_family(lower((select v from t where k='code')),'Leo J');
insert into t select 'leo', id::text from members where user_id = auth.uid();
select 'TEST linked-not-duplicated', count(*) = 1 as pass from members where name like 'Leo%';

-- Dan makes a birthday group for Maria, adds a surprise idea and claims it
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into gift_groups (family_id,name,occasion,recipient_ids,created_by)
  select (select v::uuid from t where k='fam'),'Maria bday','birthday',array[(select v::uuid from t where k='maria')],(select v::uuid from t where k='dan');
insert into gift_ideas (family_id,group_id,for_member_id,title,added_by)
  select (select v::uuid from t where k='fam'),(select id from gift_groups limit 1),(select v::uuid from t where k='maria'),'Surprise necklace',(select v::uuid from t where k='dan');
insert into gift_claims (idea_id,family_id,claimed_by,purchased)
  select id,family_id,(select v::uuid from t where k='dan'),true from gift_ideas where title='Surprise necklace';
-- Dan adds a personal reminder
insert into reminders (family_id,title,shared,created_by) select (select v::uuid from t where k='fam'),'Buy Maria flowers',false,(select v::uuid from t where k='dan');

-- Maria adds her own wishlist item; Dan claims it
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into gift_ideas (family_id,for_member_id,title,added_by)
  select (select v::uuid from t where k='fam'),(select v::uuid from t where k='maria'),'Cozy slippers',(select v::uuid from t where k='maria');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
insert into gift_claims (idea_id,family_id,claimed_by) select id,family_id,(select v::uuid from t where k='dan') from gift_ideas where title='Cozy slippers';

-- What Maria sees
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST maria cannot see surprise idea', count(*) = 0 as pass from gift_ideas where title='Surprise necklace';
select 'TEST maria sees own wishlist item', count(*) = 1 as pass from gift_ideas where title='Cozy slippers';
select 'TEST maria sees no claims at all', count(*) = 0 as pass from gift_claims;
select 'TEST maria cannot see dan personal reminder', count(*) = 0 as pass from reminders;
select 'TEST maria sees 4 members', count(*) = 4 as pass from members;

-- What Leo sees
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST leo sees surprise + claim', (select count(*) from gift_ideas)=2 and (select count(*) from gift_claims)=2 as pass;

-- Maria cannot claim a gift for herself
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
do $$ begin
  delete from gift_claims; -- no visible rows, so nothing deleted
  begin
    insert into gift_claims (idea_id,family_id,claimed_by) select id,family_id,private.my_member_id(family_id) from gift_ideas where title='Cozy slippers';
    insert into t values ('maria_self_claim','allowed');
  exception when others then insert into t values ('maria_self_claim','blocked'); end;
end $$;
select 'TEST maria cannot claim own gift', v='blocked' as pass from t where k='maria_self_claim';
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select 'TEST claims survived maria delete attempt', count(*) = 2 as pass from gift_claims;

-- Secret Santa: Maria, Dan, Leo, Ava with Maria+Dan excluded (couple)
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into gift_groups (family_id,name,occasion,exchange_participant_ids,exchange_exclusions,created_by)
  select (select v::uuid from t where k='fam'),'Holiday swap','exchange',
    array(select id from members order by name),
    jsonb_build_array(jsonb_build_array((select v from t where k='maria'),(select v from t where k='dan'))),
    (select v::uuid from t where k='maria');
select 'TEST draw returns 4', public.draw_exchange((select id from gift_groups where name='Holiday swap')) = 4 as pass;
select 'TEST maria sees only her own draw', count(*) = 1 as pass from gift_assignments;
select 'TEST maria not drawn dan', receiver_id <> (select v::uuid from t where k='dan') and receiver_id <> giver_id as pass from gift_assignments;
do $$ begin
  begin insert into gift_assignments (group_id,family_id,giver_id,receiver_id) select group_id,family_id,giver_id,giver_id from gift_assignments; insert into t values('forge','allowed');
  exception when others then insert into t values('forge','blocked'); end; end $$;
select 'TEST cannot forge assignments', v='blocked' as pass from t where k='forge';

-- Outsider
select pg_temp.as_user('99999999-9999-9999-9999-999999999999');
select 'TEST stranger sees nothing', (select count(*) from members)+(select count(*) from gift_ideas)+(select count(*) from families)+(select count(*) from events) = 0 as pass;
-- an unknown code returns null (and counts as a wrong guess) since migration 0012
do $$ begin begin if public.join_family('ZZZZZZ','Eve') is null then insert into t values('badcode','rejected'); else insert into t values('badcode','joined'); end if; exception when others then insert into t values('badcode','rejected'); end; end $$;
select 'TEST bad code rejected', v='rejected' as pass from t where k='badcode';
do $$ begin begin perform public.draw_exchange((select id from gift_groups limit 1)); insert into t values('strangerdraw','allowed'); exception when others then insert into t values('strangerdraw','blocked'); end; end $$;
select 'TEST stranger cannot draw', v='blocked' as pass from t where k='strangerdraw';

-- Roles: a member can't promote themselves; an admin can promote someone
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
do $$ begin begin update members set role='admin' where user_id = auth.uid(); insert into t values('selfpromote','allowed'); exception when others then insert into t values('selfpromote','blocked'); end; end $$;
select 'TEST member cannot make self admin', v='blocked' as pass from t where k='selfpromote';
update members set name = 'Daniel' where user_id = auth.uid();
select 'TEST member can rename self', count(*) = 1 as pass from members where name = 'Daniel';
update members set user_id = auth.uid() where name = 'Ava'; -- not his row: the database doesn't even show it to him
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select 'TEST member cannot take over another member', user_id is null as pass from members where name = 'Ava';
do $$ begin begin update members set user_id = '44444444-4444-4444-4444-444444444444' where name = 'Ava'; insert into t values('relink','allowed'); exception when others then insert into t values('relink','blocked'); end; end $$;
select 'TEST even admin cannot relink accounts by hand', v='blocked' as pass from t where k='relink';
update members set role='admin' where name = 'Daniel';
select 'TEST admin can promote', role = 'admin' as pass from members where name = 'Daniel';

-- Photos: any member can set anyone's photo (correct path only); strangers can't
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select public.set_member_photo((select id from members where name='Ava'), (select family_id::text from members where name='Ava') || '/' || (select id::text from members where name='Ava') || '.jpg');
select 'TEST member sets grandma photo', photo_path is not null as pass from members where name='Ava';
do $$ begin begin perform public.set_member_photo((select id from members where name='Ava'), 'elsewhere/evil.jpg'); insert into t values('badpath','allowed'); exception when others then insert into t values('badpath','blocked'); end; end $$;
select 'TEST odd photo path rejected', v='blocked' as pass from t where k='badpath';
select 'TEST readable family code', invite_code ~ '^[A-HJ-NP-Z2-9]{8}$' as pass from families;
