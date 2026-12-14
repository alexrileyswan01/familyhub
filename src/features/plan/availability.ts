/**
 * "Who's free?": a 7-day grid with one row per person, worked out on the phone from events the family can
 * already see. Pure (no React Native imports) so scripts/test-logic.ts can check it.
 *
 * What makes someone busy on a day (issue #34, agreed with Claude):
 * - an event that day they answered Going, or are assigned to and haven't answered Maybe or Can't go: busy;
 * - an event that day they answered Maybe: maybe;
 * - Can't go counts as free. All-day events make the whole day busy. Gift deadlines never count.
 * Only free / busy / maybe is ever shown, never event titles.
 */
import type { EventRsvp, FamilyEvent } from '../../types/models';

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

/** The grid: for each person, one status per day. */
export function availabilityGrid(events: FamilyEvent[], rsvps: EventRsvp[], memberIds: string[], days: Date[]): Record<string, Avail[]> {
  const counted = events.filter((e) => e.kind !== 'gift-deadline');
  const out: Record<string, Avail[]> = {};
  for (const m of memberIds) {
    out[m] = days.map((d) => counted.filter((e) => touchesDay(e, d))
      .reduce<Avail>((acc, e) => { const s = statusFor(e, m, rsvps); return rank[s] > rank[acc] ? s : acc; }, 'free'));
  }
  return out;
}

/** Days (by index) when every row shown is free. Needs at least two people to be worth calling out. */
export function everyoneFree(grid: Record<string, Avail[]>, dayCount = 7): number[] {
  const rows = Object.values(grid);
  if (rows.length < 2) return [];
  return Array.from({ length: dayCount }, (_, i) => i).filter((i) => rows.every((r) => r[i] === 'free'));
}

/** Kids and guests (limited editors) see only their own row; everyone else sees the whole family. */
export const visibleMemberIds = (memberIds: string[], meId: string | undefined, limited: boolean) =>
  limited ? memberIds.filter((id) => id === meId) : memberIds;
