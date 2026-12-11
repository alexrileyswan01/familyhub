-- Family-code sign-in: family members can join with just the family code and their name.
-- The app signs them in as a Supabase "anonymous" (guest) account first, then calls join_family.
-- Guests get the same row-level security as everyone else: they see nothing until they join.
--
-- Because the family code is now enough to get in, this migration also:
--   1) makes new family codes 8 characters (32^8, about a trillion possibilities),
--   2) limits wrong guesses per account (Supabase separately limits new guest accounts per IP),
--   3) lets an admin make a new family code, and
--   4) lets an admin remove someone from the family.

-- ---------- 1) Longer family codes ----------
-- Same look-alike-free alphabet as private.readable_code() (no 0/O, 1/I). Invite codes stay at 6:
-- they're single-use and expire after 14 days.
create or replace function private.family_code() returns text
language sql volatile set search_path = public, extensions as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '')
  from (select gen_random_bytes(8) as b) r, generate_series(0, 7) as i
$$;
grant execute on function private.family_code() to authenticated;
alter table public.families alter column invite_code set default private.family_code();

-- ---------- 2) Wrong-code limit ----------
create table private.join_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index on private.join_attempts (user_id, at);
alter table private.join_attempts enable row level security; -- only the functions below touch it

-- Join with a family code or an invite code. If an admin already added a member with this
-- person's email (e.g. "Dan"), the account is linked to that member instead of making a duplicate.
-- Returns null (instead of an error) for an unknown code, so the wrong guess is still counted.
create or replace function public.join_family(code text, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fam uuid; inv invites; my_email text; existing uuid; join_role text := 'member';
  clean_code text := upper(regexp_replace(coalesce(join_family.code, ''), '[^A-Za-z0-9]', '', 'g'));
  clean_name text := btrim(coalesce(my_name, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from private.join_attempts a where a.user_id = auth.uid() and a.at > now() - interval '15 minutes') >= 8 then
    raise exception 'Too many tries with the wrong code. Wait 15 minutes, then try again.';
  end if;

  select * into inv from invites where invites.code = clean_code and status = 'pending' and expires_at > now();
  if found then fam := inv.family_id; join_role := inv.role;
  else select id into fam from families where invite_code = clean_code;
  end if;
  if fam is null then
    delete from private.join_attempts a where a.user_id = auth.uid() and a.at < now() - interval '1 day';
    insert into private.join_attempts (user_id) values (auth.uid());
    return null;
  end if;
  if exists (select 1 from members where family_id = fam and user_id = auth.uid()) then return fam; end if;

  select email into my_email from auth.users where id = auth.uid(); -- null for guest accounts
  if my_email is not null then
    select id into existing from members where family_id = fam and user_id is null and lower(email) = lower(my_email) limit 1;
  end if;
  if existing is not null then
    update members set user_id = auth.uid() where id = existing;
  else
    if char_length(clean_name) not between 1 and 60 then raise exception 'Add your name first'; end if;
    insert into members (family_id, user_id, name, role, email) values (fam, auth.uid(), clean_name, join_role, my_email);
  end if;
  if inv.id is not null then update invites set status = 'accepted' where id = inv.id; end if;
  return fam;
end $$;
revoke execute on function public.join_family(text, text) from public, anon;
grant execute on function public.join_family(text, text) to authenticated;

-- ---------- 3) New family code (admins) ----------
-- The old code stops working at once. Everyone already in the family stays in.
create or replace function public.new_family_code(fam uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not private.is_admin(fam) then raise exception 'Only a family admin can make a new code'; end if;
  loop
    c := private.family_code();
    exit when not exists (select 1 from families where invite_code = c);
  end loop;
  update families set invite_code = c where id = fam;
  return c;
end $$;
revoke execute on function public.new_family_code(uuid) from public, anon;
grant execute on function public.new_family_code(uuid) to authenticated;

-- ---------- 4) Remove someone from the family (admins) ----------
-- Same clean-up as deleting an account (0011): their gift ideas, claims and draws go with them,
-- and they're taken out of events and gift groups. Returns their photo path so the app can delete it.
-- Their sign-in itself isn't deleted; they just can't see this family any more.
create or replace function public.remove_member(member_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare m members;
begin
  select * into m from members where id = remove_member.member_id;
  if not found or not private.is_admin(m.family_id) then raise exception 'Only a family admin can remove people'; end if;
  if m.user_id = auth.uid() then raise exception 'To leave the family yourself, use Delete my account'; end if;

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
  return m.photo_path;
end $$;
revoke execute on function public.remove_member(uuid) from public, anon;
grant execute on function public.remove_member(uuid) to authenticated;
