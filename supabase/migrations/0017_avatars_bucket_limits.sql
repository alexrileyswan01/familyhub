-- Profile photos: size/type limits on the bucket, and writes only to a real member's own photo path.
--
-- Until now the avatars bucket accepted any file, of any size, at any name inside the family's folder
-- (avatars/<family_id>/anything). The app only ever writes avatars/<family_id>/<member_id>.jpg, so:
--   1) the bucket itself now refuses files over 5 MB and anything that isn't JPEG, PNG or WebP, and
--   2) uploads and replacements must use exactly <family_id>/<member_id>.jpg, where <member_id> is a
--      member of that family. Deletes need the same shape but not an existing member, because the app
--      cleans up a removed member's photo after the member row is gone.
-- Reading is unchanged (any member of the family). As before, anyone in a family can set or clear a
-- family member's photo (Grandma won't add her own), through set_member_photo() and the storage calls.

update storage.buckets set file_size_limit = 5 * 1024 * 1024, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id = 'avatars';

-- <family_id>/<member_id>.jpg: returns the two ids, or null when the name doesn't have that exact shape.
create or replace function private.avatar_path_ids(object_name text, out fam uuid, out member uuid)
language plpgsql immutable set search_path = public as $$
declare m text[] := regexp_match(object_name, '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$', 'i');
begin
  if m is not null then fam := m[1]::uuid; member := m[2]::uuid; end if;
end $$;

create or replace function private.can_write_avatar(object_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select p.fam is not null and private.is_member(p.fam)
    and exists (select 1 from members where id = p.member and family_id = p.fam)
  from (select * from private.avatar_path_ids(object_name)) p
$$;

create or replace function private.can_delete_avatar(object_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select p.fam is not null and private.is_member(p.fam)
  from (select * from private.avatar_path_ids(object_name)) p
$$;
revoke all on function private.avatar_path_ids(text), private.can_write_avatar(text), private.can_delete_avatar(text) from public, anon;
grant execute on function private.avatar_path_ids(text), private.can_write_avatar(text), private.can_delete_avatar(text) to authenticated;

drop policy if exists "family uploads avatars" on storage.objects;
drop policy if exists "family replaces avatars" on storage.objects;
drop policy if exists "family removes avatars" on storage.objects;
create policy "family uploads avatars" on storage.objects for insert
  with check (bucket_id = 'avatars' and private.can_write_avatar(name));
create policy "family replaces avatars" on storage.objects for update
  using (bucket_id = 'avatars' and private.can_write_avatar(name))
  with check (bucket_id = 'avatars' and private.can_write_avatar(name));
create policy "family removes avatars" on storage.objects for delete
  using (bucket_id = 'avatars' and private.can_delete_avatar(name));
