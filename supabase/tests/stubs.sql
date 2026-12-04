-- Fake Supabase pieces so the migration + tests run on plain Postgres:
--   createdb fh && psql -d fh -f supabase/tests/stubs.sql -f supabase/migrations/0001_init.sql -f supabase/tests/rls_test.sql
-- Minimal Supabase look-alike: auth.users, auth.uid(), roles, storage, realtime publication.
create role authenticated nologin; create role anon nologin;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id serial primary key, bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
alter table storage.objects enable row level security;
create publication supabase_realtime;
grant usage on schema public, auth, storage to authenticated;
