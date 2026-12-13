import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { ID, Recurrence, ReminderItem } from '@/types/models';
import { planReminderSync, REMINDER_ALERT_KIND, reminderSignature, type ScheduledAlert } from './reminderAlerts';

/**
 * Local reminders via expo-notifications.
 * - iOS: permission prompt on first schedule; banners shown in foreground via the handler below.
 * - Android 13+: POST_NOTIFICATIONS runtime permission; requires a channel before scheduling.
 * - Expo Go / simulators: local notifications work; remote push is not used anywhere here.
 * Every call degrades to a no-op result instead of throwing.
 */

export type ScheduleResult = { ok: true; id: string } | { ok: false; reason: 'denied' | 'unsupported' | 'past' | 'error' };

const CHANNEL_ID = 'family-reminders';
let initialized = false;

export async function initNotifications() {
  if (initialized || Platform.OS === 'web') return;
  initialized = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Family reminders',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#D28517',
      vibrationPattern: [0, 200, 120, 200],
    }).catch(() => undefined);
  }
}

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const req = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    return req.granted;
  } catch {
    return false;
  }
}

function buildTrigger(date: Date, recurrence: Recurrence): Notifications.NotificationTriggerInput {
  const T = Notifications.SchedulableTriggerInputTypes;
  const base = { hour: date.getHours(), minute: date.getMinutes(), channelId: CHANNEL_ID };
  switch (recurrence) {
    case 'daily': return { type: T.DAILY, ...base };
    case 'weekly': return { type: T.WEEKLY, weekday: date.getDay() + 1, ...base }; // 1 = Sunday
    case 'monthly': return { type: T.MONTHLY, day: date.getDate(), ...base };
    case 'yearly': return { type: T.YEARLY, month: date.getMonth(), day: date.getDate(), ...base };
    default: return { type: T.DATE, date, channelId: CHANNEL_ID };
  }
}

/** Pass the reminder's id when known, so a later sync can match the alert to it. askPermission: false never prompts. */
export async function scheduleReminder(
  reminder: Pick<ReminderItem, 'title' | 'dueAt' | 'recurrence'> & { id?: ID },
  opts: { askPermission?: boolean } = {},
): Promise<ScheduleResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'unsupported' };
  if (!reminder.dueAt) return { ok: false, reason: 'past' };
  const date = new Date(reminder.dueAt);
  if (reminder.recurrence === 'none' && date.getTime() <= Date.now()) return { ok: false, reason: 'past' };
  const allowed = opts.askPermission === false
    ? await Notifications.getPermissionsAsync().then((p) => p.granted).catch(() => false)
    : await ensurePermission();
  if (!allowed) return { ok: false, reason: 'denied' };
  try {
    await initNotifications();
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Merrily reminder', body: reminder.title, sound: true,
        data: { kind: REMINDER_ALERT_KIND, reminderId: reminder.id, sig: reminderSignature(reminder) },
      },
      trigger: buildTrigger(date, reminder.recurrence),
    });
    return { ok: true, id };
  } catch (e) {
    console.warn('[notifications] schedule failed', e);
    return { ok: false, reason: 'error' };
  }
}

export async function cancelReminder(notificationId?: string) {
  if (!notificationId || Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(notificationId).catch(() => undefined);
}

// Syncs and cancel-alls run one at a time, so a sync can't schedule alerts after a sign-out cleared them.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

/** On sign-out or account deletion: no more alerts on this phone for that account. */
export function cancelAllReminders(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  return enqueue(() => Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined));
}

/** notificationId changes the caller should save: from = what the reminder had when we looked. */
export type ReminderAlertChanges = Record<ID, { from?: string; to?: string }>;

/**
 * Bring this phone's reminder alerts in line with the family's reminders (after a cloud refresh):
 * schedule alerts for open reminders assigned to me (or that I made) that don't have one, and cancel
 * alerts for reminders that were deleted, completed, reassigned or edited. Never prompts for permission.
 * alsoCancel: notification ids of reminders that just disappeared from the list.
 */
export function syncReminderAlerts(
  current: () => { reminders: ReminderItem[]; meId: ID | null | undefined },
  alsoCancel: string[] = [],
): Promise<ReminderAlertChanges> {
  if (Platform.OS === 'web') return Promise.resolve({});
  return enqueue(async () => {
    const changes: ReminderAlertChanges = {};
    try {
      await Promise.all(alsoCancel.map((id) => cancelReminder(id)));
      const { reminders, meId } = current();
      const scheduled: ScheduledAlert[] = (await Notifications.getAllScheduledNotificationsAsync()).map((n) => {
        const data = (n.content.data ?? {}) as { kind?: string; reminderId?: string; sig?: string };
        return { id: n.identifier, kind: data.kind, reminderId: data.reminderId, sig: data.sig };
      });
      const plan = planReminderSync(reminders, scheduled, meId);
      await Promise.all(plan.cancel.map((id) => cancelReminder(id)));
      const byId = new Map(reminders.map((r) => [r.id, r]));
      for (const id of plan.clear) changes[id] = { from: byId.get(id)?.notificationId, to: undefined };
      for (const r of plan.schedule) {
        const res = await scheduleReminder(r, { askPermission: false });
        changes[r.id] = { from: r.notificationId, to: res.ok ? res.id : undefined };
      }
    } catch (e) {
      console.warn('[notifications] reminder sync failed', e);
    }
    return changes;
  });
}

export const describeScheduleFailure = (r: ScheduleResult): string | null => {
  if (r.ok) return null;
  return {
    denied: 'Reminder saved. Turn on notifications in Settings to get an alert.',
    unsupported: 'Reminder saved. Alerts aren’t available on this device.',
    past: 'Reminder saved without an alert (the time has already passed).',
    error: 'Reminder saved, but we couldn’t set the alert. We’ll keep it on your list.',
  }[r.reason];
};
