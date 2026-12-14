import { supabase } from './client';
import { pickMembership, type MembershipRow } from './pickFamily';
import {
  assignmentFromRow, eventFromRow, rsvpFromRow, slotFromRow, familyFromRow, groupFromRow, ideaFromRow, inviteFromRow, memberFromRow, reminderFromRow,
} from './mappers';
import type {
  EventPoll, EventRsvp, EventSlot, FamilyEvent, FamilyInvite, FamilyRole, FamilySpace, GiftAssignment, GiftIdea, GiftingGroup, ID, InviteChannel, PollOption, PollVote, PollVoteKind, ReminderItem, User,
} from '@/types/models';

/**
 * Everything the app says to Supabase goes through here. The store keeps a copy on the phone and
 * calls these to save changes; fetchSnapshot + subscribe bring everyone else's changes in.
 */

export type CloudResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const friendly = (e: unknown): string => {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/network|fetch|Failed to fetch|timed out/i.test(msg)) return 'You seem to be offline. We’ll catch up when you’re back.';
  if (/captcha/i.test(msg)) return 'We couldn’t confirm you’re a person. Wait for the check to finish, then try again.';
  if (/not.?authorized|email_address_not_authorized/i.test(msg)) return 'Merrily can’t email that address yet. Until family email is switched on, only the app owner’s email works.';
  const wait = msg.match(/after (\d+) seconds/);
  if (wait) return `Please wait ${wait[1]} seconds, then ask for a new code.`;
  if (/rate limit|too many/i.test(msg)) return 'Too many codes sent recently. Wait a bit, then try again.';
  if (/expired|invalid.*(otp|token)|token.*invalid/i.test(msg)) return 'That code didn’t work or has expired. Ask for a new one.';
  if (/anonymous sign-?ins are disabled|anonymous_provider_disabled/i.test(msg)) return 'Joining with a family code isn’t switched on yet. Sign in with your email for now.';
  if (/already (been )?registered|email_exists|already in use/i.test(msg)) return 'That email already has a Merrily account. Use a different email, or ask your family admin for help.';
  if (/match_links_for|reveal_match/.test(msg) && /could not find|does not exist/i.test(msg)) return 'Match links aren’t switched on yet. Ask the app owner to finish setting them up.';
  return msg;
};
const wrap = async <T>(fn: () => Promise<T>): Promise<CloudResult<T>> => {
  try { return { ok: true, data: await fn() }; } catch (e) { return { ok: false, error: friendly(e) }; }
};
// The database isn't code-generated into types yet, so rows come back loosely typed; the mappers give them shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const must = (r: { data?: any; error: unknown }): any => { if (r.error) throw r.error; return r.data; };

// ---------- sign-in ----------
export const cloudAuth = {
  /**
   * Emails a 6-digit code. New emails get an account automatically.
   * captchaToken comes from the Turnstile check on the sign-in screen (Supabase CAPTCHA protection).
   */
  requestCode: (email: string, captchaToken?: string) => wrap(async () => {
    must(await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true, captchaToken },
    }));
  }),
  verifyCode: (email: string, code: string) => wrap(async () => {
    const e = email.trim().toLowerCase();
    const token = code.trim();
    // A returning person gets a sign-in code; a brand-new person's first code confirms their account.
    // Supabase checks those as different kinds, so try sign-in first, then account confirmation.
    let r = await supabase.auth.verifyOtp({ email: e, token, type: 'email' });
    if (r.error) {
      const signup = await supabase.auth.verifyOtp({ email: e, token, type: 'signup' });
      if (!signup.error) r = signup;
    }
    const data = must(r);
    if (!data.user) throw new Error('That code didn’t work or has expired. Ask for a new one.');
    return { userId: data.user.id, email: data.user.email ?? email };
  }),
  /**
   * Family-code sign-in: a guest ("anonymous") Supabase account that lives on this phone.
   * Reuses this phone's guest account if a wrong code was tried first, so retries don't pile up accounts.
   * A new guest account needs a Turnstile captchaToken (Supabase CAPTCHA protection).
   */
  guestSignIn: (captchaToken?: string) => wrap(async () => {
    const current = (await supabase.auth.getSession()).data.session?.user;
    if (current?.is_anonymous) return { userId: current.id };
    const data = must(await supabase.auth.signInAnonymously({ options: { captchaToken } }));
    if (!data.user) throw new Error('Couldn’t sign in. Try again in a moment.');
    return { userId: data.user.id as string };
  }),
  /** Guest accounts: emails a code to confirm an email address, so the account can be signed into again later. */
  addEmail: (email: string) => wrap(async () => {
    must(await supabase.auth.updateUser({ email: email.trim().toLowerCase() }));
  }),
  confirmEmail: (email: string, code: string) => wrap(async () => {
    const data = must(await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email_change' }));
    const confirmed = data.user?.email;
    if (!confirmed) throw new Error('That code didn’t work or has expired. Ask for a new one.');
    return confirmed as string;
  }),
  /** True for family-code (guest) accounts that haven't added an email yet. */
  isGuest: async () => Boolean((await supabase.auth.getSession()).data.session?.user?.is_anonymous),
  currentUser: async () => (await supabase.auth.getSession()).data.session?.user ?? null,
  signOut: () => wrap(async () => { must(await supabase.auth.signOut()); }),
};

// ---------- deleting an account ----------
export interface DeletePreview { familyName: string; familyDeleted: boolean; otherAccounts: number }

/** For the confirm screen: per family, whether it will be deleted or carry on without you. */
export const deleteAccountPreview = () => wrap(async () => {
  const rows = must(await supabase.rpc('delete_account_preview')) as
    { family_name: string; family_deleted: boolean; other_accounts: number }[] | null;
  return (rows ?? []).map((r): DeletePreview => ({
    familyName: r.family_name, familyDeleted: r.family_deleted, otherAccounts: Number(r.other_accounts),
  }));
});

/**
 * Permanently deletes the signed-in account (supabase/functions/delete-account): family data,
 * photos and the sign-in itself. Then forgets the session on this phone.
 */
export const deleteMyAccount = () => wrap(async () => {
  const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: 'DELETE' } });
  if (error) {
    let msg = error.message;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) msg = body.error;
    } catch { /* keep the generic message */ }
    throw new Error(msg);
  }
  // The account no longer exists on the server, so only clear the session stored on this phone.
  await supabase.auth.signOut({ scope: 'local' });
});

// ---------- invites ----------
/** Makes an invite on the server (supabase migration 0015), which picks the code. Admins only. */
export const createInvite = (familyId: ID, channel: InviteChannel, role: FamilyRole, sentTo?: string) => wrap(async () => {
  const row = must(await supabase.rpc('create_invite', {
    fam: familyId, invite_channel: channel, invite_role: role, invite_sent_to: sentTo ?? null,
  }));
  return inviteFromRow(row as Row);
});

// ---------- invite emails ----------
export interface InviteEmailResult { sent: boolean; code: string; note?: string }
/**
 * Saves an email invite and sends it (supabase/functions/send-invite, through Resend).
 * Returns sent: false with a note when email isn't switched on yet; the invite is still saved.
 */
export const sendInviteEmail = (invite: { id: ID; role: string; email: string }) => wrap(async () => {
  const { data, error } = await supabase.functions.invoke('send-invite', { body: invite });
  if (error) {
    let msg = error.message;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) msg = body.error;
    } catch { /* keep the generic message */ }
    throw new Error(msg);
  }
  return { sent: Boolean(data?.sent), code: String(data?.code ?? ''), note: data?.reason } as InviteEmailResult;
});

// ---------- family snapshot ----------
export interface Snapshot {
  family: FamilySpace;
  meId: ID;
  users: Record<ID, User>;
  invites: FamilyInvite[];
  events: FamilyEvent[];
  reminders: ReminderItem[];
  groups: GiftingGroup[];
  ideas: GiftIdea[];
  assignments: GiftAssignment[];
  rsvps: EventRsvp[];
  slots: EventSlot[];
  /** False until migration 0020 (RSVPs and sign-up slots) is applied to this database. */
  bookingReady: boolean;
}

const PHOTO_URL_SECONDS = 60 * 60 * 24 * 7;

/**
 * Loads the signed-in person's family (or null if they haven't made or joined one yet).
 * If they belong to several, preferFamilyId (the one showing on this phone, or one just joined) wins;
 * otherwise their oldest membership, so the same family comes back every time.
 */
export const fetchSnapshot = (preferFamilyId?: ID | null) => wrap<Snapshot | null>(async () => {
  const user = await cloudAuth.currentUser();
  if (!user) throw new Error('Signed out');
  const memberships = must(await supabase.from('members').select('id, family_id, created_at').eq('user_id', user.id)
    .order('created_at', { ascending: true }).order('id', { ascending: true })) as MembershipRow[];
  const mine = pickMembership(memberships, preferFamilyId);
  if (!mine) return null;
  const fam = mine.family_id;

  const [family, members, invites, events, reminders, groups, ideas, claims, assignments] = await Promise.all([
    supabase.from('families').select('*').eq('id', fam).single(),
    supabase.from('members').select('*').eq('family_id', fam).order('created_at'),
    supabase.from('invites').select('*').eq('family_id', fam).order('created_at', { ascending: false }).limit(20),
    supabase.from('events').select('*').eq('family_id', fam).order('starts_at'),
    supabase.from('reminders').select('*').eq('family_id', fam),
    supabase.from('gift_groups').select('*').eq('family_id', fam),
    supabase.from('gift_ideas').select('*').eq('family_id', fam).order('created_at', { ascending: false }),
    supabase.from('gift_claims').select('*').eq('family_id', fam), // the database hides claims on your own gifts
    supabase.from('gift_assignments').select('*').eq('family_id', fam), // only your own draw comes back
  ]);
  // RSVPs and slots arrived with migration 0020. Until it's applied these tables don't exist yet:
  // then the app just hides RSVPs and slots instead of failing to load the family.
  const [rsvpRes, slotRes] = await Promise.all([
    supabase.from('event_rsvps').select('event_id, member_id, status').eq('family_id', fam),
    supabase.from('event_slots').select('*').eq('family_id', fam).order('position'),
  ]);
  const bookingReady = !rsvpRes.error && !slotRes.error;
  const memberRows: Row[] = must(members);

  // Profile photos are private; signed links let the family's phones show them for a week.
  const paths = memberRows.map((m) => m.photo_path).filter(Boolean) as string[];
  const urls: Record<string, string> = {};
  if (paths.length) {
    const signed = await supabase.storage.from('avatars').createSignedUrls(paths, PHOTO_URL_SECONDS);
    for (const s of signed.data ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
  }

  const users = Object.fromEntries(memberRows.map((m) => [m.id, memberFromRow(m, m.photo_path ? urls[m.photo_path] : undefined)]));
  const claimByIdea = Object.fromEntries((must(claims) as Row[]).map((c) => [c.idea_id, c]));
  return {
    family: familyFromRow(must(family), memberRows.map((m) => m.id)),
    meId: mine.id,
    users,
    invites: must(invites).map(inviteFromRow),
    events: must(events).map(eventFromRow),
    reminders: must(reminders).map(reminderFromRow),
    groups: must(groups).map(groupFromRow),
    ideas: (must(ideas) as Row[]).map((i) => ideaFromRow(i, claimByIdea[i.id])),
    assignments: must(assignments).map(assignmentFromRow),
    rsvps: bookingReady ? ((rsvpRes.data ?? []) as Row[]).map(rsvpFromRow) : [],
    slots: bookingReady ? ((slotRes.data ?? []) as Row[]).map(slotFromRow) : [],
    bookingReady,
  };
});

export const createFamily = (familyName: string, myName: string, emoji?: string) =>
  wrap(async () => must(await supabase.rpc('create_family', { family_name: familyName, my_name: myName, my_emoji: emoji ?? '🙂' })) as string);

export const joinFamily = (code: string, myName: string) => wrap(async () => {
  const fam = must(await supabase.rpc('join_family', { code: code.trim().toUpperCase(), my_name: myName })) as string | null;
  if (!fam) throw new Error('We couldn’t find that code. Check it with whoever shared it.');
  return fam;
});

/** Admins: replaces the family code. The old one stops working; everyone already in stays in. */
export const newFamilyCode = (familyId: ID) =>
  wrap(async () => must(await supabase.rpc('new_family_code', { fam: familyId })) as string);

/** Admins: takes someone out of the family (their ideas, claims and draws go too) and deletes their photo. */
export const removeMember = (memberId: ID) => wrap(async () => {
  const photo = must(await supabase.rpc('remove_member', { member_id: memberId })) as string | null;
  if (photo) await supabase.storage.from('avatars').remove([photo]); // best effort; the member is already gone
});

export const drawExchange = (groupId: ID) =>
  wrap(async () => must(await supabase.rpc('draw_exchange', { group_id: groupId })) as number);

/** Web page that opens a private match link (hosted on GitHub Pages, no app needed). */
export const MATCH_PAGE_URL = process.env.EXPO_PUBLIC_MATCH_PAGE_URL ?? 'https://alexrileyswan01.github.io/familyhub/';
export interface MatchLink { memberId: ID; name: string; url: string; hasApp: boolean; opened: boolean }
/**
 * Organizer only: one private link per person in the drawn swap, for people without the app.
 * The server never tells the organizer who drew whom; each link shows only its own person's match.
 */
export const matchLinksFor = (groupId: ID) => wrap(async () => {
  const rows = must(await supabase.rpc('match_links_for', { group_id: groupId })) as
    { member_id: string; name: string; token: string; has_app: boolean; opened: boolean }[];
  return rows.map((r): MatchLink => ({
    memberId: r.member_id, name: r.name, url: `${MATCH_PAGE_URL}?t=${encodeURIComponent(r.token)}`, hasApp: r.has_app, opened: r.opened,
  }));
});

/** Giver: mark your own gift for this swap as bought (or not). */
export const setGiftBought = (groupId: ID, bought: boolean) =>
  wrap(async () => { must(await supabase.rpc('set_gift_bought', { group_id: groupId, bought })); });

export interface ShoppingStatus { memberId: ID; name: string; bought: boolean; hasApp: boolean; url?: string }
/** Organizer only: who has bought and who's still shopping. Never who has whom. */
export const exchangeProgress = (groupId: ID) => wrap(async () => {
  const rows = must(await supabase.rpc('exchange_progress', { group_id: groupId })) as
    { member_id: string; name: string; bought: boolean; has_app: boolean; token: string | null }[];
  return rows.map((r): ShoppingStatus => ({
    memberId: r.member_id, name: r.name, bought: r.bought, hasApp: r.has_app,
    url: r.token ? `${MATCH_PAGE_URL}?t=${encodeURIComponent(r.token)}` : undefined,
  }));
});

export interface SwapQuestion { id: ID; question: string; answer?: string }
export interface SwapQuestions { asked: SwapQuestion[]; inbox: SwapQuestion[] }
/** Questions you asked your match (with answers) and questions asked of you (never who asked). */
export const swapQuestionsFor = (groupId: ID) => wrap(async () => {
  const r = must(await supabase.rpc('swap_questions_for', { group_id: groupId })) as
    { asked: { id: string; question: string; answer: string | null }[]; inbox: { id: string; question: string; answer: string | null }[] };
  const shape = (q: { id: string; question: string; answer: string | null }): SwapQuestion => ({ id: q.id, question: q.question, answer: q.answer ?? undefined });
  return { asked: (r?.asked ?? []).map(shape), inbox: (r?.inbox ?? []).map(shape) } as SwapQuestions;
});
export const askMatchQuestion = (groupId: ID, question: string) =>
  wrap(async () => { must(await supabase.rpc('ask_match_question', { group_id: groupId, question })); });
export const answerSwapQuestion = (questionId: ID, answer: string) =>
  wrap(async () => { must(await supabase.rpc('answer_swap_question', { question_id: questionId, answer })); });

export interface SantaStatus { enabled: boolean; opensOn?: string; available?: boolean; name?: string; emoji?: string }
/** Day-before reveal: reveal = false only checks whether it's open; reveal = true asks to see your Santa. */
export const mySecretSanta = (groupId: ID, reveal: boolean) => wrap(async () => {
  const r = must(await supabase.rpc('my_secret_santa', { group_id: groupId, reveal })) as
    { enabled: boolean; opens_on?: string; available?: boolean; name?: string; emoji?: string };
  return { enabled: r.enabled, opensOn: r.opens_on, available: r.available, name: r.name, emoji: r.emoji } as SantaStatus;
});

// ---------- RSVPs & sign-up slots (migration 0020) ----------
/** Your own RSVP on an event; null clears it. The database only lets you answer for yourself. */
export const setMyRsvp = (familyId: ID, eventId: ID, memberId: ID, status: EventRsvp['status'] | null) => wrap(async () => {
  if (status) {
    must(await supabase.from('event_rsvps').upsert(
      { event_id: eventId, family_id: familyId, member_id: memberId, status, updated_at: new Date().toISOString() },
      { onConflict: 'event_id,member_id' },
    ));
  } else {
    must(await supabase.from('event_rsvps').delete().eq('event_id', eventId).eq('member_id', memberId));
  }
});

/**
 * Claim an open slot for yourself (take = true) or let one go (take = false; the host can free anyone's).
 * Returns false when someone else claimed it first.
 */
export const claimEventSlot = (slotId: ID, take: boolean) =>
  wrap(async () => Boolean(must(await supabase.rpc('claim_event_slot', { slot_id: slotId, take }))));

// ---------- guest links (migration 0022) ----------
/** The public guest page. The token goes after # so it is never sent to the web server or in a referrer. */
export const GUEST_PAGE_URL = process.env.EXPO_PUBLIC_GUEST_PAGE_URL ?? 'https://alexrileyswan01.github.io/familyhub/e.html';
export const guestLinkUrl = (token: string) => GUEST_PAGE_URL + '#t=' + token;

export interface GuestLinkStatus { on: boolean; showGuestList?: boolean; guests: { id: ID; name: string; status: EventRsvp['status'] }[] }
/** null when the database doesn't have guest links yet (migration 0022 not applied): the app then hides them. */
export const guestLinkStatus = (eventId: ID) => wrap<GuestLinkStatus | null>(async () => {
  const [link, guests] = await Promise.all([
    supabase.from('event_guest_links').select('show_guest_list').eq('event_id', eventId).maybeSingle(),
    supabase.from('event_guests').select('id, name, status').eq('event_id', eventId).order('created_at'),
  ]);
  if (link.error || guests.error) return null;
  const l = link.data as { show_guest_list: boolean } | null;
  return { on: Boolean(l), showGuestList: l?.show_guest_list, guests: (guests.data ?? []) as GuestLinkStatus['guests'] };
});
/** Turn the guest link on or reset it. The token comes back only now: only its hash is stored. */
export const createGuestLink = (eventId: ID, showGuestList: boolean) =>
  wrap(async () => must(await supabase.rpc('create_event_guest_link', { event_id: eventId, show_guest_list: showGuestList })) as string);
export const disableGuestLink = (eventId: ID, deleteGuests: boolean) =>
  wrap(async () => { must(await supabase.rpc('disable_event_guest_link', { event_id: eventId, delete_guests: deleteGuests })); });
export const removeEventGuest = (guestId: ID) =>
  wrap(async () => { must(await supabase.rpc('remove_event_guest', { guest_id: guestId })); });

// ---------- saving changes ----------
type Table = 'members' | 'invites' | 'events' | 'reminders' | 'gift_groups' | 'gift_ideas' | 'gift_claims' | 'event_slots';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

// Events and reminders: kids and guests may only change their own (migration 0018).
const OWNED_TABLES: Table[] = ['events', 'reminders', 'event_slots'];
const NOT_SAVED = 'that change wasn’t allowed. Kids and guests can only change events and reminders they added themselves.';

export const cloudWrite = {
  insert: (table: Table, row: Row | Row[]) => wrap(async () => { must(await supabase.from(table).insert(row)); }),
  update: (table: Table, id: ID, row: Row, key = 'id') => wrap(async () => {
    if (!Object.keys(row).length) return;
    // Ask for the changed rows back: row-level security refuses an edit by matching no rows, without an error.
    const changed = must(await supabase.from(table).update(row).eq(key, id).select(key)) as unknown[] | null;
    if (OWNED_TABLES.includes(table) && changed?.length === 0) throw new Error(NOT_SAVED);
  }),
  remove: (table: Table, id: ID, key = 'id') => wrap(async () => {
    const removed = must(await supabase.from(table).delete().eq(key, id).select(key)) as unknown[] | null;
    if (OWNED_TABLES.includes(table) && removed?.length === 0) throw new Error(NOT_SAVED);
  }),
};

/** Uploads a photo picked on this phone and returns its storage path plus a link to show it. */
export const uploadPhoto = (familyId: ID, memberId: ID, localUri: string) => wrap(async () => {
  const path = `${familyId}/${memberId}.jpg`;
  // Supabase's recommended Expo approach: read the picked file into bytes and upload those.
  const bytes = await fetch(localUri).then((r) => r.arrayBuffer());
  must(await supabase.storage.from('avatars').upload(path, bytes, { contentType: 'image/jpeg', upsert: true }));
  must(await supabase.rpc('set_member_photo', { member_id: memberId, photo: path }));
  const signed = must(await supabase.storage.from('avatars').createSignedUrl(path, PHOTO_URL_SECONDS));
  return { path, url: `${signed.signedUrl}&v=${Date.now()}` }; // &v= busts the image cache after a change
});

export const removePhoto = (familyId: ID, memberId: ID) => wrap(async () => {
  await supabase.storage.from('avatars').remove([`${familyId}/${memberId}.jpg`]);
  must(await supabase.rpc('set_member_photo', { member_id: memberId, photo: null }));
});

// ---------- live updates ----------
/** Calls onChange (debounced) whenever anything in this family changes on any phone. */
export const subscribeToFamily = (familyId: ID, onChange: () => void, opts: { booking?: boolean } = {}) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poke = () => { clearTimeout(timer); timer = setTimeout(onChange, 400); };
  const channel = supabase.channel(`family-${familyId}`);
  for (const table of ['members', 'events', 'reminders', 'gift_groups', 'gift_ideas', 'gift_claims']) {
    channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `family_id=eq.${familyId}` }, poke);
    channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: `family_id=eq.${familyId}` }, poke);
  }
  // Realtime can't filter DELETE events, so listening to them would wake every phone for every family's deletes.
  // Instead, a database trigger (migration 0014) touches this family's own row whenever one of those tables loses rows.
  // The same listener also covers family renames and new family codes.
  channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'families', filter: `id=eq.${familyId}` }, poke);
  channel.subscribe();
  // RSVPs and slots (migration 0020) get their own channel, only once the tables exist, so a database
  // without them can never stop the main channel from connecting.
  const booking = opts.booking ? supabase.channel(`family-booking-${familyId}`) : null;
  if (booking) {
    for (const table of ['event_rsvps', 'event_slots']) {
      booking.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `family_id=eq.${familyId}` }, poke);
      booking.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: `family_id=eq.${familyId}` }, poke);
    }
    booking.subscribe();
  }
  return () => { clearTimeout(timer); supabase.removeChannel(channel); if (booking) supabase.removeChannel(booking); };
};

// ---------- "Find a time" polls (migration 0021) ----------
export interface PollsSnapshot { polls: EventPoll[]; options: PollOption[]; votes: PollVote[] }

/** The database says a table or function isn't there (migration 0021 not applied yet), as opposed to being offline. */
const isMissing = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  // Codes first. The message check is narrow on purpose: a missing column (PGRST204, "column ... does not exist")
  // is a real error to surface, not "polls aren't switched on yet".
  return Boolean(x && (x.code === '42P01' || x.code === 'PGRST205' || x.code === 'PGRST202' || x.code === '42883'
    || /relation .* does not exist|could not find the (table|function)/i.test(x.message ?? '')));
};
const pollFromRow = (r: Row): EventPoll => ({
  id: r.id, familyId: r.family_id, title: r.title, durationMinutes: r.duration_minutes, status: r.status,
  closesAt: r.closes_at ?? undefined, eventId: r.event_id ?? undefined, chosenOptionId: r.chosen_option_id ?? undefined,
  createdBy: r.created_by ?? undefined, createdAt: r.created_at,
});
const optionFromRow = (r: Row): PollOption => ({ id: r.id, pollId: r.poll_id, start: r.starts_at, allDay: r.all_day, position: r.position });
const voteFromRow = (r: Row): PollVote => ({ optionId: r.option_id, pollId: r.poll_id, memberId: r.member_id, vote: r.vote });

/**
 * Loads the family's polls. Returns null when the poll tables don't exist yet (migration 0021 not applied), so the
 * app can hide "Find a time". Any other failure (offline, a server error) is an error, not "missing".
 */
export const fetchPolls = (familyId: ID) => wrap<PollsSnapshot | null>(async () => {
  const p = await supabase.from('event_polls').select('*').eq('family_id', familyId).order('created_at', { ascending: false }).limit(30);
  if (p.error) { if (isMissing(p.error)) return null; throw p.error; }
  const pollRows = p.data as Row[];
  if (!pollRows.length) return { polls: [], options: [], votes: [] };
  const ids = pollRows.map((r) => r.id as string);
  // Options and votes only for these polls, read page by page: the API returns at most 1000 rows per request,
  // and a silently cut-off list would give wrong tallies.
  const all = async (table: string, order: string[]) => {
    const rows: Row[] = [];
    for (let from = 0; ; from += 1000) {
      let q = supabase.from(table).select('*').in('poll_id', ids);
      for (const o of order) q = q.order(o);
      const r = await q.range(from, from + 999);
      if (r.error) throw r.error;
      rows.push(...(r.data as Row[]));
      if ((r.data as Row[]).length < 1000) return rows;
    }
  };
  const [o, v] = await Promise.all([all('event_date_options', ['poll_id', 'position']), all('event_date_votes', ['poll_id', 'option_id', 'member_id'])]);
  return { polls: pollRows.map(pollFromRow), options: o.map(optionFromRow), votes: v.map(voteFromRow) };
});
export const createPoll = (familyId: ID, title: string, options: { start: string; allDay: boolean }[], minutes: number, closesAt?: string) =>
  wrap(async () => must(await supabase.rpc('create_event_poll', {
    fam: familyId, poll_title: title, poll_options: options.map((o) => ({ starts_at: o.start, all_day: o.allDay })),
    poll_minutes: minutes, voting_closes: closesAt ?? null,
  })) as string);
/** Your vote on one time; null clears it (can't make it). */
export const votePoll = (familyId: ID, pollId: ID, optionId: ID, memberId: ID, vote: PollVoteKind | null) => wrap(async () => {
  if (vote) {
    must(await supabase.from('event_date_votes').upsert(
      { option_id: optionId, poll_id: pollId, family_id: familyId, member_id: memberId, vote, updated_at: new Date().toISOString() },
      { onConflict: 'option_id,member_id' },
    ));
  } else {
    must(await supabase.from('event_date_votes').delete().eq('option_id', optionId).eq('member_id', memberId));
  }
});
/** The host picks the time: the poll closes and the event is made (Yes voters suggested, no RSVPs written). */
export const closePoll = (pollId: ID, optionId: ID) =>
  wrap(async () => must(await supabase.rpc('close_event_poll', { poll_id: pollId, option_id: optionId })) as string);
export const deletePoll = (pollId: ID) => wrap(async () => { must(await supabase.rpc('delete_event_poll', { poll_id: pollId })); });
/** Live poll changes. Its own channel, opened only once the tables exist, so a database without them can't break the main one. */
export const subscribeToPolls = (familyId: ID, onChange: () => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poke = () => { clearTimeout(timer); timer = setTimeout(onChange, 400); };
  const channel = supabase.channel('family-polls-' + familyId);
  for (const table of ['event_polls', 'event_date_options', 'event_date_votes']) {
    channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: 'family_id=eq.' + familyId }, poke);
    channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: 'family_id=eq.' + familyId }, poke);
  }
  channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'families', filter: 'id=eq.' + familyId }, poke); // delete pulse (0014 style)
  channel.subscribe();
  return () => { clearTimeout(timer); supabase.removeChannel(channel); };
};
