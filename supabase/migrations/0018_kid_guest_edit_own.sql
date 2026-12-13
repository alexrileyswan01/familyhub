-- Kids (Kid-friendly role) and guests (family-code accounts that haven't added an email) can only
-- edit or delete events and reminders they created themselves. Adults and admins keep full edit
-- access to shared items. Everyone in the family can still read everything they could before.
--
-- Numbering: 0017 (avatars bucket) is in open PR #18. Run 0017 first if it isn't applied yet;
-- this migration doesn't depend on it, but the numbers should stay in order.
--
-- Creators: events.created_by (nullable, set null if that member leaves) and reminders.created_by
-- (not null) already exist. The app sends the creator on insert, but the server now decides it:
-- a new row is always credited to the member inserting it, so nobody can claim someone else's
-- name to gain edit rights. The one exception is putting back a deleted row (Undo): an adult or
-- admin may restore a row under its original creator.

-- ---------- Who is limited ----------
-- True for a kid, or for a guest account (anonymous sign-in) that isn't an admin.
-- Guests are recognised by the "is_anonymous": true claim Supabase puts in their session token.
create or replace function private.is_limited_editor(fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.members m
    where m.family_id = fam and m.user_id = auth.uid() and m.role <> 'admin'
      and (m.role = 'kid'
           or coalesce((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'is_anonymous')::boolean, false))
  )
$$;
revoke execute on function private.is_limited_editor(uuid) from public, anon;
grant execute on function private.is_limited_editor(uuid) to authenticated;

-- ---------- The server decides who created a row ----------
create or replace function private.set_creator() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid;
begin
  if auth.uid() is null then return new; end if; -- server-side jobs (service role) are left alone
  me := private.my_member_id(new.family_id);
  if tg_op = 'INSERT' then
    -- Undo of a delete: keep the original creator, but only when an adult/admin puts it back.
    if new.created_by is not null and new.created_by is distinct from me
       and not private.is_limited_editor(new.family_id)
       and exists (select 1 from public.members where id = new.created_by and family_id = new.family_id) then
      return new;
    end if;
    new.created_by := me;
  else
    -- A creator who leaves the family clears created_by (on delete set null); let that through.
    if new.created_by is null and old.created_by is not null
       and not exists (select 1 from public.members where id = old.created_by) then
      return new;
    end if;
    new.created_by := old.created_by; -- never changes hands on edit
  end if;
  return new;
end $$;
revoke execute on function private.set_creator() from public, anon, authenticated;

drop trigger if exists events_set_creator on public.events;
create trigger events_set_creator before insert or update on public.events
  for each row execute function private.set_creator();
drop trigger if exists reminders_set_creator on public.reminders;
create trigger reminders_set_creator before insert or update on public.reminders
  for each row execute function private.set_creator();

-- ---------- Events: split the old "whole family writes" policy ----------
drop policy if exists "family events" on public.events;
drop policy if exists "read events" on public.events;
drop policy if exists "add events" on public.events;
drop policy if exists "edit events" on public.events;
drop policy if exists "delete events" on public.events;

create policy "read events" on public.events for select
  using (private.is_member(family_id));
create policy "add events" on public.events for insert
  with check (private.is_member(family_id));
create policy "edit events" on public.events for update
  using (private.is_member(family_id)
         and (not private.is_limited_editor(family_id) or created_by = private.my_member_id(family_id)))
  with check (private.is_member(family_id)
         and (not private.is_limited_editor(family_id) or created_by = private.my_member_id(family_id)));
create policy "delete events" on public.events for delete
  using (private.is_member(family_id)
         and (not private.is_limited_editor(family_id) or created_by = private.my_member_id(family_id)));

-- ---------- Reminders: same rule on top of the shared/personal rule ----------
drop policy if exists "edit reminders" on public.reminders;
drop policy if exists "delete reminders" on public.reminders;

create policy "edit reminders" on public.reminders for update
  using (private.is_member(family_id) and (shared or created_by = private.my_member_id(family_id))
         and (not private.is_limited_editor(family_id) or created_by = private.my_member_id(family_id)))
  with check (private.is_member(family_id) and (shared or created_by = private.my_member_id(family_id))
         and (not private.is_limited_editor(family_id) or created_by = private.my_member_id(family_id)));
create policy "delete reminders" on public.reminders for delete
  using (private.is_member(family_id) and (shared or created_by = private.my_member_id(family_id))
         and (not private.is_limited_editor(family_id) or created_by = private.my_member_id(family_id)));

-- Old events with no recorded creator (made before creators were saved, or whose creator left)
-- can't be shown to be a kid's or guest's own, so only adults and admins can change them.
