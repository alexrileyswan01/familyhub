# Merrily security and launch pack

> **Internal.** This folder is outside `docs/` on purpose: `docs/` is the public GitHub Pages site. Do not move these files there.
> Audited **2026-12-13** at `main@ad19a88` against the live Supabase project `rknsuewufjcaqwmdjyzs` using **read-only** access (table, policy, function, advisor and edge-function listings, plus SELECTs on system catalogs). Nothing live was changed.

## The five documents

| # | Document | What it answers |
|---|---|---|
| 1 | [Security rules](01-security-rules.md) | What input is accepted and where it's validated; where passwords/keys live; sign-in limits; HTTPS; updates |
| 2 | [Login rules](02-login-rules.md) | Who signs in, the roles (admin/parent, member, kid, guest), session life, what each role can see and do |
| 3 | [Data rules](03-data-rules.md) | What personal data is kept, how it's protected, retention and deletion, COPPA / GDPR / CCPA |
| 4 | [Threat map](04-threat-map.md) | Every entry point, its risk, what was tested and what wasn't |
| 5 | [Launch checklist](05-launch-checklist.md) | Checkbox proof for each protection, and the sign-off |
| – | [recommended-fixes.sql](recommended-fixes.sql) | Exact SQL, function changes and dashboard settings for the gaps. **Not applied.** |

## Bottom line

The database design is **strong**: every table has row-level security, every policy checks family membership, gift surprises are hidden from the person they're for, kids and guests are limited by database rules (not just the app), secrets are kept out of the app and the git history, and the two live edge functions are identical to the code in the repo.

The real problems are at the **edges**: a project setting that lets anyone create a "confirmed" account for an email they don't own (**G-01**), and the missing privacy/children's-data paperwork that is required before a public launch (**G-02**). **Launch blockers: G-01, G-02, G-06 (kids and guests can see everyone's email and birthday), G-10 (branch protection and CI) and G-15 (incident response and breach notification).** Everything else is hardening. Updated 2026-12-13 after Claude's review of PR #28.

## Gaps found, ranked

| ID | Severity | Gap | Where I saw it | Fix |
|---|---|---|---|---|
| **G-01** | **High** | **"Confirm email" is off.** The public auth settings report `mailer_autoconfirm: true`. The sign-up API (with a password) therefore returns a logged-in, "confirmed" account for an email its owner never saw. This allows account pre-hijack, defeats the "confirmed email" check in `send-invite` and the email-based profile claim in `join_family`, and lets one person make many "confirmed" accounts. (Inferred from settings; I did not create an account to prove it.) | `GET /auth/v1/settings` | Dashboard: Confirm email = ON, **after testing on a staging project / Supabase branch first** (a wrong setting locks new users out). The app already handles the "confirm first" flow. Prefer **disabling password sign-up** if unused (the app only uses emailed codes) over leaked-password protection (Pro plan). |
| **G-02** | **High (launch blocker)** | **No privacy policy, terms, parental-consent notice, age screen or data export. Store privacy labels (Apple privacy labels, Google Play Data Safety) and the store's account-deletion requirement also belong here.** In-app account deletion **is built** (Settings → Delete my account, `delete-account` function); what is missing is the public deletion web page/URL the stores ask for and the privacy labels. Kid profiles hold name, full birth date, interests and photo; kids can be invited by email; a child can join as a guest. COPPA/GDPR/Play Store all require this before public release. | searched app and `docs/`; [03](03-data-rules.md) | Write the policy (with counsel: how to get *verifiable* parental consent under COPPA is a legal question, a tick-box may not be enough); add a parent-consent step when creating a kid profile/invite; month-day birthdays for kids; export; fill in the store privacy labels; publish the account-deletion page. See G-14. |
| **G-03** | Medium | **Family code is a permanent bearer secret** (40 bits, never expires) that every member, kids and guests included, can read and re-share, and a guest then sees everyone's email and birthday. Also: **guest sign-in is switched off live** (`anonymous_users: false`), so "I have a family code" currently fails. | `families` policy; `0015`, `0012`; auth settings | Decide (a)/(b)/(c) in [recommended-fixes.sql](recommended-fixes.sql); keep guests off until decided. **Until then, hide the "I have a family code" option in the app** (it currently fails). Documentation only here: no UI change in this PR. |
| **G-04** | Medium | **`send-invite` is open to the internet (`verify_jwt=false`, by design) and its limits are per person/family/address only**, with no global cap. With G-01 an attacker can mass-create accounts and send mail from Merrily's sender. | live function list + source | Global daily cap + **an alert at 80% of the cap** + reject non-JWT tokens early (snippet in the SQL file). Turn on the G-01 fix first; that removes most of the abuse path. |
| **G-05** | Medium *before enabling* (Low today) | **`zapier-relay` forwards a client-supplied assignee email/name** (any member, even a kid, can aim it at any address) and doesn't sanitize the family name; **`ai-proxy` sends kids' names/interests to a third-party model.** Neither is deployed. | repo source; live function list shows only 2 deployed | Server-side assignee lookup; strip or consent for kids' data. **Gate: do not deploy `ai-proxy` or `zapier-relay` until G-05 is closed** (see launch checklist, section E). |
| **G-06** | **Low–Medium → launch blocker** (children's-data exposure; lands with G-02) | **The `invites` table is readable by every member** (codes, roles, invitees' email/phone); **members' emails and birthdays are visible to everyone in the family**, including kids and guests. | policies `read invites`, `read family members` | R2 in the SQL file; consider hiding email/birthday from guests. |
| **G-07** | Low | **No retention clean-up.** Match links never expire; match history, expired invites kept forever; rate-limit rows cleaned only by chance. | migrations 0005, 0006, 0013, 0016 | R5 (purge function + daily schedule). |
| **G-08** | Low | **Broad table grants:** `anon` and `authenticated` hold every privilege (incl. TRUNCATE) on all tables; only RLS/PostgREST stand in the way. | `information_schema.role_table_grants` | R1. |
| **G-09** | Low | **Database doesn't check:** text lengths; that referenced members/groups/ideas belong to the same family; `gift_groups.created_by`; link scheme in `gift_ideas.link`. Also: when the last admin leaves, the new admin can be a kid or guest. **Client half fixed in this PR** (links open only if http(s)). | migrations 0001, 0018 | R3, R4 + heir fix. |
| **G-10** | **Low → launch blocker** (cheap, and protects the migration files before any live SQL is applied) | **Process:** Dependabot disabled; `main` not protected; no CI for tests (the only workflow, added in #31, runs Claude reviews on mentions); `npm audit` 29 findings (6 high, 0 critical; build tooling and a client-side DoS in `query-string` via expo-router); legacy anon key still enabled. | GitHub settings API; `npm audit`; key list | Turn on Dependabot/branch protection/CI; disable legacy keys. |
| **G-11** | Low | **Public pages:** no CSP; Google Fonts loaded from Google (visitor IP; GDPR); join page shows whatever `?f=` says in its headline (phishing-style text on a trusted domain). | `docs/join.html`, `index.html` | `<meta>` CSP, self-host font, drop or sign `f`. |
| **G-12** | Low | **Sessions and device:** no idle time-out or app lock; sign-out is global; photo links last 7 days; the family copy cached on the phone isn't separately encrypted (cleared on sign-out; backups off); OTP expiry and rate limits not verified. | code; dashboard not readable | Dashboard settings; shorter signed-URL lifetime. |
| G-13 | Info | **The 4 advisor entries (not defects)**, explained below. | `get_advisors` | Accept / document. |

## Gaps added after Claude's review (2026-12-13)

| ID | Severity | Gap | What is true today | Fix |
|---|---|---|---|---|
| **G-14** | Medium | **Account and data deletion path, end to end.** | **In-app deletion exists**: Settings → Delete my account → `delete-account` removes data, photos and the login (verified in code; live function identical to repo). Missing: a **public web page** explaining how to delete an account (Google Play asks for a URL), a written way for a **parent to delete a child's data**, and a check that deletion also clears RSVPs/slots from migration 0020 (they should cascade with the member; confirm in a test). | Publish the page; add a deletion test; list it in the store forms. |
| **G-15** | **Medium, launch blocker** | **Incident response and breach notification.** | Only a 3-step "minimum incident plan" with blank contacts in the checklist. No named owner, no contact list, no breach-notice procedure. | Write the plan (below), fill in contacts, and rehearse it once. |
| **G-16** | Medium | **Backups and recovery.** | Supabase daily backups depend on the plan; **point-in-time recovery is not confirmed**; no restore has been tested. Deletion and retention promises depend on backups ageing out. | Confirm plan/backup retention and PITR in the dashboard; do one restore into a staging project and record the date. Deleted data can remain in backups until they expire; say so in the privacy policy. |
| **G-17** | Low–Medium | **Secret rotation and who holds the service-role key.** | Service-role key is only used inside edge functions; the legacy anon/service JWT keys are still enabled. No rotation schedule; no list of who can open the Supabase dashboard. | Keep a list of who has access to Supabase, Resend, Expo, GitHub; rotate the service-role/secret keys on a schedule and after any leak; disable legacy keys once nothing uses them. |
| G-18 | Info | **Photo storage policy.** | Already verified: the `avatars` bucket is **private**, 5 MB limit, JPEG/PNG/WebP only, paths tied to family and member (migration 0017, live bucket row). Kid photos are in the same private bucket. Open item: signed photo links last 7 days (G-12). | Shorten signed-link lifetime. |
| G-19 | Low | **Push notifications and logging.** | No crash/analytics SDK today; notification text is built on the phone from reminder titles. No rule yet for what may appear in a lock-screen notification or a future log/crash service. | Rule: no kid names, birthdays, emails or photos in push payloads sent through a server or in logs; scrub logs before adding Sentry or similar. |
| G-20 | Low | **Rollout order and rollback for live changes.** | Not written before. | Added to [recommended-fixes.sql](recommended-fixes.sql) ("Rollout order and rollback"). |
| G-21 | Low (follow-up) | **Migration 0020 (bookable calendar, RSVPs and slots) is in `main` but not applied live.** | Read-only check on 2026-12-13: live tables are unchanged (no `event_rsvps`/`event_slots`), live migrations end at 0019. The file turns on RLS and scopes policies by family. Not audited in depth here. | Review 0020 against this pack before it is applied; include it in the next advisor check. |

### Incident response and breach notification (G-15), to fill in
- **Owner:** Alex Swan. **Backup contact:** ____________
- **Detect:** Supabase logs and advisors, Resend bounces/complaints, GitHub secret-scanning alerts, user reports.
- **Contain:** rotate the leaked key first; blank `RESEND_API_KEY` or set the invite cap to 0 to stop invite mail; disable a function by redeploying it closed.
- **Assess:** what data, whose, how many people, were children affected.
- **Notify:** GDPR: the regulator within **72 hours** of becoming aware, and the affected people without undue delay if the risk is high. US state breach laws: timelines differ by state (often "without unreasonable delay"); check the states of affected users. Tell affected families in plain language.
- **Record:** keep a written log of every incident, even ones that need no notice.

### The "4 security advisor warnings"
The live security advisor lists four notices (three WARN, one INFO), covering 32 findings:
1. **WARN – 5 functions callable by `anon` as `SECURITY DEFINER`.** *Intended:* these are the five match-link functions that let a person without an account open their gift-exchange link. Each requires a 144-bit secret token. Accept (G-07 covers link expiry).
2. **WARN – 20 functions callable by signed-in users as `SECURITY DEFINER`.** *Intended:* these are the app's server-side actions (create family, join, draw names...). I read every one: each checks `auth.uid()`, membership or admin before doing anything, pins `search_path`, and has `EXECUTE` revoked from `public`/`anon`. Accept.
3. **WARN – Leaked-password protection is off.** The app uses no passwords, but because of G-01 the API still accepts password sign-ups. Turning on "Confirm email" removes the main risk; enabling leaked-password checks needs the Pro plan.
4. **INFO – 6 tables have RLS but no policy** (`ai_requests`, `match_history`, `match_links`, `swap_questions`, `zapier_requests`, `private.join_attempts`). *Intended:* deny-all tables that only the server touches.
(The performance advisor, separate from security, lists 22 unindexed foreign keys, 1 initplan, 1 table without a primary key and 4 unused indexes; none affect security.)

## Fixed in this pull request
- **App:** a gift idea's link now opens only if it is a plain `http(s)://` web address (`safeWebUrl()`); typed-in links are held to the same rule, which also fixes a bug where an address starting with "http" (like `httpbin.org`) was rejected. 1 new test (33 total, all pass; typecheck clean).
- **Docs:** `docs/BACKEND.md` said the sign-in is kept in AsyncStorage; it has been in the phone's secure storage since the SecureStore change.
- **New:** this folder (five documents, the SQL/function/dashboard recommendations).

## Not done on purpose
- No live Supabase change, no deploy, no sign-up/attack against the live project, no merge.
- The SQL files in `supabase/tests/` were not re-run (no Postgres server on the build computer).
- Dashboard-only settings couldn't be read; they're marked ⬜ and listed for the owner.

## How to keep it current
Re-run section J of the launch checklist before each release, update the audit date at the top of each file, and add a G-xx entry for anything new.
