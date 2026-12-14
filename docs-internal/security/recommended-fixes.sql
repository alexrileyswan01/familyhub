-- =====================================================================================
-- Merrily: RECOMMENDED security fixes. NOTHING HERE HAS BEEN APPLIED.
-- Written 2026-12-13 from a read-only audit (see README.md in this folder).
--
-- * This file is deliberately NOT in supabase/migrations/, so no tool can run it by accident.
-- * Apply on a Supabase *branch* (or a staging project) first, run supabase/tests/*.sql, click through the app,
--   then turn each block you want into a new numbered migration (next free number) in its own PR.
-- * DO NOT move, copy or rename this file into supabase/migrations/: anything there can be applied automatically.
--   See supabase/README.md.
-- * Each block is independent. The G-xx labels match README.md.
-- * Dashboard-only fixes (they are settings, not SQL) are listed at the very end.
-- =====================================================================================


-- ---------- R1 (G-08, Low): least-privilege table grants ----------
-- Supabase gives anon and authenticated every privilege on new tables (including TRUNCATE, which row-level
-- security does not cover). The REST API never issues TRUNCATE, so this is defence in depth, not an open hole.
-- anon needs no table access at all: the 5 anonymous features are SECURITY DEFINER functions.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from authenticated;
-- Server-only tables (the app only reaches them through functions; checked: no .from() on them in src/):
revoke all on public.match_links, public.match_history, public.swap_questions from authenticated;
-- The app only ever READS gift_assignments (draws happen inside draw_exchange):
revoke insert, update, delete on public.gift_assignments from authenticated;
-- Roll back: grant select, insert, update, delete on all tables in schema public to authenticated;


-- ---------- R2 (G-06, Low-Medium): only admins read the invites table ----------
-- Today every member (kids and guests too) can read every invite: code, role, and the invitee's email or phone.
-- Side effect: non-admins stop seeing the "Recent invites" list in the invite sheet (they cannot send invites anyway).
drop policy if exists "read invites" on public.invites;
create policy "admins read invites" on public.invites for select using (private.is_admin(family_id));


-- ---------- R3 (G-09, Low): references must stay inside one family ----------
-- RLS checks the row's own family_id but not that the rows it points to belong to the same family.
create or replace function private.check_idea_refs() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from members where id = new.for_member_id and family_id = new.family_id) then
    raise exception 'That person isn’t in this family';
  end if;
  if new.group_id is not null
     and not exists (select 1 from gift_groups where id = new.group_id and family_id = new.family_id) then
    raise exception 'That gift group isn’t in this family';
  end if;
  return new;
end $$;
revoke execute on function private.check_idea_refs() from public, anon;
drop trigger if exists gift_ideas_check_refs on public.gift_ideas;
create trigger gift_ideas_check_refs before insert or update of for_member_id, group_id, family_id on public.gift_ideas
  for each row execute function private.check_idea_refs();

create or replace function private.check_claim_refs() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from gift_ideas where id = new.idea_id and family_id = new.family_id) then
    raise exception 'That gift idea isn’t in this family';
  end if;
  return new;
end $$;
revoke execute on function private.check_claim_refs() from public, anon;
drop trigger if exists gift_claims_check_refs on public.gift_claims;
create trigger gift_claims_check_refs before insert or update of idea_id, family_id on public.gift_claims
  for each row execute function private.check_claim_refs();

-- Make gift_groups.created_by trustworthy (events and reminders already have this trigger, migration 0018):
drop trigger if exists gift_groups_set_creator on public.gift_groups;
create trigger gift_groups_set_creator before insert or update on public.gift_groups
  for each row execute function private.set_creator();


-- ---------- R4 (G-09, Low): length and shape limits for free text ----------
-- NOT VALID = applies to new and changed rows now; run the VALIDATE lines after checking old rows pass.
alter table public.events
  add constraint events_title_len check (char_length(title) between 1 and 200) not valid,
  add constraint events_notes_len check (notes is null or char_length(notes) <= 2000) not valid;
alter table public.reminders
  add constraint reminders_title_len check (char_length(title) between 1 and 200) not valid;
alter table public.gift_groups
  add constraint gift_groups_name_len check (char_length(name) between 1 and 80) not valid;
alter table public.gift_ideas
  add constraint gift_ideas_title_len check (char_length(title) between 1 and 200) not valid,
  add constraint gift_ideas_notes_len check (notes is null or char_length(notes) <= 1000) not valid,
  -- only plain web links can be stored (the app also re-checks before opening one)
  add constraint gift_ideas_link_web check (link is null or (char_length(link) <= 2000 and link ~* '^https?://[^[:space:]]+$')) not valid;
alter table public.members
  add constraint members_email_len check (email is null or char_length(email) <= 254) not valid,
  add constraint members_relationship_len check (relationship is null or char_length(relationship) <= 60) not valid,
  add constraint members_interests_size check (cardinality(interests) <= 20) not valid;
alter table public.invites
  add constraint invites_sent_to_len check (sent_to is null or char_length(sent_to) <= 254) not valid;
-- After confirming nothing existing violates them:
--   alter table public.events validate constraint events_title_len;  (and so on for each name above)


-- ---------- R5 (G-07, Low): retention clean-up ----------
create or replace function private.purge_old_rows() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from invites where (expires_at < now() - interval '30 days') or (status = 'accepted' and created_at < now() - interval '30 days');
  -- match links stop working 60 days after the exchange date
  delete from match_links l using gift_groups g
    where g.id = l.group_id and g.date is not null and g.date < current_date - 60;
  delete from match_history where drawn_at < now() - interval '450 days';
  delete from private.join_attempts where at < now() - interval '1 day';
  delete from ai_requests where at < now() - interval '2 days';
  delete from zapier_requests where at < now() - interval '2 days';
end $$;
revoke execute on function private.purge_old_rows() from public, anon, authenticated;
-- Schedule it daily (turn on the pg_cron extension first: Dashboard -> Integrations -> Cron):
--   select cron.schedule('merrily-purge', '17 3 * * *', 'select private.purge_old_rows()');


-- ---------- Decisions needed from Alex (no SQL until chosen) ----------
-- G-03  Family code: choose one or more: (a) let only admins read families.invite_code, and show it to others
--       through an "ask an admin" button; (b) give the code an expiry (for example 30 days) that an admin renews;
--       (c) require an admin's OK before a guest sees family data ("pending" members). Also: store only month-day for kids.
-- G-09  delete_account_data(): when the last admin leaves, the "heir" is the earliest signed-in member of ANY role,
--       so a kid or guest could be promoted. Change its "order by created_at" to prefer role = 'admin', then 'member',
--       and skip anonymous accounts. (Edit migration 0011's function in a new migration.)


-- =====================================================================================
-- FUNCTION CHANGES (TypeScript, edge functions; deploy only after review)
-- =====================================================================================
-- G-04  supabase/functions/send-invite/index.ts
--   1. Right after reading the Authorization header, reject anything that is not shaped like a JWT, before the Auth call:
--        if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return json({ error: 'Please sign in again, then send the invite.' }, 401);
--   2. In the "new invite" branch, next to the other limits, add a global daily cap:
--        const MAX_ALL_EMAIL_PER_DAY = 300;
--        const { count: sentToday } = await admin.from('invites').select('id', { count: 'exact', head: true })
--          .eq('channel', 'email').gte('created_at', dayAgo);
--        if ((sentToday ?? 0) >= MAX_ALL_EMAIL_PER_DAY) return json({ error: 'Invites are busy right now. Share the link instead.' }, 429);
--   3. Alert at 80% of the cap, so a legitimate burst does not silently stop invites. Once per day is enough:
--        if ((sentToday ?? 0) === Math.ceil(MAX_ALL_EMAIL_PER_DAY * 0.8))
--          console.warn('send-invite: 80% of the global daily invite cap reached', sentToday);
--      Then add a log alert on that message (Supabase -> Logs -> Edge Functions, or a log drain / alerting rule), or send a
--      short notice to the owner. Keep the owner's address out of the code.
--
-- G-05  supabase/functions/zapier-relay/index.ts (before deploying it)
--   Ignore evt.assigneeEmail / evt.assigneeName. After buildReminder(), when assignedMemberId is set:
--        const { data: who } = await admin.from('members').select('name, email')
--          .eq('id', assignedMemberId).eq('family_id', me.family_id).maybeSingle();
--        // then send who?.name and who?.email in the payload
--   Also pass familyName through plainName() (import it from ../send-invite/sanitize.ts) in buildInvite().
--
-- G-05  supabase/functions/ai-proxy/index.ts (before deploying it)
--   Drop members' birthday-like and interest fields for people whose role is 'kid', or ask for parental consent first.


-- =====================================================================================
-- DASHBOARD SETTINGS (not SQL)
-- =====================================================================================
-- G-01  Authentication -> Sign In / Providers -> Email -> "Confirm email" = ON.
--       TEST ON STAGING FIRST (a staging project or a Supabase branch): sign up a new address and check that the app's
--       code screen still works, because a wrong setting here locks new users out. Then check an existing user can still sign in.
--       Make sure the "Confirm signup" and "Magic Link" templates both show {{ .Token }} (the app asks for a code).
--       Preferred extra step: the app never uses passwords, so disable password sign-up / password sign-in if the dashboard
--       allows it, rather than relying on leaked-password checks.
-- G-01  Authentication -> Attack Protection: CAPTCHA (Turnstile) = ON; "Prevent use of leaked passwords" (Pro plan) only if
--       password sign-in stays enabled.
-- G-12  Authentication -> Sessions: confirm JWT expiry 3600 s; on Pro, set "Time-box user sessions" and an inactivity time-out.
-- G-12  Authentication -> Email: OTP expiry 600 s (10 minutes). Review Rate Limits. Use a custom SMTP sender.
-- G-10  Project Settings -> API Keys: after confirming nothing uses it, disable the legacy anon/service_role JWT keys.
-- G-03  Authentication -> Sign In / Providers -> "Allow anonymous sign-ins": leave OFF until G-03 is decided.
-- G-10  GitHub repo -> Settings: turn on Dependabot alerts + security updates; protect main (require a pull request,
--       require the checks that pass); optionally add a CI workflow that runs "npm run typecheck" and "npm run test:logic".
-- Everyone: 2-step verification on GitHub, Supabase, Expo, Resend, Cloudflare.


-- =====================================================================================
-- ROLLOUT ORDER AND ROLLBACK (G-01 and G-03 change what existing users experience)
-- =====================================================================================
-- Order:
--   1. G-10 first: branch protection + CI, so every later migration is reviewed and tested.
--   2. G-01: staging test -> "Confirm email" ON -> sign in with a test address -> watch for a day.
--      Existing signed-in people stay signed in; only NEW sign-ups see the confirmation step.
--   3. G-06 (with G-02): tighten who reads invites / member emails and birthdays. Test each role in the app.
--   4. G-04: global cap + 80% alert on send-invite (deploy only after review).
--   5. G-03: decide the guest path. Until then keep anonymous sign-in OFF and hide "I have a family code" in the app.
--      If codes get an expiry or become admin-only, tell admins first; old codes may stop working.
--   6. R1, R3, R4, R5 and the rest as follow-ups, one migration per PR.
--   7. G-05 stays closed: do not deploy ai-proxy or zapier-relay until G-05 is fixed.
-- Rollback:
--   - G-01: set "Confirm email" back to OFF (the previous state). Nobody loses data.
--   - Any migration: write the reverse statements next to it in the PR before applying (drop policy / recreate old policy,
--     drop constraint ...). Take a backup or note the time so point-in-time recovery can be used (see G-16).
--   - Edge function change: redeploy the previous version from git history.
