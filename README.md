# 🏡 FamilyHub

A warm family hub for iOS and Android, built with Expo, React Native and TypeScript. It covers a shared
calendar, reminders, gifting groups with spoiler-safe wishlists, a Secret Santa shuffle wheel, an AI helper and
pass-and-play games.

## Quick start
```bash
npm install
npx expo install --fix      # aligns native package versions with your installed Expo SDK
cp .env.example .env        # optional: everything runs in mock mode without it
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
| **Family** | Members and roles (Admin, Member, Kid-friendly), invite code, share link, email/SMS invites via Zapier |

## Architecture
See **docs/ARCHITECTURE.md** for the folder layout, data flow and how Lovable and Zapier fit in, and
**docs/INTEGRATIONS.md** for Zapier, AI proxy, retailer, calendar and notification setup.

## Honest limits of this scaffold
- Data lives on-device (AsyncStorage). Multi-device sync needs a backend; the models are ready for one.
- Join codes resolve locally until that backend exists.
- Amazon and Target wishlist import runs on sandbox data. Neither offers a public consumer wishlist API (see docs).
- Spoiler protection is enforced in the UI. Enforce it server-side too once you have a backend.
