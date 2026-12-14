// Shared domain models. Also the schema contract for a backend or a Lovable companion app.

export type ID = string;
export type ISODate = string; // e.g. "2026-12-24T18:00:00.000Z"

export type FamilyRole = 'admin' | 'member' | 'kid';

export interface User {
  id: ID;
  name: string;
  email?: string;
  avatarEmoji: string; // shown in chips and on the gift wheel
  photoUri?: string; // profile photo; pastel initials circle until one is added
  avatarColor: string;
  birthday?: string; // "MM-DD" or "YYYY-MM-DD"
  relationship?: string; // "Mom", "Grandpa", "Cousin"
  role: FamilyRole;
  interests?: string[];
}

export interface FamilySpace {
  id: ID;
  name: string;
  memberIds: ID[];
  inviteCode: string;
  createdAt: ISODate;
}

export type InviteChannel = 'link' | 'code' | 'email' | 'sms';

export interface FamilyInvite {
  id: ID;
  familyId: ID;
  code: string;
  channel: InviteChannel;
  sentTo?: string;
  role: FamilyRole;
  createdAt: ISODate;
  expiresAt: ISODate;
  status: 'pending' | 'accepted' | 'expired';
}

export type EventKind = 'birthday' | 'holiday' | 'gift-deadline' | 'event';

export interface FamilyEvent {
  id: ID;
  familyId: ID;
  title: string;
  kind: EventKind;
  start: ISODate;
  end?: ISODate;
  allDay: boolean;
  assignedMemberIds: ID[];
  notes?: string;
  deviceCalendarEventId?: string;
  createdBy: ID;
}

/** RSVP on an event: one answer per person per event. */
export type RsvpStatus = 'going' | 'maybe' | 'no';

export interface EventRsvp {
  eventId: ID;
  memberId: ID;
  status: RsvpStatus;
}

/**
 * A sign-up slot on an event: something one person can claim, like a carpool turn, a potluck dish
 * or a 15-minute 1:1. The host adds them; anyone in the family claims an open one.
 */
export interface EventSlot {
  id: ID;
  eventId: ID;
  label: string;
  position: number;
  claimedById?: ID;
  /** Taken by a guest through a guest link (migration 0022), not by a member. */
  claimedByGuest?: boolean;
  createdBy?: ID;
}

/**
 * "Mark myself busy" (issue #59): whole days a member says they're busy or maybe busy, without making an event.
 * Days are local calendar days as "YYYY-MM-DD" text (never converted through UTC, so a mark can't shift a day).
 * Only the status is stored, never a reason. Everyone in the family sees just ✕ or ~ on Who's free.
 */
export type BusyStatus = 'busy' | 'maybe';

export interface BusyMark {
  id: ID;
  memberId: ID;
  /** First day, "YYYY-MM-DD" (local). */
  fromDay: string;
  /** Last day, inclusive, "YYYY-MM-DD" (local). */
  toDay: string;
  status: BusyStatus;
}

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface ReminderItem {
  id: ID;
  familyId: ID;
  title: string;
  dueAt?: ISODate;
  recurrence: Recurrence;
  assignedMemberId?: ID;
  shared: boolean; // false = personal to createdBy
  completed: boolean;
  notificationId?: string;
  createdBy: ID;
}

export type Occasion = 'birthday' | 'holiday' | 'exchange' | 'other';

export interface GiftingGroup {
  id: ID;
  familyId: ID;
  name: string;
  occasion: Occasion;
  /** Optional occasion name for a gift exchange, e.g. "Birthday". Empty = plain "Gift Exchange". */
  occasionLabel?: string;
  date?: ISODate;
  emoji: string;
  memberIds: ID[];
  recipientIds: ID[]; // who the gifts are for (spoiler protection)
  budgetCap?: number;
  exchange?: ExchangeConfig;
  createdBy: ID;
}

export interface ExchangeConfig {
  participantIds: ID[];
  exclusionPairs: [ID, ID][];
  budgetCap?: number;
  drawnAt?: ISODate;
  /** Nobody gets the same person they had last season (shared families; on unless switched off). */
  avoidRepeats?: boolean;
  /** From the day before the swap, each person may choose to see who's buying for them. */
  earlyReveal?: boolean;
}

export type Priority = 'low' | 'medium' | 'high';
export type RetailerId = 'amazon' | 'target' | 'other';

export interface GiftIdea {
  id: ID;
  groupId?: ID; // undefined = personal wishlist item
  forMemberId: ID; // recipient
  title: string;
  notes?: string;
  priceMin?: number;
  priceMax?: number;
  link?: string;
  retailer?: RetailerId;
  priority: Priority;
  claimedById?: ID; // hidden from recipient
  purchased: boolean; // hidden from recipient
  addedById: ID;
  createdAt: ISODate;
}

export interface ConnectedRetailerAccount {
  id: ID;
  userId: ID;
  retailer: RetailerId;
  displayName: string;
  status: 'connected' | 'sandbox' | 'disconnected';
  connectedAt?: ISODate;
  lastImportAt?: ISODate;
}

export interface GiftAssignment {
  id: ID;
  groupId: ID;
  giverId: ID;
  receiverId: ID;
  revealed: boolean;
  /** The giver marked their gift as bought. */
  bought?: boolean;
  createdAt: ISODate;
}

export type ChatRole = 'user' | 'assistant' | 'system';

export type AssistantAction =
  | { type: 'create_reminder'; title: string; dueAt?: ISODate }
  | { type: 'create_event'; title: string; start: ISODate; kind: EventKind }
  | { type: 'create_gift_group'; name: string; occasion: Occasion }
  | { type: 'add_gift_idea'; title: string; forMemberId?: ID; priceMax?: number }
  | { type: 'navigate'; route: string; label: string };

export interface ChatMessage {
  id: ID;
  role: ChatRole;
  text: string;
  createdAt: ISODate;
  actions?: AssistantAction[];
  streaming?: boolean;
}

export type GameKind = 'trivia' | 'would-you-rather' | 'memory' | 'emoji';

export interface GameSession {
  id: ID;
  kind: GameKind;
  playerIds: ID[];
  scores: Record<ID, number>;
  startedAt: ISODate;
  finishedAt?: ISODate;
}

// ---------- "Find a time" polls (migration 0021) ----------
export type PollVoteKind = 'yes' | 'maybe'; // no vote = can't make it

export interface EventPoll {
  id: ID;
  familyId: ID;
  title: string;
  durationMinutes: number;
  status: 'open' | 'closed';
  closesAt?: ISODate;
  /** The event made when the poll closed. */
  eventId?: ID;
  chosenOptionId?: ID;
  createdBy?: ID;
  createdAt: ISODate;
}

/** One candidate time. Stored as a real instant, so each phone shows it in its own time zone. */
export interface PollOption {
  id: ID;
  pollId: ID;
  start: ISODate;
  allDay: boolean;
  position: number;
}

export interface PollVote {
  optionId: ID;
  pollId: ID;
  memberId: ID;
  vote: PollVoteKind;
}
