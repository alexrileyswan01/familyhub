import type { FamilyEvent, FamilyInvite, ReminderItem } from '@/types/models';

/**
 * Thin dispatcher to Zapier "Catch Hook" triggers (Webhooks by Zapier).
 * Each event type maps to one hook URL from env. Missing URL → dry run: logged and reported
 * as simulated, so local dev never sends real emails or texts.
 *
 * Production note: hook URLs in a client bundle are discoverable. Route through your backend
 * (or sign payloads) before launch. See docs/INTEGRATIONS.md.
 */

export type ZapEvent =
  | { type: 'invite.send'; invite: FamilyInvite; familyName: string; inviterName: string; inviteUrl: string }
  | { type: 'event.sync'; event: FamilyEvent; familyName: string }
  | { type: 'reminder.dispatch'; reminder: ReminderItem; assigneeName?: string; assigneeEmail?: string };

export type ZapResult = { ok: boolean; dryRun: boolean; error?: string };

const HOOKS: Record<ZapEvent['type'], string | undefined> = {
  'invite.send': process.env.EXPO_PUBLIC_ZAPIER_INVITE_HOOK,
  'event.sync': process.env.EXPO_PUBLIC_ZAPIER_EVENT_SYNC_HOOK,
  'reminder.dispatch': process.env.EXPO_PUBLIC_ZAPIER_REMINDER_HOOK,
};

export const isZapConfigured = (type: ZapEvent['type']) => Boolean(HOOKS[type]);

export async function dispatchZap(evt: ZapEvent): Promise<ZapResult> {
  const url = HOOKS[evt.type];
  const body = JSON.stringify({ ...evt, app: 'familyhub', sentAt: new Date().toISOString() });
  if (!url) {
    console.log(`[zapier:dry-run] ${evt.type}`, body);
    await new Promise((r) => setTimeout(r, 400)); // feel like a real send
    return { ok: true, dryRun: true };
  }
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    return res.ok ? { ok: true, dryRun: false } : { ok: false, dryRun: false, error: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, dryRun: false, error: e instanceof Error ? e.message : 'Network error' };
  }
}
