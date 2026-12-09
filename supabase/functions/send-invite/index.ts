// Merrily: saves a family invite and emails it, through Resend.
// Called from the app with the person's own session (supabase.functions.invoke('send-invite')).
// Deployed with verify_jwt off because it checks the session itself, like delete-account.
//
// 1. Checks the session, and that the sender is an admin of their family.
// 2. Saves the invite (status "pending"; join_family marks it "accepted" when it's used).
// 3. Emails the invite with a join link and the code.
//
// Secrets (Supabase dashboard → Edge Functions → Secrets):
//   RESEND_API_KEY   your Resend API key. Until it's set, invites are saved but not emailed.
//   MERRILY_FROM     e.g. "Merrily <hello@yourdomain.com>"; the domain must be verified in Resend.
//   JOIN_PAGE_URL    optional; defaults to the GitHub Pages join page.
import { createClient } from 'npm:@supabase/supabase-js@2';

const JOIN_PAGE = Deno.env.get('JOIN_PAGE_URL') ?? 'https://alexrileyswan01.github.io/familyhub/join.html';
const FROM = Deno.env.get('MERRILY_FROM') ?? 'Merrily <onboarding@resend.dev>';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY');
const MAX_PER_HOUR = 20;
const ROLES = ['admin', 'member', 'kid'];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Please sign in again, then send the invite.' }, 401);

  let body: { id?: string; code?: string; email?: string; role?: string } = {};
  try { body = await req.json(); } catch { /* empty body */ }
  const email = (body.email ?? '').trim().toLowerCase();
  const role = ROLES.includes(body.role ?? '') ? body.role! : 'member';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return json({ error: 'That email address doesn’t look right.' }, 400);
  const id = body.id && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : crypto.randomUUID();
  const wantedCode = body.code && /^[A-Z2-9]{6}$/.test(body.code) ? body.code : undefined;

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: { user }, error: authError } = await admin.auth.getUser(token);
  if (authError || !user) return json({ error: 'Your sign-in has expired. Sign in again, then send the invite.' }, 401);

  const { data: me } = await admin.from('members').select('id, family_id, name, role').eq('user_id', user.id).limit(1).maybeSingle();
  if (!me) return json({ error: 'Make or join a family first.' }, 403);
  if (me.role !== 'admin') return json({ error: 'Only a family admin can send invites.' }, 403);

  // Keeps a lost phone or a bug from sending hundreds of emails.
  const since = new Date(Date.now() - 3600e3).toISOString();
  const { count } = await admin.from('invites').select('id', { count: 'exact', head: true })
    .eq('created_by', me.id).gte('created_at', since);
  if ((count ?? 0) >= MAX_PER_HOUR) return json({ error: 'That’s a lot of invites in one hour. Try again a bit later.' }, 429);

  // Save the invite. The same id sent twice (a retry) reuses the saved one.
  let invite: { code: string; expires_at: string } | null = null;
  const existing = await admin.from('invites').select('code, expires_at, family_id').eq('id', id).maybeSingle();
  if (existing.data) {
    if (existing.data.family_id !== me.family_id) return json({ error: 'That invite belongs to another family.' }, 403);
    invite = existing.data;
  } else {
    const row = { id, family_id: me.family_id, channel: 'email', sent_to: email, role, status: 'pending', created_by: me.id,
      expires_at: new Date(Date.now() + 7 * 864e5).toISOString() };
    let ins = await admin.from('invites').insert(wantedCode ? { ...row, code: wantedCode } : row).select('code, expires_at').single();
    if (ins.error?.code === '23505') ins = await admin.from('invites').insert(row).select('code, expires_at').single(); // code taken: let the database pick one
    if (ins.error) {
      console.error('invite insert failed', me.id, ins.error);
      return json({ error: 'Couldn’t save the invite just now. Please try again.' }, 500);
    }
    invite = ins.data;
  }

  if (!RESEND_KEY) return json({ ok: true, sent: false, code: invite.code, reason: 'Invite saved. Email isn’t switched on yet, so share the link instead.' });

  const { data: fam } = await admin.from('families').select('name').eq('id', me.family_id).single();
  const familyName = fam?.name ?? 'your family';
  const link = `${JOIN_PAGE}?code=${encodeURIComponent(invite.code)}&f=${encodeURIComponent(familyName)}`;
  const expires = new Date(invite.expires_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `invite-${id}` },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      reply_to: user.email ?? undefined,
      subject: `${me.name} invited you to join ${familyName} on Merrily`,
      html: inviteHtml({ inviter: me.name, familyName, code: invite.code, link, expires }),
      text: `${me.name} invited you to join ${familyName} on Merrily, the app for family calendars, reminders and gift swaps.\n\n` +
        `Join here: ${link}\nOr open Merrily, sign in with this email, and enter the code ${invite.code}.\n\n` +
        `This invite works until ${expires}. If you weren’t expecting it, you can ignore this email.`,
      tags: [{ name: 'type', value: 'invite' }],
    }),
  });
  if (!res.ok) {
    console.error('resend failed', res.status, await res.text());
    return json({ ok: false, code: invite.code, error: 'The invite is saved, but the email didn’t send. Share the link instead.' }, 502);
  }
  return json({ ok: true, sent: true, code: invite.code });
});

function inviteHtml(p: { inviter: string; familyName: string; code: string; link: string; expires: string }) {
  const inviter = esc(p.inviter), fam = esc(p.familyName), link = esc(p.link);
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#F4F1EC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Nunito,Helvetica,Arial,sans-serif;color:#1F2A44">
<div style="display:none;max-height:0;overflow:hidden">${inviter} wants you in ${fam} on Merrily. Your code is ${p.code}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F1EC;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 28px rgba(40,65,113,.10)">
<tr><td style="background:#284171;background-image:linear-gradient(160deg,#3B5A99,#284171);padding:34px 28px 30px;text-align:center;color:#ffffff">
  <div style="font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#EFBA6A">Merrily</div>
  <div style="font-size:26px;line-height:1.25;font-weight:300;margin-top:14px">You’re invited to join<br><b style="font-weight:700">${fam}</b></div>
</td></tr>
<tr><td style="padding:28px 28px 8px;font-size:16px;line-height:1.55">
  <p style="margin:0 0 14px"><b>${inviter}</b> added you to the family on Merrily, a shared space for calendars, reminders and gift swaps.</p>
</td></tr>
<tr><td align="center" style="padding:6px 28px 4px">
  <a href="${link}" style="display:inline-block;background:#D28517;color:#16191F;text-decoration:none;font-weight:700;font-size:17px;padding:15px 34px;border-radius:16px">Join ${fam}</a>
</td></tr>
<tr><td align="center" style="padding:22px 28px 6px">
  <div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5E6475">Or enter this code in the app</div>
  <div style="display:inline-block;margin-top:10px;background:#FFF4E2;border-radius:14px;padding:12px 20px;font-size:30px;font-weight:800;letter-spacing:.3em;color:#284171;font-family:'SF Mono',Menlo,Consolas,monospace">${p.code}</div>
</td></tr>
<tr><td style="padding:22px 28px 30px;font-size:13px;line-height:1.55;color:#5E6475;text-align:center">
  Sign in to Merrily with this email address, then use the code. It works until ${esc(p.expires)}.<br>
  Weren’t expecting this? You can ignore it; nothing happens unless you join.
</td></tr>
</table>
<div style="font-size:12px;color:#8A8F9C;margin-top:16px">Sent by Merrily on behalf of ${inviter}. Reply to reach them directly.</div>
</td></tr></table></body></html>`;
}
