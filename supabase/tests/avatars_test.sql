-- Run after the migrations (and stubs.sql) on plain Postgres. Every printed row should have pass = true.
-- Checks migration 0017: the bucket's limits and who may write/delete which avatar path.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant usage on all sequences in schema storage to authenticated;
insert into auth.users values ('a1111111-1111-1111-1111-111111111111','a@x.com'),('b2222222-2222-2222-2222-222222222222','b@x.com');
create temp table av(k text, v text);
grant all on av to authenticated;
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.sub', u, false); end $$;
-- true when the statement is refused (row-level security or a bad cast), false when it goes through
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
select 'TEST bucket has a size limit and image types only' as test,
  file_size_limit = 5 * 1024 * 1024 and allowed_mime_types = array['image/jpeg','image/png','image/webp'] as pass
  from storage.buckets where id = 'avatars';

set role authenticated;
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
insert into av select 'famA', public.create_family('Family A','Ann','🌻')::text;
insert into av select 'annA', id::text from members where user_id = auth.uid();
insert into members (family_id, name, role) select v::uuid, 'Grandma', 'member' from av where k = 'famA';
insert into av select 'gran', id::text from members where name = 'Grandma';
select pg_temp.as_user('b2222222-2222-2222-2222-222222222222');
insert into av select 'famB', public.create_family('Family B','Bob','🌲')::text;
insert into av select 'bobB', id::text from members where user_id = auth.uid();

select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select 'TEST can upload own photo' as test, not pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famA') || '/' || (select v from av where k='annA') || '.jpg')) as pass;
select 'TEST can upload a photo for a family member without an account (Grandma)' as test, not pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famA') || '/' || (select v from av where k='gran') || '.jpg')) as pass;
select 'TEST can replace a photo' as test, not pg_temp.refused(format('update storage.objects set name = name where name = %L', (select v from av where k='famA') || '/' || (select v from av where k='annA') || '.jpg')) as pass;
select 'TEST arbitrary file name refused' as test, pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famA') || '/anything.jpg')) as pass;
select 'TEST wrong extension refused' as test, pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famA') || '/' || (select v from av where k='annA') || '.html')) as pass;
select 'TEST nested path refused' as test, pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famA') || '/x/' || (select v from av where k='annA') || '.jpg')) as pass;
select 'TEST member id that is not in the family refused' as test, pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famA') || '/' || (select v from av where k='bobB') || '.jpg')) as pass;
select 'TEST other families folder refused' as test, pg_temp.refused(format('insert into storage.objects (bucket_id, name) values (''avatars'', %L)', (select v from av where k='famB') || '/' || (select v from av where k='bobB') || '.jpg')) as pass;
select 'TEST non-uuid folder refused' as test, pg_temp.refused('insert into storage.objects (bucket_id, name) values (''avatars'', ''not-a-uuid/not-a-uuid.jpg'')') as pass;

select pg_temp.as_user('b2222222-2222-2222-2222-222222222222');
with d as (delete from storage.objects where name like (select v from av where k='famA') || '/%' returning 1)
  select 'TEST other family cannot delete my familys photos (nothing deleted)' as test, count(*) = 0 as pass from d;
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
with d as (delete from storage.objects where name = (select v from av where k='famA') || '/' || (select v from av where k='gran') || '.jpg' returning 1)
  select 'TEST family can delete a photo' as test, count(*) = 1 as pass from d;
