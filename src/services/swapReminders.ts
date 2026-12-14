import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { GiftAssignment, GiftingGroup, ID } from '@/types/models';
import { CHANNEL_ID } from './notificationChannel';
import { initNotifications } from './notificationService';

/**
 * "Buy your gift" alerts for gift swaps, on the giver's own phone: 7 days and 2 days before the
 * swap, at 10am. Only for swaps you're buying in, with a date, and only until you tick "bought".
 *
 * Safe to call as often as you like: it clears this app's swap alerts and sets them again from the
 * current state. It never asks for notification permission itself (the swap screen does that).
 */
const KIND = 'swap-reminder';
const DAYS_BEFORE = [7, 2];

/** The swap's calendar day (stored as noon UTC) as a local date at 10am, minus some days. */
const alertTime = (isoDate: string, daysBefore: number) => {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d - daysBefore, 10, 0, 0, 0);
};

export function wantedSwapAlerts(groups: GiftingGroup[], assignments: GiftAssignment[], meId: ID | null | undefined, now = new Date()) {
  if (!meId) return [];
  return groups.flatMap((g) => {
    if (!g.exchange || !g.date) return [];
    const mine = assignments.find((a) => a.groupId === g.id && a.giverId === meId);
    if (!mine || mine.bought) return [];
    return DAYS_BEFORE.map((days) => ({
      when: alertTime(g.date!, days),
      title: `🎁 ${g.name}`,
      body: days === 7 ? 'One week to go! Got your gift yet?' : 'Just 2 days left. Don’t forget your gift!',
      groupId: g.id,
    })).filter((a) => a.when.getTime() > now.getTime());
  });
}

export async function syncSwapReminders(groups: GiftingGroup[], assignments: GiftAssignment[], meId: ID | null | undefined) {
  if (Platform.OS === 'web') return;
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await initNotifications();
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled
      .filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === KIND)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    for (const a of wantedSwapAlerts(groups, assignments, meId)) {
      await Notifications.scheduleNotificationAsync({
        content: { title: a.title, body: a.body, sound: true, data: { kind: KIND, url: `/shuffle/${a.groupId}` } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.when, channelId: CHANNEL_ID },
      });
    }
  } catch (e) {
    console.warn('[swap reminders] could not update', e);
  }
}
