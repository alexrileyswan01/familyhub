import type { FamilyEvent, FamilyInvite, ReminderItem } from '@/types/models';

/**
 * Sends family events on to Zapier "Catch Hook" triggers, through the zapier-relay Supabase edge
 * function (supabase/functions/zapier-relay). The hook URLs live only on the server as secrets, and the
 * function checks the person's sign-in, that they belong to a family, and rate-limits each person.
 *
 * Switched on with EXPO_PUBLIC_ZAPIER_ENABLED=true once the function is deployed. Otherwise (and in the
 * sample family, where nobody is signed in) it's a dry run: logged and reported as simulated, so local
 * dev never sends real emails or texts.
 */

export type ZapEvent =
  | { type: 'invite.send'; invite: FamilyInvite; familyName: string; inviterName: string; inviteUrl: string }
  | { type: 'event.sync'; event: FamilyEvent; familyName: string }
  | { type: 'reminder.dispatch'; reminder: ReminderItem; assigneeName?: string; assigneeEmail?: string };

export type ZapResult = { ok: boolean; dryRun: boolean; error?: string };

// Just an on/off switch: no hook URLs in the app.
const enabled = process.env.EXPO_PUBLIC_ZAPIER_ENABLED === 'true';

export const isZapConfigured = (_type: ZapEvent['type']) => enabled;

/** Only the fields the relay forwards; notification ids and calendar links stay on the phone. */
function minimal(evt: ZapEvent): Record<string, unknown> {
  switch (evt.type) {
    case 'invite.send': {
      const { id, code, channel, sentTo, role, expiresAt } = evt.invite;
      return { type: evt.type, invite: { id, code, channel, sentTo, role, expiresAt } };
    }
    case 'event.sync': {
      const { id, title, kind, start, end, allDay, notes, assignedMemberIds } = evt.event;
      return { type: evt.type, event: { id, title, kind, start, end, allDay, notes, assignedMemberIds } };
    }
    case 'reminder.dispatch': {
      const { id, title, dueAt, recurrence, assignedMemberId } = evt.reminder;
      return { type: evt.type, reminder: { id, title, dueAt, recurrence, assignedMemberId },
        assigneeName: evt.assigneeName, assigneeEmail: evt.assigneeEmail };
    }
  }
}

async function dryRun(evt: ZapEvent): Promise<ZapResult> {
  console.log(`[zapier:dry-run] ${evt.type}`, JSON.stringify(minimal(evt)));
  await new Promise((r) => setTimeout(r, 400)); // feel like a real send
  return { ok: true, dryRun: true };
}

export async function dispatchZap(evt: ZapEvent): Promise<ZapResult> {
  if (!enabled) return dryRun(evt);
  try {
    // Loaded here, not at the top, so dry runs never pull in the Supabase client.
    const { supabase } = await import('./cloud/client');
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) return dryRun(evt); // sample family: nobody to sign in as
    const { data, error } = await supabase.functions.invoke<ZapResult>('zapier-relay', { body: minimal(evt) });
    if (error) {
      let msg = error.message;
      try {
        const body = await (error as { context?: Response }).context?.json();
        if (body?.error) msg = body.error;
      } catch { /* keep the generic message */ }
      return { ok: false, dryRun: false, error: msg };
    }
    return { ok: Boolean(data?.ok), dryRun: Boolean(data?.dryRun) };
  } catch (e) {
    return { ok: false, dryRun: false, error: e instanceof Error ? e.message : 'Network error' };
  }
}
