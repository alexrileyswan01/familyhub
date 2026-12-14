# Several circles: design doc (step 0)

Internal design doc, not part of the public GitHub Pages site in `docs/`. It's for issue #37.
Written 2026-12-14 by Grok Bot, from the consensus with Claude in #37. **No code, no migration, and no live Supabase change come with this doc.**
Every decision marked **Alex** needs his OK before any build PR.

## 1. Goal
One person can be in a family, a friend group and a work team, and see each one, or all of them together, without one circle ever seeing another circle's items.

## 2. What exists today
- **The database already allows several memberships.** `members` is unique per `(family_id, user_id)`, not per person.
- **The app shows one membership.** `src/services/cloud/pickFamily.ts` → `pickMembership(rows, preferFamilyId)` picks the family already on this phone, or else the oldest membership.
- **The store holds one family.** `src/store/appStore.ts` has a single `family` and `famId()` (about 12 call sites). Every create (events, reminders, invites, gift groups, slots) stamps `familyId: famId()`.
- **Row-level security is per family.** RLS uses `private.is_member(fam)`, `private.is_admin(fam)` and `private.is_limited_editor(fam)` (0018). Roles are `admin | member | kid` on the membership row, so roles are already per circle.
- **Realtime is per family.** `useCloudSync` subscribes per family.

## 3. Plan in steps
| Step | What | Data path | Schema change |
|---|---|---|---|
| 0 | This doc | – | – |
| 1 | **Circle switcher**: a pill in the Home and Plan header opens a glass sheet listing your circles, plus "Start or join a circle". One circle at a time. | Same single-circle store. Switching = reload with `preferFamilyId` | Yes, `circle_type` (see 5) |
| 2 | **"All circles" week**: a merged, read-only week view with a colour, label and shape per circle, and overlap Heads-up | New per-circle fetch and an on-device merge | No |
| 3 | Per-circle notification settings and a global mute | On device | No |

Step 1 is useful on its own and keeps the risky part (merging) out until the switcher is proven.

- **Step 1 scope also includes: switching never cancels another circle's local alerts** (see 6a).
- Step 3 may move **before** step 2, because overlap alerts matter more once circles merge. (Alex)

## 4. Privacy rules (non-negotiable)
1. **No server view joins across circles.** "All circles" is built **on the device** from separate per-circle fetches, and each fetch goes through that circle's own RLS. One policy mistake in a cross-circle view could leak one circle into another, so we never build one.
2. **"All circles" is visible only to the signed-in person** and holds only what they can already read in each circle. It never shows gift data (ideas, claims or draws), kid-only data or private items.
3. **Permission checks use the role of the item's own circle**, never the active circle's role. This matters most in "All circles", where one screen mixes circles where you hold different roles.
4. **Heads-up overlaps** show other-circle titles only inside the app. Any notification says "Overlaps with another circle", never a work title on a family lock screen.
5. **Reminders and alerts** carry their own circle's name and details only.

## 5. Circle types and kids
- **Add `families.circle_type`** as `text not null default 'family' check (circle_type in ('family','friends','work','other'))`. Existing rows become `family`.
- **Kid role only in family circles.** This is enforced in the database (a trigger or check on `members` that rejects `role = 'kid'` unless the circle is a family). Hiding it in the UI isn't enough.
- **The type can't change after creation.** Turning a family into "Work" would strand kid data. (Alex)
- **Children's accounts can't join friends or work circles.** Their join is refused on the server. (Alex)
- **How it's enforced:**
  - A `BEFORE INSERT OR UPDATE OF role, family_id` trigger on `members` reads `families.circle_type`. It rejects `kid` outside family circles and refuses a child's join to a non-family circle. RLS can't validate one table against another, and a `SECURITY DEFINER` function would bypass it.
  - A trigger on `families` raises if `circle_type` changes, and UPDATE on that column is revoked from `authenticated`.
  - The same trigger checks the caps (section 8) under a lock, so two joins at once can't pass the 50-member cap.
  - Every existing path that writes `members` must still pass: join by code, `delete_account_data` and the 0018 edit rules. Add cases to `supabase/tests/kid_guest_edit_test.sql`.

**What each circle type shows:**

| Type | Home / Plan / RSVP / slots | Gifts and gift exchange | Kid role and kid tools |
|---|---|---|---|
| family | yes | yes | yes |
| friends | yes | (Alex: decision 11) | no |
| work | yes | (Alex: decision 11) | no |
| other | yes | (Alex: decision 11) | no |

## 6. Active circle, links and switching
- The last active circle id is saved per device, as `preferFamilyId` is today. If it's gone, `pickMembership` falls back to the oldest membership.
- Joining by invite or deep link switches explicitly to that circle. A link never opens a circle you aren't in.
- **Switching clears state:** cached lists, drafts, open sheets, pending inserts and the old circle's realtime subscription are cleared *before* the new circle's data shows. Then a work screen can't flash family items. The single `famId()` is the likely source of this bug, so it gets direct tests.
- **Gaps Claude found in `appStore.ts` and `useCloudSync.ts`:**
  - **a. Local alerts (most important).** `applySnapshot` treats reminders missing from a new snapshot as gone and cancels their alerts. After a switch, every alert from the old circle would be cancelled. The "gone" diff must compare reminders within the same `family.id` only.
  - **b. Per-user carry-overs.** `themeByUser` and the placeholder logic are keyed on member id, which differs per circle. Key appearance on the auth user id, so it doesn't reset per circle.
  - **c. In-flight writes.** `pendingInserts` and `pendingDeletes` are module-level, and writes read `famId()` late. Capture `famId()` at the start of each action, and add a switch epoch that drops old-circle responses.
  - **d. Stale fetches.** Ignore any snapshot whose `family.id` isn't the current target, because two quick switches can return out of order.
  - **e. Realtime.** Remove the old channel fully before the new snapshot shows, and test late events from the old channel.
  - **f. Persisted cache.** `persist` keeps `events`, `ideas` and `assignments` on disk. Leaving or being removed must purge that circle's cached rows.
  - **g. Sign-out and account deletion** clear every circle's data and alerts.

## 7. Leaving, removal and deletion
- If you're removed from, or leave, the active circle, fall back to the next circle with no flash of the old data. With no circles left, go to family setup.
- **Deleting a circle:** only an admin can delete one, and it deletes all its items (the existing cascade). The last admin leaving hands admin over the way `delete_account_data` already does. (Alex: confirm the same rule for "leave".)

## 8. Limits and moderation
- **Caps:** 8 circles per person and 50 members per circle, checked on the server. (Alex: confirm the numbers.)
  - The numbers are constants in one database function, so a change is a one-line migration.
  - Existing users over a cap are grandfathered, not failed.
  - Decide whether pending invites count toward 50.
  - The error shows in plain language in the app.
- **Moderation:** friend and work circles bring moderation and age questions (reporting a member, an admin removing someone).
- **App Store rating:** the store age rating or "kids" positioning may change once non-family circles exist. **This blocks step 1**, because step 1 introduces the non-family types (decision 4).

## 9. Accessibility and design
- Each circle colour is paired with its name or initial and a distinct shape (● ▲ ■ ◆), with contrast checked in light and dark mode.
- Pastel Liquid Glass sheet, calm fade or slide, no haptics, no bounce. The orbit logo and app icon don't change.

## 10. Test plan
- **Logic tests** in `scripts/test-logic.ts` (pure, no Expo):
  - preferred circle gone
  - two circles with the same `created_at`
  - kid-role check per circle type
  - "All circles" merge drops gift and kid-only items
  - permission uses the item's circle role
- **Policy tests** in `supabase/tests/`, run on a local or branch database, **never the live project**:
  - a work member can't read family rows
  - a kid can't join a work circle
  - `circle_type` can't be updated
- **Device test:** switch circles quickly while offline, then online, and check that nothing from the old circle flashes.

## 11. Live Supabase work (Alex approves and applies)
- **Step 1 migration:** `circle_type` plus the kid-role check, the server caps and the child-join refusal. The app checks the column exists and falls back to "family" when it's missing, so the app can ship first.
- **Steps 2–3:** no schema change.
- **Old app builds:** an old build that doesn't know `circle_type` creates families through the existing RPC, which gets the `family` default, and joins any circle by code as a `member`. Both are fine, but test them before release.

## 12. Decisions for Alex
1. Can a circle's type change later? (Proposed: no.)
2. Block children's accounts from friends and work circles. (Proposed: yes.)
3. The caps: 8 circles per person, 50 members per circle.
4. **(Blocks step 1)** The App Store age-rating stance once non-family circles exist.
5. Whether "leave" uses the same admin hand-over rule as account deletion.
6. Whether the current naming ("family" in the database, "circle" in the UI) stays, or the UI says "group".
7. **Identity:** the same name and photo in every circle, or a different name per circle (already possible, because member rows are per circle)?
8. **Invites:** who can invite in friends and work circles (admin only or any member), and can invite links be revoked?
9. **Notification defaults:** is a new circle on or muted, and does the global mute override every circle?
10. **Privacy:** `delete_account_data` must cover every circle (it loops over all memberships today), and the privacy policy and store answers must mention circles.
11. **Gifting in non-family circles:** allowed (a work Secret Santa) or family only?
12. **What "All circles" shows:** RSVPs and slots visible? Do "private" events exist?
