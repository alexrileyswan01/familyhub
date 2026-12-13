import type { AssistantAction, ChatMessage, ID } from '@/types/models';

/**
 * LLM abstraction for the AI Family Assistant.
 * - SupabaseAIProvider: calls the `ai-proxy` Supabase edge function with the person's own sign-in
 *   (supabase/functions/ai-proxy). The function checks the session, rate-limits, and holds the model key.
 *   Switched on with EXPO_PUBLIC_AI_ENABLED=true once the function is deployed.
 * - MockProvider: on-device intent matching so the assistant is useful with no key at all. Also used
 *   when the person isn't signed in to a shared family (demo mode).
 * Both stream text through `onToken`, and both can return structured `actions` that the UI
 * renders as one-tap confirmation cards (nothing is created without the user tapping).
 */

export interface AssistantContext {
  userName: string;
  members: { id: ID; name: string; relationship?: string; interests?: string[] }[];
  upcoming: { title: string; start: string }[];
}

export interface LLMReply { text: string; actions?: AssistantAction[] }

export interface LLMProvider {
  readonly name: string;
  stream(history: ChatMessage[], ctx: AssistantContext, onToken: (partial: string) => void, signal?: AbortSignal): Promise<LLMReply>;
}

// ---------- streaming helper ----------
async function streamOut(text: string, onToken: (p: string) => void, signal?: AbortSignal) {
  const words = text.split(/(\s+)/);
  let acc = '';
  for (const w of words) {
    if (signal?.aborted) break;
    acc += w;
    onToken(acc);
    await new Promise((r) => setTimeout(r, 18));
  }
}

// ---------- remote ----------
/** The server sets the system prompt; the app only sends the conversation and the family details. */
class SupabaseAIProvider implements LLMProvider {
  readonly name = 'remote';
  private fallback: LLMProvider;
  constructor(fallback: LLMProvider) { this.fallback = fallback; }
  async stream(history: ChatMessage[], ctx: AssistantContext, onToken: (p: string) => void, signal?: AbortSignal) {
    // Loaded here, not at the top, so the mock and the logic tests never pull in the Supabase client.
    const { supabase } = await import('./cloud/client');
    const { data } = await supabase.auth.getSession();
    if (!data.session) return this.fallback.stream(history, ctx, onToken, signal); // demo mode: nobody to sign in as
    const { data: reply, error } = await supabase.functions.invoke<LLMReply>('ai-proxy', {
      body: {
        context: ctx,
        messages: history.filter((m) => m.role !== 'system' && m.text.trim()).slice(-20).map((m) => ({ role: m.role, content: m.text })),
      },
    });
    if (error) {
      let msg = error.message;
      try {
        const body = await (error as { context?: Response }).context?.json();
        if (body?.error) msg = body.error;
      } catch { /* keep the generic message */ }
      throw new Error(msg);
    }
    if (!reply || typeof reply.text !== 'string') throw new Error('Assistant is unavailable');
    await streamOut(reply.text, onToken, signal);
    return reply;
  }
}

// ---------- mock ----------
const IDEAS_BY_INTEREST: Record<string, string[]> = {
  garden: ['Herb garden starter kit', 'Personalized garden trowel', 'Seed-of-the-month subscription'],
  coffee: ['Pour-over coffee set', 'Local roaster sampler', 'Heated smart mug'],
  book: ['Bookstore gift card + handwritten note', 'Cozy reading light', 'Book-of-the-month box'],
  mystery: ['Murder-mystery dinner game', 'Classic mystery boxed set'],
  guitar: ['Personalized guitar picks', 'Capo + string care kit', 'Lesson voucher'],
  grill: ['Smoker wood chip sampler', 'Wireless meat thermometer'],
  hik: ['Trail map print of a favorite hike', 'Insulated water bottle'],
  draw: ['Alcohol marker set', 'Sketchbook with their name embossed'],
  lego: ['LEGO dinosaur fossil set', 'LEGO storage + display shelf'],
  dinosaur: ['Dig-your-own fossil kit', 'Natural history museum trip'],
  soccer: ['Personalized soccer ball', 'Tickets to a local match'],
  bak: ['Engraved rolling pin', 'Family recipe book you fill in together'],
  crossword: ['Crossword book + nice pen', 'Custom crossword about the family'],
  fish: ['Tackle box organizer', 'Fishing trip day out'],
  jazz: ['Vinyl of a classic jazz album', 'Local jazz club night'],
  wood: ['Quality chisel set', 'Engraved workshop apron'],
};
const GENERIC_IDEAS = ['Framed family photo collage', 'Experience day together', 'Cozy blanket + favorite snacks basket'];

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function parseWhen(text: string, now = new Date()): Date | undefined {
  const t = text.toLowerCase();
  let d: Date | undefined;
  if (/\b(today|tonight)\b/.test(t)) d = new Date(now);
  else if (/\btomorrow\b/.test(t)) { d = new Date(now); d.setDate(d.getDate() + 1); }
  else if (/\bnext week\b/.test(t)) { d = new Date(now); d.setDate(d.getDate() + 7); }
  const inDays = t.match(/\bin (\d{1,3}) days?\b/);
  if (inDays) { d = new Date(now); d.setDate(d.getDate() + Number(inDays[1])); }
  const wd = WEEKDAYS.findIndex((w) => t.includes(w));
  if (!d && wd >= 0) { d = new Date(now); d.setDate(d.getDate() + (((wd - d.getDay() + 7) % 7) || 7)); }
  if (!d) return undefined;
  const time = t.match(/\bat (\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (time) {
    let h = Number(time[1]);
    if (time[3] === 'pm' && h < 12) h += 12;
    if (time[3] === 'am' && h === 12) h = 0;
    d.setHours(h, Number(time[2] ?? 0), 0, 0);
  } else d.setHours(/tonight/.test(t) ? 19 : 9, 0, 0, 0);
  return d;
}

const stripCommand = (text: string) =>
  text.replace(/^(please\s+)?(remind me to|remind us to|set a reminder to|add a reminder to|reminder to)\s+/i, '')
    .replace(/\b(today|tonight|tomorrow|next week|in \d+ days?|(on )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)|at \d{1,2}(:\d{2})?\s*(am|pm)?)(?=\W|$)/gi, '')
    .replace(/\s+/g, ' ').trim().replace(/[.!?]$/, '');

export function mockReply(input: string, ctx: AssistantContext): LLMReply {
  const t = input.toLowerCase();
  const member = ctx.members.find((m) => t.includes(m.name.toLowerCase()) || (m.relationship && t.includes(m.relationship.toLowerCase())));
  const budget = Number(t.match(/\$\s?(\d+)/)?.[1] ?? t.match(/under (\d+)/)?.[1]) || undefined;

  // How-to questions first, so "how do I set a reminder" doesn't create one.
  if (/how (do|can) i|where (do|can) i|help me find/.test(t)) {
    if (/shuffle|swap|secret santa|draw names|exchange/.test(t))
      return { text: 'Tap **+** and pick **Gift swap** (or open **Gifting** and tap **+ New group**). Choose who’s playing, add pairs who shouldn’t draw each other, set a spending limit, then tap **Draw names**. Everyone presses and holds the eye button on their own phone to see who they got. 🎁',
        actions: [{ type: 'navigate', route: '/(tabs)/gifting', label: 'Go to Gifting' }] };
    if (/remind/.test(t))
      return { text: 'Tap **+** and pick **Reminder**, or tap the bell on Home (or just tell me, like “remind me to order flowers Friday at 5pm”). You can set a time, repeat it, and assign it to anyone in the family. 🔔',
        actions: [{ type: 'navigate', route: '/reminders', label: 'Open Reminders' }] };
    if (/invite|join|add (a )?(family|member)/.test(t))
      return { text: 'Tap the settings button at the top of Home to open **Family & settings**. Share your invite link or 6-character code, or send an email or text invite. New members can add their own photo once they join. 💌',
        actions: [{ type: 'navigate', route: '/family', label: 'Open Family' }] };
    if (/calendar|event|birthday/.test(t))
      return { text: 'Open **Today** and tap **+ Add event** (or tap **+** and pick **Event**). Birthdays from family profiles show up automatically, and you can copy any event to your phone’s calendar. 📅',
        actions: [{ type: 'navigate', route: '/(tabs)/calendar', label: 'Open Today' }] };
  }

  if (/remind/.test(t)) {
    const when = parseWhen(t);
    const title = stripCommand(input) || 'Family reminder';
    return { text: `Here’s a reminder ready to go: “${title}”${when ? ` on ${when.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}. Tap to add it.`,
      actions: [{ type: 'create_reminder', title, dueAt: when?.toISOString() }] };
  }

  if (/gift|present|idea|buy for|get for/.test(t)) {
    const interests = member?.interests ?? [];
    const pool = interests.flatMap((i) => Object.entries(IDEAS_BY_INTEREST).filter(([k]) => i.toLowerCase().includes(k)).flatMap(([, v]) => v));
    const ideas = (pool.length ? pool : GENERIC_IDEAS).slice(0, 3);
    const who = member ? member.name : 'them';
    return {
      text: `A few ideas for ${who}${budget ? ` under $${budget}` : ''}${interests.length ? ` (they love ${interests.slice(0, 2).join(' and ')})` : ''}:\n\n${ideas.map((i) => `• ${i}`).join('\n')}\n\nWant me to save any to a wishlist?`,
      actions: ideas.map((title) => ({ type: 'add_gift_idea' as const, title, forMemberId: member?.id, priceMax: budget })),
    };
  }

  if (/group|swap|secret santa|exchange/.test(t)) {
    const occasion = /birthday/.test(t) ? 'birthday' : /swap|exchange|santa/.test(t) ? 'exchange' : 'holiday';
    const name = member ? `${member.name}'s ${occasion === 'birthday' ? 'Birthday' : 'Gifts'}` : occasion === 'exchange' ? 'Holiday Gift Swap' : 'Holiday Gifts';
    return { text: `Let’s set up **${name}**. Once it’s created, add ideas and invite the family.`, actions: [{ type: 'create_gift_group', name, occasion }] };
  }

  if (/event|calendar|schedule|dinner|party|game\b/.test(t)) {
    const when = parseWhen(t) ?? new Date(Date.now() + 864e5);
    const title = stripCommand(input.replace(/^(add|create|schedule)( an?)?( event)?( for)?/i, '')) || 'Family event';
    return { text: `I can add “${title}” to the family calendar on ${when.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}.`,
      actions: [{ type: 'create_event', title, start: when.toISOString(), kind: 'event' }] };
  }

  if (/what'?s (coming|next|up)|upcoming/.test(t)) {
    const list = ctx.upcoming.slice(0, 4).map((e) => `• ${e.title}: ${new Date(e.start).toLocaleDateString([], { month: 'short', day: 'numeric' })}`).join('\n');
    return { text: list ? `Coming up for the family:\n\n${list}` : 'Your calendar is wide open. Want to add something fun?' };
  }

  return {
    text: `Hi ${ctx.userName}! I can brainstorm gifts (“ideas for Grandma under $40”), set reminders (“remind me to wrap presents Friday at 8pm”), start gifting groups, add events, or show you around the app. What sounds good?`,
  };
}

class MockProvider implements LLMProvider {
  readonly name = 'mock';
  async stream(history: ChatMessage[], ctx: AssistantContext, onToken: (p: string) => void, signal?: AbortSignal) {
    const last = [...history].reverse().find((m) => m.role === 'user');
    await new Promise((r) => setTimeout(r, 450)); // "thinking"
    const reply = mockReply(last?.text ?? '', ctx);
    await streamOut(reply.text, onToken, signal);
    return reply;
  }
}

// Just an on/off switch: no URL and no key in the app. The model key is a secret of the edge function.
const enabled = process.env.EXPO_PUBLIC_AI_ENABLED === 'true';
const mock = new MockProvider();
export const llm: LLMProvider = enabled ? new SupabaseAIProvider(mock) : mock;
export const isMockLLM = !enabled;
