// Translate between database rows (snake_case, Supabase) and the app's models (src/types/models.ts).
// Pure functions with no React Native imports, so scripts/test-logic.ts can check them in Node.
import type {
  EventRsvp, EventSlot, FamilyEvent, FamilyInvite, FamilySpace, GiftAssignment, GiftIdea, GiftingGroup, ReminderItem, User,
} from '../../types/models';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const opt = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);
const num = (v: unknown): number | undefined => (v === null || v === undefined ? undefined : Number(v));

// ---------- members ----------
export const memberFromRow = (r: Row, photoUrl?: string): User => ({
  id: r.id, name: r.name, email: opt(r.email), avatarEmoji: r.avatar_emoji, avatarColor: r.avatar_color,
  photoUri: photoUrl, birthday: opt(r.birthday), relationship: opt(r.relationship), role: r.role,
  interests: r.interests ?? [],
});

/** Only the fields present in the patch are sent, so partial edits never blank out other columns. */
export const memberToRow = (u: Partial<User>): Row => {
  const row: Row = {};
  if ('name' in u) row.name = u.name;
  if ('email' in u) row.email = u.email ?? null;
  if ('avatarEmoji' in u) row.avatar_emoji = u.avatarEmoji;
  if ('avatarColor' in u) row.avatar_color = u.avatarColor;
  if ('birthday' in u) row.birthday = u.birthday || null;
  if ('relationship' in u) row.relationship = u.relationship || null;
  if ('role' in u) row.role = u.role;
  if ('interests' in u) row.interests = u.interests ?? [];
  return row;
};

export const familyFromRow = (r: Row, memberIds: string[]): FamilySpace => ({
  id: r.id, name: r.name, inviteCode: r.invite_code, createdAt: r.created_at, memberIds,
});

export const inviteFromRow = (r: Row): FamilyInvite => ({
  id: r.id, familyId: r.family_id, code: r.code, channel: r.channel, sentTo: opt(r.sent_to), role: r.role,
  status: r.status, createdAt: r.created_at, expiresAt: r.expires_at,
});

// ---------- events & reminders ----------
export const eventFromRow = (r: Row): FamilyEvent => ({
  id: r.id, familyId: r.family_id, title: r.title, kind: r.kind, start: r.starts_at, end: opt(r.ends_at),
  allDay: r.all_day, assignedMemberIds: r.assigned_member_ids ?? [], notes: opt(r.notes), createdBy: r.created_by,
});
export const eventToRow = (e: Partial<FamilyEvent>): Row => {
  const row: Row = {};
  if ('id' in e) row.id = e.id;
  if ('familyId' in e) row.family_id = e.familyId;
  if ('title' in e) row.title = e.title;
  if ('kind' in e) row.kind = e.kind;
  if ('start' in e) row.starts_at = e.start;
  if ('end' in e) row.ends_at = e.end ?? null;
  if ('allDay' in e) row.all_day = e.allDay;
  if ('assignedMemberIds' in e) row.assigned_member_ids = e.assignedMemberIds ?? [];
  if ('notes' in e) row.notes = e.notes ?? null;
  if ('createdBy' in e) row.created_by = e.createdBy;
  if (Object.keys(row).length) row.updated_at = new Date().toISOString();
  return row; // deviceCalendarEventId stays on this phone only
};

// ---------- RSVPs & sign-up slots (migration 0020) ----------
export const rsvpFromRow = (r: Row): EventRsvp => ({ eventId: r.event_id, memberId: r.member_id, status: r.status });
export const rsvpToRow = (x: EventRsvp, familyId: string): Row => ({
  event_id: x.eventId, family_id: familyId, member_id: x.memberId, status: x.status, updated_at: new Date().toISOString(),
});
export const slotFromRow = (r: Row): EventSlot => ({
  id: r.id, eventId: r.event_id, label: r.label, position: r.position ?? 0, claimedById: opt(r.claimed_by), createdBy: opt(r.created_by),
  ...(r.claimed_by_guest ? { claimedByGuest: true } : {}),
});
/** New or edited slots. claimed_by is never sent: claims go through claim_event_slot(). */
export const slotToRow = (s: Partial<EventSlot>, familyId?: string): Row => {
  const row: Row = {};
  if ('id' in s) row.id = s.id;
  if (familyId) row.family_id = familyId;
  if ('eventId' in s) row.event_id = s.eventId;
  if ('label' in s) row.label = s.label?.trim();
  if ('position' in s) row.position = s.position ?? 0;
  if (Object.keys(row).length) row.updated_at = new Date().toISOString();
  return row;
};

export const reminderFromRow = (r: Row): ReminderItem => ({
  id: r.id, familyId: r.family_id, title: r.title, dueAt: opt(r.due_at), recurrence: r.recurrence,
  assignedMemberId: opt(r.assigned_member_id), shared: r.shared, completed: r.completed, createdBy: r.created_by,
});
export const reminderToRow = (x: Partial<ReminderItem>): Row => {
  const row: Row = {};
  if ('id' in x) row.id = x.id;
  if ('familyId' in x) row.family_id = x.familyId;
  if ('title' in x) row.title = x.title;
  if ('dueAt' in x) row.due_at = x.dueAt ?? null;
  if ('recurrence' in x) row.recurrence = x.recurrence;
  if ('assignedMemberId' in x) row.assigned_member_id = x.assignedMemberId ?? null;
  if ('shared' in x) row.shared = x.shared;
  if ('completed' in x) row.completed = x.completed;
  if ('createdBy' in x) row.created_by = x.createdBy;
  if (Object.keys(row).length) row.updated_at = new Date().toISOString();
  return row; // notificationId stays on this phone only
};

// ---------- gifting ----------
export const groupFromRow = (r: Row): GiftingGroup => ({
  id: r.id, familyId: r.family_id, name: r.name, occasion: r.occasion, occasionLabel: opt(r.occasion_label), emoji: r.emoji,
  date: r.date ? `${r.date}T12:00:00.000Z` : undefined,
  memberIds: r.member_ids ?? [], recipientIds: r.recipient_ids ?? [], budgetCap: num(r.budget_cap),
  exchange: r.exchange_participant_ids
    ? {
      participantIds: r.exchange_participant_ids, exclusionPairs: r.exchange_exclusions ?? [],
      budgetCap: num(r.budget_cap), drawnAt: opt(r.exchange_drawn_at), avoidRepeats: r.exchange_avoid_repeats ?? true,
      earlyReveal: r.exchange_early_reveal ?? false,
    }
    : undefined,
  createdBy: r.created_by,
});
export const groupToRow = (g: Partial<GiftingGroup>): Row => {
  const row: Row = {};
  if ('id' in g) row.id = g.id;
  if ('familyId' in g) row.family_id = g.familyId;
  if ('name' in g) row.name = g.name;
  if ('occasion' in g) row.occasion = g.occasion;
  if ('occasionLabel' in g) row.occasion_label = g.occasionLabel?.trim() || null;
  if ('emoji' in g) row.emoji = g.emoji;
  if ('date' in g) row.date = g.date ? g.date.slice(0, 10) : null;
  if ('memberIds' in g) row.member_ids = g.memberIds ?? [];
  if ('recipientIds' in g) row.recipient_ids = g.recipientIds ?? [];
  if ('budgetCap' in g) row.budget_cap = g.budgetCap ?? null;
  if ('exchange' in g) {
    row.exchange_participant_ids = g.exchange ? g.exchange.participantIds : null;
    row.exchange_exclusions = g.exchange ? g.exchange.exclusionPairs : null;
    row.exchange_drawn_at = g.exchange?.drawnAt ?? null;
    if (g.exchange) row.exchange_avoid_repeats = g.exchange.avoidRepeats ?? true;
    if (g.exchange) row.exchange_early_reveal = g.exchange.earlyReveal ?? false;
    if (g.exchange && 'budgetCap' in g.exchange) row.budget_cap = g.exchange.budgetCap ?? null;
  }
  if ('createdBy' in g) row.created_by = g.createdBy;
  if (Object.keys(row).length) row.updated_at = new Date().toISOString();
  return row;
};

/** Ideas and claims are separate tables (so recipients can't see claims); the app shows them merged. */
export const ideaFromRow = (r: Row, claim?: Row): GiftIdea => ({
  id: r.id, groupId: opt(r.group_id), forMemberId: r.for_member_id, title: r.title, notes: opt(r.notes),
  priceMin: num(r.price_min), priceMax: num(r.price_max), link: opt(r.link), retailer: opt(r.retailer),
  priority: r.priority, addedById: r.added_by, createdAt: r.created_at,
  claimedById: claim?.claimed_by, purchased: Boolean(claim?.purchased),
});
export const ideaToRow = (i: Partial<GiftIdea>, familyId?: string): Row => {
  const row: Row = {};
  if ('id' in i) row.id = i.id;
  if (familyId) row.family_id = familyId;
  if ('groupId' in i) row.group_id = i.groupId ?? null;
  if ('forMemberId' in i) row.for_member_id = i.forMemberId;
  if ('title' in i) row.title = i.title;
  if ('notes' in i) row.notes = i.notes ?? null;
  if ('priceMin' in i) row.price_min = i.priceMin ?? null;
  if ('priceMax' in i) row.price_max = i.priceMax ?? null;
  if ('link' in i) row.link = i.link ?? null;
  if ('retailer' in i) row.retailer = i.retailer ?? null;
  if ('priority' in i) row.priority = i.priority;
  if ('addedById' in i) row.added_by = i.addedById;
  return row; // claimedById / purchased go to gift_claims
};

export const assignmentFromRow = (r: Row): GiftAssignment => ({
  id: r.id, groupId: r.group_id, giverId: r.giver_id, receiverId: r.receiver_id, revealed: r.revealed, bought: r.bought_at != null, createdAt: r.created_at,
});
