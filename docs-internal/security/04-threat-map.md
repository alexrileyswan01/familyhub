# 4. Threat map

> Internal. Audited 2026-12-13, `main@ad19a88` + live project (read-only). Risk = how likely × how bad, **after** the controls that exist today. Gap IDs refer to [README.md](README.md).
> **Read-only limit:** nothing was changed or attacked on the live project. "Tested" below means: existing automated tests, plus today's read-only inspection. No live penetration test with real accounts was run (a safe script for that is at the end).

## 4.1 The map

| # | Entry point | What an attacker could try | Controls in place | Risk | Tested how | Gaps |
|---|---|---|---|:-:|---|---|
| E1 | **The Android/iOS app** (APK via EAS, link shared by hand) | Pull secrets out of the bundle; tamper with the app and call the API directly; read the phone's storage; hijack the `familyhub://` link; abuse the web view | Only the publishable key ships; every rule is enforced on the server; tokens in Keystore; backup off; microphone/storage permissions blocked; links only open if they are web links (this PR) | Low | Repo + history secret scan; `test-logic.ts` (33 tests, run today); typecheck | G-09 (client half fixed), G-12 |
| E2 | **Supabase Auth** (email code, sign-up API, anonymous sign-in) | Create accounts with other people's emails; guess codes; mass-create accounts; take over an email address before its owner signs up | Turnstile CAPTCHA; code expiry; per-IP limits; join-code attempt limit; all social/phone/passkey/SAML providers off | **High** | Public `/auth/v1/settings` read today: `mailer_autoconfirm: true`, `anonymous_users: false`, `disable_signup: false` | **G-01, G-03** |
| E3 | **Database tables through the REST API** (publishable key + a person's token) | Read or change another family's rows; read gift surprises; escalate role; insert junk | RLS on all tables; 34 policies; triggers protect roles/family/user links; hidden-from-recipient rules; kids/guests limited | Low | Policies listed live and compared to migrations; `rls_test.sql` (24 checks) and 5 other SQL test files exist (not re-run here) | G-06, G-08, G-09 |
| E4 | **Database functions (RPC)** – 20 for signed-in users | Call a function on someone else's family; brute-force codes | Each checks `auth.uid()`/membership/admin first; `search_path` pinned; rate limit on `join_family` | Low | Source review of all 21 functions + live grants (`has_function_privilege`) | G-13 (advisor warnings are expected here) |
| E5 | **Anonymous RPCs** – 5 functions that take a match-link token (`reveal_match`, `mark_match_bought`, `ask_question_by_link`, `answer_question_by_link`, `my_secret_santa_by_link`) | Guess a token; hammer the endpoint; use a leaked link | Token = 18 random bytes (144 bits); under-20-char tokens refused; each function reveals one giver's view only | Low (guessing); Medium (a link forwarded or screenshotted shows that person's match) | Source review; live grants confirmed anon can run exactly these 5 | G-07 (links never expire) |
| E6 | **Edge function `send-invite`** (`verify_jwt = false`, v4) | Call it with no or a fake login; send mail to strangers from Merrily's address; flood it | Does its own `auth.getUser(token)`; refuses guests and unconfirmed emails; admins only; limits 20/h, 50/day per sender, 60/day per family, 3/day per recipient; names cleaned; POST only; generic errors | **Medium** | Live source diffed against the repo: identical. `sanitize_test.ts` exists | **G-04**, G-01 |
| E7 | **Edge function `delete-account`** (`verify_jwt = false`, v1) | Delete someone else's account; trigger by accident | Own session check; requires `confirm: "DELETE"`; only deletes the caller | Low | Live source diffed: identical; the app shows a preview of what will be deleted first | – |
| E8 | **Edge functions `ai-proxy` and `zapier-relay`** (in repo, **not deployed**) | Turn the AI into a free proxy; prompt-inject; spam addresses through Zapier; leak kids' data to third parties | Session check, rate limits, fixed system prompt, whitelisted actions, hook URLs server-side | Low today (not live); **Medium once switched on** | Source review only | **G-05** |
| E9 | **Storage `avatars`** | Read another family's photos; upload huge or non-image files; overwrite photos | Private bucket; 5 MB; image types; path must match a member of your family; 7-day signed links | Low | Live bucket row + policies; `avatars_test.sql` | G-12 (links last 7 days; any family member can replace any member's photo) |
| E10 | **Realtime** (live updates) | Listen to another family's changes | RLS applies to change streams; only 7 tables published; no assignments/links in the stream | Low | Publication list read live | – |
| E11 | **Public pages on GitHub Pages** (`docs/index.html` match page, `join.html`, landing) | Script injection through the link; phishing with a crafted link; token leaks; third-party tracking | All server text escaped; family name set as plain text; code reduced to A–Z 0–9; token removed from the address bar after load; `noindex`, `referrer: no-referrer`; HTTPS enforced | Low–Medium | Source review of both pages | **G-11** |
| E12 | **Email sent by Merrily** (invite emails; Supabase Auth emails) | Use Merrily's sender to deliver spam/phishing; spoof it | Cleaned names, escaped HTML, per-recipient caps, "ignore if unexpected" copy; Reply-To is the inviter | Medium | See E6 | G-04; ⬜ SPF/DKIM/DMARC on the sending domain |
| E13 | **Match links shared by text/chat** | Anyone who sees the link sees that match | 144-bit token, noindex page; the organizer can see all links by design | Low–Medium | Review | G-07 |
| E14 | **Gift-exchange organizer** | Spoil the draw (the organizer can open everyone's link) | By design; documented | Info | Review | Say it in the app help |
| E15 | **Third-party services** (Supabase, Resend, Cloudflare Turnstile, Google Fonts, Expo/EAS, GitHub, Zapier, AI provider) | Their breach or outage; the accounts being taken over | Least data shared; secrets in each service's secret store | Medium | Inventory only | 2-step verification ⬜; G-05, G-11 |
| E16 | **Code supply chain** (npm, GitHub) | A malicious or vulnerable package; a bad change merged | Lockfile; PR per change; secret scanning | Medium | `npm audit` today: 29 findings (23 moderate, 6 high, 0 critical), none in server code | **G-10** |
| E17 | **Supabase dashboard / owner accounts** | Account takeover = everything | n/a | **High impact** | Not inspectable | 2-step verification ⬜ |

## 4.2 Detail on the entries that matter most

### E2 – Auth (G-01 High, G-03 Medium)
- **Email confirmation is off.** The project's public settings report `mailer_autoconfirm: true`. In that mode, Supabase's sign-up API (`POST /auth/v1/signup` with an email and a password) creates the account **already confirmed** and hands back a session, **without the owner of that email ever seeing anything**. The app never uses passwords, but the API still allows them. Consequences:
  1. *Pre-hijack:* someone signs up as `victim@example.com` with a password they choose. When the victim later signs in with an emailed code, it is the same account, and the attacker's password still works.
  2. *Email-based claiming:* `join_family` attaches an existing, unlinked profile to whoever signs in with the matching email. A "confirmed" fake email defeats that check.
  3. *Spam scale-up:* `send-invite` trusts `email_confirmed_at`. Each fake account counts as confirmed and gets its own invite quota (G-04).
  I did **not** attempt a sign-up to prove it, because that would create a live account. The fix is a setting: Authentication → Sign In / Providers → Email → **Confirm email: ON**, **tested on a staging project first** (a wrong setting locks new users out). Prefer also **disabling password sign-up** if unused, ahead of leaked-password protection. The app already handles it (it tries the `email` code type, then `signup`), and the "Confirm signup" email template must contain `{{ .Token }}` (the setup notes already say so).
- **Guest sign-in is off.** `anonymous_users: false` means "I have a family code" on the sign-in screen will fail with "Joining with a family code isn't switched on yet." That is a product bug, and also the safe state. Before switching it on (Authentication → Sign In / Providers → Allow anonymous sign-ins), keep Turnstile on, and consider the family-code hardening in G-03.
- Family code: 8 characters from a 32-letter alphabet = 40 bits. Guessing is limited to 8 tries per 15 minutes **per account**, and accounts need CAPTCHA, so online guessing is impractical, but the code is a permanent bearer secret that every member (kids and guests included) can read and re-share.

### E6 – `send-invite` (G-04 Medium)
- It is reachable by anyone on the internet, by design: `verify_jwt` is off because it validates the person's token itself (the same pattern as `delete-account`). Unauthenticated calls get 401 after one Auth lookup each.
- Abuse limits are per person/family/address, not global. Combined with G-01 (fake accounts count as confirmed) a determined person could send a lot of mail from Merrily's domain and hurt its reputation. Add a global daily cap and (cheap) reject non-JWT-shaped tokens before the Auth call; both are small code changes listed in [recommended-fixes.sql](recommended-fixes.sql) under "function changes".

### E8 – Before switching on AI or Zapier (G-05)
- `zapier-relay` takes `assigneeEmail` and `assigneeName` **from the app**. Any member, including a kid or guest, could aim a Zap's email step at any address (limited to 30 events/hour/person). Fix: look the assignee up by `assignedMemberId` in `members` on the server and ignore the client's address. Also pass the family name through `plainName()` like `send-invite` does.
- `ai-proxy` sends `userName`, members' **names, relationships, interests** and upcoming event titles to the model provider. For kids, either strip these fields or add the consent step from [03-data-rules.md](03-data-rules.md).
- Neither function is deployed today and the app flags `EXPO_PUBLIC_AI_ENABLED`/`EXPO_PUBLIC_ZAPIER_ENABLED` are unset, so the app runs offline/mock.

### E3 – Row-level security: what was checked
Compared the live policy list (34) with the migrations: same names and commands. Specific properties confirmed in SQL:
- Every policy is scoped by family membership; helper functions run as `SECURITY DEFINER` in the unexposed `private` schema, with `anon` access revoked.
- A member cannot read gift ideas added **for** them, or claims on them; nobody can read other people's `gift_assignments`.
- `members` updates: only yourself or an admin; changing `role` needs an admin; `family_id` and `user_id` can never be changed from the app.
- Events/reminders: kids and guests only their own; ticking an assigned reminder is the only exception, enforced by a trigger that refuses any other column change.
- Tables with RLS on and **no** policy (`ai_requests`, `zapier_requests`, `match_links`, `match_history`, `swap_questions`, `private.join_attempts`) are denied to everyone except the service role and the `SECURITY DEFINER` functions. That is the intended "locked room" design (it is also what the INFO advisor lists).

Things RLS does **not** check (G-09): that a `for_member_id`, `group_id` or `idea_id` you insert belongs to **your** family; that `gift_groups.created_by` is really you; text lengths.

### E11 – Public pages (G-11)
- `join.html`: `?code=` reduced to 10 letters/digits; `?f=` (family name) is shown as text only, but it is **free text in the headline**, so a crafted link on a trusted domain can say "You're invited to join *anything*". Low; consider showing it only when it matches a signed value or removing it.
- `index.html` (match page): the secret token is read from the link, stored in the tab's `sessionStorage`, and removed from the address bar. All output uses `esc()`. The only external link is the gift idea link, shown only when it starts with `http(s)://` and opened with `rel="noopener noreferrer"`.
- Neither page sets a Content-Security-Policy (GitHub Pages cannot send headers; a `<meta>` tag can). Both load Google Fonts.

## 4.3 What was tested, and what was not

**Tested / verified (evidence kept in the checklist):**
1. `npm run test:logic` → **33 tests pass** (includes the new link-safety test).
2. `npx tsc --noEmit` → clean.
3. Live, read-only: table list + RLS flags; all 34 policies by name; every function's security type and who can execute it; table grants; storage bucket limits; realtime publication; edge function list, versions and `verify_jwt`; source of `send-invite` and `delete-account` diffed against the repo; security and performance advisors; API key types (names only); public auth settings; HTTPS and HSTS headers; GitHub repo security settings.
4. Static review of all 19 migrations, 4 edge functions, both public pages, and the app's auth, storage, linking, WebView and persistence code.
5. Repository history secret scan; `npm audit`.

**Exists but was not re-run here:** the SQL test files in `supabase/tests/` (they need a Postgres server; this build computer has only the client). Run them with the command in `docs/BACKEND.md` before launch.

**Not tested at all:** a live attack with real accounts (cross-family read/write attempts, token guessing, abuse of `send-invite`); load/rate-limit behaviour; email authentication (SPF/DKIM/DMARC); dashboard-only settings (JWT expiry, OTP expiry, CAPTCHA on/off, SMTP, backups).

### Safe live test plan (for the owner or Claude, with two throw-away accounts in two families)
1. As account A, `GET /rest/v1/members?family_id=eq.<B's family>` → expect an empty list.
2. As A, `PATCH` B's event/reminder/member → expect 0 rows changed.
3. As a kid account, `PATCH` an adult's event → expect 0 rows; ticking an assigned reminder → allowed.
4. With no login (publishable key only), `GET /rest/v1/members` → expect `[]` or 401; `POST /rest/v1/rpc/draw_exchange` → 401/403.
5. `POST /functions/v1/send-invite` with no token → 401; with a guest token → 403; with a non-admin → 403.
6. After "Confirm email" is turned on: `POST /auth/v1/signup` with a throw-away address → no session returned until the address is confirmed.
