import { create } from 'zustand';
import { toast } from '@/components/Toast';
import { applyVote, buildSamplePoll, isVotingOpen, MAX_OPTIONS, yesVoters } from '@/features/plan/pollLogic';
import * as cloud from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import type { EventPoll, ID, PollOption, PollVote, PollVoteKind } from '@/types/models';
import { makeId, nowISO } from '@/utils/id';

/**
 * "Find a time" polls (migration 0021). Kept apart from the main store so a database without the poll tables
 * can never affect loading the family: until they exist, ready stays false and the UI hides "Find a time".
 * Shared families talk to Supabase; the sample family keeps polls in memory on this phone.
 */
interface PollState {
  /** Polls can be used: the database has the tables (shared family) or this is the sample family. */
  ready: boolean;
  loaded: boolean;
  polls: EventPoll[];
  options: PollOption[];
  votes: PollVote[];
  load: () => Promise<void>;
  create: (title: string, times: { start: string; allDay: boolean }[], minutes: number) => Promise<string | null>;
  vote: (poll: EventPoll, optionId: ID, vote: PollVoteKind | null) => void;
  close: (poll: EventPoll, optionId: ID) => Promise<string | null>;
  remove: (poll: EventPoll) => Promise<void>;
  reset: () => void;
}

const empty = { ready: false, loaded: false, polls: [] as EventPoll[], options: [] as PollOption[], votes: [] as PollVote[] };

const ctx = () => {
  const s = useAppStore.getState();
  return { mode: s.mode, familyId: s.family?.id ?? null, meId: s.currentUserId, isCloud: s.mode === 'cloud' && Boolean(s.family) };
};

export const usePollStore = create<PollState>()((set, get) => ({
  ...empty,

  load: async () => {
    const c = ctx();
    if (!c.familyId) return set({ ...empty });
    if (!c.isCloud) { // sample family: a made-up poll to try, then whatever you add
      if (get().loaded) return;
      const sample = buildSamplePoll(c.familyId);
      return set({ ready: true, loaded: true, polls: [sample.poll], options: sample.options, votes: sample.votes });
    }
    const r = await cloud.fetchPolls(c.familyId);
    if (!r.ok) return; // offline or a server hiccup: keep what we have
    if (!r.data) return set({ ...empty, loaded: true }); // tables missing (0021 not applied): hide the feature
    set({ ready: true, loaded: true, ...r.data });
  },

  create: async (title, times, minutes) => {
    const c = ctx();
    if (!c.familyId || !c.meId) return 'No family yet';
    if (!c.isCloud) {
      const pollId = makeId('poll');
      const poll: EventPoll = { id: pollId, familyId: c.familyId, title: title.trim(), durationMinutes: minutes, status: 'open', createdBy: c.meId, createdAt: nowISO() };
      const options = [...times].sort((a, b) => a.start.localeCompare(b.start)).slice(0, MAX_OPTIONS)
        .map((t, i): PollOption => ({ id: makeId('opt'), pollId, start: t.start, allDay: t.allDay, position: i }));
      set((s) => ({ polls: [poll, ...s.polls], options: [...s.options, ...options] }));
      return null;
    }
    const r = await cloud.createPoll(c.familyId, title.trim(), times, minutes);
    if (!r.ok) return r.error;
    await get().load();
    return null;
  },

  vote: (poll, optionId, vote) => {
    const c = ctx();
    if (!c.familyId || !c.meId || !isVotingOpen(poll)) return;
    const meId = c.meId;
    set((s) => ({ votes: applyVote(s.votes, { optionId, pollId: poll.id }, meId, vote) }));
    if (!c.isCloud) return;
    cloud.votePoll(c.familyId, poll.id, optionId, meId, vote).then((r) => {
      if (r.ok) return;
      toast('Couldn’t save your vote: ' + r.error, 'warn');
      get().load();
    });
  },

  close: async (poll, optionId) => {
    const c = ctx();
    const app = useAppStore.getState();
    if (!c.familyId) return 'No family yet';
    const { options, votes } = get();
    const opt = options.find((o) => o.id === optionId && o.pollId === poll.id);
    if (!opt) return 'Pick one of the times';
    if (!c.isCloud) { // sample family: make the event here (Yes voters suggested, no RSVPs)
      const end = opt.allDay ? undefined : new Date(new Date(opt.start).getTime() + poll.durationMinutes * 60000).toISOString();
      const event = app.addEvent({ title: poll.title, kind: 'event', start: opt.start, end, allDay: opt.allDay, assignedMemberIds: yesVoters(votes, opt.id) });
      set((s) => ({ polls: s.polls.map((p) => (p.id === poll.id ? { ...p, status: 'closed' as const, chosenOptionId: opt.id, eventId: event.id } : p)) }));
      return null;
    }
    const r = await cloud.closePoll(poll.id, opt.id);
    if (!r.ok) return r.error;
    await Promise.all([get().load(), app.refreshFromCloud()]); // bring the new event in
    return null;
  },

  remove: async (poll) => {
    const c = ctx();
    if (!c.isCloud) return set((s) => ({ polls: s.polls.filter((p) => p.id !== poll.id), options: s.options.filter((o) => o.pollId !== poll.id), votes: s.votes.filter((v) => v.pollId !== poll.id) }));
    const r = await cloud.deletePoll(poll.id);
    if (!r.ok) return void toast('Couldn’t delete the poll: ' + r.error, 'warn');
    await get().load();
  },

  reset: () => set({ ...empty }),
}));
