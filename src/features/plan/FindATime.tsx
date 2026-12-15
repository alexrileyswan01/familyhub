import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Chip, ChipRow, Field, Glass, Sheet } from '@/components/ui';
import { toast } from '@/components/Toast';
import { WhenPicker } from '@/features/calendar-reminders/WhenPicker';
import { RSVP_OPTIONS } from '@/features/calendar-reminders/booking';
import * as cloud from '@/services/cloud';
import { isLimitedEditor } from '@/services/editRights';
import { useAppStore } from '@/store/appStore';
import { usePollStore } from '@/store/pollStore';
import { colors, fonts, radius, spacing, type } from '@/theme';
import type { EventPoll, PollOption } from '@/types/models';
import { Alert } from '@/utils/alert';
import {
  canManagePoll, isTie, isVotingOpen, leadingOptions, MAX_OPTIONS, myVote, needsConfirm, nextVote, openPolls, optionsOf,
  pollProblem, pollsNeedingMyVote, POLL_MINUTES, suggestedOption, tallyOption, waitingOn, yesVoters,
} from './pollLogic';

/**
 * Plan → "Find a time": suggest a few times, everyone votes Yes or Maybe, the host picks one and the event is made.
 * Shared families need migration 0021; until the database has it the whole feature stays hidden.
 * The sample family keeps polls in memory so it can be tried without a server.
 */
const dayText = (o: Pick<PollOption, 'start'>) => new Date(o.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const timeText = (o: Pick<PollOption, 'start' | 'allDay'>) => (o.allDay ? 'All day' : new Date(o.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
/** First name, but "Grandma Rosa" stays whole so two grandmas don't look the same. */
const shortName = (name?: string) => { const n = (name ?? 'Someone').trim(); return n.length <= 12 ? n : n.split(' ')[0]; };
const whenText = (o: Pick<PollOption, 'start' | 'allDay'>) => dayText(o) + (o.allDay ? '' : ' · ' + timeText(o));

/** Loads polls for the family on screen, and keeps them fresh while the card is mounted. */
function usePolls() {
  const familyId = useAppStore((s) => s.family?.id);
  const mode = useAppStore((s) => s.mode);
  const load = usePollStore((s) => s.load);
  const reset = usePollStore((s) => s.reset);
  const ready = usePollStore((s) => s.ready);
  useEffect(() => {
    reset(); // a different family has different polls
    if (familyId) load();
  }, [familyId, mode, load, reset]);
  useEffect(() => {
    if (!ready || mode !== 'cloud' || !familyId) return;
    return cloud.subscribeToPolls(familyId, () => usePollStore.getState().load());
  }, [ready, mode, familyId]);
}

/** Find a time's state for Plan's menu and chip: whether polls exist yet (migration 0021), and how many need my vote. */
export function useFindATime() {
  usePolls();
  const ready = usePollStore((s) => s.ready);
  const polls = usePollStore((s) => s.polls);
  const votes = usePollStore((s) => s.votes);
  const meId = useAppStore((s) => s.currentUserId);
  return { ready, needMyVote: ready ? pollsNeedingMyVote(polls, votes, meId).length : 0 };
}

/**
 * On the calendar, only when a poll needs my vote: one small chip ("1 poll needs your vote") that opens the poll.
 * Starting a new poll lives in Plan's "⋯" menu, so this never takes room when there's nothing to answer.
 */
export function FindATimeChip({ count, onPress }: { count: number; onPress: () => void }) {
  if (count <= 0) return null;
  const text = count + (count === 1 ? ' poll needs' : ' polls need') + ' your vote';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={'Find a time, ' + text}
      style={({ pressed }) => ({ alignSelf: 'flex-start', marginBottom: spacing.md, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingLeft: 8, paddingRight: 14, borderRadius: 20, backgroundColor: colors.surfaceAlt }}>
        <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPrimary }}>{count}</Text>
        </View>
        <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: colors.text }}>{text}</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

export function FindATimeCard() {
  usePolls();
  const ready = usePollStore((s) => s.ready);
  const polls = usePollStore((s) => s.polls);
  const votes = usePollStore((s) => s.votes);
  const meId = useAppStore((s) => s.currentUserId);
  const [open, setOpen] = useState(false);
  if (!ready) return null; // the database doesn't have polls yet (or no family): nothing to show

  const live = openPolls(polls);
  const mine = pollsNeedingMyVote(polls, votes, meId).length;
  const sub = live.length === 0 ? 'Not sure when? Suggest a few times and let everyone vote.'
    : live.length + (live.length === 1 ? ' open poll' : ' open polls') + (mine ? ' · ' + mine + (mine === 1 ? ' needs' : ' need') + ' your vote' : '');
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={'Find a time. ' + sub}
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, marginBottom: spacing.md })}>
        <Glass tint="lavender" rounded={22} style={{ padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="time-outline" size={22} color={colors.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text }}>Find a time</Text>
            <Text style={type.small}>{sub}</Text>
          </View>
          {mine > 0 && <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPrimary }}>{mine}</Text></View>}
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Glass>
      </Pressable>
      {open && <PollSheet onClose={() => setOpen(false)} />}
    </>
  );
}

type Screen = { name: 'list' } | { name: 'new' } | { name: 'poll'; id: string };

export function PollSheet({ onClose, startOn }: { onClose: () => void; startOn?: Screen }) {
  const [screen, setScreen] = useState<Screen>(startOn ?? { name: 'list' });
  const polls = usePollStore((s) => s.polls);
  const poll = screen.name === 'poll' ? polls.find((p) => p.id === screen.id) : undefined;
  const title = screen.name === 'new' ? 'Start a poll' : poll ? poll.title : 'Find a time';
  const back = screen.name === 'list' ? null : (
    <Button small variant="ghost" icon="chevron-back" label="All polls" onPress={() => setScreen({ name: 'list' })} style={{ alignSelf: 'flex-start', marginBottom: spacing.sm }} />
  );
  return (
    <Sheet visible onClose={onClose} title={title}>
      {back}
      {screen.name === 'list' && <PollList onOpen={(id) => setScreen({ name: 'poll', id })} onNew={() => setScreen({ name: 'new' })} />}
      {screen.name === 'new' && <NewPoll onDone={(id) => setScreen(id ? { name: 'poll', id } : { name: 'list' })} />}
      {screen.name === 'poll' && (poll ? <PollDetail poll={poll} onGone={() => setScreen({ name: 'list' })} />
        : <Text style={type.small}>That poll is gone.</Text>)}
    </Sheet>
  );
}

function PollList({ onOpen, onNew }: { onOpen: (id: string) => void; onNew: () => void }) {
  const polls = usePollStore((s) => s.polls);
  const options = usePollStore((s) => s.options);
  const votes = usePollStore((s) => s.votes);
  const meId = useAppStore((s) => s.currentUserId);
  const memberCount = useAppStore((s) => s.family?.memberIds.length ?? 0);
  const need = new Set(pollsNeedingMyVote(polls, votes, meId).map((p) => p.id));
  const live = openPolls(polls);
  const done = polls.filter((p) => p.status === 'closed').slice(0, 5);
  const row = (p: EventPoll) => {
    const voted = new Set(votes.filter((v) => v.pollId === p.id).map((v) => v.memberId)).size;
    const picked = options.find((o) => o.id === p.chosenOptionId);
    return (
      <Pressable key={p.id} onPress={() => onOpen(p.id)} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1, marginBottom: spacing.sm })}>
        <View style={{ padding: spacing.md, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text }}>{p.title}</Text>
            <Text style={type.small}>
              {p.status === 'closed' && picked ? 'Picked ' + whenText(picked) : optionsOf(options, p.id).length + ' times · ' + voted + ' of ' + memberCount + ' voted'}
            </Text>
          </View>
          {need.has(p.id) && <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.primary }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.onPrimary }}>Vote</Text></View>}
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </Pressable>
    );
  };
  return (
    <View>
      {live.length === 0 && <Text style={[type.small, { marginBottom: spacing.md }]}>No open polls. Suggest a few times and the family votes; you pick the winner and the event is made.</Text>}
      {live.map(row)}
      {done.length > 0 && <Text style={[type.label, { marginTop: spacing.md, marginBottom: spacing.sm }]}>Picked recently</Text>}
      {done.map(row)}
      <Button label="Start a poll" icon="add" onPress={onNew} style={{ marginTop: spacing.md }} />
    </View>
  );
}

function NewPoll({ onDone }: { onDone: (id?: string) => void }) {
  const create = usePollStore((s) => s.create);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(18, 0, 0, 0); return d; });
  const [allDay, setAllDay] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [times, setTimes] = useState<{ start: string; allDay: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const add = () => {
    const d = new Date(when);
    if (allDay) d.setHours(12, 0, 0, 0); // noon keeps an all-day date on the same day in every time zone nearby
    const start = d.toISOString();
    if (times.some((t) => t.start === start)) return setErr('That time is already in the list.');
    if (times.length >= MAX_OPTIONS) return setErr('Up to ' + MAX_OPTIONS + ' times.');
    setErr(''); setTimes([...times, { start, allDay }].sort((a, b) => a.start.localeCompare(b.start)));
  };
  const save = async () => {
    const problem = pollProblem(title, times);
    if (problem) return setErr(problem);
    setBusy(true);
    const e = await create(title, times, allDay ? 60 : minutes);
    setBusy(false);
    if (e) return setErr(e);
    toast('Poll started: the family can vote now', 'success');
    onDone(usePollStore.getState().polls[0]?.id);
  };
  const anyTimed = times.some((t) => !t.allDay);
  return (
    <View>
      <Field label="What are we planning?" value={title} onChangeText={setTitle} placeholder="Game night" maxLength={80} />
      <WhenPicker value={when} onChange={setWhen} allDay={allDay} onAllDayChange={setAllDay} />
      <Button small variant="secondary" icon="add" label={'Add ' + (allDay ? dayText({ start: when.toISOString() }) : whenText({ start: when.toISOString(), allDay: false }))} onPress={add} style={{ alignSelf: 'flex-start', marginBottom: spacing.md }} />
      {times.length > 0 && (
        <View style={{ marginBottom: spacing.md }}>
          <Text style={[type.label, { marginBottom: 6 }]}>Times to vote on ({times.length})</Text>
          {times.map((t) => (
            <View key={t.start} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Text style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>{whenText(t)}</Text>
              <Pressable onPress={() => setTimes(times.filter((x) => x.start !== t.start))} accessibilityRole="button" accessibilityLabel={'Remove ' + whenText(t)} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {anyTimed && (
        <>
          <Text style={[type.label, { marginBottom: 6 }]}>How long?</Text>
          <ChipRow>{POLL_MINUTES.map((m) => <Chip key={m} label={m < 60 ? m + ' min' : m / 60 + (m === 60 ? ' hour' : ' hours')} selected={minutes === m} onPress={() => setMinutes(m)} />)}</ChipRow>
        </>
      )}
      <Text style={[type.small, { marginBottom: spacing.sm }]}>Everyone sees the times in their own time zone. Nobody is asked to come until you pick one.</Text>
      {err ? <Text style={[type.small, { color: colors.danger, marginBottom: spacing.sm }]} accessibilityLiveRegion="polite">{err}</Text> : null}
      <Button label="Start poll" onPress={save} loading={busy} disabled={times.length < 2} />
    </View>
  );
}

function PollDetail({ poll, onGone }: { poll: EventPoll; onGone: () => void }) {
  const allOptions = usePollStore((s) => s.options);
  const votes = usePollStore((s) => s.votes);
  const vote = usePollStore((s) => s.vote);
  const close = usePollStore((s) => s.close);
  const remove = usePollStore((s) => s.remove);
  const users = useAppStore((s) => s.users);
  const meId = useAppStore((s) => s.currentUserId);
  const me = useAppStore((s) => (s.currentUserId ? s.users[s.currentUserId] : undefined));
  const isGuest = useAppStore((s) => s.isGuest);
  const mode = useAppStore((s) => s.mode);
  const memberIds = useAppStore((s) => s.family?.memberIds ?? []);
  const rsvps = useAppStore((s) => s.rsvps);
  const setRsvp = useAppStore((s) => s.setRsvp);
  const [busy, setBusy] = useState(false);

  const options = useMemo(() => optionsOf(allOptions, poll.id), [allOptions, poll.id]);
  const open = isVotingOpen(poll);
  const lead = leadingOptions(options, votes).map((o) => o.id);
  const tie = isTie(options, votes);
  const canManage = canManagePoll(isLimitedEditor(me, isGuest, mode), meId ?? undefined, poll);
  const firstName = useCallback((id: string) => shortName(users[id]?.name), [users]);
  const waiting = waitingOn(memberIds, votes, poll.id);
  const chosen = allOptions.find((o) => o.id === poll.chosenOptionId);
  const suggestion = suggestedOption(options, votes);

  const pick = (o: PollOption) => {
    const yes = yesVoters(votes, o.id);
    Alert.alert('Make it ' + whenText(o) + '?',
      (yes.length ? yes.map(firstName).join(', ') + (yes.length === 1 ? ' is' : ' are') + ' suggested for it and will be asked to confirm. ' : 'Nobody voted Yes for this time yet. ')
      + 'The poll closes and the event is added to the calendar.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Make the event', onPress: async () => {
        setBusy(true); const e = await close(poll, o.id); setBusy(false);
        if (e) toast('Couldn’t close the poll: ' + e, 'warn'); else toast('Event added to the calendar', 'success');
      } }]);
  };
  const del = () => Alert.alert('Delete this poll?', poll.status === 'closed' ? 'The event stays on the calendar.' : 'The votes are lost.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { await remove(poll); onGone(); } },
  ]);

  return (
    <View>
      {poll.status === 'closed' && chosen ? (
        <Glass tint="mint" rounded={18} style={{ padding: spacing.md, marginBottom: spacing.md }}>
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>Picked: {whenText(chosen)}</Text>
          <Text style={type.small}>It's on the calendar. People who voted Yes were suggested for it.</Text>
          {needsConfirm(poll, votes, rsvps, meId) && (
            <View style={{ marginTop: spacing.sm }}>
              <Text style={[type.small, { marginBottom: 6, color: colors.text }]}>You said Yes. Are you coming?</Text>
              <ChipRow>{RSVP_OPTIONS.map((o) => <Chip key={o.id} label={o.emoji + ' ' + o.label} onPress={() => { if (poll.eventId) setRsvp(poll.eventId, o.id); }} />)}</ChipRow>
            </View>
          )}
        </Glass>
      ) : (
        <Text style={[type.small, { marginBottom: spacing.md }]}>
          {open ? 'Tap Yes or Maybe on every time that could work (tap again to clear). No answer means you can’t make it.' : 'Voting has ended.'}
          {open && tie ? ' It’s a tie, so the host picks.' : ''}
          {open && waiting.length > 0 ? ' Waiting on ' + waiting.map(firstName).join(', ') + '.' : ''}
        </Text>
      )}

      {options.map((o) => {
        const t = tallyOption(votes, o.id);
        const mineNow = myVote(votes, o.id, meId);
        const isLead = open && lead.includes(o.id);
        const yes = votes.filter((v) => v.optionId === o.id && v.vote === 'yes').map((v) => firstName(v.memberId));
        const maybe = votes.filter((v) => v.optionId === o.id && v.vote === 'maybe').map((v) => firstName(v.memberId));
        const isChosen = poll.chosenOptionId === o.id;
        return (
          <View key={o.id} style={{ padding: spacing.md, borderRadius: radius.md, borderCurve: 'continuous', marginBottom: spacing.sm, borderWidth: 1,
            backgroundColor: isLead || isChosen ? colors.surfaceAlt : colors.surface, borderColor: isLead || isChosen ? colors.sage : colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text }}>{dayText(o)}</Text>
                <Text style={type.small}>{timeText(o)}{isChosen ? ' · Picked ✓' : isLead ? (tie ? ' · Tied for the lead' : ' · Leading') : ''}</Text>
              </View>
              {open && (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Chip label={mineNow === 'yes' ? '✓ Yes' : 'Yes'} selected={mineNow === 'yes'} onPress={() => vote(poll, o.id, nextVote(mineNow, 'yes'))} color={colors.sage} />
                  <Chip label={mineNow === 'maybe' ? '~ Maybe' : 'Maybe'} selected={mineNow === 'maybe'} onPress={() => vote(poll, o.id, nextVote(mineNow, 'maybe'))} color={colors.accent} />
                </View>
              )}
            </View>
            <Text style={[type.small, { marginTop: 6, color: colors.text }]}>{t.yes} yes · {t.maybe} maybe</Text>
            {(yes.length > 0 || maybe.length > 0) && (
              <Text style={type.small}>{[yes.length ? 'Yes: ' + yes.join(', ') : '', maybe.length ? 'Maybe: ' + maybe.join(', ') : ''].filter(Boolean).join('  ·  ')}</Text>
            )}
            {open && canManage && <Button small variant={suggestion?.id === o.id ? 'primary' : 'secondary'} label="Pick this time" loading={busy} onPress={() => pick(o)} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />}
          </View>
        );
      })}
      {open && canManage && (suggestion || tie) && (
        <Text style={[type.small, { marginBottom: spacing.sm }]}>{tie ? 'You’re the host: choose between the tied times.' : 'You’re the host: pick a time when you’re ready. Nothing is picked for you.'}</Text>
      )}
      {canManage && <Button variant="danger" label="Delete poll" onPress={del} style={{ marginTop: spacing.sm }} />}
    </View>
  );
}
