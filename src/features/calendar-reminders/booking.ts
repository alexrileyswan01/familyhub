/**
 * RSVPs and sign-up slots on events (the "bookable calendar"). Pure helpers with no React Native
 * imports, so scripts/test-logic.ts can check them in Node.
 *
 * Who may do what (mirrors migration 0020):
 * - Everyone in the family answers an RSVP for themselves only.
 * - Everyone can claim an open slot for themselves and let go of their own.
 * - The host side (adding, renaming, removing and freeing slots) follows the event's edit rule:
 *   adults and admins on any shared event, kids and guests only on events they created.
 */
import type { EventRsvp, EventSlot, RsvpStatus } from '../../types/models';

export const RSVP_OPTIONS: { id: RsvpStatus; label: string; emoji: string }[] = [
  { id: 'going', label: 'Going', emoji: '🙌' },
  { id: 'maybe', label: 'Maybe', emoji: '🤔' },
  { id: 'no', label: 'Can’t go', emoji: '😢' },
];

/**
 * Events people can RSVP to and sign up for: plans, birthday parties and holiday gatherings the family added.
 * A gift deadline is only a date to remember, not something to attend.
 */
export const isBookableKind = (kind: string) => kind !== 'gift-deadline';

export interface RsvpSummary { going: string[]; maybe: string[]; no: string[]; mine?: RsvpStatus }

/** Who said what on one event, in the family's member order. */
export function summarizeRsvps(rsvps: EventRsvp[], eventId: string, meId?: string, memberOrder: string[] = []): RsvpSummary {
  const rank = (id: string) => { const i = memberOrder.indexOf(id); return i < 0 ? 999 : i; };
  const mine = rsvps.filter((r) => r.eventId === eventId);
  const pick = (s: RsvpStatus) => mine.filter((r) => r.status === s).map((r) => r.memberId).sort((a, b) => rank(a) - rank(b));
  return { going: pick('going'), maybe: pick('maybe'), no: pick('no'), mine: mine.find((r) => r.memberId === meId)?.status };
}

/** Tapping your current answer again clears it; tapping another one switches to it. */
export const nextRsvp = (current: RsvpStatus | undefined, tapped: RsvpStatus): RsvpStatus | null => (current === tapped ? null : tapped);

/** Put (or clear) one person's answer, keeping everyone else's. */
export function applyRsvp(rsvps: EventRsvp[], eventId: string, memberId: string, status: RsvpStatus | null): EventRsvp[] {
  const rest = rsvps.filter((r) => !(r.eventId === eventId && r.memberId === memberId));
  return status ? [...rest, { eventId, memberId, status }] : rest;
}

/** One event's slots, in the host's order. */
export const slotsFor = (slots: EventSlot[], eventId: string) =>
  slots.filter((s) => s.eventId === eventId).sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));

export interface SlotSummary { total: number; open: number; mine: number }
export function summarizeSlots(slots: EventSlot[], eventId: string, meId?: string): SlotSummary {
  const list = slots.filter((s) => s.eventId === eventId);
  return { total: list.length, open: list.filter((s) => !s.claimedById && !s.claimedByGuest).length, mine: list.filter((s) => meId && s.claimedById === meId).length };
}

export type SlotAction = 'claim' | 'release' | 'free' | 'none';
/**
 * What the button on a slot does for this person:
 * claim an open one, release your own, free someone else's (the host), or nothing (taken by someone else).
 */
export function slotAction(slot: EventSlot, meId: string | undefined, isHost: boolean): SlotAction {
  if (!meId) return 'none';
  if (slot.claimedByGuest) return isHost ? 'free' : 'none'; // a guest took it through the guest link
  if (!slot.claimedById) return 'claim';
  if (slot.claimedById === meId) return 'release';
  return isHost ? 'free' : 'none';
}

/** Turn a pasted list ("Main dish, Dessert\nDrinks") into clean slot labels: trimmed, no blanks or repeats, 80 chars max. */
export function parseSlotLabels(text: string, existing: string[] = []): string[] {
  const seen = new Set(existing.map((s) => s.trim().toLowerCase()));
  const out: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    // drop list markers ("- ", "• ", "1. ", "2) ") but keep labels that start with a number, like "9:00"
    const label = raw.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim().slice(0, 80);
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push(label);
  }
  return out;
}

/** Ready-made slot lists the host can start from. */
export const SLOT_TEMPLATES: { id: string; label: string; emoji: string; slots: string[] }[] = [
  { id: 'potluck', label: 'Potluck', emoji: '🥘', slots: ['Main dish', 'Side dish', 'Salad', 'Dessert', 'Drinks', 'Plates & cups'] },
  { id: 'carpool', label: 'Carpool', emoji: '🚗', slots: ['Drop-off', 'Pick-up'] },
  { id: 'snacks', label: 'Snack weeks', emoji: '🍎', slots: ['Week 1', 'Week 2', 'Week 3', 'Week 4'] },
  { id: 'oneonone', label: '1:1 times', emoji: '🗣️', slots: ['9:00', '9:15', '9:30', '9:45', '10:00'] },
];

/** A short line for the event card: "3 going · 1 maybe · 2 slots open". */
export function bookingLine(r: RsvpSummary, s: SlotSummary): string {
  const parts: string[] = [];
  if (r.going.length) parts.push(r.going.length + ' going');
  if (r.maybe.length) parts.push(r.maybe.length + ' maybe');
  if (s.total) parts.push(s.open ? s.open + (s.open === 1 ? ' slot open' : ' slots open') : 'all slots taken');
  return parts.join(' · ');
}
