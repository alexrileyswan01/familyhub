# 2. Login rules

> Internal document. Verified 2026-12-13 against `main` @ ad19a88 (code and migrations) and the live project (read-only).

## 2.1 Who can sign in

Merrily has **no passwords**. Everyone proves who they are in one of two ways:

| Way in | How it works | What kind of account | Status |
|---|---|---|---|
| **Email code** | Enter email → Turnstile check → Supabase emails a one-time code → enter it. A new email creates an account. | Normal account (`is_anonymous = false`) | ✅ works live |
| **Family code ("guest")** | Enter name + family code (or open an invite link) → Turnstile check → Supabase creates an *anonymous* account on that phone → `join_family` links it to the family. They can add an email later (Settings → "Add email"). | Guest (`is_anonymous = true`) | ⚠️ **switched off live** (see G-03). Until G-03 is decided, hide the "I have a family code" option in the app, because it currently fails (documentation only; no UI change yet) |
| **Match link** (gift exchange) | A private web link with a 144-bit random token. No account at all. It shows only that one person's match. | No account | ✅ |

Not allowed: signing in with a social account (all providers are off), phone/SMS sign-in (off), passkeys (off), SAML (off).

## 2.2 The roles

There are four kinds of signed-in person. "Owner/parent" is the **admin** role. The database stores only three role values (`admin`, `member`, `kid`); a **guest** is a member whose account is anonymous.

| Role (label in app) | Who it is | How someone gets it |
|---|---|---|
| **Admin** ("Admin / Parent") | The person who started the family, plus anyone an admin promotes or invites as admin. If the only admin deletes their account, the longest-standing remaining signed-in person is promoted automatically (any role; G-09). | `create_family` makes you admin; an admin picks the role on a member or an invite |
| **Member** | An adult/teen family member, friend or co-worker with an email account | Default role when joining with a code or invite |
| **Kid** ("Kid-friendly") | A child. Can be a profile with no account at all (an admin manages it) or a person with their own account | An admin picks it on the profile or on the invite |
| **Guest** | Joined with a family code and no email | Automatically, when the account is anonymous |

Only an admin can change anyone's role. Nobody can move a member to another family or re-link a profile to another account (trigger `guard_member_update`).

## 2.3 What each role can see and do

✅ = enforced by the database (row-level security, triggers or functions), checked in the migrations and the live policy list on 2026-12-13. "Own" means something that person created.

| Capability | Admin | Member | Kid | Guest |
|---|:--:|:--:|:--:|:--:|
| See the family, its members (name, birthday, interests, email, photo), events, shared reminders | ✅ | ✅ | ✅ | ✅ |
| See their own private reminders (not shared) | ✅ | ✅ | ✅ | ✅ |
| See someone else's private reminders | ❌ | ❌ | ❌ | ❌ |
| Add events, reminders, gift groups, gift ideas | ✅ | ✅ | ✅ | ✅ |
| Edit/delete **any** shared event or reminder | ✅ | ✅ | ❌ own only | ❌ own only |
| Tick off a reminder **assigned to them** | ✅ | ✅ | ✅ | ✅ |
| Edit/delete a gift group | ✅ any | own | own | own |
| Edit/delete a gift idea | ✅ any | own | own | own |
| See gift ideas other people added **for them** | ❌ hidden from the person they are for, even for admins, unless they added it themselves | | | |
| See who claimed/bought a gift for them | ❌ hidden | ❌ | ❌ | ❌ |
| Edit own profile (name, birthday, interests, photo, email) | ✅ | ✅ | ✅ | ✅ |
| Edit someone else's profile / add or remove people | ✅ | ❌ | ❌ | ❌ |
| Change anyone's role | ✅ | ❌ | ❌ | ❌ |
| Make invites, email invites, make a new family code | ✅ | ❌ | ❌ | ❌ |
| Rename the family | ✅ | ❌ | ❌ | ❌ |
| Draw names / send match links for an exchange | ✅ any | only exchanges they set up | only their own | only their own |
| Read their own draw result in the app | ✅ | ✅ | ✅ | ✅ |
| Ask / answer secret questions in their own exchange | ✅ | ✅ | ✅ | ✅ |
| Delete their own account | ✅ | ✅ | ✅ | ✅ |
| Use the AI helper (when it is switched on) | ✅ | ✅ | ✅ | ✅ (if they are in a family) |

Things worth knowing:
- **The organizer sees every match link.** Whoever sets up a gift exchange (the creator or an admin) can get all the links, so they could open anyone's match. That is how "text everyone their link" works; say so in the app's help text if people expect a truly blind draw. (Info, see threat map E14.)
- **Everyone in a family can read everyone's email and birthday**, including kids and guests (G-06).
- **Kids and guests can still create gift groups and ideas**; they cannot change other people's events or reminders (migration 0018).
- **People outside the family** (another family, a stranger, a signed-out visitor) can read nothing, except what a match-link token reveals.

## 2.4 Sessions: how long they last, when they end

| Question | Answer | Status |
|---|---|---|
| Where is the sign-in kept? | Phone Keychain/Keystore (`expo-secure-store`), in pieces. Older versions' copy in plain storage is moved over once. | ✅ |
| How long is one access token good? | Supabase default 1 hour (`JWT expiry`); the app refreshes it automatically **only while the app is open** | ⬜ confirm 3600 s in Authentication → Sessions |
| How long does a sign-in last? | Until the person signs out or deletes the account. The refresh token rotates and does not expire by itself. There is **no inactivity time-out and no maximum session length** (those are Supabase Pro settings). | ⚠️ G-12 |
| Does closing the app sign out? | No. | by design |
| Sign out | Settings → Sign out → confirm. This revokes the session on the server (Supabase's default scope is **all devices**) and wipes the family copy kept on the phone, and cancels this account's reminder alerts. | ✅ |
| Delete account | Settings → Delete my account → type confirmation → `delete-account` function removes the person's data, photos and login, then the phone forgets the session. | ✅ |
| Guest account lost? | A guest account lives only on that phone. If they uninstall, the account is gone; an admin can re-invite them. | by design |
| App lock (PIN/biometric)? | None. The phone's own lock screen is the protection. | ⚠️ G-12 (optional) |

## 2.5 Rules

1. A new account must prove it controls its email (**currently not enforced by the project settings: G-01**). Fix order: test "Confirm email = ON" on staging first; prefer disabling password sign-up if unused.
2. Only people with a **confirmed email** can email invites (`send-invite` checks `email_confirmed_at` and refuses guests).
3. Family codes and invite codes are secrets. An admin can replace the family code at any time ("Make a new code"); the old code stops working at once (the old 6-character codes were given a 14-day grace period when they were upgraded in migration 0015).
4. Invite codes expire after 7 days and stop working once used.
5. An admin who deletes their account hands admin to the longest-standing signed-in person (today that can be a kid or guest: G-09); a family with no signed-in people left is deleted.
6. Kid profiles and kid invites are created by an admin (parent). A parental-consent step is still missing (G-02).
