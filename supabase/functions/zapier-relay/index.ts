// Merrily: sends family events on to Zapier "Catch Hook" triggers, so the hook URLs never ship in the app.
// The app calls it with the person's own session (supabase.functions.invoke('zapier-relay')).
// Deployed with verify_jwt off because it checks the session itself, like send-invite and delete-account:
//   supabase functions deploy zapier-relay --no-verify-jwt
//
// 1. Checks the session, and finds the caller's member row and family.
// 2. Accepts only the three known event types, and sends on only the fields each one needs (validated and trimmed).
// 3. Rate-limits each person (public.zapier_requests, migration 0016).
// 4. Posts to the hook URL kept as a server secret. If that hook isn't set, answers { ok: true, dryRun: true }.
//
// Secrets (supabase secrets set NAME=value, or Dashboard → Edge Functions → Secrets):
//   ZAPIER_INVITE_HOOK          invite.send hook URL
//   ZAPIER_EVENT_SYNC_HOOK      event.sync hook URL
//   ZAPIER_REMINDER_HOOK        reminder.dispatch hook URL
//   ZAPIER_MAX_PER_HOUR         optional, events per person per hour, default 30
//   ZAPIER_MAX_PER_DAY          optional, events per person per day, default 150
//   ZAPIER_MAX_INVITES_PER_DAY  optional, invite.send per person per day, default 20
//   JOIN_PAGE_URL               optional, the invite link's page (same as send-invite)
import { createClient } from 'npm:@supabase/supabase-js@2';

const JOIN_PAGE = Deno.env.get('JOIN_PAGE_URL') ?? 'https://alexrileyswan01.github.io/familyhub/join.html';
const intEnv = (name: string, fallback: number) => { const n = Number(Deno.env.get(name)); return Number.isFinite(n) && n > 0 ? n : fallback; };
const MAX_PER_HOUR = intEnv('ZAPIER_MAX_PER_HOUR', 30);
const MAX_PER_DAY = intEnv('ZAPIER_MAX_PER_DAY', 150);
const MAX_INVITES_PER_DAY = intEnv('ZAPIER_MAX_INVITES_PER_DAY', 20);

const HOOKS: Record<string, string | undefined> = {
  'invite.send': Deno.env.get('ZAPIER_INVITE_HOOK'),
  'event.sync': Deno.env.get('ZAPIER_EVENT_SYNC_HOOK'),
  'reminder.dispatch': Deno.env.get('ZAPIER_REMINDER_HOOK'),
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const iso = (v: unknown) => { const s = str(v, 40); return s && !Number.isNaN(Date.parse(s)) ? s : undefined; };
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const email = (v: unknown) => { const s = str(v, 254)?.toLowerCase(); return s && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : undefined; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Codes as the app and database make them: letters and digits, 4 to 12 characters. */
const code = (v: unknown) => { const s = str(v, 12)?.toUpperCase(); return s && /^[A-Z0-9]{4,12}$/.test(s) ? s : undefined; };

type Payload = Record<string, unknown>;
type Built = { ok: true; body: Payload; adminOnly: boolean } | { ok: false; error: string };

function buildInvite(evt: Payload, familyName: string, inviterName: string): Built {
  const inv = isObj(evt.invite) ? evt.invite : {};
  const c = code(inv.code);
  const sentTo = str(inv.sentTo, 254);
  if (!c) return { ok: false, error: 'That invite has no valid code.' };
  if (sentTo && !(email(sentTo) || /^[+\d][\d\s()-]{5,24}$/.test(sentTo))) return { ok: false, error: 'That contact doesn’t look right.' };
  return {
    ok: true, adminOnly: true, // only admins invite people
    body: {
      type: 'invite.send', familyName, inviterName,
      // Built here, never taken from the app, so a Zap can't be made to send someone else's link.
      inviteUrl: `${JOIN_PAGE}?code=${encodeURIComponent(c)}&f=${encodeURIComponent(familyName)}`,
      invite: {
        id: typeof inv.id === 'string' && UUID.test(inv.id) ? inv.id : undefined,
        code: c, channel: pick(inv.channel, ['link', 'code', 'email', 'sms'] as const, 'link'), sentTo,
        role: pick(inv.role, ['admin', 'member', 'kid'] as const, 'member'),
        expiresAt: iso(inv.expiresAt), status: 'pending',
      },
    },
  };
}

function buildEvent(evt: Payload, familyName: string): Built {
  const e = isObj(evt.event) ? evt.event : {};
  const title = str(e.title, 200), start = iso(e.start);
  if (!title || !start) return { ok: false, error: 'That event needs a name and a start time.' };
  return {
    ok: true, adminOnly: false,
    body: {
      type: 'event.sync', familyName,
      event: {
        id: typeof e.id === 'string' && UUID.test(e.id) ? e.id : undefined,
        title, kind: pick(e.kind, ['birthday', 'holiday', 'gift-deadline', 'event'] as const, 'event'),
        start, end: iso(e.end), allDay: Boolean(e.allDay), notes: str(e.notes, 2000),
        assignedMemberIds: Array.isArray(e.assignedMemberIds)
          ? e.assignedMemberIds.filter((x) => typeof x === 'string' && UUID.test(x)).slice(0, 50) : [],
      },
    },
  };
}

function buildReminder(evt: Payload): Built {
  const r = isObj(evt.reminder) ? evt.reminder : {};
  const title = str(r.title, 200);
  if (!title) return { ok: false, error: 'That reminder needs a name.' };
  return {
    ok: true, adminOnly: false,
    body: {
      type: 'reminder.dispatch',
      reminder: {
        id: typeof r.id === 'string' && UUID.test(r.id) ? r.id : undefined,
        title, dueAt: iso(r.dueAt), recurrence: pick(r.recurrence, ['none', 'daily', 'weekly', 'monthly', 'yearly'] as const, 'none'),
        assignedMemberId: typeof r.assignedMemberId === 'string' && UUID.test(r.assignedMemberId) ? r.assignedMemberId : undefined,
      },
      assigneeName: str(evt.assigneeName, 60), assigneeEmail: email(evt.assigneeEmail),
    },
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Please sign in again.' }, 401);

  let evt: unknown = null;
  try { evt = await req.json(); } catch { /* empty body */ }
  if (!isObj(evt) || typeof evt.type !== 'string' || !(evt.type in HOOKS)) return json({ error: 'Unknown event type.' }, 400);
  const type = evt.type;

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await admin.auth.getUser(token);
  if (authError || !user) return json({ error: 'Your sign-in has expired. Sign in again.' }, 401);

  const { data: me } = await admin.from('members').select('id, family_id, name, role').eq('user_id', user.id).limit(1).maybeSingle();
  if (!me) return json({ error: 'Make or join a family first.' }, 403);
  const { data: fam } = await admin.from('families').select('name').eq('id', me.family_id).maybeSingle();
  const familyName = fam?.name ?? 'your family';

  const built = type === 'invite.send' ? buildInvite(evt, familyName, me.name)
    : type === 'event.sync' ? buildEvent(evt, familyName)
    : buildReminder(evt);
  if (!built.ok) return json({ error: built.error }, 400);
  if (built.adminOnly && me.role !== 'admin') return json({ error: 'Only a family admin can send invites.' }, 403);

  const hook = HOOKS[type];
  if (!hook) return json({ ok: true, dryRun: true });

  // Per-person limits. Count first, then log, so a failed send still counts.
  const now = Date.now();
  const count = async (sinceMs: number, onlyType?: string) => {
    let q = admin.from('zapier_requests').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte('at', new Date(now - sinceMs).toISOString());
    if (onlyType) q = q.eq('event_type', onlyType);
    return (await q).count ?? 0;
  };
  const [lastHour, lastDay, invitesToday] = await Promise.all([
    count(3600e3), count(86400e3), type === 'invite.send' ? count(86400e3, 'invite.send') : Promise.resolve(0),
  ]);
  if (lastHour >= MAX_PER_HOUR || lastDay >= MAX_PER_DAY || invitesToday >= MAX_INVITES_PER_DAY) {
    return json({ error: 'That’s a lot of messages for now. Try again a bit later.' }, 429);
  }
  await admin.from('zapier_requests').insert({ user_id: user.id, event_type: type });
  if (Math.random() < 0.02) await admin.from('zapier_requests').delete().lt('at', new Date(now - 2 * 86400e3).toISOString());

  try {
    const res = await fetch(hook, {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...built.body, familyId: me.family_id, senderMemberId: me.id, app: 'familyhub', sentAt: new Date().toISOString() }),
    });
    if (!res.ok) {
      console.error('zapier hook failed', type, res.status);
      return json({ ok: false, dryRun: false, error: `HTTP ${res.status}` }, 502);
    }
  } catch (e) {
    console.error('zapier hook unreachable', type, e);
    return json({ ok: false, dryRun: false, error: 'Couldn’t reach Zapier.' }, 504);
  }
  return json({ ok: true, dryRun: false });
});
