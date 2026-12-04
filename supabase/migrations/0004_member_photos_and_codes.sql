-- 1) Anyone in the family can set or clear a member's photo (Grandma won't add her own),
--    without being allowed to edit the rest of that member's profile.
create or replace function public.set_member_photo(member_id uuid, photo text)
returns void language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  select family_id into fam from members where id = member_id;
  if fam is null or not private.is_member(fam) then raise exception 'Not in your family'; end if;
  if photo is not null and photo <> fam::text || '/' || member_id::text || '.jpg' then
    raise exception 'Unexpected photo location';
  end if;
  update members set photo_path = photo where id = member_id;
end $$;
revoke execute on function public.set_member_photo(uuid, text) from public, anon;
grant execute on function public.set_member_photo(uuid, text) to authenticated;

-- 2) Family and invite codes without look-alike characters (no 0/O, 1/I), easy to read to Grandma.
create or replace function private.readable_code() returns text
language sql volatile set search_path = public, extensions as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '')
  from (select gen_random_bytes(6) as b) r, generate_series(0, 5) as i
$$;
grant execute on function private.readable_code() to authenticated;
alter table public.families alter column invite_code set default private.readable_code();
alter table public.invites alter column code set default private.readable_code();
