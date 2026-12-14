# 5. Launch checklist (proof, with sign-off)

> Internal. Audit date **2026-12-13**, code at **`main@ad19a88`** for the first audit; updated after merging `main` (now `de071af`) and Claude's review, live project `rknsuewufjcaqwmdjyzs`. Evidence is read-only: the repository, the live policy/function/advisor lists, the public auth settings endpoint and the public pages.
> ☑ = built and verified (evidence in the right column). ☐ = **not done or not verified** (G-xx = the gap that explains it). Re-run the checks before every public release.

## A. Secrets and keys
| | Check | Evidence |
|:-:|---|---|
| ☑ | No secret in the repo or its 211-commit history | pattern scan, no hits; GitHub secret scanning + push protection **on** |
| ☑ | App bundle holds only the publishable key (+ public Turnstile site key) | `client.ts`, `TurnstileCheck.tsx` |
| ☑ | Service-role key only in edge functions | grep: 4 functions + one `grant … to service_role` |
| ☑ | `.env` ignored; `.env.example` has no values | `.gitignore` |
| ☑ | AI/Zapier/Resend secrets are server-side | function headers; docs say never `EXPO_PUBLIC_` |
| ☐ | Disable the legacy anon/service JWT keys once nothing uses them | live key list shows legacy `anon` enabled (G-10) |
| ☐ | 2-step verification on the GitHub, Supabase, Expo, Resend and Cloudflare accounts | owner to confirm |

## B. Login
| | Check | Evidence |
|:-:|---|---|
| ☑ | Passwordless email code sign-in | `SignInScreen.tsx` |
| ☑ | Person check (Turnstile) before sign-in/guest join | app code |
| ☐ | **"Confirm email" turned ON**, after a **staging test** of new sign-up and existing sign-in | live settings: `mailer_autoconfirm: true` (G-01) |
| ☐ | Password sign-up/sign-in **disabled** if unused (preferred over leaked-password protection) | the app only uses emailed codes (G-01) |
| ☐ | CAPTCHA protection confirmed ON in Supabase Auth | ⬜ dashboard |
| ☐ | Code expiry 10 min; rate limits reviewed; custom SMTP set | ⬜ dashboard |
| ☑ | Session stored in Keychain/Keystore | `sessionStorage.ts`, tested in `test-logic.ts` |
| ☐ | Decision on guest sign-in: currently **off** live (`anonymous_users: false`). If switching on, do G-03 first | G-03 |
| ☐ | "I have a family code" option **hidden** in the app until G-03 is decided (it currently fails) | G-03; doc only, no UI change yet |
| ☑ | Sign-out clears the phone copy; account deletion works end to end | `appStore.ts`, `delete-account` |
| ☑ | Wrong-code lock (8 tries / 15 min) | migration 0012/0015 |

## C. Who can do what (roles)
| | Check | Evidence |
|:-:|---|---|
| ☑ | RLS enabled on every table | live: 15/15 |
| ☑ | Policies match the migrations (34 policies) | live `pg_policies` list |
| ☑ | Only admins change roles / invite / remove | triggers + policies + functions |
| ☑ | Kids and guests edit only their own events/reminders; may tick assigned reminders | migration 0018, `kid_guest_edit_test.sql` |
| ☑ | Gift surprises hidden from the recipient | policies on `gift_ideas`/`gift_claims` |
| ☑ | Match-link functions use 144-bit tokens and reveal one match only | migration 0005–0010 |
| ☐ | **Launch blocker:** invites list limited to admins; kids/guests cannot read everyone's email and birthday | G-06 (lands with G-02) |
| ☐ | Tighten table grants (no TRUNCATE etc.) | G-08, [recommended-fixes.sql](recommended-fixes.sql) |
| ☐ | Cross-family reference checks, length limits, creator trigger on gift groups | G-09 |

## D. Inputs and outputs
| | Check | Evidence |
|:-:|---|---|
| ☑ | Names, birthdays, roles, questions, photos validated in the database | CHECK constraints, bucket limits |
| ☑ | Invite email text cleaned of links/handles; HTML escaped | `sanitize.ts` + tests |
| ☑ | Web pages escape all server text | `index.html`, `join.html` |
| ☑ | Links only open as plain web links | **this PR**: `safeWebUrl()` + tests |
| ☐ | Free-text length limits in the database | G-09 |
| ☐ | Link check constraint in the database | G-09 |

## E. Edge functions
| | Check | Evidence |
|:-:|---|---|
| ☑ | `send-invite` and `delete-account`: live source is identical to the repo | compared 2026-12-13 (versions 4 and 1) |
| ☑ | Each checks the session itself (needed because `verify_jwt` is off) | code |
| ☑ | `send-invite` limits: 20/h, 50/day per sender, 60/day per family, 3/day per address | code |
| ☑ | Only confirmed-email admins can send invites | code |
| ☐ | Global daily cap + **alert at 80% of the cap** + early reject for malformed tokens | G-04 |
| ☐ | `zapier-relay`: look the assignee's email up on the server; sanitize family name | G-05 (before deploying) |
| ☐ | `ai-proxy`: decide what about kids is allowed to leave the app | G-05 (before deploying) |

> **GATE (G-05): DO NOT DEPLOY `ai-proxy` OR `zapier-relay` until G-05 is closed and this box is ticked by the owner.** Today neither is deployed (live function list, 2026-12-13: `send-invite` and `delete-account` only). Check before every deploy: `supabase functions list`.
>
> ☐ G-05 closed and gate lifted: ________ (name, date)

## F. Storage
| | Check | Evidence |
|:-:|---|---|
| ☑ | `avatars` bucket is private; 5 MB; JPEG/PNG/WebP | live bucket row |
| ☑ | Read/write limited to the family's own folder | storage policies |
| ☐ | Signed photo links shorter than 7 days | G-12 |

## G. Transport and hosting
| | Check | Evidence |
|:-:|---|---|
| ☑ | HTTPS only: Supabase (HSTS preload), GitHub Pages (enforced) | header checks |
| ☑ | Android: backup off, risky permissions blocked, no cleartext setting | `app.json` |
| ☐ | Content-Security-Policy on the public pages; self-hosted font | G-11 |

## H. Privacy and legal
| | Check | Evidence |
|:-:|---|---|
| ☐ | Privacy policy published and linked in the app and store listing (reviewed by counsel for COPPA) | G-02 |
| ☐ | Terms of use | G-02 |
| ☐ | Parental-consent notice when adding a kid profile / kid invite | G-02 |
| ☐ | Data export | G-02 |
| ☐ | Retention clean-up scheduled | G-07 |
| ☑ | In-app account deletion | `DeleteAccountScreen` |
| ☐ | Data-processing terms with Supabase, Resend, Cloudflare (and AI/Zapier if used) | owner |
| ☐ | **Store privacy labels:** Apple privacy "nutrition" labels and Google Play **Data safety** form, plus "Designed for Families" answers | G-02 |
| ☐ | Public account-deletion web page/URL for the store listing (in-app deletion is already built, row above) | G-14 |
| ☐ | Deletion also removes RSVPs/slots once migration 0020 is live (cascade), checked by a test | G-14, G-21 |

## I. Updates and operations
| | Check | Evidence |
|:-:|---|---|
| ☑ | 40 logic tests pass (`npm run test:logic`; 33 before #29 added its booking tests) | run 2026-12-13 after merging main de071af |
| ☑ | `npm run typecheck` clean | run 2026-12-13 |
| ☐ | SQL tests (`supabase/tests/*.sql`) re-run on a scratch Postgres | not re-run in this audit (no Postgres server on the build computer) |
| ☐ | **Launch blocker:** automatic CI for typecheck + tests on every PR | G-10 |
| ☐ | **Launch blocker:** Dependabot alerts/security updates on; branch protection on `main` | G-10 (both currently off) |
| ☐ | `npm audit` reviewed (29 findings, 6 high, all dev/build-time or client-side DoS) | G-10 |
| ☐ | Database backups and point-in-time recovery confirmed + a restore tested | ⬜ (G-16) |
| ☐ | Secret rotation schedule and list of who holds service-role/dashboard access | G-17 |
| ☐ | Rule written: no kid data in push payloads or logs | G-19 |
| ☐ | **Launch blocker:** incident response and breach-notification plan written, contacts filled in, rehearsed once | G-15 (see below) |

### Minimum incident plan (fill in)
1. Suspect a leaked key → rotate it in Supabase/Resend/Expo **first**, then search the code.
2. Suspect abuse of invites → set `RESEND_API_KEY` to blank (invites are saved but not emailed) or redeploy `send-invite` with a cap of 0.
3. Suspect data exposure → tell affected families; within 72 hours inform regulators if EU residents are affected. Contact: ______________________

## J. Re-verify at any time (read-only SQL for the Supabase SQL editor)
```sql
-- every table has RLS on (expect no rows)
select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','private') and c.relkind='r' and not c.relrowsecurity;
-- policies
select tablename, policyname, cmd from pg_policies where schemaname in ('public','storage') order by 1,2;
-- who can run which function (anon should only be the 5 token functions)
select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute');
-- bucket limits
select id, public, file_size_limit, allowed_mime_types from storage.buckets;
```

## Sign-off

| Role | Name | Date | Signature |
|---|---|---|---|
| Owner / product (Alex Swan) | | | |
| Engineering (Claude / Grok Bot) | | | |
| Legal / privacy review | | | |

Release is **approved only when every ☐ in sections A to H is ☑ or has a written, dated exception** (for example "G-12 accepted: no app lock for v1"). Blocking items today: **G-01, G-02, G-06, G-10, G-15**.
