# 1. Security rules

> **Internal document. Not part of the public site.** This folder is outside `docs/` on purpose, because `docs/` is published on GitHub Pages.
> Audited: 2026-12-13 against `main` @ ad19a88 and the live Supabase project `rknsuewufjcaqwmdjyzs` (read-only checks). Gap IDs (G-xx) are explained in [README.md](README.md).

Legend: ✅ built and verified · ⚠️ gap (see the G-xx entry) · ⬜ lives in a dashboard and could not be read with read-only access, so the owner must confirm it.

## 1.1 What the app accepts, and where it is checked

Rule of thumb: **the phone checks to be friendly, the server checks to be safe.** Nothing the app sends is trusted.

| Input | Checked on the phone | Checked on the server | Status |
|---|---|---|---|
| Sign-in email | email keyboard / format | Supabase Auth; the emailed code proves you own it | ✅ (but see G-01) |
| Sign-in code (OTP) | digits only, max 10 chars | Supabase Auth: expires, single use | ✅ |
| Your name / a member's name | required | `members.name` 1 to 60 chars (CHECK); `join_family` trims and re-checks | ✅ |
| Family name | required | `families.name` 1 to 80 chars (CHECK) | ✅ |
| Family code / invite code | cleaned | `join_family` strips everything except A-Z 0-9, upper-cases, then looks it up; 8 wrong tries per 15 minutes per account | ✅ |
| Birthday | date picker | CHECK: `YYYY-MM-DD` or `MM-DD` | ✅ |
| Role | picker | CHECK in (`admin`, `member`, `kid`); only an admin can change it (trigger `guard_member_update`) | ✅ |
| Invite email address | format | `send-invite`: regex, max 254, lower-cased; role whitelist; invite id must be a UUID | ✅ |
| Names put into the invite email | n/a | `plainName()` removes links, web addresses, @handles, control and invisible characters, then truncates to 60; the HTML is escaped | ✅ (unit-tested in `sanitize_test.ts`) |
| Event / reminder / gift titles, notes | required title | **No length limit** in the database | ⚠️ G-09 |
| Gift-idea product link | `parseProductUrl()` accepts only web links; **this PR** also re-checks before opening | **No check** in the database | ⚠️ G-09 (client half fixed in this PR) |
| Secret question / answer | length | CHECK 200 / 300 chars; at most 5 unanswered questions | ✅ |
| Occasion label | picker or free text | CHECK ≤ 40 chars | ✅ |
| Profile photo | square crop, JPEG | private bucket; max 5 MB; only JPEG/PNG/WebP; path must be `<family-id>/<member-id>.jpg` and you must be in that family (migration 0017) | ✅ |
| Match-link token (web page) | must be ≥ 20 chars | functions refuse tokens under 20 chars; tokens are 144 random bits | ✅ |
| `code` and `f` in the join page link | n/a | `join.html` keeps only A-Z 0-9 (≤ 10) for the code and writes the family name with `textContent` (never as HTML) | ✅ |
| Everything the match page shows | n/a | `index.html` passes every server value through `esc()` before it goes into HTML | ✅ |
| AI chat (not deployed yet) | n/a | `ai-proxy`: ≤ 20 messages, ≤ 2,000 chars each, ≤ 8,000 chars of context, actions whitelisted | ✅ in code, not live |
| Zapier events (not deployed yet) | n/a | `zapier-relay`: 3 event types, each field whitelisted and trimmed | ⚠️ G-05 |

**SQL injection:** the app never builds SQL text. It uses the Supabase client (parameterised) and RPC functions with typed arguments. Every `SECURITY DEFINER` function pins `search_path`. The one `ilike` in `send-invite` escapes `%`, `_` and `\` first.

## 1.2 Passwords, keys and tokens: where each one lives

| Secret | Where it lives | In the app bundle? | Status |
|---|---|---|---|
| Supabase **publishable** key (`sb_publishable_…`) | `src/services/cloud/client.ts` and `docs/index.html` | Yes, **by design.** It only names the project; row-level security decides access. | ✅ |
| Supabase **legacy anon** JWT key | Supabase dashboard (still enabled) | No; not found in the repo | ⚠️ G-10: disable once nothing uses it |
| Supabase **service role** key | Edge-function environment only (`Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')` in the 4 functions) | **No.** A search of the whole repo finds it only in `supabase/functions/*` and a `grant … to service_role` line. | ✅ |
| Resend API key, sender address | Supabase function secrets (`RESEND_API_KEY`, `MERRILY_FROM`) | No | ✅ in code ⬜ value not inspected |
| AI model key, Zapier hook URLs | Supabase function secrets (`AI_API_KEY`, `ZAPIER_*_HOOK`) | No. The docs and `.env.example` say never to use `EXPO_PUBLIC_*` for them. | ✅ (functions not deployed yet) |
| Turnstile **site** key | App code | Yes (public by design) | ✅ |
| Turnstile **secret** key | Supabase Auth settings | No | ⬜ |
| Android signing key | EAS remote credentials | No | ✅ |
| `EXPO_TOKEN` | Environment of the build computer only | No; not in `eas.json` | ✅ |
| A signed-in person's session tokens | Phone Keychain/Keystore via `expo-secure-store`, split into 1,500-character pieces | n/a | ✅ |
| `.env` files | `.gitignore` already lists `.env`; only `.env.example` (no values) is committed | n/a | ✅ |

**Repository scan (2026-12-13):** all 211 commits on every branch were searched for private-key blocks, service-role/secret keys, OpenAI-style `sk-` keys, Resend `re_` keys, Zapier hook URLs, Expo and GitHub tokens, Google API keys and JWT-shaped strings. **No hits.** GitHub secret scanning and push protection are **enabled** on the repository.

**Rules to keep:**
1. Never put a secret in a variable that starts with `EXPO_PUBLIC_`. Those ship inside every APK.
2. The service role key is used only inside edge functions, and only after the caller's session has been checked.
3. If a secret is ever committed, treat it as leaked: rotate it first, then clean up.

## 1.3 Failed sign-ins and lock-outs

Merrily has **no passwords in the app**: people sign in with a one-time emailed code. That removes password guessing, but Supabase does not lock an account after N wrong codes. These are the protections that do exist:

| Protection | What it does | Status |
|---|---|---|
| Cloudflare Turnstile ("are you a person?") | Required before asking for a code, resending it, or signing in as a guest | ✅ in the app (`SignInScreen`, `JoinScreen`); ⬜ confirm CAPTCHA protection is switched on in Supabase → Authentication → Attack Protection |
| Code expires and works once | Supabase Auth | ✅ ⬜ confirm the expiry (recommend 10 minutes) |
| Wrong family/invite codes | 8 wrong tries per account per 15 minutes, then "wait 15 minutes" (`private.join_attempts`) | ✅ |
| Sign-in / code-check rate limits | Supabase per-IP and per-address limits | ⬜ confirm values in Authentication → Rate Limits |
| Invite email limits | 20 per hour and 50 per day per sender, 60 per day per family, 3 per day per recipient address | ✅ |
| AI and Zapier limits | per person per hour/day, counted before the call | ✅ in code (not deployed) |

**Gap:** there is no per-account lock-out and no alert when someone keeps failing. With email confirmation currently off (G-01), the sign-up API can also be used with a password, which the app never uses. See G-01.

## 1.4 HTTPS everywhere

- ✅ Supabase API: HTTPS only, `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` (checked 2026-12-13).
- ✅ GitHub Pages (join/landing/match pages): "Enforce HTTPS" is on; the `http://` address redirects to `https://`; HSTS is sent.
- ✅ Every URL in the app and pages is `https://` (Supabase, Resend, Turnstile, Google Fonts). No `usesCleartextTraffic` is set, so Android release builds refuse plain HTTP.
- ✅ Invite and match links are built with `https://` pages; the `familyhub://` link is only a hand-off into the installed app.
- ⬜ Supabase → Settings → Database → "Enforce SSL on incoming connections" (only matters for direct database connections; the app never makes one).

## 1.5 Security updates

| Layer | How it is kept current | Status |
|---|---|---|
| Postgres, Auth, Storage, Edge runtime | Managed by Supabase (Postgres 17.12 on the live project) | ✅ |
| App dependencies | Expo SDK 54 pinned with `npm`; **Dependabot is disabled** on the repo; `npm audit` shows 29 findings (23 moderate, 6 high, 0 critical), almost all in Expo/React-Native build tooling | ⚠️ G-10 |
| Edge function imports | `npm:@supabase/supabase-js@2` (floats on major 2) | ✅ |
| Phone OS | The person's own updates | n/a |
| Review process | Every change is its own branch and PR; **no branch protection** and **no automatic CI** (tests are run by hand: `npm run typecheck`, `npm run test:logic`, SQL tests) | ⚠️ G-10 |

**Rule:** once a month (or when Expo ships a security release), run `npm audit`, upgrade Expo within the SDK, re-run the tests, rebuild the APK, and write the date in [05-launch-checklist.md](05-launch-checklist.md).

## 1.6 Rules for whoever writes the next feature (Claude, Grok Bot, a person)

1. New table → turn on RLS in the same migration and add policies, then add tests for "a stranger sees nothing" in `supabase/tests/`.
2. New `SECURITY DEFINER` function → pin `search_path`, check `auth.uid()` (or a long random token) first, revoke `EXECUTE` from `public`/`anon`, and grant it back only to who needs it.
3. New edge function → check the caller's session **before** doing anything, rate-limit it, whitelist input fields, return generic errors, never log secrets or whole request bodies.
4. Anything a family member typed that goes into an **email, SMS, web page or link** must be cleaned (`plainName`, `esc()`, `safeWebUrl()`).
5. Anything that opens a link must go through `safeWebUrl()`.
6. Kids' data: collect only what is needed and say so in the privacy policy (see [03-data-rules.md](03-data-rules.md)).
