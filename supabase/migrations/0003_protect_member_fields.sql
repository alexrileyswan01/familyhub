-- People may edit their own profile (name, photo, birthday...), but only an admin can change
-- anyone's role, and nobody can move a member to another family or re-point which account it
-- belongs to by editing the row directly. join_family/create_family (run as the database owner)
-- still link accounts as before.
-- Runs as whoever is editing (not security definer), so current_user tells us whether this is a
-- person using the app or one of the trusted server functions.
create or replace function private.guard_member_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if; -- trusted server functions
  if new.family_id is distinct from old.family_id then raise exception 'Members can’t be moved between families'; end if;
  if new.user_id is distinct from old.user_id then raise exception 'Only joining with a code links an account'; end if;
  if new.role is distinct from old.role and not private.is_admin(old.family_id) then
    raise exception 'Only a family admin can change roles';
  end if;
  return new;
end $$;

create trigger guard_member_update before update on public.members
  for each row execute function private.guard_member_update();
