# Merrily: section audit and feature ideas

Internal planning doc (not part of the public GitHub Pages site in `docs/`).
Audience: families first, then friend groups and small teams of coworkers who share plans.
Written Dec 13, 2026 alongside the bookable calendar PR (RSVPs and sign-up slots).

Screenshots of the current screens (web build, sample family) and the mockups live on the build box in
`/workspace/merrily-redesign/audit/` (`screens/current-*.png`, `screens/booking-*.png`, `mockups.png`).

## What already exists (so we don't re-propose it)
- Birthdays from member profiles appear on the calendar automatically.
- Wishlist claims and "bought" are hidden from the recipient (separate `gift_claims` table with RLS).
- Events can be copied to the phone's own calendar, one at a time.
- To-dos have repeat rules and local alerts on the phone.
- New in this PR: RSVP (Going / Maybe / Can't go) and sign-up slots on events.

## Ranked ideas
Impact: how much it helps families, friends and coworkers week to week. Effort: S = a day or two, M = about a week, L = several weeks.
Ordered by impact first, then by effort, so the top of the list is the best value.

| # | Idea | Section | Impact | Effort |
|---|------|---------|--------|--------|
| 1 | "Needs your answer" on Home | Home | High | S |
| 2 | Who's free? (shared availability) and Find a time (date poll) | Plan | High | M |
| 3 | RSVP link for people without the app | Plan, Invites | High | M |
| 4 | Reminders before events | Plan | High | S |
| 5 | Recurring events | Plan | High | M |
| 6 | Weekly digest notification | Notifications | Med-High | M |
| 7 | Calendar subscription (ICS feed) | Plan, Settings | Medium | M |
| 8 | Several circles (family, friends, work) with a switcher | Family, Settings | High | L |
| 9 | Birthday autopilot | Plan, Gifts | Medium | S |
| 10 | Helper works offline | Family Helper | Medium | S |
| 11 | Group gift chip-in | Gifts, Wishlists | Medium | M |
| 12 | Chore rotation and kid stars | To-dos | Medium | M |
| 13 | Event location, map link and "running late" | Plan | Medium | S |
| 14 | Notification settings and quiet hours | Settings | Low-Med | S |

### 1. "Needs your answer" on Home (High, S)
Home's hero card currently shows a to-do called "RSVP to the Chen holiday party". Now that RSVP is real, Home should show
events you haven't answered, with Going / Maybe / Can't buttons right on the card, plus a line like "Drive home still needs
someone" when a slot is open. It's pure app work on top of this PR: no schema change. (Mockup: right phone in `mockups.png`.)

### 2. Who's free? and Find a time (High, M)
A week grid with one row per person, green for free and coral for busy, built from events they're assigned to or said
Going to. It also gets an "Everyone's free" callout and a "Plan something that day" button. Find a time lets the host
offer 2 to 4 candidate dates; people vote and the winner becomes the event. The vote can reuse the `event_slots`
idea, with one slot per date and many claims, so it needs one small table `event_date_votes`. This is the
feature friend groups and coworkers ask for most. (Mockup: left phone.)

### 3. RSVP link for people without the app (High, M)
Aunt Lucy, a neighbor or a coworker can open a link in any browser, answer the RSVP and claim a dish without making an account.
The same pattern as the gift exchange match links: a token per event, a security-definer function, and a page on the
existing GitHub Pages site. It needs care: rate limits, a guest name, tokens that expire, and the host can turn it off.
(Mockup: middle phone.)

### 4. Reminders before events (High, S)
"Remind me 1 hour / 1 day before" on events, and an automatic "You're bringing Flan tomorrow" for claimed slots. The
local-notification code for to-dos (`notificationService`, `reminderAlerts`) can be reused; it stays on the phone, so no server work.

### 5. Recurring events (High, M)
Weekly soccer practice, monthly book club, every-other-week 1:1s. To-dos can repeat but events can't. Add a
`recurrence` column (and optional end date) to `events`, and expand repeats in `buildAgenda`. RSVPs and slots
would apply per occurrence, keyed by event and date. That's the tricky part, so start with "RSVP applies to the series".

### 6. Weekly digest notification (Med-High, M)
A Sunday evening push: "This week: 4 plans, 2 birthdays, 3 to-dos for you, 1 open slot at the holiday dinner". It needs
Expo push tokens saved per member and a scheduled edge function. That's live Supabase work, so it needs approval.

### 7. Calendar subscription (Medium, M)
A private `webcal://` link per person that Google, Apple or Outlook calendars subscribe to, so the family calendar
shows up next to work meetings. It's an edge function that returns an ICS file for a secret token, and the person can reset the
link in Settings. This is better than today's copy-one-event-at-a-time option.

### 8. Several circles with a switcher (High, L)
The same person is in "Rivera family", "Book club" and "Design team". The database already allows several memberships
(`pickMembership`); the app shows one. Add a circle switcher in the header, a color per circle, and an
"All circles" calendar view. It's the biggest change for the friends and coworkers audience, so it's worth a design pass first.

### 9. Birthday autopilot (Medium, S)
Two weeks before someone's birthday, offer one tap to "start a gift group" and "plan a party". The party is pre-filled
with sign-up slots (cake, decorations, card). It uses only existing pieces.

### 10. Helper works offline (Medium, S)
When the AI is unavailable the Helper tab shows only "Helper isn't available right now" (see
`screens/current-09-family-helper.png`). Show the suggestion chips and quick actions (add event, to-do, gift idea)
anyway, using the offline intent parser that already exists (`mockReply` / `parseWhen`).

### 11. Group gift chip-in (Medium, M)
On a big wishlist item, "I'm in for $20" from several people, with a progress bar toward the price, still hidden from
the recipient. It extends `gift_claims` into contributions.

### 12. Chore rotation and kid stars (Medium, M)
A repeating to-do whose assignee rotates (Leo, Ava, Leo...), and a small star count for kids who tick theirs off. It
fits the existing rule that kids can tick off what's assigned to them.

### 13. Event location, map link and "running late" (Medium, S)
Add a location field with an "Open in Maps" button, and a "Running 10 min late" button that pings people who said Going.

### 14. Notification settings and quiet hours (Low-Med, S)
Settings has appearance and account only. Add per-type toggles (events, to-dos, gift exchange, digest) and quiet hours.
This becomes more important once 4 and 6 land.

## Fixed along the way (in this PR)
- **Family holiday plans were hidden.** Plan's "Coming up" and Home showed at most two holiday items, and a holiday
  gathering the family added (for example "Holiday dinner at Grandma's", kind Holiday) counted toward that cap. Near Christmas
  it disappeared behind Christmas Eve and Christmas. Now only the app's own calendar holidays are capped.

## Bookable calendar (this PR), for reference
- **RSVP:** Going / Maybe / Can't go on any family event, birthday party or holiday gathering (not on gift deadlines).
  Tap your answer again to clear it. Faces of the people going replace the assignee faces on the event card.
- **Sign-up slots:** the host adds slots, typed or from templates (Potluck, Carpool, Snack weeks, 1:1 times). Anyone claims an
  open one with "I'll take it" or releases their own, and the host can free or remove any.
- **Rules (migration 0020, enforced in the database):** everyone answers only for themselves and claims only for themselves.
  Managing slots follows the event edit rule from 0018, so kids and guests manage slots only on events they created, yet they
  can RSVP and claim on anyone's event. Claims go through `claim_event_slot()`, so two people can't take the same slot.
