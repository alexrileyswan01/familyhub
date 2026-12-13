-- Live updates for deletes, scoped to one family.
-- Supabase Realtime can't filter DELETE events, so the app used to listen to every delete on six tables
-- across ALL families, and each one made every phone refetch its whole family (9 queries). Same idea as
-- 0009_live_swap_updates.sql: when rows are deleted, touch the family's own row in public.families, which
-- the app listens to with a filter (id = my family). The touch reveals only "something changed".
--
-- Statement-level triggers: deleting 50 rows in one statement touches the family once, not 50 times.
-- When a whole family is deleted (delete-account) the update finds no row and does nothing.

alter table public.families add column last_delete_at timestamptz;

create or replace function private.touch_family_on_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update families set last_delete_at = now()
  where id in (select distinct family_id from old_rows where family_id is not null);
  return null;
end $$;
revoke all on function private.touch_family_on_delete() from public, anon, authenticated;

create trigger members_delete_pulse after delete on public.members
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
create trigger events_delete_pulse after delete on public.events
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
create trigger reminders_delete_pulse after delete on public.reminders
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
create trigger gift_groups_delete_pulse after delete on public.gift_groups
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
create trigger gift_ideas_delete_pulse after delete on public.gift_ideas
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();
create trigger gift_claims_delete_pulse after delete on public.gift_claims
  referencing old table as old_rows for each statement execute function private.touch_family_on_delete();

-- The app now listens to its own families row (RLS: members can read it, so only they get the events).
alter publication supabase_realtime add table public.families;
