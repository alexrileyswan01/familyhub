# Integrations setup

Every integration has a mock path. With no `.env`, the whole app works offline.

## 1. Zapier (invites, calendar sync, reminder fan-out)

The app sends events to the `zapier-relay` Supabase edge function (`supabase/functions/zapier-relay`),
with the signed-in person's session. The function checks the session and family membership (`invite.send`
is admins only), rate-limits each person (`public.zapier_requests`, migration 0016), forwards only the
fields each event needs, and posts to the Catch Hook kept as a server secret. The invite link is built on
the server. Family names come from the database.

| Server secret | Event | Suggested Zap |
|---|---|---|
| `ZAPIER_INVITE_HOOK` | `invite.send` | Catch Hook → Filter (`invite.channel`) → **Gmail: Send Email** *or* **SMS by Zapier / Twilio: Send SMS** with `inviteUrl` |
| `ZAPIER_EVENT_SYNC_HOOK` | `event.sync` | Catch Hook → **Google Calendar: Create Detailed Event** (+ optional **Google Sheets: Create Row** as a family log) |
| `ZAPIER_REMINDER_HOOK` | `reminder.dispatch` | Catch Hook → **Delay Until** `reminder.dueAt` → **Gmail / SMS** to `assigneeEmail` |

Example `invite.send` payload:
```json
{ "type": "invite.send", "familyName": "The Rivera Family", "inviterName": "Maria",
  "inviteUrl": "https://merrily.example/join/K7PQ2M",
  "invite": { "code": "K7PQ2M", "channel": "email", "sentTo": "joe@example.com", "role": "member", "expiresAt": "..." },
  "app": "familyhub", "sentAt": "..." }
```

Setup (once):
1. Run migration `0016_zapier_requests.sql`.
2. `supabase secrets set ZAPIER_INVITE_HOOK=... ZAPIER_EVENT_SYNC_HOOK=... ZAPIER_REMINDER_HOOK=...` (any hook left unset makes that event a dry run).
3. `supabase functions deploy zapier-relay --no-verify-jwt` (the function checks the session itself).
4. Build the app with `EXPO_PUBLIC_ZAPIER_ENABLED=true`.

Never put hook URLs in `EXPO_PUBLIC_*`: those values ship inside the app. If old hook URLs were ever
in a build, regenerate them in Zapier.

## 2. AI assistant

`src/services/llmService.ts` → `SupabaseAIProvider` calls the `ai-proxy` edge function
(`supabase/functions/ai-proxy`) with the signed-in person's own session:
```json
{ "context": { "userName": "...", "members": [...], "upcoming": [...] },
  "messages": [{ "role": "user", "content": "Gift ideas for Grandma under $40" }] }
```
The function checks the session and that the caller is in a family, rate-limits each person
(`public.ai_requests`, migration 0013), adds Merrily's system prompt itself, calls an OpenAI-compatible
chat API with a server-held key, and returns `{ "text": string, "actions"?: AssistantAction[] }`.
Actions are checked against the kinds the app knows and are always shown as tap-to-confirm cards.

Setup (once):
1. Run migration `0013_ai_requests.sql`.
2. `supabase secrets set AI_API_KEY=...` (optional: `AI_BASE_URL`, `AI_MODEL`, `AI_MAX_PER_HOUR`, `AI_MAX_PER_DAY`).
3. `supabase functions deploy ai-proxy --no-verify-jwt` (the function checks the session itself, like `send-invite`).
4. Build the app with `EXPO_PUBLIC_AI_ENABLED=true`.
Without step 4 (or when not signed in to a shared family) the helper uses the offline mock.
Never put a model API key in `EXPO_PUBLIC_*`: those values ship inside the app.

To get real token streaming, return Server-Sent Events from the function and read them with
`expo/fetch` in place of the buffered `invoke` call.

## 3. Retailers (Amazon, Target)

`src/services/retailers/` exposes a `RetailerAdapter` interface. What's real today:
- **Link parsing (working):** Amazon ASINs and Target TCINs are detected from pasted URLs.
- **Wishlist import (sandbox):** neither retailer offers a public consumer OAuth API for lists or registries.
  Realistic production paths:
  - Amazon: the Associates program's product APIs (approval required, server-side) for product
    details, plus `EXPO_PUBLIC_AMAZON_ASSOCIATE_TAG` on outbound links.
  - Target: an affiliate network (Impact) product feed for search and deep links.
  - A share-extension so users can "Share → Merrily" from the store apps.
To add a real adapter, implement `connect` and `importWishlist` against your backend and set `mode: 'live'`.

## 4. Device calendar and notifications
- `expo-calendar`: iOS writes to the default calendar; Android uses the primary writable calendar
  or creates a local "Merrily" calendar (and keeps using an older "FamilyHub" one if it exists).
  Permission denied → event stays in-app with a friendly toast.
- `expo-notifications`: local scheduled notifications (date, daily, weekly, monthly, yearly) and an
  Android `family-reminders-still` channel (no vibration; replaces the older `family-reminders` channel). Works in Expo Go and simulators; no push token needed.

## 5. Lovable (companion web)
Suggested Lovable project: **Merrily Invite**. Pages:
- `/join/:code`: shows "Join The Rivera Family", buttons for *Open in app* (`familyhub://join/:code`,
  the app's link scheme) and the App Store / Play Store.
- Optional `/admin`: a read-only family overview once a shared backend exists.
Seed its schema from `src/types/models.ts`, then set `EXPO_PUBLIC_INVITE_BASE_URL` to the deployed URL.

## 6. Auth and backend
Sign-in is Supabase email codes (and family-code guest accounts), in `src/services/cloud/index.ts` (`cloudAuth`).
Spoiler protection and gift-exchange privacy are enforced by row-level security in `supabase/migrations`, not just in the UI.
