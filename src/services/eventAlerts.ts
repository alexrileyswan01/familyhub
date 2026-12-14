import type { EventRsvp, EventSlot, FamilyEvent, ID } from '@/types/models';

/**
 * Event alerts ("remind me before" and "you're bringing flan tomorrow"): which local alerts this phone
 * should have for events, worked out from the family's events, RSVPs and slots plus this phone's own choices.
 * Pure (no Expo imports) so it runs in the logic tests; notificationService does the scheduling.
 *
 * Everything here is per person and stays on the phone: the choices live in on-device storage, never in Supabase.
 */

/** Tag in an event alert's notification data, so a sync only ever touches its own alerts (to-dos use 'reminder'). */
export const EVENT_ALERT_KIND = 'event-alert';

/** How long before an event to remind. Off by default; each person picks per event. */
export type EventLead = 'off' | 'at' | '1h' | '1d';
export const EVENT_LEADS: { id: EventLead; label: string }[] = [
  { id: 'off', label: 'Off' }, { id: 'at', label: 'At the time' }, { id: '1h', label: '1 hour before' }, { id: '1d', label: '1 day before' },
];

export interface EventAlertPrefs {
  /** Per event: when to remind me. Missing = off. */
  leads: Record<ID, EventLead>;
  /** "You're bringing ... tomorrow" the evening before, for slots I claimed. */
  slots: boolean;
  /** Move alerts that would land in quiet hours to the end of quiet hours. */
  quiet: boolean;
  quietStart: number; // hour, 0-23
  quietEnd: number; // hour, 0-23
  /** Show event titles and slot names on the lock screen. Off: generic wording. */
  details: boolean;
}
export const DEFAULT_EVENT_ALERT_PREFS: EventAlertPrefs = { leads: {}, slots: true, quiet: true, quietStart: 22, quietEnd: 7, details: false };

/** Hour used for all-day events ("at the time" means 9 AM that day) and for the evening-before slot alert. */
const ALL_DAY_HOUR = 9;
const SLOT_EVENING_HOUR = 18;
/** Only schedule this far ahead; the rest is filled in on a later app open. */
export const EVENT_ALERT_DAYS = 45;
/** iOS keeps at most 64 pending local alerts and silently drops the rest. To-dos come first, events share what's left. */
export const ALERT_LIMIT = 60;
export const MAX_EVENT_ALERTS = 30;

export interface DesiredEventAlert {
  key: string; // event:<id>:lead or event:<id>:slot:<slotId>
  eventId: ID;
  at: number; // ms
  title: string;
  body: string;
  sig: string;
}

/** When an event alert should fire, before quiet hours. "1 day before" is the same wall-clock time the day before (not minus 24h). */
export function leadTime(e: Pick<FamilyEvent, 'start' | 'allDay'>, lead: Exclude<EventLead, 'off'>): Date {
  const s = new Date(e.start);
  const d = e.allDay ? new Date(s.getFullYear(), s.getMonth(), s.getDate(), ALL_DAY_HOUR) : new Date(s);
  if (lead === '1h' && !e.allDay) d.setHours(d.getHours() - 1);
  if (lead === '1d') d.setDate(d.getDate() - 1);
  return d;
}

/**
 * Quiet hours: an alert inside them moves to the end of quiet hours (default 7 AM) instead of being dropped.
 * If that would be at or after the event itself, it is dropped (null): a reminder after the start is no use.
 */
export function applyQuietHours(at: Date, eventStart: Date, prefs: Pick<EventAlertPrefs, 'quiet' | 'quietStart' | 'quietEnd'>): Date | null {
  if (!prefs.quiet || prefs.quietStart === prefs.quietEnd) return at;
  const h = at.getHours() + at.getMinutes() / 60;
  const wraps = prefs.quietStart > prefs.quietEnd; // e.g. 22 -> 7
  const inQuiet = wraps ? h >= prefs.quietStart || h < prefs.quietEnd : h >= prefs.quietStart && h < prefs.quietEnd;
  if (!inQuiet) return at;
  const moved = new Date(at.getFullYear(), at.getMonth(), at.getDate(), prefs.quietEnd);
  if (wraps && h >= prefs.quietStart) moved.setDate(moved.getDate() + 1);
  return moved.getTime() < eventStart.getTime() ? moved : null;
}

const clock = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const isTomorrow = (at: Date, start: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1).toDateString() === start.toDateString();

/** The words on the alert. With details off, nothing about the event shows on the lock screen. */
export function leadText(e: Pick<FamilyEvent, 'title' | 'start' | 'allDay'>, lead: Exclude<EventLead, 'off'>, at: Date, details: boolean) {
  if (!details) return { title: 'Merrily', body: 'You have a family event coming up. Open Merrily to see it.' };
  const start = new Date(e.start);
  const body = e.allDay
    ? (isTomorrow(at, start) ? 'Tomorrow' : 'Today')
    : lead === 'at' ? 'Starting now'
    : isTomorrow(at, start) ? 'Tomorrow at ' + clock(start)
    : at.toDateString() === start.toDateString() ? 'Today at ' + clock(start) : start.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ' at ' + clock(start);
  return { title: e.title, body };
}
export function slotText(slotLabel: string, e: Pick<FamilyEvent, 'title'>, details: boolean) {
  if (!details) return { title: 'Merrily', body: 'You have something to bring tomorrow. Open Merrily to see it.' };
  return { title: 'You’re bringing ' + slotLabel + ' tomorrow', body: 'For ' + e.title };
}

/**
 * The alerts this phone should have. An event gets:
 * - a lead alert when I picked a time for it, unless I answered Can't go;
 * - a slot alert the evening before for each slot I claimed (if slot alerts are on), unless I answered Can't go.
 * Only events that haven't started and start within EVENT_ALERT_DAYS; soonest first, at most "limit" alerts.
 */
export function planEventAlerts(
  events: FamilyEvent[], rsvps: EventRsvp[], slots: EventSlot[], meId: ID | null | undefined, prefs: EventAlertPrefs,
  now = Date.now(), limit = MAX_EVENT_ALERTS,
): DesiredEventAlert[] {
  if (!meId) return [];
  const until = now + EVENT_ALERT_DAYS * 864e5;
  const out: DesiredEventAlert[] = [];
  for (const e of events) {
    const start = new Date(e.start);
    if (start.getTime() <= now || start.getTime() > until) continue;
    if (rsvps.some((r) => r.eventId === e.id && r.memberId === meId && r.status === 'no')) continue;
    const lead = prefs.leads[e.id];
    if (lead && lead !== 'off') {
      // "At the time" is exactly what was asked for, so quiet hours never move it.
      const at = lead === 'at' ? leadTime(e, lead) : applyQuietHours(leadTime(e, lead), start, prefs);
      if (at && at.getTime() > now) {
        const t = leadText(e, lead, at, prefs.details);
        out.push({ key: 'event:' + e.id + ':lead', eventId: e.id, at: at.getTime(), ...t, sig: [e.start, e.allDay, e.title, lead, prefs.details, at.getTime()].join('|') });
      }
    }
    if (!prefs.slots) continue;
    for (const s of slots) {
      if (s.eventId !== e.id || s.claimedById !== meId) continue;
      const eve = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, SLOT_EVENING_HOUR);
      const at = applyQuietHours(eve, start, prefs);
      if (!at || at.getTime() <= now) continue;
      const t = slotText(s.label, e, prefs.details);
      out.push({ key: 'event:' + e.id + ':slot:' + s.id, eventId: e.id, at: at.getTime(), ...t, sig: [e.start, e.title, s.label, meId, prefs.details, at.getTime()].join('|') });
    }
  }
  return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key)).slice(0, Math.max(0, limit));
}

/** True when quiet hours would drop this reminder (it would move to or past the start), so the sheet can say so. */
export function leadSkippedByQuietHours(e: Pick<FamilyEvent, 'start' | 'allDay'>, lead: EventLead, prefs: Pick<EventAlertPrefs, 'quiet' | 'quietStart' | 'quietEnd'>): boolean {
  if (lead === 'off' || lead === 'at') return false;
  return applyQuietHours(leadTime(e, lead), new Date(e.start), prefs) === null;
}

/** Choices for events that are gone or have already started, which can be forgotten. */
export function staleLeads(leads: Record<ID, EventLead>, events: Pick<FamilyEvent, 'id' | 'start'>[], now = Date.now()): ID[] {
  const live = new Set(events.filter((e) => new Date(e.start).getTime() > now).map((e) => e.id));
  return Object.keys(leads).filter((id) => !live.has(id));
}

/** An event alert already scheduled on this phone. */
export interface ScheduledEventAlert { id: string; kind?: string; key?: string; sig?: string }

/** What to cancel and what to schedule so the phone matches the plan. Only our own tagged event alerts are ever cancelled. */
export function diffEventAlerts(desired: DesiredEventAlert[], scheduled: ScheduledEventAlert[]) {
  const want = new Map(desired.map((d) => [d.key, d]));
  const cancel: string[] = [];
  const have = new Set<string>();
  for (const a of scheduled) {
    if (a.kind !== EVENT_ALERT_KIND) continue;
    const d = a.key ? want.get(a.key) : undefined;
    if (d && d.sig === a.sig && !have.has(d.key)) have.add(d.key);
    else cancel.push(a.id);
  }
  return { cancel, schedule: desired.filter((d) => !have.has(d.key)) };
}
