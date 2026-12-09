-- "Delete my account" (required by the App Store and Google Play for apps with sign-in).
--
-- The delete-account Edge Function checks who is asking, calls delete_account_data with the
-- server key, removes the returned photos from storage, then deletes the sign-in itself
-- (auth.users). The app can only call delete_account_preview, to show what will go.
--
-- What happens to each family the person belongs to:
--   * They are the last member with an account -> the whole family space is deleted.
--   * Others still have accounts -> only their own profile goes (with the reminders they made,
--     their gift claims, their Secret Santa draws and questions). If they were the only admin,
--     the longest-standing member with an account becomes admin, so no family is left without one.
-- Invites sent to their email address are removed everywhere.

create or replace function public.delete_account_data(target uuid)
returns text[] language plpgsql security definer set search_path = public as $$
declare
  m record;
  my_email text;
  photos text[] := '{}';
  heir uuid;
begin
  select lower(email) into my_email from auth.users where id = target;

  for m in select id, family_id, role, photo_path from members where user_id = target loop
    if not exists (
      select 1 from members o where o.family_id = m.family_id and o.user_id is not null and o.user_id <> target
    ) then
      -- Last person with an account: the family space goes with them (cascades to everything in it).
      photos := photos || coalesce(
        (select array_agg(photo_path) from members where family_id = m.family_id and photo_path is not null), '{}');
      delete from families where id = m.family_id;
    else
      if m.photo_path is not null then photos := photos || m.photo_path; end if;

      if m.role = 'admin' and not exists (
        select 1 from members o where o.family_id = m.family_id and o.role = 'admin' and o.user_id is not null and o.id <> m.id
      ) then
        select id into heir from members
          where family_id = m.family_id and user_id is not null and user_id <> target
          order by created_at limit 1;
        update members set role = 'admin' where id = heir;
      end if;

      -- Take them out of the family's shared lists before removing the profile.
      update events set assigned_member_ids = array_remove(assigned_member_ids, m.id)
        where family_id = m.family_id and m.id = any(assigned_member_ids);
      update gift_groups set
          member_ids = array_remove(member_ids, m.id),
          recipient_ids = array_remove(recipient_ids, m.id),
          exchange_participant_ids = array_remove(exchange_participant_ids, m.id),
          exchange_exclusions = case when exchange_exclusions is null then null else (
            select coalesce(jsonb_agg(p), '[]'::jsonb) from jsonb_array_elements(exchange_exclusions) p
            where not (p ? m.id::text)) end,
          updated_at = now()
        where family_id = m.family_id
          and (m.id = any(member_ids) or m.id = any(recipient_ids) or m.id = any(coalesce(exchange_participant_ids, '{}')));

      delete from members where id = m.id;
    end if;
  end loop;

  if my_email is not null then
    delete from invites where lower(sent_to) = my_email;
  end if;

  return photos;
end $$;

revoke execute on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;

-- What the confirm screen shows: per family, whether it will be deleted or carry on without you.
create or replace function public.delete_account_preview()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'family_name', f.name,
    'other_accounts', (select count(*) from members o
                       where o.family_id = m.family_id and o.user_id is not null and o.user_id <> auth.uid()),
    'family_deleted', not exists (select 1 from members o
                       where o.family_id = m.family_id and o.user_id is not null and o.user_id <> auth.uid())
  )), '[]'::jsonb)
  from members m join families f on f.id = m.family_id
  where m.user_id = auth.uid();
$$;

revoke execute on function public.delete_account_preview() from public, anon;
grant execute on function public.delete_account_preview() to authenticated;
