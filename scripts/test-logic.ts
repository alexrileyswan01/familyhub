// Run: npm run test:logic   (Node 22+, uses --experimental-strip-types)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawNames, isValidDraw } from '../src/features/shuffle-wheel/derangement.ts';
import { parseProductUrl, safeWebUrl } from '../src/services/retailers/parse.ts';
import { mockReply, parseWhen } from '../src/services/llmService.ts';
import {
  eventFromRow, eventToRow, groupFromRow, groupToRow, ideaFromRow, ideaToRow, memberToRow, reminderFromRow, reminderToRow,
} from '../src/services/cloud/mappers.ts';
import { makeId } from '../src/utils/id.ts';
import { canChangeItem, canToggleReminder, isLimitedEditor, isToggleOnlyPatch } from '../src/services/editRights.ts';
import { pickMembership } from '../src/services/cloud/pickFamily.ts';
import { planReminderSync, reminderSignature, REMINDER_ALERT_KIND } from '../src/services/reminderAlerts.ts';
import { createChunkedStorage, type KeyValueBackend } from '../src/services/cloud/chunkedStorage.ts';
import { clampStep, filterTodos, homeFeed, isGenericHoliday, legacyPlanParams, planIntent, SWAP_STEPS } from '../src/features/plan/planLogic.ts';
import {
  applyRsvp, bookingLine, eventEndsAt, isBookableKind, needsAnswer, nextRsvp, parseSlotLabels, slotAction, slotNudge, slotsFor, summarizeRsvps,
  summarizeSlots,
} from '../src/features/calendar-reminders/booking.ts';
import { rsvpFromRow, rsvpToRow, slotFromRow, slotToRow } from '../src/services/cloud/mappers.ts';
import { applyVote, buildSamplePoll, canManagePoll, isTie, isVotingOpen, leadingOptions, needsConfirm, nextVote, pollProblem, pollsNeedingMyVote, rankOptions, suggestedOption, tallyOption, waitingOn, yesVoters } from '../src/features/plan/pollLogic.ts';

import { CHANNEL, CHANNEL_ID, movedContent, movedTrigger, needsMove, OLD_CHANNEL_ID } from '../src/services/notificationChannel.ts';
import { camera, CAST, DOG, dogPose, pose, RELAXED_ARM, STRIDE, SWAY, TIMING, WAVE_FORE, WAVE_UPPER } from '../src/features/auth/familySnap/timing.ts';
import { BAND_CHECK_MS, DAY_BANDS, getDayBand } from '../src/features/home/dayBand.ts';
import { birthdayLabel, birthdaysSoon, needsAnswerLine, needsAnswerStartsCollapsed, nextSevenDays, stripMembers } from '../src/features/home/homeStrip.ts';
import { boxesFit, formatWait, isRateLimit, otpLength, shouldAutoSubmit } from '../src/features/auth/otp.ts';
import {
  activeMarks, addDays, availabilityGrid, clampRange, coversDay, dayKey, daysBetween, everyoneFree, isValidMark, keyToDate, markOn, MAX_MARK_SPAN, pruneMarks,
  isDayKey, removeMarkIn, restoreMarkIn, saveMarkIn, statusFor, touchesDay, upsertMark, visibleMemberIds, weekDays,
} from '../src/features/plan/availability.ts';

import { webAlert } from '../src/utils/alertLogic.ts';
import {
  applyQuietHours, DEFAULT_EVENT_ALERT_PREFS, diffEventAlerts, EVENT_ALERT_KIND, leadSkippedByQuietHours, leadTime, planEventAlerts, staleLeads,
} from '../src/services/eventAlerts.ts';
import { cleanOccasionLabel, exchangeLabel, OCCASION_SUGGESTIONS } from '../src/features/shuffle-wheel/occasion.ts';

let passed = 0;
const pending: Promise<void>[] = [];
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };
// Async tests are awaited before the summary, and a failed one fails the run.
const test = (name: string, fn: () => void | Promise<void>) => {
  const r = fn();
  if (r) pending.push(r.then(() => ok(name)));
  else ok(name);
};

// ---- light mode only for now (#80) ----
test('theme: light only for now, Settings hides Appearance, app.json is light', () => {
  const theme = readFileSync('src/theme/index.ts', 'utf8');
  assert.match(theme, /export const FORCE_LIGHT = true;/);
  assert.match(theme, /FORCE_LIGHT \? 'light' :/);
  assert.match(theme, /const dark: typeof light = \{/); // the dark palette stays in code
  assert.match(readFileSync('src/features/family/SettingsScreen.tsx', 'utf8'), /\{!FORCE_LIGHT && \(/);
  assert.equal(JSON.parse(readFileSync('app.json', 'utf8')).expo.userInterfaceStyle, 'light');
});
// ---- home ----
test('home hero: time of day comes from the device clock in three bands', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m);
  assert.equal(getDayBand(at(4, 59)), 'dusk');
  assert.equal(getDayBand(at(5)), 'morning');
  assert.equal(getDayBand(at(11, 59)), 'morning');
  assert.equal(getDayBand(at(12)), 'sunset');
  assert.equal(getDayBand(at(18, 59)), 'sunset');
  assert.equal(getDayBand(at(19)), 'dusk');
  assert.equal(getDayBand(at(0)), 'dusk');
  assert.equal(BAND_CHECK_MS, 60_000, 'a slow once-a-minute check keeps battery use low');
  const seen = new Set(Array.from({ length: 24 }, (_, h) => getDayBand(at(h))));
  assert.deepEqual([...seen].sort(), [...DAY_BANDS].sort());
});
test('home: one waiting event stays open, two or more start as one quiet line', () => {
  assert.equal(needsAnswerStartsCollapsed(1), false);
  assert.equal(needsAnswerStartsCollapsed(2), true);
  assert.equal(needsAnswerStartsCollapsed(7), true);
  assert.equal(needsAnswerLine(1), '1 event needs your answer');
  assert.equal(needsAnswerLine(3), '3 events need your answer');
});

// ---- gift exchange draw ----
test('draw: valid for 2..12 people, 500 runs each', () => {
  for (let n = 2; n <= 12; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    for (let k = 0; k < 500; k++) {
      const r = drawNames({ participantIds: ids });
      assert.ok(r.ok && isValidDraw(r.pairs, { participantIds: ids }));
    }
  }
});

test('draw: respects exclusion pairs (spouses)', () => {
  const ids = ['maria', 'dan', 'rosa', 'joe', 'ava', 'leo'];
  const rules = { participantIds: ids, exclusionPairs: [['maria', 'dan'], ['rosa', 'joe']] as [string, string][] };
  for (let k = 0; k < 2000; k++) {
    const r = drawNames(rules);
    assert.ok(r.ok && isValidDraw(r.pairs, rules));
  }
});

test('draw: impossible rules report a friendly reason', () => {
  assert.equal(drawNames({ participantIds: ['a'] }).ok, false);
  assert.equal(drawNames({ participantIds: ['a', 'b'], exclusionPairs: [['a', 'b']] }).ok, false);
  // 'a' excluded from everyone else → impossible
  const r = drawNames({ participantIds: ['a', 'b', 'c'], exclusionPairs: [['a', 'b'], ['a', 'c']] });
  assert.equal(r.ok, false);
});

test('draw: 3 people + 1 exclusion is unsolvable, 4 people is fine', () => {
  const rules = { participantIds: ['a', 'b', 'c'], exclusionPairs: [['a', 'b']] as [string, string][] };
  // a and b can both only give to c → impossible; verify we detect it
  assert.equal(drawNames(rules).ok, false);
  const rules4 = { participantIds: ['a', 'b', 'c', 'd'], exclusionPairs: [['a', 'b']] as [string, string][] };
  const r = drawNames(rules4);
  assert.ok(r.ok && isValidDraw(r.pairs, rules4));
});

test('draw: every valid receiver eventually appears (randomness)', () => {
  const seen = new Set<string>();
  for (let k = 0; k < 300; k++) {
    const r = drawNames({ participantIds: ['a', 'b', 'c', 'd'] });
    if (r.ok) seen.add(r.pairs.find((p) => p.giverId === 'a')!.receiverId);
  }
  assert.deepEqual([...seen].sort(), ['b', 'c', 'd']);
});

// ---- retailer link parsing ----
test('parse: Amazon ASIN', () => {
  const p = parseProductUrl('https://www.amazon.com/Some-Product/dp/B08N5WRWNW/ref=sr_1_1?keywords=x');
  assert.equal(p?.retailer, 'amazon');
  assert.equal(p?.productId, 'B08N5WRWNW');
  assert.equal(parseProductUrl('amazon.co.uk/gp/product/B000000001')?.productId, 'B000000001');
});
test('parse: Target TCIN', () => {
  const p = parseProductUrl('https://www.target.com/p/lego-dino/-/A-87654321#lnk=sametab');
  assert.equal(p?.retailer, 'target');
  assert.equal(p?.productId, '87654321');
});
test('parse: other + junk', () => {
  assert.equal(parseProductUrl('https://etsy.com/listing/123')?.retailer, 'other');
  assert.equal(parseProductUrl('not a url'), null);
});

test('links: only plain web addresses are accepted or opened', () => {
  // typed-in links: odd schemes can't pass as a product link
  for (const bad of ['javascript:alert(1)', 'intent://scan/#Intent;scheme=zxing;end', 'tel:5551234', 'http-x://shop.example/a', 'httpx://shop.example', 'file:///etc/passwd', 'market://details?id=com.x'])
    assert.equal(parseProductUrl(bad), null, bad);
  assert.equal(parseProductUrl('httpbin.org/get')?.retailer, 'other'); // starts with "http" but is a bare address
  assert.equal(parseProductUrl('HTTPS://Etsy.com/listing/1')?.retailer, 'other');
  // links read back from the shared database are checked again before they are opened
  assert.equal(safeWebUrl('https://www.target.com/p/x/-/A-12345678'), 'https://www.target.com/p/x/-/A-12345678');
  assert.equal(safeWebUrl('  http://shop.example/a  '), 'http://shop.example/a');
  for (const bad of [undefined, null, '', 'javascript:alert(1)', 'intent://x#Intent;end', 'sms:5551234', 'market://x', 'http-x://shop.example', 'https://localhost', 'https://'])
    assert.equal(safeWebUrl(bad as string | null | undefined), null, String(bad));
});

// ---- assistant mock ----
const ctx = {
  userName: 'Maria',
  members: [{ id: 'u_rosa', name: 'Grandma Rosa', relationship: 'Grandma', interests: ['baking', 'crosswords'] }],
  upcoming: [],
};
test('assistant: reminder intent keeps "birthday" in title', () => {
  const r = mockReply("Remind me to buy Grandma's birthday gift tomorrow at 5pm", ctx);
  const a = r.actions?.[0];
  assert.equal(a?.type, 'create_reminder');
  assert.ok(a?.type === 'create_reminder' && a.title.includes('birthday gift'));
  assert.equal(a?.type === 'create_reminder' && new Date(a.dueAt!).getHours(), 17);
});
test('assistant: how-to does not create anything', () => {
  const r = mockReply('How do I set a reminder for a birthday?', ctx);
  assert.equal(r.actions?.[0]?.type, 'navigate');
});
test('assistant: gift ideas use interests + budget', () => {
  const r = mockReply('Gift ideas for Grandma under $40', ctx);
  assert.ok(r.text.includes('under $40'));
  assert.ok(r.actions!.every((a) => a.type === 'add_gift_idea' && a.forMemberId === 'u_rosa' && a.priceMax === 40));
});
test('assistant: parseWhen weekday is in the future', () => {
  const d = parseWhen('friday at 8pm', new Date('2026-12-02T10:00:00'))!; // a Wednesday
  assert.equal(d.getDay(), 5);
  assert.equal(d.getHours(), 20);
});

// ---- shared backend: app <-> database translation ----
test('ids: makeId gives database-ready UUIDs', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const id = makeId('x');
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    seen.add(id);
  }
  assert.equal(seen.size, 2000);
});
test('cloud: partial edits only send the fields that changed', () => {
  assert.deepEqual(memberToRow({ name: 'Rosa' }), { name: 'Rosa' });
  const row = reminderToRow({ completed: true });
  assert.equal(row.completed, true);
  assert.deepEqual(Object.keys(row).sort(), ['completed', 'updated_at']);
  assert.deepEqual(eventToRow({}), {});
});
test('cloud: clearing an optional field sends null, not nothing', () => {
  assert.equal(memberToRow({ birthday: '' }).birthday, null);
  assert.equal(reminderToRow({ dueAt: undefined }).due_at, null);
  assert.equal(ideaToRow({ link: undefined }).link, null);
});
test('cloud: events and reminders survive a round trip', () => {
  const e = { id: 'e1', familyId: 'f1', title: 'Dinner', kind: 'event' as const, start: '2026-12-16T22:00:00.000Z', allDay: false, assignedMemberIds: ['m1'], createdBy: 'm1' };
  const back = eventFromRow({ ...eventToRow(e), ends_at: null, notes: null });
  assert.deepEqual({ ...back, end: undefined, notes: undefined }, { ...e, end: undefined, notes: undefined });
  const r = { id: 'r1', familyId: 'f1', title: 'Wrap', recurrence: 'none' as const, shared: false, completed: false, createdBy: 'm1', dueAt: '2026-12-14T01:00:00.000Z' };
  assert.deepEqual(reminderFromRow({ ...reminderToRow(r), assigned_member_id: null }), { ...r, assignedMemberId: undefined });
});
test('cloud: gift swap settings round trip, budget lives in one place', () => {
  const g = { id: 'g1', familyId: 'f1', name: 'Swap', occasion: 'exchange' as const, emoji: '🎁', memberIds: ['a', 'b'], recipientIds: [],
    date: '2026-12-24T12:00:00.000Z', createdBy: 'a', exchange: { participantIds: ['a', 'b', 'c'], exclusionPairs: [['a', 'b']] as [string, string][], budgetCap: 50 } };
  const row = groupToRow(g);
  assert.equal(row.date, '2026-12-24');
  assert.equal(row.budget_cap, 50);
  const back = groupFromRow({ ...row, budget_cap: '50.00' }); // Postgres numeric arrives as a string
  assert.equal(back.exchange?.budgetCap, 50);
  assert.deepEqual(back.exchange?.exclusionPairs, [['a', 'b']]);
  assert.equal(back.date, g.date);
  assert.equal(groupFromRow({ ...row, exchange_participant_ids: null }).exchange, undefined);
});
test('cloud: claims merge into ideas, and a hidden claim reads as unclaimed', () => {
  const row = { id: 'i1', family_id: 'f1', group_id: null, for_member_id: 'm2', title: 'Scarf', priority: 'high', added_by: 'm1', created_at: 'x', price_max: '40.00' };
  const claimed = ideaFromRow(row, { idea_id: 'i1', claimed_by: 'm3', purchased: true });
  assert.equal(claimed.claimedById, 'm3'); assert.equal(claimed.purchased, true); assert.equal(claimed.priceMax, 40);
  const hidden = ideaFromRow(row); // the database didn't send the claim (it's the recipient's phone)
  assert.equal(hidden.claimedById, undefined); assert.equal(hidden.purchased, false);
  assert.equal('claimed_by' in ideaToRow({ ...claimed }), false); // claims never ride along on the idea row
});

// ---- sign-in storage ----
const memory = (limit = Infinity): KeyValueBackend & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => { assert.ok(v.length <= limit, 'value too long for secure storage'); data.set(k, v); },
    removeItem: async (k) => { data.delete(k); } };
};
test('session storage: long values are split under the 2KB limit and read back whole', async () => {
  const secure = memory(2048), old = memory();
  const store = createChunkedStorage(secure, old);
  const session = JSON.stringify({ access_token: 'a'.repeat(1200), refresh_token: 'r'.repeat(200), user: { name: 'Zoë 🎄'.repeat(300) } });
  await store.setItem('sb-x-auth-token', session);
  assert.equal(await store.getItem('sb-x-auth-token'), session);
  assert.ok(secure.data.size > 2);
  await store.setItem('sb-x-auth-token', 'short'); // shrinking drops the extra pieces
  assert.equal(await store.getItem('sb-x-auth-token'), 'short');
  assert.equal(secure.data.size, 2);
  await store.removeItem('sb-x-auth-token');
  assert.equal(secure.data.size, 0);
  assert.equal(await store.getItem('sb-x-auth-token'), null);
});
test('session storage: an older AsyncStorage sign-in moves over once; torn writes read as signed out', async () => {
  const secure = memory(), old = memory();
  old.data.set('k', 'legacy-session');
  const store = createChunkedStorage(secure, old);
  assert.equal(await store.getItem('k'), 'legacy-session');
  assert.equal(old.data.has('k'), false);
  assert.equal(await store.getItem('k'), 'legacy-session'); // now served from secure storage
  secure.data.delete('k.chunk0');
  assert.equal(await store.getItem('k'), null);
});

// ---- reminder alerts on this phone ----
test('reminders: alerts follow assignment, completion, edits and deletes', () => {
  const now = Date.parse('2026-12-10T12:00:00.000Z');
  const base = { familyId: 'f1', recurrence: 'none' as const, shared: true, completed: false, dueAt: '2026-12-20T09:00:00.000Z' };
  const mineNew = { ...base, id: 'r1', title: 'Wrap', createdBy: 'other', assignedMemberId: 'me' }; // assigned to me, no alert yet
  const reassigned = { ...base, id: 'r2', title: 'Tree', createdBy: 'other', assignedMemberId: 'dad', notificationId: 'n2' };
  const done = { ...base, id: 'r3', title: 'Cards', createdBy: 'me', completed: true, notificationId: 'n3' };
  const edited = { ...base, id: 'r4', title: 'Bake (new time)', createdBy: 'me', notificationId: 'n4' };
  const fine = { ...base, id: 'r5', title: 'Lights', createdBy: 'me', notificationId: 'n5' };
  const past = { ...base, id: 'r6', title: 'Old', createdBy: 'me', dueAt: '2026-12-01T09:00:00.000Z' };
  const lost = { ...base, id: 'r7', title: 'Lost', createdBy: 'me', notificationId: 'gone' }; // OS dropped it
  const scheduled = [
    { id: 'n2', kind: REMINDER_ALERT_KIND, reminderId: 'r2', sig: reminderSignature(reassigned) },
    { id: 'n3', kind: REMINDER_ALERT_KIND, reminderId: 'r3', sig: reminderSignature(done) },
    { id: 'n4', kind: REMINDER_ALERT_KIND, reminderId: 'r4', sig: 'Bake|2026-12-20T09:00:00.000Z|none' },
    { id: 'n5', kind: REMINDER_ALERT_KIND, reminderId: 'r5', sig: reminderSignature(fine) },
    { id: 'n9', kind: REMINDER_ALERT_KIND, reminderId: 'deleted', sig: 'x' }, // reminder deleted elsewhere
    { id: 'swap', kind: 'swap-reminder' }, // someone else's business
  ];
  const plan = planReminderSync([mineNew, reassigned, done, edited, fine, past, lost], scheduled, 'me', now);
  assert.deepEqual(plan.cancel.sort(), ['n2', 'n3', 'n4', 'n9']);
  assert.deepEqual(plan.schedule.map((r) => r.id).sort(), ['r1', 'r4', 'r7']);
  assert.deepEqual(plan.clear.sort(), ['r2', 'r3']);
  // signed out: nothing wanted, every tagged alert goes
  assert.deepEqual(planReminderSync([fine], scheduled, null, now).schedule, []);
});

test('edit rights: kids and guests are limited, adults and admins are not', () => {
  assert.equal(isLimitedEditor({ role: 'kid' }, false, 'cloud'), true);
  assert.equal(isLimitedEditor({ role: 'member' }, true, 'cloud'), true);
  assert.equal(isLimitedEditor({ role: 'member' }, false, 'cloud'), false);
  assert.equal(isLimitedEditor({ role: 'admin' }, true, 'cloud'), false);
  assert.equal(isLimitedEditor({ role: 'member' }, true, 'sample'), false);
  assert.equal(canChangeItem(true, 'kid', { createdBy: 'kid' }), true);
  assert.equal(canChangeItem(true, 'kid', { createdBy: 'mom' }), false);
  assert.equal(canChangeItem(true, 'kid', { createdBy: null }), false);
  assert.equal(canChangeItem(false, 'mom', { createdBy: 'kid' }), true);
});

// ---- which family to show ----
test('family pick: same answer every time, and the family already showing wins', () => {
  const rows = [
    { id: 'm3', family_id: 'fC', created_at: '2026-03-01T00:00:00Z' },
    { id: 'm1', family_id: 'fA', created_at: '2026-01-01T00:00:00Z' },
    { id: 'm2', family_id: 'fB', created_at: '2026-01-01T00:00:00Z' }, // same time as m1: lower id wins
  ];
  assert.equal(pickMembership(rows)?.family_id, 'fA');
  assert.equal(pickMembership([...rows].reverse())?.family_id, 'fA'); // row order from the database doesn't matter
  assert.equal(pickMembership(rows, 'fC')?.family_id, 'fC'); // showing / just joined
  assert.equal(pickMembership(rows, 'gone')?.family_id, 'fA'); // removed from it: back to the oldest
  assert.equal(pickMembership(rows, null)?.family_id, 'fA');
  assert.equal(pickMembership([], 'fA'), null);
  assert.equal(pickMembership([{ id: 'x', family_id: 'fZ' }])?.family_id, 'fZ'); // no created_at
});

test('edit rights: a kid or guest can tick a reminder assigned to them, nothing more', () => {
  const byAdult = { createdBy: 'mom', assignedMemberId: 'kid' };
  assert.equal(canToggleReminder(true, 'kid', byAdult), true); // assigned to me, made by an adult
  assert.equal(canChangeItem(true, 'kid', byAdult), false); // but still can't edit or delete it
  assert.equal(canToggleReminder(true, 'kid', { createdBy: 'mom', assignedMemberId: 'sis' }), false); // someone else's
  assert.equal(canToggleReminder(true, 'kid', { createdBy: 'mom', assignedMemberId: null }), false); // unassigned
  assert.equal(canToggleReminder(true, 'kid', { createdBy: 'mom' }), false);
  assert.equal(canToggleReminder(true, undefined, byAdult), false); // not signed in as anyone
  assert.equal(canToggleReminder(true, 'kid', { createdBy: 'kid', assignedMemberId: null }), true); // my own
  assert.equal(canToggleReminder(false, 'mom', { createdBy: 'kid', assignedMemberId: 'sis' }), true); // adults unaffected
  assert.equal(isToggleOnlyPatch({ completed: true }), true);
  assert.equal(isToggleOnlyPatch({ completed: true, notificationId: 'n1' }), true);
  assert.equal(isToggleOnlyPatch({ title: 'x' }), false);
  assert.equal(isToggleOnlyPatch({ completed: true, dueAt: 'x' }), false);
  assert.equal(isToggleOnlyPatch({}), true);
});

// ---- simplified layout: Plan links, old routes, Home summary, to-do filters ----
test('plan: links pick the right view and editor, old ?new=1 still means a new event', () => {
  assert.deepEqual(planIntent({}), { view: 'calendar', open: null });
  assert.deepEqual(planIntent({ view: 'todos' }), { view: 'todos', open: null });
  assert.deepEqual(planIntent({ new: 'todo' }), { view: 'todos', open: 'todo' });
  assert.deepEqual(planIntent({ new: 'event' }), { view: 'calendar', open: 'event' });
  assert.deepEqual(planIntent({ new: '1' }), { view: 'calendar', open: 'event' }); // the old + drawer / Home links
  assert.deepEqual(planIntent({ new: 'todo', view: 'calendar' }), { view: 'todos', open: 'todo' }); // the editor wins
  assert.deepEqual(planIntent({ view: ['todos', 'x'] }), { view: 'todos', open: null });
  assert.deepEqual(planIntent({ new: 'nonsense' }), { view: 'calendar', open: null });
});

test('plan: old Reminders / Today / calendar links land on Plan with what they asked for', () => {
  assert.deepEqual(legacyPlanParams('reminders', {}), { view: 'todos' });
  assert.deepEqual(legacyPlanParams('reminders', { new: '1' }), { view: 'todos', new: 'todo' });
  assert.deepEqual(legacyPlanParams('calendar', { new: '1', date: '2026-12-24T00:00:00.000Z', title: 'Dinner' }),
    { view: 'calendar', new: 'event', date: '2026-12-24T00:00:00.000Z', title: 'Dinner' });
  assert.deepEqual(legacyPlanParams('today', {}), { view: 'calendar' });
  assert.deepEqual(legacyPlanParams('calendar', { date: '', new: undefined }), { view: 'calendar' }); // empty values dropped
  // and the result reads back the same way on Plan
  assert.deepEqual(planIntent(legacyPlanParams('reminders', { new: '1' })), { view: 'todos', open: 'todo' });
  assert.deepEqual(planIntent(legacyPlanParams('calendar', { new: '1' })), { view: 'calendar', open: 'event' });
});

test('home: one thing up next, three more this week, holidays only fill in', () => {
  const now = new Date('2026-12-14T09:00:00Z');
  const at = (d: number) => new Date(now.getTime() + d * 864e5).toISOString();
  const items = [
    { id: 'h1', start: at(1), kind: 'holiday' }, { id: 'e1', start: at(1), kind: 'event' },
    { id: 't1', start: at(-1), kind: 'todo' }, // overdue to-do stays on top
    { id: 'h2', start: at(2), kind: 'holiday' }, { id: 'h3', start: at(3), kind: 'holiday' },
    { id: 'b1', start: at(4), kind: 'birthday' }, { id: 'later', start: at(20), kind: 'event' },
  ];
  const f = homeFeed(items, now);
  assert.equal(f.next?.id, 't1');
  assert.deepEqual(f.thisWeek.map((e) => e.id), ['e1', 'h1', 'h2']); // same day: family plans before the holiday
  assert.equal(f.thisWeek.length, 3);
  assert.equal(f.weekCount, 5); // t1, e1, h1, h2, b1 (the third holiday is dropped, "later" is next month)
  assert.ok(!f.thisWeek.some((e) => e.id === 'h3'));
  // a holiday gathering the family added is their own plan: never capped behind generic holidays
  const own = homeFeed([...items, { id: 'dinner', start: at(5), kind: 'holiday', createdBy: 'rosa' }], now, 10);
  assert.ok(own.thisWeek.some((e) => e.id === 'dinner'));
  assert.equal(isGenericHoliday({ id: 'x', start: at(1), kind: 'holiday', createdBy: 'system' }), true);
  const quiet = homeFeed([], now);
  assert.equal(quiet.next, undefined);
  assert.deepEqual(quiet.thisWeek, []);
  assert.equal(homeFeed([{ id: 'x', start: at(30), kind: 'event' }], now).thisWeek.length, 0); // next is far off: nothing "this week"
});

test('to-dos: open / mine / done, personal ones stay private, soonest first', () => {
  const rs = [
    { id: 'a', createdBy: 'mom', shared: true, completed: false, dueAt: '2026-12-20' },
    { id: 'b', createdBy: 'mom', shared: true, completed: false, assignedMemberId: 'kid', dueAt: '2026-12-15' },
    { id: 'c', createdBy: 'mom', shared: false, completed: false, dueAt: '2026-12-10' }, // mom's personal one
    { id: 'd', createdBy: 'kid', shared: false, completed: false }, // kid's personal one, no date
    { id: 'e', createdBy: 'dad', shared: true, completed: true, dueAt: '2026-12-01' },
  ];
  assert.deepEqual(filterTodos(rs, 'kid', 'open').map((r) => r.id), ['b', 'a', 'd']);
  assert.deepEqual(filterTodos(rs, 'kid', 'mine').map((r) => r.id), ['b', 'd']);
  assert.deepEqual(filterTodos(rs, 'kid', 'done').map((r) => r.id), ['e']);
  assert.deepEqual(filterTodos(rs, 'mom', 'open').map((r) => r.id), ['c', 'b', 'a']);
  assert.deepEqual(filterTodos(rs, undefined, 'open').map((r) => r.id), ['b', 'a']);
});

test('gift exchange: three steps, and the step never runs off either end', () => {
  assert.equal(SWAP_STEPS.length, 3);
  assert.equal(clampStep(-1), 0);
  assert.equal(clampStep(1), 1);
  assert.equal(clampStep(7), 2);
});

test('gift exchange: occasion is optional and defaults to "Gift Exchange"', () => {
  assert.equal(exchangeLabel(undefined), 'Gift Exchange');
  assert.equal(exchangeLabel(null), 'Gift Exchange');
  assert.equal(exchangeLabel('   '), 'Gift Exchange');
  assert.equal(exchangeLabel('Birthday'), 'Birthday Gift Exchange');
  assert.equal(exchangeLabel('Office party'), 'Office party Gift Exchange');
  assert.equal(exchangeLabel('  Baby   shower '), 'Baby shower Gift Exchange');
  assert.equal(exchangeLabel('Graduation gift swap'), 'Graduation gift swap'); // don't repeat the words
  assert.equal(cleanOccasionLabel(''), undefined);
  assert.equal(cleanOccasionLabel('x'.repeat(60))!.length, 40);
});
test('gift exchange: occasion choices include Holiday, New Year’s and Secret Santa', () => {
  assert.deepEqual([...OCCASION_SUGGESTIONS], ['Holiday', 'New Year’s', 'Secret Santa', 'Birthday', 'Baby shower', 'Office party']);
  assert.equal(exchangeLabel('Holiday'), 'Holiday Gift Exchange');
  assert.equal(exchangeLabel('New Year’s'), 'New Year’s Gift Exchange');
  assert.equal(exchangeLabel('Secret Santa'), 'Secret Santa'); // already names the exchange
  assert.equal(exchangeLabel(' secret santa '), 'secret santa');
  assert.equal(exchangeLabel('Secret Santa party'), 'Secret Santa party Gift Exchange');
});
test('cloud: gift exchange occasion round trip', () => {
  const g = { id: 'g1', familyId: 'f1', name: 'Birthday Gift Exchange', occasion: 'exchange' as const, occasionLabel: 'Birthday', emoji: '🎁', memberIds: ['a', 'b'], recipientIds: [], createdBy: 'a' };
  const row = groupToRow(g);
  assert.equal(row.occasion_label, 'Birthday');
  assert.equal(groupFromRow({ ...row, member_ids: [], recipient_ids: [] }).occasionLabel, 'Birthday');
  assert.equal(groupToRow({ occasionLabel: undefined }).occasion_label, null); // clearing it
  assert.equal('occasion_label' in groupToRow({ name: 'Renamed' }), false); // other edits leave it alone
  assert.equal(groupFromRow({ ...row, occasion_label: null, member_ids: [], recipient_ids: [] }).occasionLabel, undefined);
});

// ---- bookable calendar: RSVPs and sign-up slots (migration 0020) ----
test('rsvp: one answer per person, tap again to clear, others untouched', () => {
  let r = applyRsvp([], 'e1', 'maria', 'going');
  r = applyRsvp(r, 'e1', 'dan', 'maybe');
  r = applyRsvp(r, 'e2', 'maria', 'no');
  r = applyRsvp(r, 'e1', 'maria', 'no'); // switch
  const s = summarizeRsvps(r, 'e1', 'maria', ['dan', 'maria']);
  assert.deepEqual(s, { going: [], maybe: ['dan'], no: ['maria'], mine: 'no' });
  assert.equal(nextRsvp('going', 'going'), null);
  assert.equal(nextRsvp('going', 'maybe'), 'maybe');
  assert.equal(nextRsvp(undefined, 'going'), 'going');
  r = applyRsvp(r, 'e1', 'maria', null);
  assert.equal(summarizeRsvps(r, 'e1', 'maria').mine, undefined);
  assert.equal(summarizeRsvps(r, 'e2', 'maria').mine, 'no'); // the other event keeps its answer
});

test('rsvp: listed in family order', () => {
  const r = [{ eventId: 'e', memberId: 'c', status: 'going' as const }, { eventId: 'e', memberId: 'a', status: 'going' as const }, { eventId: 'e', memberId: 'x', status: 'going' as const }];
  assert.deepEqual(summarizeRsvps(r, 'e', undefined, ['a', 'b', 'c']).going, ['a', 'c', 'x']);
});

test('slots: claim open, release mine, host frees others, otherwise nothing', () => {
  const open = { id: 's', eventId: 'e', label: 'Dessert', position: 0 };
  const mine = { ...open, claimedById: 'leo' };
  const theirs = { ...open, claimedById: 'rosa' };
  assert.equal(slotAction(open, 'leo', false), 'claim');
  assert.equal(slotAction(mine, 'leo', false), 'release');
  assert.equal(slotAction(theirs, 'leo', false), 'none');
  assert.equal(slotAction(theirs, 'maria', true), 'free');
  assert.equal(slotAction(open, undefined, true), 'none');
});

test('slots: order, counts and the card line', () => {
  const slots = [
    { id: '2', eventId: 'e', label: 'Drinks', position: 1 },
    { id: '1', eventId: 'e', label: 'Main', position: 0, claimedById: 'me' },
    { id: '3', eventId: 'other', label: 'x', position: 0 },
  ];
  assert.deepEqual(slotsFor(slots, 'e').map((s) => s.id), ['1', '2']);
  const sum = summarizeSlots(slots, 'e', 'me');
  assert.deepEqual(sum, { total: 2, open: 1, mine: 1 });
  const r = { going: ['a', 'b', 'c'], maybe: ['d'], no: [] };
  assert.equal(bookingLine(r, sum), '3 going · 1 maybe · 1 slot open');
  assert.equal(bookingLine(r, { total: 5, open: 2, mine: 0 }), '3 going · 1 maybe · 2 slots open');
  assert.equal(bookingLine({ going: [], maybe: [], no: ['a'] }, { total: 2, open: 0, mine: 0 }), 'all slots taken');
  assert.equal(bookingLine({ going: [], maybe: [], no: [] }, { total: 0, open: 0, mine: 0 }), '');
});

test('slots: pasted lists become clean labels, no blanks or repeats', () => {
  assert.deepEqual(parseSlotLabels('Main dish, Dessert\n- Drinks\n\n1. Salad; dessert', ['Plates']), ['Main dish', 'Dessert', 'Drinks', 'Salad']);
  assert.deepEqual(parseSlotLabels('Plates', ['plates']), []);
  assert.deepEqual(parseSlotLabels('9:00\n9:15\n10:00\n2) Pick-up 3pm'), ['9:00', '9:15', '10:00', 'Pick-up 3pm']); // times keep their numbers
  assert.equal(parseSlotLabels('x'.repeat(200))[0].length, 80);
});

test('bookable: plans, birthdays and holiday gatherings, not gift deadlines', () => {
  assert.equal(isBookableKind('event'), true);
  assert.equal(isBookableKind('holiday'), true);
  assert.equal(isBookableKind('birthday'), true);
  assert.equal(isBookableKind('gift-deadline'), false);
});

test('cloud: rsvp and slot rows round trip, claims are never written directly', () => {
  const row = rsvpToRow({ eventId: 'e', memberId: 'm', status: 'maybe' }, 'f');
  assert.deepEqual({ ...row, updated_at: undefined }, { event_id: 'e', family_id: 'f', member_id: 'm', status: 'maybe', updated_at: undefined });
  assert.deepEqual(rsvpFromRow(row), { eventId: 'e', memberId: 'm', status: 'maybe' });
  const s = slotToRow({ id: 's', eventId: 'e', label: '  Dessert ', position: 2, claimedById: 'm' }, 'f');
  assert.equal(s.label, 'Dessert');
  assert.equal('claimed_by' in s, false);
  assert.deepEqual(slotFromRow({ ...s, claimed_by: null, created_by: 'h' }), { id: 's', eventId: 'e', label: 'Dessert', position: 2, claimedById: undefined, createdBy: 'h' });
  assert.deepEqual(Object.keys(slotToRow({ label: 'Pie' })).sort(), ['label', 'updated_at']); // a rename sends only the label
});

// ---- Plan: Find a time polls ----
test('polls: tally, ranking, leader and ties (the host breaks ties)', () => {
  const { poll, options, votes } = buildSamplePoll('f');
  assert.deepEqual(tallyOption(votes, 'po2'), { yes: 4, maybe: 1 });
  assert.deepEqual(rankOptions(options, votes).map((r) => r.option.id), ['po2', 'po1', 'po3']);
  assert.deepEqual(leadingOptions(options, votes).map((o) => o.id), ['po2']);
  assert.equal(suggestedOption(options, votes)?.id, 'po2');
  assert.equal(isTie(options, votes), false);
  // Maria joins po1 with Yes votes until it ties po2: 4 yes, 1 maybe each. No option is preselected.
  let v = applyVote(votes, { optionId: 'po1', pollId: poll.id }, 'u_maria', 'yes');
  v = applyVote(v, { optionId: 'po1', pollId: poll.id }, 'u_leo', 'yes');
  v = applyVote(v, { optionId: 'po1', pollId: poll.id }, 'u_joe', 'yes');
  assert.deepEqual(tallyOption(v, 'po1'), { yes: 4, maybe: 2 });
  v = applyVote(v, { optionId: 'po1', pollId: poll.id }, 'u_rosa', null); // Rosa can't make po1 after all
  assert.deepEqual(tallyOption(v, 'po1'), { yes: 4, maybe: 1 });
  assert.equal(isTie(options, v), true);
  assert.equal(suggestedOption(options, v), undefined);
  assert.deepEqual(leadingOptions(options, []), []); // nobody voted: no leader
});

test('polls: votes replace, clear and only the caller changes', () => {
  assert.equal(nextVote(undefined, 'yes'), 'yes');
  assert.equal(nextVote('yes', 'yes'), null); // same answer again clears it
  assert.equal(nextVote('yes', 'maybe'), 'maybe');
  const v1 = applyVote([], { optionId: 'a', pollId: 'p' }, 'm1', 'maybe');
  const v2 = applyVote(v1, { optionId: 'a', pollId: 'p' }, 'm1', 'yes');
  assert.deepEqual(v2.map((x) => x.vote), ['yes']);
  assert.deepEqual(applyVote(v2, { optionId: 'a', pollId: 'p' }, 'm2', 'yes').length, 2);
  assert.deepEqual(yesVoters(v2, 'a'), ['m1']);
  assert.deepEqual(waitingOn(['m1', 'm2'], v2, 'p'), ['m2']);
});

test('polls: who is the host, when voting is open, who must confirm', () => {
  const poll = { id: 'p', familyId: 'f', title: 'x', durationMinutes: 60, status: 'open' as const, createdBy: 'kid', createdAt: '' };
  assert.equal(canManagePoll(false, 'dad', poll), true);   // adults manage any poll
  assert.equal(canManagePoll(true, 'kid', poll), true);    // a kid manages their own
  assert.equal(canManagePoll(true, 'other-kid', poll), false);
  assert.equal(isVotingOpen(poll), true);
  assert.equal(isVotingOpen({ ...poll, closesAt: new Date(Date.now() - 1000).toISOString() }), false);
  assert.equal(isVotingOpen({ ...poll, status: 'closed' }), false);
  const closed = { ...poll, status: 'closed' as const, eventId: 'e1', chosenOptionId: 'a' };
  const votes = [{ optionId: 'a', pollId: 'p', memberId: 'm1', vote: 'yes' as const }, { optionId: 'a', pollId: 'p', memberId: 'm2', vote: 'maybe' as const }];
  assert.equal(needsConfirm(closed, votes, [], 'm1'), true);                                  // Yes voter, no answer yet
  assert.equal(needsConfirm(closed, votes, [{ eventId: 'e1', memberId: 'm1' }], 'm1'), false); // already answered
  assert.equal(needsConfirm(closed, votes, [], 'm2'), false);                                  // Maybe voters aren't suggested
  assert.equal(needsConfirm(poll, votes, [], 'm1'), false);                                    // still open
  const p = pollsNeedingMyVote([poll], votes, 'm9');
  assert.equal(p.length, 1);
  assert.equal(pollsNeedingMyVote([poll], votes, 'm1').length, 0);
});

test('polls: a new poll needs 2 to 8 future, different times', () => {
  const now = Date.UTC(2026, 11, 14);
  const t = (d: number) => ({ start: new Date(now + d * 864e5).toISOString() });
  assert.equal(pollProblem('Game night', [t(1), t(2)], now), null);
  assert.match(pollProblem('', [t(1), t(2)], now)!, /title/);
  assert.match(pollProblem('x', [t(1)], now)!, /at least 2/);
  assert.match(pollProblem('x', Array.from({ length: 9 }, (_, i) => t(i + 1)), now)!, /Up to 8/);
  assert.match(pollProblem('x', [t(-1), t(2)], now)!, /future/);
  assert.match(pollProblem('x', [t(1), t(1)], now)!, /once/);
});

test('guest links: a guest-held slot is taken; only the host can free it', () => {
  const g = { id: 's', eventId: 'e', label: 'Rolls', position: 0, claimedByGuest: true };
  assert.equal(slotAction(g, 'leo', false), 'none');
  assert.equal(slotAction(g, 'maria', true), 'free');
  assert.deepEqual(summarizeSlots([g, { id: 't', eventId: 'e', label: 'Pie', position: 1 }], 'e', 'leo'), { total: 2, open: 1, mine: 0 });
  assert.equal(slotFromRow({ id: 's', event_id: 'e', label: 'Rolls', position: 0, claimed_by: null, claimed_by_guest: 'g1' }).claimedByGuest, true);
  assert.equal('claimedByGuest' in slotFromRow({ id: 's', event_id: 'e', label: 'Rolls', position: 0 }), false); // before 0022: unchanged rows
});

// ---- Plan: Who's free? ----
test('who’s free: going/assigned busy, maybe, can’t go is free, all-day covers the day, no gift deadlines', () => {
  const days = weekDays(new Date(2026, 11, 14, 15));
  assert.equal(days.length, 7);
  assert.equal(days[0].getTime(), new Date(2026, 11, 14).getTime());
  const ev = (id: string, d: number, extra = {}) => ({ id, familyId: 'f', title: 'secret ' + id, kind: 'event' as const, start: new Date(2026, 11, d, 18).toISOString(), allDay: false, assignedMemberIds: [] as string[], createdBy: 'x', ...extra });
  const events = [
    ev('dinner', 14, { assignedMemberIds: ['a', 'b'] }), ev('game', 15), ev('trip', 16, { allDay: true, start: new Date(2026, 11, 16).toISOString(), end: new Date(2026, 11, 18).toISOString(), assignedMemberIds: ['c'] }),
    ev('swap', 18, { kind: 'gift-deadline' as const, assignedMemberIds: ['a', 'b', 'c'] }),
  ];
  const rsvps = [{ eventId: 'dinner', memberId: 'b', status: 'no' as const }, { eventId: 'game', memberId: 'c', status: 'maybe' as const }, { eventId: 'game', memberId: 'a', status: 'going' as const }];
  assert.equal(statusFor(events[0], 'a', rsvps), 'busy');
  assert.equal(statusFor(events[0], 'b', rsvps), 'free'); // said Can't go
  const g = availabilityGrid(events, rsvps, ['a', 'b', 'c'], days);
  assert.deepEqual(g.a.slice(0, 5), ['busy', 'busy', 'free', 'free', 'free']);
  assert.deepEqual(g.b.slice(0, 5), ['free', 'free', 'free', 'free', 'free']);
  assert.deepEqual(g.c.slice(0, 5), ['free', 'maybe', 'busy', 'busy', 'free']); // two-day trip, gift deadline ignored
  assert.deepEqual(everyoneFree(g), [4, 5, 6]);
  assert.deepEqual(everyoneFree({ a: g.a }), []); // one person: nothing to call out
  assert.equal(JSON.stringify(g).includes('secret'), false); // titles never reach the grid
  assert.equal(touchesDay(events[0], days[1]), false);
  // all-day end at local midnight is exclusive; any other end time includes its day
  const allDay = (end: Date) => ({ start: new Date(2026, 11, 16).toISOString(), end: end.toISOString(), allDay: true });
  assert.equal(touchesDay(allDay(new Date(2026, 11, 17)), days[3]), false);
  assert.equal(touchesDay(allDay(new Date(2026, 11, 17, 12)), days[3]), true);
  assert.equal(touchesDay(allDay(new Date(2026, 11, 16)), days[2]), true); // end == start still covers the day
  // before migration 0020 there are no RSVPs: assigned members only, nothing throws
  assert.deepEqual(availabilityGrid(events, [], ['b'], days).b.slice(0, 2), ['busy', 'free']);
});

test('who’s free: kids and guests see only their own row', () => {
  assert.deepEqual(visibleMemberIds(['a', 'kid', 'b'], 'kid', true), ['kid']);
  assert.deepEqual(visibleMemberIds(['a', 'kid', 'b'], 'a', false), ['a', 'kid', 'b']);
});

// ---- Plan: "Mark myself busy" (issue #59) ----
test('mark busy: marks fill the grid, worst of events and marks wins, Can’t go doesn’t cancel a mark', () => {
  const days = weekDays(new Date(2026, 11, 14, 15)); // Mon Dec 14 .. Sun Dec 20
  const mk = (id: string, memberId: string, fromDay: string, toDay: string, status: 'busy' | 'maybe' = 'busy') => ({ id, memberId, fromDay, toDay, status });
  const ev = (id: string, d: number, extra = {}) => ({ id, familyId: 'f', title: id, kind: 'event' as const, start: new Date(2026, 11, d, 18).toISOString(), allDay: false, assignedMemberIds: [] as string[], createdBy: 'x', ...extra });
  // a mark with no events
  assert.deepEqual(availabilityGrid([], [], ['a'], days, [mk('1', 'a', '2026-12-17', '2026-12-18')]).a, ['free', 'free', 'free', 'busy', 'busy', 'free', 'free']);
  // a one-day range
  assert.deepEqual(availabilityGrid([], [], ['a'], days, [mk('1', 'a', '2026-12-19', '2026-12-19', 'maybe')]).a, ['free', 'free', 'free', 'free', 'free', 'maybe', 'free']);
  // only that person's row changes
  assert.deepEqual(availabilityGrid([], [], ['a', 'b'], days, [mk('1', 'a', '2026-12-14', '2026-12-14')]).b, Array(7).fill('free'));
  // a mark and an event on the same day: still busy
  assert.equal(availabilityGrid([ev('e', 15, { assignedMemberIds: ['a'] })], [], ['a'], days, [mk('1', 'a', '2026-12-15', '2026-12-15')]).a[1], 'busy');
  // ~ mark with a ✕ event, and ✕ mark with a ~ event: ✕ wins both ways
  assert.equal(availabilityGrid([ev('e', 15, { assignedMemberIds: ['a'] })], [], ['a'], days, [mk('1', 'a', '2026-12-15', '2026-12-15', 'maybe')]).a[1], 'busy');
  const maybeRsvp = [{ eventId: 'e', memberId: 'a', status: 'maybe' as const }];
  assert.equal(availabilityGrid([ev('e', 15)], maybeRsvp, ['a'], days, [mk('1', 'a', '2026-12-15', '2026-12-15')]).a[1], 'busy');
  assert.equal(availabilityGrid([ev('e', 15)], maybeRsvp, ['a'], days, [mk('1', 'a', '2026-12-15', '2026-12-15', 'maybe')]).a[1], 'maybe');
  // "Can't go" on an event the same day doesn't cancel the mark
  const cantGo = [{ eventId: 'e', memberId: 'a', status: 'no' as const }];
  assert.equal(availabilityGrid([ev('e', 16, { assignedMemberIds: ['a'] })], cantGo, ['a'], days, [mk('1', 'a', '2026-12-16', '2026-12-16', 'maybe')]).a[2], 'maybe');
  assert.equal(availabilityGrid([ev('e', 16, { assignedMemberIds: ['a'] })], cantGo, ['a'], days).a[2], 'free');
  // overlapping marks: allowed, worst wins, nothing merged
  const overlap = [mk('1', 'a', '2026-12-14', '2026-12-16', 'maybe'), mk('2', 'a', '2026-12-16', '2026-12-17')];
  assert.deepEqual(availabilityGrid([], [], ['a'], days, overlap).a.slice(0, 5), ['maybe', 'maybe', 'busy', 'busy', 'free']);
  // a range spanning a month end
  const nye = weekDays(new Date(2026, 11, 29)); // Tue Dec 29 .. Mon Jan 4
  assert.deepEqual(availabilityGrid([], [], ['a'], nye, [mk('1', 'a', '2026-12-31', '2027-01-02')]).a, ['free', 'free', 'busy', 'busy', 'busy', 'free', 'free']);
  // without marks, older callers get the same grid as before
  assert.deepEqual(availabilityGrid([ev('e', 15, { assignedMemberIds: ['a'] })], [], ['a'], days), availabilityGrid([ev('e', 15, { assignedMemberIds: ['a'] })], [], ['a'], days, []));
});

test('mark busy: ✕ and ~ days drop out of "Everyone’s free"', () => {
  const days = weekDays(new Date(2026, 11, 14));
  const g = availabilityGrid([], [], ['a', 'b'], days, [
    { id: '1', memberId: 'a', fromDay: '2026-12-17', toDay: '2026-12-18', status: 'busy' as const },
    { id: '2', memberId: 'b', fromDay: '2026-12-19', toDay: '2026-12-19', status: 'maybe' as const },
  ]);
  assert.deepEqual(everyoneFree(g), [0, 1, 2, 6]);
});

test('mark busy: local YYYY-MM-DD days, ranges, limits and list helpers', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05'); // local getters, never UTC
  assert.equal(dayKey(new Date(2026, 11, 31, 0, 0)), '2026-12-31');
  assert.equal(keyToDate('2027-03-14').getDate(), 14);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-13', 1), '2027-03-14'); // across US daylight saving
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2);
  assert.equal(coversDay({ fromDay: '2026-12-17', toDay: '2026-12-18' }, '2026-12-18'), true);
  assert.equal(coversDay({ fromDay: '2026-12-17', toDay: '2026-12-18' }, '2026-12-19'), false);
  assert.deepEqual(clampRange('2026-12-18', '2026-12-17'), { fromDay: '2026-12-17', toDay: '2026-12-18' });
  assert.deepEqual(clampRange('2026-12-01', '2027-06-01'), { fromDay: '2026-12-01', toDay: addDays('2026-12-01', MAX_MARK_SPAN) });
  assert.equal(isValidMark({ fromDay: '2026-12-01', toDay: addDays('2026-12-01', MAX_MARK_SPAN), status: 'busy' }), true);
  assert.equal(isValidMark({ fromDay: '2026-12-01', toDay: addDays('2026-12-01', MAX_MARK_SPAN + 1), status: 'busy' }), false);
  assert.equal(isValidMark({ fromDay: '2026-12-02', toDay: '2026-12-01', status: 'busy' }), false);
  assert.equal(isValidMark({ fromDay: '2026-12-1', toDay: '2026-12-01', status: 'busy' }), false);
  const a = { id: '1', memberId: 'a', fromDay: '2026-12-14', toDay: '2026-12-16', status: 'maybe' as const };
  const b = { id: '2', memberId: 'a', fromDay: '2026-12-16', toDay: '2026-12-16', status: 'busy' as const };
  const c = { id: '3', memberId: 'b', fromDay: '2026-12-01', toDay: '2026-12-02', status: 'busy' as const };
  assert.equal(markOn([a, b, c], 'a', '2026-12-16')?.id, '2'); // newest covering mark is the one a tap edits
  assert.equal(markOn([a, b, c], 'a', '2026-12-15')?.id, '1');
  assert.equal(markOn([a, b, c], 'b', '2026-12-16'), undefined); // never someone else's
  assert.equal(markOn([a, b, c], undefined, '2026-12-16'), undefined);
  assert.deepEqual(upsertMark([a, b], { ...a, status: 'busy' }).map((x) => x.id + x.status), ['1busy', '2busy']); // replaced in place
  assert.deepEqual(upsertMark([a], b).map((x) => x.id), ['1', '2']);
  assert.deepEqual(activeMarks([a, b, c], 'a', '2026-12-16').map((x) => x.id), ['1', '2']); // past marks don't count toward the cap
  assert.deepEqual(activeMarks([a, b, c], 'a', '2026-12-17'), []);
  assert.deepEqual(pruneMarks([a, b, c], '2026-12-10').map((x) => x.id), ['1', '2']); // ended more than 7 days ago: dropped
  assert.deepEqual(pruneMarks([a, b, c], '2026-12-09').map((x) => x.id), ['1', '2', '3']);
});

test('mark busy: save/remove/restore rules (own only, 60 days, cap of 100 upcoming, Undo can’t pass the cap)', () => {
  const today = '2026-12-14';
  assert.equal(isDayKey('2026-13-45'), false);
  assert.equal(isDayKey('2026-02-29'), false);
  assert.equal(isDayKey('2028-02-29'), true);
  assert.equal(saveMarkIn([], { fromDay: '2026-13-45', toDay: '2026-13-45', status: 'busy' }, 'a', today, 'n'), null);
  // new mark: gets the new id and my member id; range put in order and clamped
  const r1 = saveMarkIn([], { fromDay: '2026-12-18', toDay: '2026-12-17', status: 'busy' }, 'a', today, 'n1')!;
  assert.deepEqual(r1.mark, { id: 'n1', memberId: 'a', fromDay: '2026-12-17', toDay: '2026-12-18', status: 'busy' });
  assert.equal(saveMarkIn([], { fromDay: '2026-12-01', toDay: '2027-12-01', status: 'busy' }, 'a', today, 'n')!.mark.toDay, '2027-01-30');
  // someone else's mark can't be edited, removed or restored
  const theirs = { id: 't', memberId: 'b', fromDay: '2026-12-15', toDay: '2026-12-15', status: 'busy' as const };
  assert.equal(saveMarkIn([theirs], { id: 't', fromDay: '2026-12-15', toDay: '2026-12-16', status: 'maybe' }, 'a', today, 'n'), null);
  assert.equal(removeMarkIn([theirs], 't', 'a'), null);
  assert.equal(restoreMarkIn([], theirs, 'a', today), null);
  assert.equal(saveMarkIn([], { id: 'missing', fromDay: '2026-12-15', toDay: '2026-12-15', status: 'busy' }, 'a', today, 'n'), null);
  // editing keeps the id and the place in the list
  const edited = saveMarkIn([r1.mark, theirs], { id: 'n1', fromDay: '2026-12-17', toDay: '2026-12-19', status: 'maybe' }, 'a', today, 'x')!;
  assert.deepEqual(edited.list.map((x) => x.id + x.toDay + x.status), ['n12026-12-19maybe', 't2026-12-15busy']);
  // the cap: 100 upcoming marks is the most; past marks don't count
  const many = Array.from({ length: 99 }, (_, i) => ({ id: 'm' + i, memberId: 'a', fromDay: '2026-12-20', toDay: '2026-12-20', status: 'busy' as const }));
  const past = { id: 'p', memberId: 'a', fromDay: '2026-12-10', toDay: '2026-12-10', status: 'busy' as const };
  const r100 = saveMarkIn([...many, past], { fromDay: '2026-12-21', toDay: '2026-12-21', status: 'busy' }, 'a', today, 'm99')!;
  assert.equal(r100.list.filter((x) => x.toDay >= today).length, 100);
  assert.equal(saveMarkIn(r100.list, { fromDay: '2026-12-22', toDay: '2026-12-22', status: 'busy' }, 'a', today, 'm100'), null); // 101st refused
  assert.ok(saveMarkIn(r100.list, { fromDay: '2026-12-01', toDay: '2026-12-02', status: 'busy' }, 'a', today, 'old')); // a past mark doesn't count
  assert.ok(saveMarkIn(r100.list, { id: 'm5', fromDay: '2026-12-20', toDay: '2026-12-23', status: 'maybe' }, 'a', today, 'x')); // editing an upcoming one is fine
  assert.equal(saveMarkIn(r100.list, { id: 'p', fromDay: '2026-12-10', toDay: '2026-12-25', status: 'busy' }, 'a', today, 'x'), null); // past mark moved into the future: counted
  // Undo after the list filled up again can't go over the cap
  const removed = removeMarkIn(r100.list, 'm0', 'a')!;
  const refilled = saveMarkIn(removed.list, { fromDay: '2026-12-24', toDay: '2026-12-24', status: 'busy' }, 'a', today, 'fill')!;
  assert.equal(restoreMarkIn(refilled.list, removed.removed, 'a', today), null);
  assert.equal(restoreMarkIn(removed.list, removed.removed, 'a', today)!.length, r100.list.length); // normal Undo works
  // a save drops marks that ended more than 7 days ago
  const stale = { id: 's', memberId: 'a', fromDay: '2026-11-01', toDay: '2026-11-02', status: 'busy' as const };
  assert.deepEqual(saveMarkIn([stale], { fromDay: '2026-12-15', toDay: '2026-12-15', status: 'busy' }, 'a', today, 'n')!.list.map((x) => x.id), ['n']);
});

// ---- event alerts (reminders before events) ----
test('event alerts: lead times, 1 day before is calendar-based across daylight saving', () => {
  const e = { start: new Date(2027, 2, 14, 10, 0).toISOString(), allDay: false }; // US clocks change on Mar 14, 2027
  assert.equal(leadTime(e, 'at').getTime(), new Date(2027, 2, 14, 10, 0).getTime());
  assert.equal(leadTime(e, '1h').getTime(), new Date(2027, 2, 14, 9, 0).getTime());
  assert.equal(leadTime(e, '1d').getTime(), new Date(2027, 2, 13, 10, 0).getTime()); // same wall-clock time, not minus 24h
  const allDay = { start: new Date(2027, 0, 5).toISOString(), allDay: true };
  assert.equal(leadTime(allDay, 'at').getTime(), new Date(2027, 0, 5, 9).getTime());
  assert.equal(leadTime(allDay, '1d').getTime(), new Date(2027, 0, 4, 9).getTime());
});

test('event alerts: quiet hours shift to 7 AM, or drop if that is after the start', () => {
  const q = { quiet: true, quietStart: 22, quietEnd: 7 };
  const start = new Date(2026, 11, 20, 18);
  assert.equal(applyQuietHours(new Date(2026, 11, 19, 23), start, q)!.getTime(), new Date(2026, 11, 20, 7).getTime()); // 11 PM -> next 7 AM
  assert.equal(applyQuietHours(new Date(2026, 11, 20, 6, 30), start, q)!.getTime(), new Date(2026, 11, 20, 7).getTime()); // 6:30 -> 7
  assert.equal(applyQuietHours(new Date(2026, 11, 20, 12), start, q)!.getTime(), new Date(2026, 11, 20, 12).getTime()); // daytime stays
  assert.equal(applyQuietHours(new Date(2026, 11, 20, 6), new Date(2026, 11, 20, 7), q), null); // 7 AM would be at the start: dropped
  assert.equal(applyQuietHours(new Date(2026, 11, 19, 23), start, { ...q, quiet: false })!.getHours(), 23);
});

test('event alerts: per person, Can’t go cancels, slots the evening before, generic text by default', () => {
  const now = new Date(2026, 11, 14, 9).getTime();
  const ev = (id: string, d: number, h = 18) => ({ id, familyId: 'f', title: 'Dinner ' + id, kind: 'event' as const, start: new Date(2026, 11, d, h).toISOString(), allDay: false, assignedMemberIds: [], createdBy: 'x' });
  const events = [ev('a', 20), ev('b', 21), ev('past', 13), ev('far', 14 + 60)];
  const prefs = { ...DEFAULT_EVENT_ALERT_PREFS, leads: { a: '1h' as const, b: '1d' as const, past: '1h' as const, far: '1d' as const } };
  const slots = [{ id: 's1', eventId: 'a', label: 'Flan', position: 0, claimedById: 'me' }, { id: 's2', eventId: 'a', label: 'Ice', position: 1, claimedById: 'rosa' }];
  let plan = planEventAlerts(events, [], slots, 'me', prefs, now);
  assert.deepEqual(plan.map((p) => p.key), ['event:a:slot:s1', 'event:a:lead', 'event:b:lead']);
  assert.equal(plan[0].at, new Date(2026, 11, 19, 18).getTime());
  assert.equal(plan[0].body.includes('Flan'), false); // details off: nothing about the event on the lock screen
  assert.equal(planEventAlerts(events, [], slots, 'me', { ...prefs, details: true }, now)[0].title, 'You’re bringing Flan tomorrow');
  plan = planEventAlerts(events, [{ eventId: 'a', memberId: 'me', status: 'no' }], slots, 'me', prefs, now);
  assert.deepEqual(plan.map((p) => p.key), ['event:b:lead']); // Can't go: no alerts for that event
  assert.deepEqual(planEventAlerts(events, [], slots, 'me', { ...prefs, slots: false }, now).map((p) => p.key), ['event:a:lead', 'event:b:lead']);
  assert.deepEqual(planEventAlerts(events, [], slots, null, prefs, now), []);
  assert.equal(planEventAlerts(events, [], slots, 'me', prefs, now, 1).length, 1); // the iOS cap: soonest kept
});

test('event alerts: sync keeps matching alerts, replaces changed ones, never touches to-do alerts', () => {
  const now = new Date(2026, 11, 14, 9).getTime();
  const e = { id: 'a', familyId: 'f', title: 'Dinner', kind: 'event' as const, start: new Date(2026, 11, 20, 18).toISOString(), allDay: false, assignedMemberIds: [], createdBy: 'x' };
  const prefs = { ...DEFAULT_EVENT_ALERT_PREFS, leads: { a: '1h' as const } };
  const [want] = planEventAlerts([e], [], [], 'me', prefs, now);
  const keep = { id: 'n1', kind: EVENT_ALERT_KIND, key: want.key, sig: want.sig };
  assert.deepEqual(diffEventAlerts([want], [keep, { id: 'todo', kind: 'reminder' }, { id: 'swap', kind: 'swap' }]), { cancel: [], schedule: [] });
  const moved = planEventAlerts([{ ...e, start: new Date(2026, 11, 20, 19).toISOString() }], [], [], 'me', prefs, now);
  assert.deepEqual(diffEventAlerts(moved, [keep]), { cancel: ['n1'], schedule: moved }); // event moved: reschedule
  assert.deepEqual(diffEventAlerts([], [keep, { ...keep, id: 'dup' }]).cancel, ['n1', 'dup']); // turned off: cancelled
});

test('event alerts: "At the time" ignores quiet hours; skipped leads are flagged; stale choices found', () => {
  const now = new Date(2026, 11, 14, 9).getTime();
  const late = { id: 'late', familyId: 'f', title: 'Late show', kind: 'event' as const, start: new Date(2026, 11, 20, 23).toISOString(), allDay: false, assignedMemberIds: [], createdBy: 'x' };
  const at = planEventAlerts([late], [], [], 'me', { ...DEFAULT_EVENT_ALERT_PREFS, leads: { late: 'at' } }, now);
  assert.equal(at[0].at, new Date(2026, 11, 20, 23).getTime()); // 11 PM, as asked
  const q = DEFAULT_EVENT_ALERT_PREFS;
  assert.equal(leadSkippedByQuietHours(late, '1h', q), true); // 10 PM -> 7 AM, after the start
  assert.equal(leadSkippedByQuietHours(late, 'at', q), false);
  assert.equal(leadSkippedByQuietHours(late, '1d', q), false); // 11 PM the day before -> 7 AM, still before
  assert.deepEqual(staleLeads({ late: '1h', gone: '1d', past: 'at' }, [late, { id: 'past', start: new Date(2026, 11, 1).toISOString() }], now).sort(), ['gone', 'past']);
});

// ---- Home: "Needs your answer" ----
test('needs answer: unanswered, upcoming, bookable events, soonest then title', () => {
  const now = new Date(2026, 11, 14, 9, 0);
  const at = (d: number, h = 18) => new Date(2026, 11, d, h, 0).toISOString();
  const ev = (id: string, title: string, start: string, kind = 'event', extra = {}) => ({ id, title, kind, start, allDay: false, ...extra });
  const events = [
    ev('b', 'Bake-off', at(20)), ev('a', 'Art night', at(20)), ev('soon', 'Dinner', at(15)),
    ev('past', 'Lunch', at(13)), ev('gift', 'Swap day', at(16), 'gift-deadline'), ev('far', 'Trip', at(14 + 70)),
    ev('bday', 'Rosa turns 9', at(17), 'birthday'), ev('hol', 'New Year party', at(31), 'holiday'),
    ev('done', 'Movie', at(18)), ev('running', 'Fair', at(14, 8), 'event', { end: at(14, 12) }),
  ];
  const rsvps = [{ eventId: 'done', memberId: 'me', status: 'going' as const }, { eventId: 'hol', memberId: 'rosa', status: 'going' as const }];
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  // running (still on), soon, the two at the same time by title, holiday with RSVPs set up. Not: past, gift deadline,
  // beyond 60 days, a birthday with no RSVP set up, or an event I already answered.
  assert.deepEqual(ids(needsAnswer(events, rsvps, [], 'me', now)), ['running', 'soon', 'a', 'b', 'hol']);
  assert.deepEqual(ids(needsAnswer(events, rsvps, [], 'me', now, { excludeId: 'soon', keepIds: ['done'] })), ['running', 'done', 'a', 'b', 'hol']);
  assert.deepEqual(needsAnswer(events, rsvps, [], undefined, now), []); // nobody signed in: no card
  // the hero's event is never repeated, whatever its kind (a holiday with RSVPs here)
  assert.equal(ids(needsAnswer(events, rsvps, [], 'me', now, { excludeId: 'hol' })).includes('hol'), false);
  // a birthday with a slot set up counts
  assert.ok(ids(needsAnswer(events, rsvps, [{ id: 's', eventId: 'bday', label: 'Cake', position: 0 }], 'me', now)).includes('bday'));
});

test('needs answer: all-day events last until the end of their day', () => {
  const d = new Date(2026, 11, 14).toISOString();
  assert.equal(eventEndsAt({ start: d, allDay: true }), new Date(2026, 11, 15).getTime());
  const ev = [{ id: 'x', title: 'Picnic', kind: 'event', start: d, allDay: true }];
  assert.equal(needsAnswer(ev, [], [], 'me', new Date(2026, 11, 14, 20)).length, 1);
  assert.equal(needsAnswer(ev, [], [], 'me', new Date(2026, 11, 15, 0, 1)).length, 0);
});

test('needs answer: slot nudge only for Going or unanswered, one claimable slot', () => {
  const slots = [
    { id: '2', eventId: 'e', label: 'Drinks', position: 1 },
    { id: '1', eventId: 'e', label: 'Drive home', position: 0, claimedById: 'rosa' },
  ];
  assert.equal(slotNudge(slots, 'e', 'me', undefined)?.id, '2');
  assert.equal(slotNudge(slots, 'e', 'me', 'going')?.id, '2');
  assert.equal(slotNudge(slots, 'e', 'me', 'maybe'), undefined);
  assert.equal(slotNudge(slots, 'e', 'me', 'no'), undefined);
  assert.equal(slotNudge([...slots, { id: '3', eventId: 'e', label: 'Ice', position: 2, claimedById: 'me' }], 'e', 'me', 'going'), undefined); // already on one
  assert.equal(slotNudge(slots, 'e', undefined, undefined), undefined);
});

test('notification channel: new silent channel, and alerts on the old channel move over unchanged', () => {
  assert.notEqual(CHANNEL_ID, OLD_CHANNEL_ID); // Android keeps a channel's vibration, so the id must change
  assert.equal(CHANNEL.enableVibrate, false);
  assert.equal(CHANNEL.vibrationPattern, null);
  assert.equal(needsMove({ type: 'date', channelId: OLD_CHANNEL_ID }), true);
  assert.equal(needsMove({ type: 'date' }), true); // scheduled without a channel: Android's default channel vibrates
  assert.equal(needsMove({ type: 'date', channelId: CHANNEL_ID }), false);
  const at = new Date(2026, 11, 20, 18).getTime();
  assert.deepEqual(movedTrigger({ type: 'date', repeats: false, value: at, channelId: OLD_CHANNEL_ID }), { type: 'date', date: at, channelId: CHANNEL_ID });
  assert.deepEqual(movedTrigger({ type: 'weekly', weekday: 2, hour: 9, minute: 30, channelId: OLD_CHANNEL_ID }), { type: 'weekly', weekday: 2, hour: 9, minute: 30, channelId: CHANNEL_ID });
  assert.equal(movedTrigger({ type: 'push' }), null);
  assert.equal(movedTrigger({ type: 'timeInterval', seconds: 60 }), null);
  assert.deepEqual(movedTrigger({ type: 'monthly', day: 3, hour: 8, minute: 0, channelId: OLD_CHANNEL_ID }), { type: 'monthly', day: 3, hour: 8, minute: 0, channelId: CHANNEL_ID });
  assert.deepEqual(movedTrigger({ type: 'yearly', month: 12, day: 25, hour: 9, minute: 0, channelId: OLD_CHANNEL_ID }), { type: 'yearly', month: 12, day: 25, hour: 9, minute: 0, channelId: CHANNEL_ID });
  assert.equal(movedContent({ title: 'x', sound: 'chime.wav' }).sound, 'chime.wav');
  assert.deepEqual(movedContent({ title: 'Merrily reminder', body: 'Call Grandpa Joe', sound: 'default', data: { kind: 'reminder' } }),
    { title: 'Merrily reminder', body: 'Call Grandpa Joe', sound: true, data: { kind: 'reminder' } });
  assert.equal(movedContent({ title: 'x', sound: null }).sound, false);
});

test('family snap: the family runs in from both sides in two waves, gathers in the huddle, a few wave, and everyone smiles', () => {
  const wavers = CAST.filter((c) => c.wave);
  assert.ok(wavers.length >= 2 && wavers.length <= 4, 'a few people wave');
  for (const c of CAST) {
    const end = pose(1, c);
    assert.ok(end.dx === 0 && end.dy === 0, c.id + ' ends in place'); assert.equal(end.opacity, 1);
    assert.ok(end.lean === 0, c.id + ' stands upright for the photo');
    assert.ok(Math.abs(end.legL) < 1e-9 && Math.abs(end.legR) < 1e-9, c.id + ' stands still at the end');
    assert.equal(end.smile, 1, c.id + ' smiles for the picture');
    assert.equal(pose(TIMING.shutterClose[0], c).smile, 1, c.id + ' is smiling when the shutter closes');
    // no arms around shoulders: arms only go up for a wave, and only on the waving side
    if (c.wave === 'L') { assert.equal(end.armL, WAVE_UPPER); assert.equal(end.armR, RELAXED_ARM); assert.ok(end.foreL > 90, 'bent elbow'); assert.equal(end.foreR, 0); }
    else if (c.wave === 'R') { assert.equal(end.armR, WAVE_UPPER); assert.equal(end.armL, RELAXED_ARM); assert.ok(end.foreR > 90, 'bent elbow'); assert.equal(end.foreL, 0); }
    else { assert.equal(end.armL, RELAXED_ARM); assert.equal(end.armR, RELAXED_ARM); assert.equal(end.foreL, 0); assert.equal(end.foreR, 0); }
    assert.ok(end.armL < 90 && end.armR < 90, c.id + ' never puts an arm across a neighbour\'s shoulders');
    let last = Infinity;
    for (let i = 0; i <= 400; i++) {
      const p = pose(i / 400, c);
      const d = Math.abs(p.dx);
      assert.ok(d <= last + 1e-9, c.id + ' never moves back out (no overshoot or bounce)');
      last = d;
      if (!c.wave) assert.ok(p.armL <= 45 && p.armR <= 45, c.id + ' keeps their arms down apart from the run swing');
    }
    if (c.win) {
      const arrived = pose(c.win[1], c);
      assert.ok(Math.abs(arrived.legL) < 1e-9 && Math.abs(arrived.legR) < 1e-9 && arrived.dx === 0, c.id + ' legs are still the moment they arrive');
      assert.ok(c.win[1] <= TIMING.smile[1], c.id + ' has arrived by the time everyone smiles');
      // each runner comes in from a side
      assert.ok(c.from < 0 || c.from > 300, c.id + ' starts off-screen');
    }
  }
  // two waves from both sides: the first wave (kids, cousins, dog) arrives before the second (grandparents, aunt, uncle)
  const first = ['kid1', 'kid2', 'cousin1', 'cousin2'].map((id) => CAST.find((c) => c.id === id)!);
  const second = ['grandpa', 'grandma', 'uncle', 'aunt'].map((id) => CAST.find((c) => c.id === id)!);
  for (const f of first) for (const g of second) assert.ok(f.win![1] < g.win![1], f.id + ' arrives before ' + g.id);
  for (const wave of [first, second]) { assert.ok(wave.some((c) => c.from < 0) && wave.some((c) => c.from > 300), 'each wave comes from both sides'); }
  assert.ok(TIMING.dog[1] <= first[0].win![1] + 0.001, 'the dog arrives with the first wave');
  // the wave: two gentle sways that start and end still, finished before the shutter
  const w = CAST.find((c) => c.wave === 'L')!;
  const fores = Array.from({ length: 100 }, (_, i) => pose(TIMING.sway[0] + (i / 99) * (TIMING.sway[1] - TIMING.sway[0]), w).foreL);
  assert.ok(Math.abs(fores[0] - WAVE_FORE) < 1e-6 && Math.abs(fores[99] - WAVE_FORE) < 1e-6, 'the sway starts and ends still');
  assert.ok(Math.max(...fores) - WAVE_FORE > 3 && WAVE_FORE - Math.min(...fores) > 3, 'the hand sways both ways');
  assert.ok(Math.max(...fores) - WAVE_FORE <= SWAY.deg + 1e-6, 'the sway stays small');
  assert.ok(TIMING.sway[1] <= TIMING.shutterClose[0], 'the wave is done before the shutter');
  assert.ok(TIMING.smile[1] < TIMING.shutterClose[0], 'everyone smiles for a beat before the shutter');
  assert.ok(TIMING.shutterClose[0] - TIMING.smile[1] >= 0.1, 'the full smile is held for a beat');
  // extended family: aunt, uncle and two cousins alongside the grandparents, couple, kids and dog
  for (const id of ['aunt', 'uncle', 'cousin1', 'cousin2', 'grandpa', 'grandma', 'a', 'b', 'kid1', 'kid2']) assert.ok(CAST.some((c) => c.id === id), id + ' is in the picture');
  assert.equal(pose(0, CAST.find((c) => c.id === 'a')!).opacity, 0); // the couple fades up from nothing
  assert.ok(dogPose(1).dx === 0 && Math.abs(dogPose(1).legA) < 1e-9);
  // calm cadence
  assert.ok(STRIDE.person >= 10 && STRIDE.dog >= 6);
  // legs step alternately
  const runner = CAST.find((c) => c.win)!;
  for (let i = 0; i <= 50; i++) { const p = pose(i / 100, runner); assert.ok(Math.abs(p.legL - p.legR) < 1e-9); }
  const legs = Array.from({ length: 60 }, (_, i) => pose(runner.win![0] + (i / 60) * (runner.win![1] - runner.win![0]) * 0.5, runner).legL);
  assert.ok(Math.max(...legs) > 8 && Math.min(...legs) < -8, 'a real run cycle');
  // the huddle: grown-ups at the back, kids and cousins in front, the dog at their feet in the middle
  for (const c of CAST) if (c.front) for (const g of CAST.filter((x) => !x.front)) assert.ok(c.ground > g.ground, c.id + ' stands in front of ' + g.id);
  assert.ok(DOG.ground > 212);
  const at = (t: number) => camera(t);
  assert.equal(at(0).flash, 0); assert.equal(at(TIMING.flash[0] - 0.001).flash, 0); // no flash before the shutter closes
  assert.ok(at(TIMING.flash[0]).flash > 0.8);
  assert.ok(camera(TIMING.flash[0], 0.55).flash <= 0.55); // dark mode's softer peak
  const e = at(1); assert.ok(e.flash === 0 && e.shutter === 0 && e.develop === 0 && e.frame === 1 && e.caption === 1);
  assert.ok(e.corners === 0);
});

test('sign-in code: configurable length (default 6), boxes up to 8, auto-submit once per code', () => {
  assert.equal(otpLength(undefined), 6);
  assert.equal(otpLength(''), 6);
  assert.equal(otpLength('8'), 8);
  assert.equal(otpLength('10'), 10);
  assert.equal(otpLength('4'), 6); // below Supabase's minimum: fall back
  assert.equal(otpLength('7.5'), 6);
  assert.equal(boxesFit(6), true); assert.equal(boxesFit(8), true); assert.equal(boxesFit(10), false);
  assert.equal(shouldAutoSubmit('12345', 6, false, null), false); // not complete yet
  assert.equal(shouldAutoSubmit('123456', 6, false, null), true);
  assert.equal(shouldAutoSubmit('123456', 6, true, null), false); // a check is already running
  assert.equal(shouldAutoSubmit('123456', 6, false, '123456'), false); // same wrong code again (paste + autofill)
  assert.equal(shouldAutoSubmit('123457', 6, false, '123456'), true);
  assert.equal(isRateLimit('For security purposes, you can only request this after 42 seconds.'), true);
  assert.equal(isRateLimit('Email rate limit exceeded'), true);
  assert.equal(isRateLimit('captcha verification process failed'), false);
  assert.equal(isRateLimit(undefined), false);
  assert.equal(formatWait(60), '1:00'); assert.equal(formatWait(42), '0:42'); assert.equal(formatWait(5), '0:05');
});

test('home strip: birthdays first, capped at 6 with +N, labels; ribbon = next 7 days by local date', () => {
  const now = new Date(2026, 11, 14, 9);
  const at = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();
  const items = [
    { id: 'b1', kind: 'birthday', start: at(23), assignedMemberIds: ['leo'] },
    { id: 'b2', kind: 'birthday', start: at(15), assignedMemberIds: ['ava'] },
    { id: 'b3', kind: 'birthday', start: at(31), assignedMemberIds: ['joe'] }, // 17 days: too far
    { id: 'e1', kind: 'event', start: at(14, 23), assignedMemberIds: [] }, // late tonight: still today
    { id: 'e2', kind: 'event', start: at(20, 8), assignedMemberIds: [] },
    { id: 'e3', kind: 'event', start: at(21, 8), assignedMemberIds: [] }, // day 8: outside the ribbon
  ];
  const soon = birthdaysSoon(items, now);
  assert.deepEqual(soon, { ava: 1, leo: 9 });
  const fam = ['me', 'dan', 'joe', 'rosa', 'ava', 'leo', 'mia', 'sam'].map((id) => ({ id }));
  const { shown, extra } = stripMembers(fam, soon, 'me');
  assert.deepEqual(shown.map((m) => m.id), ['ava', 'leo', 'me', 'dan', 'joe']);
  assert.equal(extra, 3);
  assert.deepEqual(stripMembers(fam.slice(0, 6), soon, 'me'), { shown: ['ava', 'leo', 'me', 'dan', 'joe', 'rosa'].map((id) => ({ id })), extra: 0 });
  assert.equal(birthdayLabel(0), 'Today'); assert.equal(birthdayLabel(1), 'Tomorrow'); assert.equal(birthdayLabel(9), 'in 9d');
  const days = nextSevenDays(items, now);
  assert.equal(days.length, 7);
  assert.equal(days[0].date.getDate(), 14); assert.equal(days[6].date.getDate(), 20);
  assert.deepEqual(days[0].items.map((i) => i.id), ['e1']);
  assert.deepEqual(days[1].items.map((i) => i.id), ['b2']);
  assert.deepEqual(days[6].items.map((i) => i.id), ['e2']);
  assert.ok(!days.some((d) => d.items.some((i) => i.id === 'e3')));
  // members with no birthday sort after You; exactly 6 people (one birthday) all show with no +N
  assert.deepEqual(stripMembers(['me', 'x', 'y'].map((id) => ({ id })), {}, 'y').shown.map((m) => m.id), ['y', 'me', 'x']);
  const six = stripMembers(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })), { f: 3 }, 'a');
  assert.equal(six.extra, 0); assert.equal(six.shown[0].id, 'f');
  // like the rows: at most two generic holidays, and an overdue to-do counts on today
  const hol = (id: string, d: number) => ({ id, kind: 'holiday', start: at(d), assignedMemberIds: [] as string[] });
  const capped = nextSevenDays([hol('h1', 15), hol('h2', 16), hol('h3', 17), { id: 'late', kind: 'todo', start: at(12), assignedMemberIds: [] }], now);
  assert.equal(capped.flatMap((d) => d.items).filter((i) => i.kind === 'holiday').length, 2);
  assert.deepEqual(capped[0].items.map((i) => i.id), ['late']);
  // a week across the DST change still lands each day once
  assert.equal(new Set(nextSevenDays([], new Date(2026, 2, 6, 9)).map((d) => d.date.getDate())).size, 7);
});

test('web alert: confirm runs the action on OK and Cancel on decline; info-only just shows', () => {
  const b = (log: string[]) => [{ text: 'Cancel', style: 'cancel' as const, onPress: () => log.push('cancelled') }, { text: 'Sign out', style: 'destructive' as const, onPress: () => log.push('did it') }];
  const l1: string[] = []; webAlert({ alert: () => l1.push('alert'), confirm: () => { l1.push('confirm'); return true; } }, 'T', 'M', b(l1));
  assert.deepEqual(l1, ['confirm', 'did it']);
  const l2: string[] = []; webAlert({ alert: () => l2.push('alert'), confirm: () => { l2.push('confirm'); return false; } }, 'T', 'M', b(l2));
  assert.deepEqual(l2, ['confirm', 'cancelled']);
  const l3: string[] = []; webAlert({ alert: () => l3.push('alert'), confirm: () => true }, 'T', 'M');
  assert.deepEqual(l3, ['alert']);
  const l4: string[] = []; webAlert({ alert: () => l4.push('alert'), confirm: () => true }, 'T', undefined, [{ text: 'OK', onPress: () => l4.push('ok') }]);
  assert.deepEqual(l4, ['alert', 'ok']);
  // three-way choice: each action asked in turn, first OK wins, decline all = Cancel
  const l5: string[] = []; const ans = [false, true];
  webAlert({ alert: () => undefined, confirm: () => ans.shift()! }, 'T', 'M', [
    { text: 'Cancel', style: 'cancel', onPress: () => l5.push('cancelled') }, { text: 'Turn off', onPress: () => l5.push('off') }, { text: 'Delete answers', style: 'destructive', onPress: () => l5.push('delete') }]);
  assert.deepEqual(l5, ['delete']);
  // destructive options are asked last; a lone destructive button with no Cancel still asks first
  const l7: string[] = []; const asked: string[] = [];
  webAlert({ alert: () => undefined, confirm: (m) => { asked.push(m.split('\n').pop()!); return false; } }, 'T', 'M', [
    { text: 'Delete', style: 'destructive', onPress: () => l7.push('delete') }, { text: 'Keep', onPress: () => l7.push('keep') }, { text: 'Cancel', style: 'cancel' }]);
  assert.deepEqual(asked, ['Keep?', 'Delete?']); assert.deepEqual(l7, []);
  const l8: string[] = []; let confirms = 0;
  webAlert({ alert: () => l8.push('alert'), confirm: () => { confirms++; return false; } }, 'T', 'M', [{ text: 'Delete', style: 'destructive', onPress: () => l8.push('delete') }]);
  assert.equal(confirms, 1); assert.deepEqual(l8, []);
  const l6: string[] = []; webAlert({ alert: () => undefined, confirm: () => false }, 'T', 'M', [
    { text: 'Cancel', style: 'cancel', onPress: () => l6.push('cancelled') }, { text: 'Turn off', onPress: () => l6.push('off') }, { text: 'Delete answers', style: 'destructive', onPress: () => l6.push('delete') }]);
  assert.deepEqual(l6, ['cancelled']);
});

// ---- design rule: tab bar motion is smooth and slow, never springy ----
test('tabs: no spring or bounce in the tab bar, slow 450ms fade', () => {
  const src = readFileSync('src/components/TabMotion.tsx', 'utf8'); // npm runs this from the repo root
  assert.ok(!/withSpring\s*\(/.test(src), 'TabMotion.tsx must not use withSpring');
  assert.ok(!/BOUNCE_|SPRING/.test(src), 'no spring or bounce constants left');
  assert.ok(!/withDecay|Easing\.(bounce|elastic|back)\b/.test(src), 'no decay, bounce, elastic or back easing either');
  assert.match(src, /export const TAB_FADE_MS = 450;/);
  assert.match(src, /export const PILL_MS = 400;/);
  assert.match(src, /export const TAB_FADE_HOLD = 0\.45;/, 'the two screens overlap, so there is no dip mid-fade');
  assert.match(src, /outputRange: \[0, 1, 1, 0\]/);
  assert.match(src, /cancelAnimation\(press\)/, 'a new press cancels a half-finished press-out');
});

await Promise.all(pending);
console.log(`\n${passed} tests passed`);
