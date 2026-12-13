-- Codes made by the server, not the phone.
--   1) Invite codes: public.create_invite() makes the code in the database (private.readable_code(), from
--      gen_random_bytes), so the phone no longer picks it with Math.random.
--   2) Legacy family codes: families made before migration 0012 have 6-character codes (some are the original
--      hex ones). They're replaced with 8-character codes from private.family_code(). The old code keeps
--      working for 14 days, so links and messages people already have still get them in; after that it's gone.

-- ---------- 1) create_invite ----------
-- Admins only, and no more than 20 an hour (the same limit send-invite uses for emailed invites).
-- Returns the saved invite, with its code.
create or replace function public.create_invite(fam uuid, invite_channel text, invite_role text default 'member', invite_sent_to text default null)
returns public.invites language plpgsql security definer set search_path = public as $$
declare me uuid := private.my_member_id(fam); c text; inv invites;
begin
  if me is null or not private.is_admin(fam) then raise exception 'Only a family admin can invite people'; end if;
  if invite_channel not in ('link', 'code', 'email', 'sms') then raise exception 'Unknown invite type'; end if;
  if invite_role not in ('admin', 'member', 'kid') then raise exception 'Unknown role'; end if;
  if (select count(*) from invites where created_by = me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That’s a lot of invites in one hour. Try again a bit later.';
  end if;
  loop
    c := private.readable_code();
    exit when not exists (select 1 from invites where code = c);
  end loop;
  insert into invites (family_id, code, channel, sent_to, role, status, created_by, expires_at)
    values (fam, c, invite_channel, nullif(btrim(coalesce(invite_sent_to, '')), ''), invite_role, 'pending', me, now() + interval '7 days')
    returning * into inv;
  return inv;
end $$;
revoke execute on function public.create_invite(uuid, text, text, text) from public, anon;
grant execute on function public.create_invite(uuid, text, text, text) to authenticated;

-- ---------- 2) Legacy family codes ----------
alter table public.families add column legacy_invite_code text, add column legacy_invite_expires_at timestamptz;

do $$
declare f record; c text;
begin
  for f in select id, invite_code from families where char_length(invite_code) < 8 loop
    loop
      c := private.family_code();
      exit when not exists (select 1 from families where invite_code = c or legacy_invite_code = c);
    end loop;
    update families set legacy_invite_code = f.invite_code, legacy_invite_expires_at = now() + interval '14 days', invite_code = c
      where id = f.id;
  end loop;
end $$;

-- join_family as in 0012, plus: a family's previous code still works until legacy_invite_expires_at.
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
  else
    select id into fam from families
      where invite_code = clean_code
         or (legacy_invite_code = clean_code and legacy_invite_expires_at > now())
      limit 1;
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

-- A new family code from an admin ends the old one at once, including any grace period.
create or replace function public.new_family_code(fam uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not private.is_admin(fam) then raise exception 'Only a family admin can make a new code'; end if;
  loop
    c := private.family_code();
    exit when not exists (select 1 from families where invite_code = c or legacy_invite_code = c);
  end loop;
  update families set invite_code = c, legacy_invite_code = null, legacy_invite_expires_at = null where id = fam;
  return c;
end $$;
revoke execute on function public.new_family_code(uuid) from public, anon;
grant execute on function public.new_family_code(uuid) to authenticated;
