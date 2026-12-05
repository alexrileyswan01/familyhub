import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';
import type { FamilyEvent } from '@/types/models';

/**
 * Device calendar sync via expo-calendar.
 * - iOS: writes to the user's default calendar (needs full-access calendar permission on iOS 17+).
 * - Android: uses the primary writable calendar, or creates a local "Merrily" calendar (keeps an older "FamilyHub" one).
 * - Web or permission denied: returns { ok: false } and the event stays in-app only.
 */

export type SyncResult = { ok: true; deviceEventId: string } | { ok: false; reason: 'denied' | 'unsupported' | 'error' };

async function hasPermission(): Promise<boolean> {
  const current = await Calendar.getCalendarPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Calendar.requestCalendarPermissionsAsync()).granted;
}

async function getWritableCalendarId(): Promise<string> {
  if (Platform.OS === 'ios') {
    const def = await Calendar.getDefaultCalendarAsync();
    return def.id;
  }
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const existing = calendars.find((c) => c.title === 'Merrily' || c.title === 'FamilyHub') ?? calendars.find((c) => c.isPrimary && c.allowsModifications);
  if (existing) return existing.id;
  return Calendar.createCalendarAsync({
    title: 'Merrily',
    color: '#D28517',
    entityType: Calendar.EntityTypes.EVENT,
    name: 'familyhub',
    ownerAccount: 'Merrily',
    accessLevel: Calendar.CalendarAccessLevel.OWNER,
    source: { isLocalAccount: true, name: 'Merrily', type: 'LOCAL' },
  });
}

export async function syncEventToDevice(event: FamilyEvent): Promise<SyncResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'unsupported' };
  try {
    if (!(await hasPermission())) return { ok: false, reason: 'denied' };
    const calendarId = await getWritableCalendarId();
    const start = new Date(event.start);
    const end = event.end ? new Date(event.end) : new Date(start.getTime() + (event.allDay ? 864e5 : 36e5));
    const details = {
      title: event.title, startDate: start, endDate: end, allDay: event.allDay, notes: event.notes,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    if (event.deviceCalendarEventId) {
      await Calendar.updateEventAsync(event.deviceCalendarEventId, details);
      return { ok: true, deviceEventId: event.deviceCalendarEventId };
    }
    const id = await Calendar.createEventAsync(calendarId, details);
    return { ok: true, deviceEventId: id };
  } catch (e) {
    console.warn('[calendar] sync failed', e);
    return { ok: false, reason: 'error' };
  }
}

export async function removeEventFromDevice(deviceEventId?: string) {
  if (!deviceEventId || Platform.OS === 'web') return;
  await Calendar.deleteEventAsync(deviceEventId).catch(() => undefined);
}
