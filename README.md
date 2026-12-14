# Merrily

**Your family, all in one orbit.**

Merrily is a warm, shared home base where your family plans, remembers, gives gifts and plays together.
It runs on iOS and Android and is built with Expo, React Native, TypeScript and Supabase. It covers a shared
calendar, reminders, gifting groups with spoiler-safe wishlists, a gift exchange shuffle wheel for any occasion, an AI helper and
pass-and-play games.

> The repository is still named `familyhub`, the app's earlier working name.

## Quick start
```bash
npm install
npx expo install --fix      # aligns native package versions with your installed Expo SDK
cp .env.example .env        # optional: the app already points at the Merrily Supabase project
npx expo start              # press i (iOS) or a (Android), or scan with Expo Go
npm run test:logic          # draw-names, link parsing and assistant intent tests (Node 22+)
```
On the sign-in screen, tap **Explore the sample family** to load the Rivera family. Every screen then has data.

## What's inside
| Tab / screen | Highlights |
|---|---|
| **Home** | Greeting, quick actions, "ready to spin" banner, upcoming events and birthdays, to-dos |
| **Calendar** | Month grid with colored dots, agenda, add/edit events, assign members, optional copy to the phone's calendar. Birthdays from profiles appear automatically |
| **Reminders** | Personal or shared, assignees, repeat rules, local notifications, filters |
| **Gifting** | Groups by occasion, per-member wishlists, claim / bought tracking that **stays hidden from the recipient**, product-link detection, connected stores (sandbox) |
| **Shuffle** | Animated SVG wheel, no-self and exclusion-pair rules, budget cap, pass-the-phone press-and-hold reveal |
| **Helper** | Streaming chat, suggestion chips, action cards (add reminder, event, group or idea), mock brain offline |
| **Games** | Trivia (including auto-generated *family* questions) and Would You Rather, Memory Match with 3D flips, Emoji Guess |
| **Family** | Members and roles (Admin, Member, Kid-friendly), join with a family code and your name, share link, email/SMS invites |
| **Account** | In-app "Delete my account" |

## Backend
Merrily uses **Supabase** as its shared family backend, so data syncs across everyone's phones.
- `supabase/migrations`: database schema and security rules
- `supabase/functions`: edge functions
- `supabase/tests`: backend tests

The publishable key is safe to ship in the app; the database's security rules decide who sees what.
See **docs/BACKEND.md** for setup.

## Architecture
See **docs/ARCHITECTURE.md** for the folder layout and data flow, and **docs/INTEGRATIONS.md** for the
AI proxy, retailer, calendar, notification and invite setup.

## Known limits
- Amazon and Target wishlist import runs on sandbox data. Neither offers a public consumer wishlist API (see docs).
- The AI helper needs the `ai-proxy` Supabase edge function (see `docs/INTEGRATIONS.md`) and `EXPO_PUBLIC_AI_ENABLED=true`; without them, it uses an offline mock.
- A privacy policy page is still to come before App Store and Google Play submission.
