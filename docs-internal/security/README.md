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

The real problems are at the **edges**: a project setting that lets anyone create a "confirmed" account for an email they don't own (**G-01**), and the missing privacy/children's-data paperwork that is required before a public launch (**G-02**). Both block launch. Everything else is hardening.

## Gaps found, ranked

| ID | Severity | Gap | Where I saw it | Fix |
|---|---|---|---|---|
| **G-01** | **High** | **"Confirm email" is off.** The public auth settings report `mailer_autoconfirm: true`. The sign-up API (with a password) therefore returns a logged-in, "confirmed" account for an email its owner never saw. This allows account pre-hijack, defeats the "confirmed email" check in `send-invite` and the email-based profile claim in `join_family`, and lets one person make many "confirmed" accounts. (Inferred from settings; I did not create an account to prove it.) | `GET /auth/v1/settings` | Dashboard: Confirm email = ON (the app already handles it). Also see leaked-password protection (Pro). |
| **G-02** | **High (launch blocker)** | **No privacy policy, terms, parental-consent notice, age screen or data export.** Kid profiles hold name, full birth date, interests and photo; kids can be invited by email; a child can join as a guest. COPPA/GDPR/Play Store all require this before public release. | searched app and `docs/`; [03](03-data-rules.md) | Write the policy; add a parent-consent tick when creating a kid profile/invite; month-day birthdays for kids; export. |
| **G-03** | Medium | **Family code is a permanent bearer secret** (40 bits, never expires) that every member, kids and guests included, can read and re-share, and a guest then sees everyone's email and birthday. Also: **guest sign-in is switched off live** (`anonymous_users: false`), so "I have a family code" currently fails. | `families` policy; `0015`, `0012`; auth settings | Decide (a)/(b)/(c) in [recommended-fixes.sql](recommended-fixes.sql); keep guests off until decided. |
| **G-04** | Medium | **`send-invite` is open to the internet (`verify_jwt=false`, by design) and its limits are per person/family/address only**, with no global cap. With G-01 an attacker can mass-create accounts and send mail from Merrily's sender. | live function list + source | Global daily cap + reject non-JWT tokens early (snippet in the SQL file). Turn on G-01 fix. |
| **G-05** | Medium *before enabling* (Low today) | **`zapier-relay` forwards a client-supplied assignee email/name** (any member, even a kid, can aim it at any address) and doesn't sanitize the family name; **`ai-proxy` sends kids' names/interests to a third-party model.** Neither is deployed. | repo source; live function list shows only 2 deployed | Server-side assignee lookup; strip or consent for kids' data. |
| **G-06** | Low–Medium | **The `invites` table is readable by every member** (codes, roles, invitees' email/phone); **members' emails and birthdays are visible to everyone in the family**, including kids and guests. | policies `read invites`, `read family members` | R2 in the SQL file; consider hiding email/birthday from guests. |
| **G-07** | Low | **No retention clean-up.** Match links never expire; match history, expired invites kept forever; rate-limit rows cleaned only by chance. | migrations 0005, 0006, 0013, 0016 | R5 (purge function + daily schedule). |
| **G-08** | Low | **Broad table grants:** `anon` and `authenticated` hold every privilege (incl. TRUNCATE) on all tables; only RLS/PostgREST stand in the way. | `information_schema.role_table_grants` | R1. |
| **G-09** | Low | **Database doesn't check:** text lengths; that referenced members/groups/ideas belong to the same family; `gift_groups.created_by`; link scheme in `gift_ideas.link`. Also: when the last admin leaves, the new admin can be a kid or guest. **Client half fixed in this PR** (links open only if http(s)). | migrations 0001, 0018 | R3, R4 + heir fix. |
| **G-10** | Low | **Process:** Dependabot disabled; `main` not protected; no CI; `npm audit` 29 findings (6 high, 0 critical; build tooling and a client-side DoS in `query-string` via expo-router); legacy anon key still enabled. | GitHub settings API; `npm audit`; key list | Turn on Dependabot/branch protection/CI; disable legacy keys. |
| **G-11** | Low | **Public pages:** no CSP; Google Fonts loaded from Google (visitor IP; GDPR); join page shows whatever `?f=` says in its headline (phishing-style text on a trusted domain). | `docs/join.html`, `index.html` | `<meta>` CSP, self-host font, drop or sign `f`. |
| **G-12** | Low | **Sessions and device:** no idle time-out or app lock; sign-out is global; photo links last 7 days; the family copy cached on the phone isn't separately encrypted (cleared on sign-out; backups off); OTP expiry and rate limits not verified. | code; dashboard not readable | Dashboard settings; shorter signed-URL lifetime. |
| G-13 | Info | **The 4 advisor entries (not defects)**, explained below. | `get_advisors` | Accept / document. |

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
