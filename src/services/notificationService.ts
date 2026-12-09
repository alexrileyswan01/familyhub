import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Recurrence, ReminderItem } from '@/types/models';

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

export async function scheduleReminder(reminder: Pick<ReminderItem, 'title' | 'dueAt' | 'recurrence'>): Promise<ScheduleResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'unsupported' };
  if (!reminder.dueAt) return { ok: false, reason: 'past' };
  const date = new Date(reminder.dueAt);
  if (reminder.recurrence === 'none' && date.getTime() <= Date.now()) return { ok: false, reason: 'past' };
  if (!(await ensurePermission())) return { ok: false, reason: 'denied' };
  try {
    await initNotifications();
    const id = await Notifications.scheduleNotificationAsync({
      content: { title: 'Merrily reminder', body: reminder.title, sound: true },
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

/** After an account is deleted: no more alerts for reminders that no longer exist. */
export async function cancelAllReminders() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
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
