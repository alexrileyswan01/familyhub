/**
 * "Who's free?": a 7-day grid with one row per person, worked out on the phone from events the family can
 * already see. Pure (no React Native imports) so scripts/test-logic.ts can check it.
 *
 * What makes someone busy on a day (issue #34, agreed with Claude):
 * - an event that day they answered Going, or are assigned to and haven't answered Maybe or Can't go: busy;
 * - an event that day they answered Maybe: maybe;
 * - Can't go counts as free. All-day events make the whole day busy. Gift deadlines never count.
 * Only free / busy / maybe is ever shown, never event titles.
 *
 * "Mark myself busy" (issue #59, agreed with Claude): a member's own marks count too. Per day the worst of
 * events and marks wins (✕ over ~ over ✓), so a ✕ or ~ day drops out of "Everyone's free". Overlapping marks
 * are allowed and never merged. A "Can't go" answer doesn't cancel a mark on the same day.
 */
import type { BusyMark, BusyStatus, EventRsvp, FamilyEvent } from '../../types/models';

export type Avail = 'free' | 'maybe' | 'busy';
export const AVAIL_MARK: Record<Avail, string> = { free: '✓', maybe: '~', busy: '✕' };
export const AVAIL_LABEL: Record<Avail, string> = { free: 'Free', maybe: 'Maybe busy', busy: 'Busy' };

/** Seven days starting at the start of the given day, plus weekOffset weeks. */
export function weekDays(from: Date, weekOffset = 0): Date[] {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate() + weekOffset * 7);
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

/** Does this event touch this calendar day? All-day events cover their whole day(s). */
export function touchesDay(e: Pick<FamilyEvent, 'start' | 'end' | 'allDay'>, day: Date): boolean {
  const dayStart = day.getTime();
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const s = new Date(e.start);
  const start = e.allDay ? new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime() : s.getTime();
  let end = e.end ? new Date(e.end).getTime() : start + (e.allDay ? 864e5 : 1);
  if (e.allDay && e.end) {
    // All-day end rule: an end exactly at local midnight is exclusive (device-calendar style, so a trip
    // ending "Dec 18 00:00" covers up to Dec 17). Any other end time counts its whole day (inclusive).
    const x = new Date(e.end);
    const midnight = x.getHours() === 0 && x.getMinutes() === 0 && x.getSeconds() === 0 && x.getMilliseconds() === 0;
    end = midnight && x.getTime() > start ? x.getTime() : new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1).getTime();
  }
  return start < dayEnd && end > dayStart;
}

/** One person's status for one event: what their answer (or being assigned) means for the grid. */
export function statusFor(e: Pick<FamilyEvent, 'id' | 'assignedMemberIds'>, memberId: string, rsvps: EventRsvp[]): Avail {
  const answer = rsvps.find((r) => r.eventId === e.id && r.memberId === memberId)?.status;
  if (answer === 'going') return 'busy';
  if (answer === 'maybe') return 'maybe';
  if (answer === 'no') return 'free';
  return e.assignedMemberIds.includes(memberId) ? 'busy' : 'free';
}

const rank: Record<Avail, number> = { free: 0, maybe: 1, busy: 2 };

/** The grid: for each person, one status per day. Busy marks (issue #59) are optional so older callers don't change. */
export function availabilityGrid(events: FamilyEvent[], rsvps: EventRsvp[], memberIds: string[], days: Date[], marks: BusyMark[] = []): Record<string, Avail[]> {
  const counted = events.filter((e) => e.kind !== 'gift-deadline');
  const worse = (acc: Avail, s: Avail) => (rank[s] > rank[acc] ? s : acc);
  const out: Record<string, Avail[]> = {};
  for (const m of memberIds) {
    const mine = marks.filter((x) => x.memberId === m);
    out[m] = days.map((d) => {
      const fromEvents = counted.filter((e) => touchesDay(e, d)).reduce<Avail>((acc, e) => worse(acc, statusFor(e, m, rsvps)), 'free');
      const key = dayKey(d);
      return mine.filter((x) => coversDay(x, key)).reduce<Avail>((acc, x) => worse(acc, x.status), fromEvents);
    });
  }
  return out;
}

// ---- "Mark myself busy" (issue #59) ----

/** Longest mark: to minus from is at most 60 days (the same check the database will have in migration 0023). */
export const MAX_MARK_SPAN = 60;
/** Most marks one person can have that haven't ended yet. */
export const MAX_ACTIVE_MARKS = 100;
/** Marks that ended more than this many days ago are dropped from the phone. */
export const KEEP_PAST_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, '0');
/** A local calendar day as "YYYY-MM-DD", built from local getters (never toISOString, which is UTC). */
export const dayKey = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
/** "YYYY-MM-DD" back to a local Date at midnight. */
export const keyToDate = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
/** Move a day key by n calendar days (safe across month ends and daylight saving). */
export const addDays = (key: string, n: number) => { const d = keyToDate(key); return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
/** Whole calendar days from a to b (b later is positive). */
export const daysBetween = (a: string, b: string) => Math.round((keyToDate(b).getTime() - keyToDate(a).getTime()) / 864e5);
/** Does this mark cover this day? Same-length "YYYY-MM-DD" strings compare in date order. */
export const coversDay = (m: Pick<BusyMark, 'fromDay' | 'toDay'>, key: string) => m.fromDay <= key && key <= m.toDay;

/** Put a range in order and keep it within MAX_MARK_SPAN (the end moves, the start stays). */
export function clampRange(fromDay: string, toDay: string): { fromDay: string; toDay: string } {
  const [f, t] = fromDay <= toDay ? [fromDay, toDay] : [toDay, fromDay];
  return { fromDay: f, toDay: daysBetween(f, t) > MAX_MARK_SPAN ? addDays(f, MAX_MARK_SPAN) : t };
}

/** The newest of this person's marks that covers the day (what tapping that day edits). */
export const markOn = (marks: BusyMark[], memberId: string | undefined, key: string): BusyMark | undefined =>
  memberId ? [...marks].reverse().find((x) => x.memberId === memberId && coversDay(x, key)) : undefined;

/** Marks of one person that haven't ended yet (the ones that count toward MAX_ACTIVE_MARKS). */
export const activeMarks = (marks: BusyMark[], memberId: string, todayKey: string) =>
  marks.filter((x) => x.memberId === memberId && x.toDay >= todayKey);

/** Drop marks that ended more than KEEP_PAST_DAYS ago. */
export const pruneMarks = (marks: BusyMark[], todayKey: string) => marks.filter((x) => x.toDay >= addDays(todayKey, -KEEP_PAST_DAYS));

/** Add or replace a mark by id (replacing keeps its place, so Undo puts it back where it was). */
export function upsertMark(marks: BusyMark[], mark: BusyMark): BusyMark[] {
  return marks.some((x) => x.id === mark.id) ? marks.map((x) => (x.id === mark.id ? mark : x)) : [...marks, mark];
}

/** A real calendar day as "YYYY-MM-DD" (so "2026-13-45" is refused instead of rolling over). */
export const isDayKey = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k) && dayKey(keyToDate(k)) === k;

/** Is this a valid mark to save? */
export const isValidMark = (m: Pick<BusyMark, 'fromDay' | 'toDay' | 'status'>) =>
  isDayKey(m.fromDay) && isDayKey(m.toDay) && m.fromDay <= m.toDay
  && daysBetween(m.fromDay, m.toDay) <= MAX_MARK_SPAN && (m.status === 'busy' || m.status === 'maybe');

/** Would putting this mark in the list go over the cap of upcoming marks? Only checked when it newly becomes upcoming. */
const overCap = (list: BusyMark[], mark: BusyMark, today: string) => {
  if (mark.toDay < today) return false;
  const before = list.find((x) => x.id === mark.id);
  if (before && before.toDay >= today) return false; // already counted
  return activeMarks(list.filter((x) => x.id !== mark.id), mark.memberId, today).length >= MAX_ACTIVE_MARKS;
};

/**
 * The store's save rules, kept pure so they can be tested: your own marks only, a 60-day range, the cap of
 * upcoming marks (also when an old mark is moved into the future), and marks that ended long ago are dropped.
 * Returns the new list and the saved mark, or null when it isn't allowed.
 */
export function saveMarkIn(list: BusyMark[], input: Pick<BusyMark, 'fromDay' | 'toDay' | 'status'> & { id?: string }, meId: string, today: string, newId: string): { list: BusyMark[]; mark: BusyMark } | null {
  const old = input.id ? list.find((x) => x.id === input.id) : undefined;
  if (input.id && (!old || old.memberId !== meId)) return null;
  if (!isDayKey(input.fromDay) || !isDayKey(input.toDay)) return null;
  const mark: BusyMark = { id: old?.id ?? newId, memberId: meId, ...clampRange(input.fromDay, input.toDay), status: input.status };
  if (!mark.id || !isValidMark(mark) || overCap(list, mark, today)) return null;
  return { list: upsertMark(pruneMarks(list, today), mark), mark };
}

/** Undo: put a mark back exactly as it was. Your own only, and never past the cap. */
export function restoreMarkIn(list: BusyMark[], mark: BusyMark, meId: string, today: string): BusyMark[] | null {
  if (mark.memberId !== meId || !isValidMark(mark) || overCap(list, mark, today)) return null;
  return upsertMark(list, mark);
}

/** Remove one of your own marks. */
export function removeMarkIn(list: BusyMark[], id: string, meId: string): { list: BusyMark[]; removed: BusyMark } | null {
  const removed = list.find((x) => x.id === id);
  if (!removed || removed.memberId !== meId) return null;
  return { list: list.filter((x) => x.id !== id), removed };
}

/** "Thu, Dec 17" or "Thu, Dec 17 – Fri, Dec 18". */
export const rangeText = (m: Pick<BusyMark, 'fromDay' | 'toDay'>) => {
  const f = (k: string) => keyToDate(k).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return m.fromDay === m.toDay ? f(m.fromDay) : f(m.fromDay) + ' – ' + f(m.toDay);
};

export type { BusyStatus };

/** Days (by index) when every row shown is free. Needs at least two people to be worth calling out. */
export function everyoneFree(grid: Record<string, Avail[]>, dayCount = 7): number[] {
  const rows = Object.values(grid);
  if (rows.length < 2) return [];
  return Array.from({ length: dayCount }, (_, i) => i).filter((i) => rows.every((r) => r[i] === 'free'));
}

/** Kids and guests (limited editors) see only their own row; everyone else sees the whole family. */
export const visibleMemberIds = (memberIds: string[], meId: string | undefined, limited: boolean) =>
  limited ? memberIds.filter((id) => id === meId) : memberIds;
