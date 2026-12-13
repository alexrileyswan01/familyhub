import type { ID, ReminderItem } from '@/types/models';

/**
 * Which reminder alerts this phone should have scheduled, worked out from the family's reminders.
 * Pure (no Expo imports) so it runs in the logic tests; notificationService does the scheduling.
 */

/** Tag stored in a reminder notification's data, so we can recognise our own alerts later. */
export const REMINDER_ALERT_KIND = 'reminder';

/** Changes when anything the alert shows or fires on changes (e.g. edited on another phone). */
export const reminderSignature = (r: Pick<ReminderItem, 'title' | 'dueAt' | 'recurrence'>) =>
  `${r.title}|${r.dueAt ?? ''}|${r.recurrence}`;

/** This phone alerts for open reminders assigned to me, or that I made, that can still fire. */
export function wantsAlert(r: ReminderItem, meId: ID | null | undefined, now = Date.now()): boolean {
  if (!meId || r.completed || !r.dueAt) return false;
  if (r.recurrence === 'none' && new Date(r.dueAt).getTime() <= now) return false;
  return r.assignedMemberId === meId || r.createdBy === meId;
}

/** A notification already scheduled on this phone. kind/sig are missing on alerts made before tagging. */
export interface ScheduledAlert { id: string; kind?: string; reminderId?: string; sig?: string }

export interface ReminderSyncPlan {
  /** Notification ids to cancel. */
  cancel: string[];
  /** Reminders that need a fresh alert. */
  schedule: ReminderItem[];
  /** Reminders whose notificationId should be cleared (their alert is gone or no longer wanted). */
  clear: ID[];
}

export function planReminderSync(
  reminders: ReminderItem[], scheduled: ScheduledAlert[], meId: ID | null | undefined, now = Date.now(),
): ReminderSyncPlan {
  const live = new Map(scheduled.map((a) => [a.id, a]));
  const cancel = new Set<string>();
  const schedule: ReminderItem[] = [];
  const clear: ID[] = [];
  const kept = new Set<string>();
  for (const r of reminders) {
    const nid = r.notificationId;
    const alert = nid ? live.get(nid) : undefined;
    if (!wantsAlert(r, meId, now)) {
      if (nid) { if (alert) cancel.add(nid); clear.push(r.id); }
      continue;
    }
    // Untagged (older) alerts have no signature: leave them be rather than guess.
    if (alert && (alert.sig === undefined || alert.sig === reminderSignature(r))) { kept.add(alert.id); continue; }
    if (alert) cancel.add(alert.id);
    schedule.push(r);
  }
  // Our tagged reminder alerts that no reminder points at any more: deleted, or a duplicate.
  for (const a of scheduled) if (a.kind === REMINDER_ALERT_KIND && !kept.has(a.id)) cancel.add(a.id);
  return { cancel: [...cancel], schedule, clear };
}
