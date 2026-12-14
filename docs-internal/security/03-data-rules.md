# 3. Data rules

> Internal document. Verified 2026-12-13 against `main` @ ad19a88 and the live project (read-only). This is an engineering description, **not legal advice**; the COPPA/GDPR/CCPA section lists what the product must do and what is missing, and a lawyer should review the final privacy policy.

## 3.1 What personal data Merrily keeps

Live project (2026-12-13): 15 tables, all with row-level security on, about 18 rows in total (4 accounts). One private storage bucket.

| Data | Table / place | Who it is about | Who in the family can see it | Sensitivity |
|---|---|---|---|---|
| Email address | Supabase Auth (`auth.users`); copy in `members.email` | Adults, teens; **possibly a child** if a kid is invited by email | Auth copy: nobody in the app. `members.email`: **every family member** | Medium |
| Name, emoji, colour | `members` | Everyone, including kids | All members | Low–Medium (a child's name is personal data under COPPA) |
| Birthday (month-day or full date) | `members.birthday` | Everyone, including kids | All members | **High for kids** (a full date of birth) |
| Interests, relationship | `members` | Everyone | All members | Low–Medium |
| Profile photo | Storage bucket `avatars` (private) | Everyone, including kids | All members of that family, through 7-day signed links | **High for kids** |
| Events, reminders (title, time, notes, who is assigned) | `events`, `reminders` | Family | All members (private reminders: creator only) | Medium (can reveal routines and locations) |
| Gift groups, wishlists, claims, who bought what | `gift_*` | Family | Hidden from the person a gift is for | Medium |
| Who drew whom, "bought" flag, secret questions and answers | `gift_assignments`, `swap_questions`, `match_links`, `match_history` | Family | The giver sees only their own; the organizer can open all links | Medium |
| Invites: code, role, **invitee email or phone**, who sent it | `invites` | Invitees (may be outside the app) | **All members** (G-06) | Medium |
| Family code and name | `families` | Family | All members | Medium (the code is a secret) |
| Sign-in attempt counters | `private.join_attempts`, `ai_requests`, `zapier_requests` | Accounts | Nobody (server only) | Low |
| Device-only data | Phone: cached copy of the family, reminder alert ids, calendar links, chat history, game scores, theme | The person | The person | Medium; wiped on sign-out |
| Device calendar / camera / photos / notifications | Phone permissions: calendar read/write, notifications, exact alarms, camera and photo library only when picking a photo | The person | n/a | Asked only when used; microphone and storage permissions are blocked in `app.json` |

**What Merrily does *not* collect:** precise location, contacts, advertising IDs, payment data, government IDs, analytics or crash-reporting SDKs (none are in `package.json`). Messages are not stored: the AI chat history stays on the phone.

**Third parties that touch data:**
| Service | What it sees | When |
|---|---|---|
| Supabase (database, auth, storage, functions) | Everything above | Always |
| Resend | Recipient email, inviter and family name, invite code | When an admin emails an invite |
| Cloudflare Turnstile | The person's IP, device signals | At sign-in / guest join (runs in a small web view) |
| Google Fonts | Visitor's IP | When someone opens the public join/match web pages (G-11) |
| GitHub Pages | Visitor's IP; the match token travels only to Supabase, never to GitHub | When someone opens the public pages |
| Expo / EAS | Build artefacts; no user data | Builds only |
| AI provider (**not switched on**) | Conversation + family context: **names, relationships, interests and upcoming event titles, including kids'** | Only if AI is enabled (G-05) |
| Zapier (**not switched on**) | Event titles/notes, reminder titles, assignee name **and email** | Only if Zapier relay is enabled (G-05) |

## 3.2 How the data is protected

| Protection | How | Status |
|---|---|---|
| **In transit** | HTTPS/TLS to Supabase (HSTS preload), GitHub Pages, Resend, Turnstile | ✅ |
| **At rest (server)** | Supabase-managed Postgres and Storage on encrypted disks (AES-256, provider-managed keys) | ✅ per Supabase's platform; ⬜ not independently verifiable with read-only access |
| **At rest (phone)** | Sign-in tokens in Keychain/Keystore (✅). The cached family data is in the app's private storage (AsyncStorage), protected by the phone's own encryption and app sandbox; **not** separately encrypted. Android cloud/device backup is turned off (`allowBackup: false`). Wiped on sign-out and on account deletion. | ✅ / ⚠️ G-12 (low) |
| **Row-level security** | On for all 14 public tables and `private.join_attempts`; 34 policies on the public and storage schemas, which match the migrations. 6 tables have no policy on purpose (deny-all, server only). | ✅ |
| **Least-privilege functions** | 21 `SECURITY DEFINER` functions in `public` (20 callable by signed-in people, 1 service-role only); each checks the caller or a long random token itself. Helper functions live in a `private` schema that the API does not expose. | ✅ |
| **Separation between families** | Every policy starts from "are you a member of this family?" | ✅ (cross-family *references* are not checked: G-09) |
| **Hidden gift information** | RLS hides a person's gift ideas and claims from that person | ✅ |
| **Private photos** | Private bucket, 5 MB limit, image types only, path tied to family + member | ✅ |
| **Backups** | Daily backups are a Supabase plan feature | ⬜ confirm plan, and a restore test |
| **Logging** | Edge functions log errors with user ids, not emails or secrets | ✅ |
| **Public repo** | The repository is public. It contains schema and function code (fine) and no data or secrets. | ✅ |

## 3.3 Retention and deletion

| Item | Today | Gap / recommendation |
|---|---|---|
| **Account deletion** | Settings → Delete my account → `delete-account` removes the person's membership, their reminders/ideas/claims (cascade), invites sent to their email, profile photos and the sign-in itself; if nobody else with an account is left, the **whole family** is deleted. The screen previews exactly what will happen first. | ✅ |
| Removing a member (admin) | `remove_member` deletes the profile and its data; the photo is removed from storage | ✅ |
| Kid profiles without an account | Removed by an admin, or deleted with the family | ✅ |
| Deleted items | Hard-deleted; no soft-delete or recycle bin | ✅ |
| Expired invites | Row stays forever (status is not updated) | ⚠️ G-07 |
| Match links | Token works **forever** (until the exchange is deleted) | ⚠️ G-07 |
| Match history (who drew whom, for "avoid repeats") | Kept indefinitely; only the last 450 days are used | ⚠️ G-07 |
| Rate-limit logs | Cleaned only when a function happens to run | ⚠️ G-07 |
| Signed photo links | Valid 7 days | G-12 |
| Data export ("give me my data") | Not built | ⚠️ G-02 |
| Auth logs, function logs | Kept by Supabase per plan | ⬜ |

Recommended retention (implemented as SQL in [recommended-fixes.sql](recommended-fixes.sql), **not applied**): delete expired/accepted invites after 30 days, match links 60 days after the exchange date, match history after 450 days, rate-limit rows after 2 days.

## 3.4 Rules by region

### United States: COPPA (children under 13) ⚠️ G-02
Kids use Merrily, so COPPA applies as soon as the app collects personal information *from* a child under 13 or is directed to children. Merrily is a **family** app: the intended design is that **a parent (admin) creates and manages the child's profile**. That is the best position to be in, but today it is not documented or enforced:

- ❌ **No privacy policy** and no terms exist anywhere in the app or the public site (searched).
- ❌ **No parental-consent step.** An admin can add a kid profile (name, birthday, interests, photo) and can invite a kid by email, with no consent text.
- ❌ **No age screen**. A child can type a family code and join as a guest.
- ⚠️ Kid profiles hold a **full date of birth** (the schema allows `YYYY-MM-DD`). Store month-day only for kids unless the year is needed.
- ⚠️ The AI helper (when enabled) sends kids' names and interests to a third-party model; Zapier would forward event/reminder text. Both need disclosure and parental consent, or kids must be left out of what is sent.
- ✅ No ads, no analytics, no tracking SDKs, no public profiles, no chat between users, no location. Kids cannot see or message anyone outside their family.
- ✅ Parents can delete a child's data (remove the profile) and their own account.

What to do before public launch: (1) publish a privacy policy that has a "Children" section; (2) show a short parental-consent notice and tick-box when an admin creates a kid profile or kid invite ("I am this child's parent or guardian…"); (3) ask for the birth **year** only when an adult is entered; (4) exclude kids' data from AI/Zapier payloads or get consent; (5) add data export; (6) answer the Google Play Data-safety form and the "Designed for Families" questions truthfully.

### European Union / UK: GDPR basics ⚠️
Applies if people in the EU/UK use the app.
- **Lawful basis:** performance of the service (family planning) and consent for optional parts (AI, calendar sync, photos).
- **Rights:** access/export (❌ not built), correction (✅ edit profile), deletion (✅ delete account), objection/restriction (by deleting). A contact email for requests is needed in the privacy policy.
- **Processors:** Supabase, Resend, Cloudflare, Google Fonts, (AI provider, Zapier). Sign their data-processing terms; list them in the policy.
- **Region:** the live database is in **US East**. The policy must say data is transferred to the US (Standard Contractual Clauses are part of Supabase's DPA).
- **Children:** GDPR sets the age of digital consent between 13 and 16 per country; the same parental-consent step covers it.
- **Public pages:** Google Fonts loaded from Google's servers has been ruled a GDPR problem in Germany; self-host the font (G-11).
- **Breach notice:** 72 hours to the regulator. Keep the contact list in the launch checklist.

### California: CCPA/CPRA basics
Merrily does **not sell or share** personal information and has no advertising. Obligations for a small app are light (thresholds are by revenue/volume), but the policy should still say: what is collected, why, who it is shared with (the processors above), how to delete (in-app), and a contact. Under-16 data is never sold, which is true by design.

### Other
- Google Play: Data-safety form, account-deletion URL + in-app deletion (✅ in-app; ❌ public deletion URL missing, G-14), privacy-policy URL (❌ missing).
- Apple (if iOS is shipped): privacy "nutrition label", account deletion in-app (✅), Sign in with Apple is not required because there is no third-party social login.

## 3.5 Data rules in one paragraph (for the privacy policy)
Merrily keeps only what a family needs to plan together: names, optional birthdays and photos, calendar items, reminders and gift lists. Only people in your family can see them, and gift surprises stay hidden from the person they are for. Data travels over HTTPS and is stored encrypted. You can delete your account at any time in Settings; that removes your data and, if you are the last person, the family. We do not sell data, show ads or track you across apps. Children's profiles are created and controlled by a parent.
