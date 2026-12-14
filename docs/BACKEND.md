# Shared backend (Supabase)

Merrily syncs a real family through Supabase (project ref `rknsuewufjcaqwmdjyzs`, US East; the project is still named `FamilyHub` in the Supabase dashboard).
The sample Rivera family is a separate **demo mode** that stays on one phone and never touches the server.

## How data flows
- `src/services/cloud/` is the only code that talks to Supabase.
  - `client.ts` — the Supabase client (the sign-in is kept in the phone’s secure storage: Keychain/Keystore via expo-secure-store).
  - `index.ts` — sign-in by emailed code, loading a family snapshot, saving changes, photo upload, the gift draw, live updates.
  - `mappers.ts` — database rows ⇄ app models (`src/types/models.ts`). Tested in `scripts/test-logic.ts`.
  - `useCloudSync.ts` — mounted in `app/_layout.tsx`; refreshes on launch/foreground and listens for changes from other phones.
- The store (`src/store/appStore.ts`) keeps a copy on the phone so screens are instant. In cloud mode each action
  also saves to Supabase; if a save fails the app says so and reloads the family copy.
- New items get UUIDs on the phone (`makeId`) so they appear immediately and match the database.
- A few things stay on each phone only: device-calendar links, notification ids, chat history, game scores, retailer
  connections, and the Light/Dark choice.

## Privacy rules (enforced by the database, not just the app)
Defined in `supabase/migrations/`, tested in `supabase/tests/rls_test.sql` (24 checks):
- You only see families you belong to. Members without an account (Grandma, kids) are still full members.
- Gift ideas others add for you are hidden from you, and so is who claimed or bought any gift for you.
- Gift exchange draws run on the server (`draw_exchange`); each person can read only their own match.
- Personal reminders are visible only to their creator.
- Only admins change roles; nobody can re-link a member to another account by hand.
- Profile photos sit in a private storage bucket readable only by that family.

Run the database tests on any Postgres 15+:
```
createdb fh && psql -d fh -f supabase/tests/stubs.sql -f supabase/migrations/0001_init.sql \
  -f supabase/migrations/0002_lock_down_functions.sql -f supabase/migrations/0003_protect_member_fields.sql \
  -f supabase/migrations/0004_member_photos_and_codes.sql -f supabase/tests/rls_test.sql
```
Every `TEST` line should end in `t`.

## One-time Supabase settings (Dashboard)
1. **Authentication → Emails → Magic Link** (and **Confirm signup**): put the code in the email, e.g.
   `<h2>Your Merrily code</h2><p>Enter this code in the app: <strong>{{ .Token }}</strong></p>`
   Without `{{ .Token }}` Supabase sends a link instead of a code.
2. **Before inviting family:** Authentication → SMTP Settings → set up a sender (e.g. Gmail with an app password,
   or Resend). Supabase's built-in email only reaches the project owner's address, a few times per hour.
