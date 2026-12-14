/**
 * Pure helpers behind "Find a time" polls (issue #34, part 2). No React, so scripts/test-logic.ts runs them in Node.
 *
 * A vote is Yes or Maybe; no vote means "can't make it". The host closes the poll by picking one option.
 * Several options can tie, and then the host chooses: nothing is picked for them.
 */
import type { EventPoll, ID, PollOption, PollVote, PollVoteKind } from '@/types/models';

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 8;
export const POLL_MINUTES = [30, 60, 120, 180] as const;

export interface Tally { yes: number; maybe: number }

export const tallyOption = (votes: PollVote[], optionId: ID): Tally => {
  let yes = 0, maybe = 0;
  for (const v of votes) if (v.optionId === optionId) { if (v.vote === 'yes') yes++; else maybe++; }
  return { yes, maybe };
};

export const optionsOf = (options: PollOption[], pollId: ID) =>
  options.filter((o) => o.pollId === pollId).sort((a, b) => a.position - b.position || a.start.localeCompare(b.start));

export const myVote = (votes: PollVote[], optionId: ID, memberId: ID | null | undefined): PollVoteKind | undefined =>
  memberId ? votes.find((v) => v.optionId === optionId && v.memberId === memberId)?.vote : undefined;

/** Tapping the same answer again clears it: Yes, Maybe or nothing. */
export const nextVote = (current: PollVoteKind | undefined, tapped: PollVoteKind): PollVoteKind | null => (current === tapped ? null : tapped);

/** Replaces (or clears) one person's vote on one option. */
export function applyVote(votes: PollVote[], opt: { optionId: ID; pollId: ID }, memberId: ID, vote: PollVoteKind | null): PollVote[] {
  const rest = votes.filter((v) => !(v.optionId === opt.optionId && v.memberId === memberId));
  return vote ? [...rest, { optionId: opt.optionId, pollId: opt.pollId, memberId, vote }] : rest;
}

/** Most Yes first, then most Maybe, then the earlier time. */
export function rankOptions(options: PollOption[], votes: PollVote[]) {
  return options
    .map((o) => ({ option: o, ...tallyOption(votes, o.id) }))
    .sort((a, b) => b.yes - a.yes || b.maybe - a.maybe || a.option.start.localeCompare(b.option.start));
}

/** The options sharing the best result. Empty until somebody has voted. */
export function leadingOptions(options: PollOption[], votes: PollVote[]): PollOption[] {
  const ranked = rankOptions(options, votes);
  const top = ranked[0];
  if (!top || top.yes + top.maybe === 0) return [];
  return ranked.filter((r) => r.yes === top.yes && r.maybe === top.maybe).map((r) => r.option);
}

/** True when two or more options share the best result: the host must pick, nothing is preselected. */
export const isTie = (options: PollOption[], votes: PollVote[]) => leadingOptions(options, votes).length > 1;

/** The option to suggest to the host: only when exactly one leads. */
export const suggestedOption = (options: PollOption[], votes: PollVote[]): PollOption | undefined => {
  const lead = leadingOptions(options, votes);
  return lead.length === 1 ? lead[0] : undefined;
};

/** Who voted Yes on an option (they become the event's suggested people when it's picked). */
export const yesVoters = (votes: PollVote[], optionId: ID): ID[] =>
  votes.filter((v) => v.optionId === optionId && v.vote === 'yes').map((v) => v.memberId);

/** Everyone in the family who hasn't voted on any option yet. */
export const waitingOn = (memberIds: ID[], votes: PollVote[], pollId: ID): ID[] => {
  const voted = new Set(votes.filter((v) => v.pollId === pollId).map((v) => v.memberId));
  return memberIds.filter((m) => !voted.has(m));
};

/** The host rule, same as events (0018): adults and admins any poll, kids and guests only their own. */
export const canManagePoll = (limited: boolean, meId: ID | undefined, poll: Pick<EventPoll, 'createdBy'>) =>
  !limited || Boolean(meId && poll.createdBy === meId);

/** Voting is open: the poll isn't closed and its deadline (if any) hasn't passed. */
export const isVotingOpen = (poll: Pick<EventPoll, 'status' | 'closesAt'>, now = Date.now()) =>
  poll.status === 'open' && (!poll.closesAt || new Date(poll.closesAt).getTime() > now);

/** After a poll closes: a Yes voter on the chosen time who hasn't answered yet is asked to confirm with their own RSVP. */
export function needsConfirm(poll: EventPoll, votes: PollVote[], rsvps: { eventId: ID; memberId: ID }[], meId: ID | null | undefined): boolean {
  if (!meId || poll.status !== 'closed' || !poll.eventId || !poll.chosenOptionId) return false;
  if (myVote(votes, poll.chosenOptionId, meId) !== 'yes') return false;
  return !rsvps.some((r) => r.eventId === poll.eventId && r.memberId === meId);
}

/** Why a new poll can't be made yet, or null when it's fine. Mirrors create_event_poll in migration 0021. */
export function pollProblem(title: string, times: { start: string }[], now = Date.now()): string | null {
  if (!title.trim()) return 'Give the poll a short title, like "Game night".';
  if (title.trim().length > 80) return 'Keep the title under 80 characters.';
  if (times.length < MIN_OPTIONS) return 'Add at least ' + MIN_OPTIONS + ' times to choose between.';
  if (times.length > MAX_OPTIONS) return 'Up to ' + MAX_OPTIONS + ' times.';
  if (times.some((t) => new Date(t.start).getTime() <= now)) return 'Pick times in the future.';
  if (new Set(times.map((t) => new Date(t.start).getTime())).size !== times.length) return 'Each time can be listed once.';
  return null;
}

export const openPolls = (polls: EventPoll[]) => polls.filter((p) => p.status === 'open');

/** Open polls where I haven't voted on any option yet. */
export const pollsNeedingMyVote = (polls: EventPoll[], votes: PollVote[], meId: ID | null | undefined): EventPoll[] =>
  meId ? openPolls(polls).filter((p) => isVotingOpen(p) && !votes.some((v) => v.pollId === p.id && v.memberId === meId)) : [];

/**
 * A sample poll for the demo family, so "Find a time" can be tried without a server: the second time is leading,
 * the others are close behind, and Maria (you) hasn't voted yet. Dates are relative to today.
 */
export function buildSamplePoll(familyId: string): { poll: EventPoll; options: PollOption[]; votes: PollVote[] } {
  const pollId = 'poll_game_night';
  const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const options: PollOption[] = [
    { id: 'po1', pollId, start: at(3, 18), allDay: false, position: 0 },
    { id: 'po2', pollId, start: at(5, 18), allDay: false, position: 1 },
    { id: 'po3', pollId, start: at(6, 14), allDay: false, position: 2 },
  ];
  const v = (optionId: string, memberId: string, vote: PollVoteKind): PollVote => ({ optionId, pollId, memberId, vote });
  const votes: PollVote[] = [
    v('po1', 'u_dan', 'yes'), v('po1', 'u_ava', 'maybe'), v('po1', 'u_rosa', 'maybe'),
    v('po2', 'u_dan', 'yes'), v('po2', 'u_ava', 'yes'), v('po2', 'u_leo', 'yes'), v('po2', 'u_rosa', 'yes'), v('po2', 'u_joe', 'maybe'),
    v('po3', 'u_joe', 'yes'), v('po3', 'u_leo', 'maybe'),
  ];
  const poll: EventPoll = { id: pollId, familyId, title: 'Family game night 🎲', durationMinutes: 120, status: 'open', createdBy: 'u_dan', createdAt: new Date().toISOString() };
  return { poll, options, votes };
}
