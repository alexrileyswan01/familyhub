/**
 * Android notification channel for every Merrily alert, and moving alerts already scheduled on the old channel.
 *
 * Android fixes a channel's vibration when the channel is first created, so turning vibration off needs a NEW
 * channel id. The old "family-reminders" channel vibrated ([0, 200, 120, 200]).
 * Pure helpers only (no React Native imports), so the logic tests can check the migration.
 */

export const OLD_CHANNEL_ID = 'family-reminders';
/** New id: same name in Settings, no vibration. */
export const CHANNEL_ID = 'family-reminders-still';

export const CHANNEL = {
  name: 'Family reminders',
  enableVibrate: false,
  vibrationPattern: null,
} as const;

type AnyTrigger = { type?: string; channelId?: string | null; [k: string]: unknown } | null | undefined;

/** The channel a scheduled notification's trigger points at (Android), if any. */
export const triggerChannel = (trigger: unknown): string | null => {
  const t = trigger as AnyTrigger;
  return t && typeof t === 'object' && typeof t.channelId === 'string' ? t.channelId : null;
};

/** True when a scheduled alert still points at the old (vibrating) channel, or at no channel at all. */
export const needsMove = (trigger: unknown): boolean => {
  const c = triggerChannel(trigger);
  return c === OLD_CHANNEL_ID || c == null;
};

/**
 * A scheduled alert's stored trigger, turned back into the input scheduleNotificationAsync expects, on the new channel.
 * Stored date triggers carry the time as "value" (ms); the input wants "date". Returns null for trigger types
 * this app never schedules (timeInterval would restart its countdown, and push isn't ours), so the caller leaves those alone.
 */
export function movedTrigger(trigger: unknown, channelId = CHANNEL_ID): Record<string, unknown> | null {
  const t = trigger as AnyTrigger;
  if (!t || typeof t !== 'object') return null;
  switch (t.type) {
    case 'date': {
      const at = typeof t.value === 'number' ? t.value : typeof t.timestamp === 'number' ? t.timestamp : null;
      return at == null ? null : { type: 'date', date: at, channelId };
    }
    case 'daily':
    case 'weekly':
    case 'monthly':
    case 'yearly': {
      return { ...(t as Record<string, unknown>), channelId };
    }
    default:
      return null;
  }
}

type StoredContent = { title?: string | null; body?: string | null; subtitle?: string | null; sound?: unknown; data?: Record<string, unknown> | null; categoryIdentifier?: string | null };

/** A scheduled alert's stored content, turned back into the input scheduleNotificationAsync expects (same title, text, sound and data). */
export function movedContent(content: StoredContent): Record<string, unknown> {
  const out: Record<string, unknown> = {
    title: content.title ?? undefined,
    body: content.body ?? undefined,
    // stored 'default' means the default sound (true); a custom sound name is kept as it is
    sound: typeof content.sound === 'string' && content.sound !== 'default' ? content.sound : content.sound === 'default' || content.sound === true,
    data: content.data ?? undefined,
  };
  if (content.subtitle) out.subtitle = content.subtitle;
  if (content.categoryIdentifier) out.categoryIdentifier = content.categoryIdentifier;
  return out;
}
