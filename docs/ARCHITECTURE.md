# FamilyHub architecture

## Stack
| Concern | Choice | Why |
|---|---|---|
| App runtime | Expo SDK 54 + React Native, TypeScript (strict) | One codebase for iOS and Android, runs in Expo Go |
| Navigation | `expo-router` (file-based) with a bottom tab group | Native stack/tab conventions on both platforms, deep links for invites |
| State | `zustand` + `persist` → AsyncStorage | Small, typed, no boilerplate; easy to replace with a backend sync later |
| Animation | `react-native-reanimated` + `react-native-svg` | 60fps wheel spin and card flips on the UI thread |
| Device | `expo-calendar`, `expo-notifications`, `expo-haptics`, `expo-clipboard`, `expo-sharing` | Wrapped in `src/services/*` with permission flows and fallbacks |
| Dates | `date-fns` | Tree-shakable, immutable |

## Folder structure
```
app/                         # Routes only (thin wrappers around feature screens)
  _layout.tsx                # Root stack, auth gate, notification init
  (auth)/sign-in.tsx
  (tabs)/_layout.tsx         # Bottom tabs: Home · Calendar · Gifting · Helper · Games
  (tabs)/index.tsx | calendar.tsx | gifting.tsx | assistant.tsx | games.tsx
  family.tsx  reminders.tsx  connected-accounts.tsx  join/[code].tsx
  gifting/[groupId].tsx  shuffle/[groupId].tsx
  games/trivia.tsx | memory.tsx | emoji.tsx
src/
  types/models.ts            # User, FamilySpace, FamilyInvite, FamilyEvent, ReminderItem,
                             # GiftingGroup, GiftIdea, ConnectedRetailerAccount, GiftAssignment,
                             # ChatMessage, GameSession
  theme/                     # Warm palette, type scale, spacing, 48pt touch targets
  components/                # Screen, Card, Button, Field, Chip, Avatar, EmptyState, Sheet
  store/appStore.ts          # Single persisted store, grouped by feature
  data/seed.ts               # "Load Sample Family" data (the Rivera family)
  services/
    authService.ts           # AuthProvider interface + mock (Supabase/Firebase drop-in)
    calendarService.ts       # expo-calendar, iOS/Android differences, mock fallback
    notificationService.ts   # expo-notifications, Android channel, permission flow
    zapierService.ts         # Webhook dispatcher with dry-run fallback
    llmService.ts            # LLMProvider interface: RemoteProxyProvider + MockProvider
    retailers/               # RetailerAdapter interface: amazon, target, mock sandbox
    haptics.ts
  features/
    auth/  family/  home/  calendar-reminders/  gifting/
    shuffle-wheel/           # derangement.ts (pure), ShuffleWheel.tsx (SVG), ShuffleScreen.tsx
    ai-assistant/            # AssistantScreen + action cards that write to the store
    games/                   # Hub, Trivia/Would-You-Rather, Memory Match, Emoji Guess
scripts/test-logic.ts        # Node-run tests for derangement + retailer URL parsing
```

## Data flow
Screens → `useAppStore` actions → (optional) services for device or external side effects.
Services never import screens; every external service has a mock path, so the app works
offline, in Expo Go and on simulators with no keys configured.

## Spoiler protection
`GiftIdea.forMemberId` marks the recipient. When `forMemberId === currentUser.id`, the UI
hides claim status and who claimed it, and shows "Shh… surprises hidden". In production this
must also be enforced server-side (row-level security), because a client-side check can be bypassed.

## Gift exchange privacy
The draw is computed locally (`derangement.ts`, a randomized backtracking search that respects
no-self and exclusion pairs). Each member reveals their match with a press-and-hold behind a
"pass the phone" screen. With a backend, store each assignment so only its giver can read it.

## Where Lovable and Zapier fit
- **Zapier = automation edge.** The app POSTs small typed payloads to Zapier Catch Hooks
  (`invite.send`, `event.sync`, `reminder.dispatch`). Zapier fans out to Gmail/SMS, Google
  Calendar/Sheets, etc. No hook URL configured → dry-run (logged, toast says "simulated").
- **Lovable = companion web surface.** A small web page for invite links
  (`/join/:code`) that shows the family name and deep-links into the app or the app stores,
  plus an optional admin view. It shares `src/types/models.ts` as the schema contract.
  The Expo codebase does not depend on Lovable at all.
