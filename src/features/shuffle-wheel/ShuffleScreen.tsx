import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Pressable, Switch, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Avatar, Button, Card, Chip, ChipRow, EmptyState, Field, Screen, SectionHeader } from '@/components/ui';
import { toast } from '@/components/Toast';
import { drawExchange, setGiftBought } from '@/services/cloud';
import { haptics } from '@/services/haptics';
import { ensurePermission } from '@/services/notificationService';
import { syncSwapReminders } from '@/services/swapReminders';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, radius, spacing, type, tabular } from '@/theme';
import type { GiftAssignment, User } from '@/types/models';
import { drawNames } from './derangement';
import { MatchLinksSheet } from './MatchLinksSheet';
import { SecretQuestions } from './SecretQuestions';
import { ShoppingProgress } from './ShoppingProgress';
import { SecretSantaCard, SwapSettings, swapDayLabel } from './SwapSettings';
import { ShuffleWheel } from './ShuffleWheel';

export default function ShuffleScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const users = useAppStore((s) => s.users);
  const group = useAppStore((s) => s.groups.find((g) => g.id === groupId));
  const allAssignments = useAppStore((s) => s.assignments);
  const { updateGroup, setAssignments, clearAssignments, refreshFromCloud } = useAppStore();
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const [spinKey, setSpinKey] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [pendingPairs, setPendingPairs] = useState<{ giverId: string; receiverId: string }[] | null>(null);
  const [pairPick, setPairPick] = useState<string | null>(null);
  const [revealFor, setRevealFor] = useState<GiftAssignment | null>(null);
  const [sendingLinks, setSendingLinks] = useState(false);
  const repeatNote = useRef(false); // a ref, because the wheel calls onSpinEnd from its own animation
  const meId = me?.id;
  const amGiver = Boolean(group && meId && allAssignments.some((a) => a.groupId === group.id && a.giverId === meId));
  const swapDate = group?.date;

  // In a swap with a date: ask once for notification permission so the "buy your gift" alerts can be set.
  useEffect(() => {
    if (!isCloud || !amGiver || !swapDate) return;
    ensurePermission().then((ok) => {
      if (ok) { const s = useAppStore.getState(); syncSwapReminders(s.groups, s.assignments, s.currentUserId); }
    });
  }, [isCloud, amGiver, swapDate]);

  if (!group) return <Screen><EmptyState emoji="🔍" title="Group not found" actionLabel="Back" onAction={() => router.back()} /></Screen>;

  const exchange = group.exchange ?? { participantIds: group.memberIds, exclusionPairs: [] as [string, string][] };
  const participants = exchange.participantIds.map((id) => users[id]).filter(Boolean) as User[];
  const assignments = allAssignments.filter((a) => a.groupId === group.id);
  // In a shared family each phone only ever receives its own match, so "drawn" comes from the group.
  const drawn = assignments.length > 0 || (isCloud && Boolean(exchange.drawnAt));
  const isOrganizer = group.createdBy === me?.id || me?.role === 'admin';
  const mine = assignments.find((a) => a.giverId === me?.id);

  const toggleBought = (a: GiftAssignment) => {
    const bought = !a.bought;
    haptics.select();
    // Show it right away; in a shared family, save it and put it back if that fails.
    useAppStore.setState((s) => ({ assignments: s.assignments.map((x) => (x.id === a.id ? { ...x, bought } : x)) }));
    if (bought) toast('Nice! Marked as bought. 🎁', 'success');
    if (isCloud) setGiftBought(a.groupId, bought).then((r) => { if (!r.ok) { toast(`Couldn’t save that: ${r.error}`, 'warn'); refreshFromCloud(); } });
  };
  const setExchange = (patch: Partial<typeof exchange>) => updateGroup(group.id, { exchange: { ...exchange, ...patch } });
  const swapSettings = (
    <SwapSettings date={group.date} onDate={(iso) => updateGroup(group.id, { date: iso, ...(iso ? {} : { exchange: { ...exchange, earlyReveal: false } }) })}
      earlyReveal={Boolean(exchange.earlyReveal)} onEarlyReveal={(v) => setExchange({ earlyReveal: v })} />
  );

  const toggleParticipant = (id: string) => {
    const ids = exchange.participantIds.includes(id) ? exchange.participantIds.filter((x) => x !== id) : [...exchange.participantIds, id];
    setExchange({ participantIds: ids, exclusionPairs: exchange.exclusionPairs.filter(([a, b]) => ids.includes(a) && ids.includes(b)) });
  };

  const pickForPair = (id: string) => {
    if (!pairPick) return setPairPick(id);
    if (pairPick === id) return setPairPick(null);
    const exists = exchange.exclusionPairs.some(([a, b]) => (a === pairPick && b === id) || (a === id && b === pairPick));
    if (!exists) setExchange({ exclusionPairs: [...exchange.exclusionPairs, [pairPick, id]] });
    setPairPick(null);
    haptics.select();
  };

  const spin = async () => {
    repeatNote.current = false;
    // Check the house rules on the phone first, for a quick friendly message.
    const r = drawNames({ participantIds: exchange.participantIds, exclusionPairs: exchange.exclusionPairs });
    if (!r.ok) { haptics.warn(); return toast(r.reason, 'warn'); }
    if (isCloud) {
      // Shared family: the server makes the real draw, so no single phone ever knows everyone's match.
      setSpinning(true);
      const d = await drawExchange(group.id);
      if (!d.ok) { setSpinning(false); return toast(d.error, 'warn'); }
      repeatNote.current = d.data < 0; // the server couldn't avoid someone getting last year's person
    } else {
      setPendingPairs(r.pairs);
      setSpinning(true);
    }
    haptics.heavy();
    setSpinKey((k) => k + 1);
  };

  const onSpinEnd = async () => {
    if (isCloud) await refreshFromCloud();
    else if (pendingPairs) setAssignments(group.id, pendingPairs);
    setPendingPairs(null);
    setSpinning(false);
    haptics.success();
    if (repeatNote.current) toast('Names drawn! This group is too small to avoid every repeat from last time, so someone may have the same person.', 'warn');
    else toast(isCloud ? 'Names drawn! Everyone can see who they got on their own phone. 🤫' : 'Names drawn! Everyone can now peek privately. 🤫', 'success');
  };

  return (
    <Screen edges={[]}>
      <Text style={type.title}>{group.emoji} {group.name}</Text>
      <Text style={[type.small, tabular, { marginBottom: spacing.md }]}>{participants.length} people{exchange.budgetCap ? ` · $${exchange.budgetCap} limit` : ''}{group.date ? ` · ${swapDayLabel(group.date)}` : ''}</Text>

      <View style={{ alignItems: 'center', marginVertical: spacing.md }}>
        {participants.length >= 2
          ? <ShuffleWheel members={participants} spinKey={spinKey} onSpinEnd={onSpinEnd} />
          : <EmptyState emoji="🎡" title="Add at least two people" body="Pick who’s in the swap below." />}
      </View>

      {!drawn ? (
        <>
          <Button label={spinning ? 'Spinning…' : 'Spin to draw names!'} icon="sync" onPress={spin} disabled={spinning || participants.length < 2 || !isOrganizer} />
          {!isOrganizer && <Text style={[type.small, { textAlign: 'center', marginTop: 6 }]}>The group organizer spins the wheel.</Text>}

          <SectionHeader title="Who’s playing?" />
          <ChipRow>{members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} selected={exchange.participantIds.includes(m.id)} onPress={() => toggleParticipant(m.id)} />)}</ChipRow>

          <SectionHeader title="House rules" />
          <Card>
            <Text style={type.label}>✓ Nobody draws themselves</Text>
            {isCloud && (
              <Pressable onPress={() => { haptics.select(); setExchange({ avoidRepeats: !(exchange.avoidRepeats ?? true) }); }}
                accessibilityRole="switch" accessibilityState={{ checked: exchange.avoidRepeats ?? true }} hitSlop={6}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text textBreakStrategy="simple" style={type.label}>Avoid last year’s matches</Text>
                  <Text textBreakStrategy="simple" style={type.small}>Nobody gets the same person as last time.</Text>
                </View>
                <Switch value={exchange.avoidRepeats ?? true} onValueChange={(v) => setExchange({ avoidRepeats: v })}
                  trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" />
              </Pressable>
            )}
            <Text style={[type.label, { marginTop: spacing.md }]}>Don’t pair these people</Text>
            <Text style={[type.small, { marginBottom: spacing.sm }]}>Great for couples. Tap two names to add a pair.</Text>
            <ChipRow>{participants.map((p) => <Chip key={p.id} label={`${p.avatarEmoji} ${p.name}`} selected={pairPick === p.id} color={colors.plum} onPress={() => pickForPair(p.id)} />)}</ChipRow>
            {exchange.exclusionPairs.map(([a, b]) => (
              <View key={`${a}-${b}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
                <Text style={type.body}>{users[a]?.name} 🚫 {users[b]?.name}</Text>
                <Button small variant="ghost" label="Remove" onPress={() => setExchange({ exclusionPairs: exchange.exclusionPairs.filter(([x, y]) => !(x === a && y === b)) })} />
              </View>
            ))}
            <Field label="Spending limit, $ (optional)" value={exchange.budgetCap ? String(exchange.budgetCap) : ''} keyboardType="number-pad" placeholder="40"
              onChangeText={(t) => setExchange({ budgetCap: Number(t) || undefined })} />
          </Card>
          {isCloud && isOrganizer && swapSettings}
        </>
      ) : (
        <>
          <SectionHeader title="Who did you get?" />
          <Text style={[type.small, { marginBottom: spacing.sm }]}>{isCloud
            ? 'Only you can see who you got. Everyone else checks on their own phone. 🙈'
            : 'Tap your own name, then press and hold to peek. Pass the phone around. No peeking at others! 🙈'}</Text>
          {isCloud && assignments.length === 0 && <Text style={type.small}>You’re not in this swap, so there’s nobody for you to peek at.</Text>}
          {assignments.map((a, i) => {
            const giver = users[a.giverId];
            return (
              <Card key={a.id} index={i} onPress={() => setRevealFor(a)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                  <Avatar user={giver} />
                  <Text style={[type.label, { flex: 1 }]}>{giver?.name}{giver?.id === me?.id ? ' (you)' : ''}</Text>
                  <Text style={type.small}>{a.revealed ? 'Seen ✓' : 'Tap to peek'}</Text>
                </View>
              </Card>
            );
          })}
          {mine && (
            <Pressable onPress={() => toggleBought(mine)}
              accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(mine.bought) }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, padding: spacing.md,
                borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1.5, opacity: pressed ? 0.85 : 1,
                borderColor: mine.bought ? colors.sage : colors.border, backgroundColor: mine.bought ? colors.sage + '22' : 'transparent' })}>
              <Text style={{ fontSize: 24 }}>{mine.bought ? '✅' : '🛍️'}</Text>
              <View style={{ flex: 1 }}>
                <Text textBreakStrategy="simple" style={type.label}>{mine.bought ? 'You got your gift' : 'Got your gift yet?'}</Text>
                <Text textBreakStrategy="simple" style={type.small}>{mine.bought ? 'Tap to undo.' : 'Tap when it’s bought, so the organizer knows.'}</Text>
              </View>
            </Pressable>
          )}
          {isCloud && mine && <SecretSantaCard key={`s-${exchange.drawnAt}`} groupId={group.id} liveKey={group} />}
          {isCloud && <SecretQuestions key={`q-${exchange.drawnAt}`} groupId={group.id} inSwap={Boolean(mine)} liveKey={group} />}
          {isCloud && isOrganizer && <ShoppingProgress key={exchange.drawnAt} groupId={group.id} groupName={group.name} date={group.date} refreshKey={String(mine?.bought)} liveKey={group} />}
          {isCloud && isOrganizer && (
            <Card style={{ marginTop: spacing.md }}>
              <Text style={type.label}>Someone not on the app?</Text>
              <Text style={[type.small, { marginTop: 2, marginBottom: spacing.md }]}>Text them a private link that shows only who they got, plus that person’s wishlist.</Text>
              <Button label="Send match links" icon="link-outline" onPress={() => setSendingLinks(true)} />
            </Card>
          )}
          {isCloud && isOrganizer && swapSettings}
          {isOrganizer && <Button label="Redraw names" variant="secondary" icon="refresh" style={{ marginTop: spacing.md }} onPress={() =>
            Alert.alert('Redraw everyone?', 'Everyone will get a new person. Anyone who already peeked will need to look again.', [
              { text: 'Keep current draw', style: 'cancel' }, { text: 'Redraw', style: 'destructive', onPress: () => clearAssignments(group.id) },
            ])} />}
        </>
      )}

      {sendingLinks && <MatchLinksSheet groupId={group.id} groupName={group.name} onClose={() => setSendingLinks(false)} />}
      {revealFor && <RevealModal assignment={revealFor} budget={exchange.budgetCap} onClose={() => setRevealFor(null)} />}
    </Screen>
  );
}

function RevealModal({ assignment, budget, onClose }: { assignment: GiftAssignment; budget?: number; onClose: () => void }) {
  const users = useAppStore((s) => s.users);
  const ideas = useAppStore((s) => s.ideas);
  const reveal = useAppStore((s) => s.revealAssignment);
  const [holding, setHolding] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const giver = users[assignment.giverId];
  const receiver = users[assignment.receiverId];
  const wishCount = ideas.filter((i) => i.forMemberId === receiver?.id && !i.groupId).length;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(61,64,91,0.92)', justifyContent: 'center', padding: spacing.xl }}>
        <View style={{ backgroundColor: colors.bg, borderRadius: radius.lg, padding: spacing.xl, alignItems: 'center' }}>
          {!confirmed ? (
            <>
              <Avatar user={giver} size={72} />
              <Text style={[type.h2, { marginTop: spacing.md, textAlign: 'center' }]}>Are you {giver?.name}?</Text>
              <Text style={[type.small, { textAlign: 'center', marginVertical: spacing.sm }]}>If not, please pass the phone to {giver?.name}. 📱</Text>
              <Button label={`Yes, I’m ${giver?.name}`} onPress={() => setConfirmed(true)} style={{ alignSelf: 'stretch' }} />
              <Button label="Cancel" variant="ghost" onPress={onClose} />
            </>
          ) : (
            <>
              <Pressable
                onPressIn={() => { haptics.heavy(); setHolding(true); }}
                onPressOut={() => { setHolding(false); reveal(assignment.id); }}
                accessibilityRole="button" accessibilityLabel={holding ? `You’re giving a gift to ${receiver?.name}` : 'Press and hold to reveal'}
                style={{ width: 240, height: 240, borderRadius: 120, backgroundColor: holding ? colors.surface : colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                {holding ? (
                  <Animated.View entering={ZoomIn.springify()} style={{ alignItems: 'center' }}>
                    <Avatar user={receiver} size={88} />
                    <Text style={[type.title, { marginTop: spacing.sm }]}>{receiver?.name}</Text>
                  </Animated.View>
                ) : (
                  <Text style={{ color: colors.onPrimary, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>🎁{'\n'}Press & hold{'\n'}to reveal</Text>
                )}
              </Pressable>
              <Text style={[type.small, { textAlign: 'center', marginTop: spacing.md }]}>
                {budget ? `Spending limit: $${budget}. ` : ''}{wishCount ? `They have ${wishCount} items on their wishlist.` : 'Let go to hide it again.'}
              </Text>
              <Button label="Done, hide it" onPress={onClose} style={{ alignSelf: 'stretch', marginTop: spacing.md }} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
