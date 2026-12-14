import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Avatar, Button, Card, Chip, ChipRow, EmptyState, Field, Screen, SectionHeader, Sheet, useKeepFieldVisible, useKeyboardHeight } from '@/components/ui';
import { toast } from '@/components/Toast';
import { drawExchange, setGiftBought } from '@/services/cloud';
import { haptics } from '@/services/haptics';
import { ensurePermission } from '@/services/notificationService';
import { syncSwapReminders } from '@/services/swapReminders';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, type } from '@/theme';
import type { GiftAssignment, User } from '@/types/models';
import { drawNames } from './derangement';
import { MatchLinksSheet } from './MatchLinksSheet';
import { SecretQuestions } from './SecretQuestions';
import { ShoppingProgress } from './ShoppingProgress';
import { clampStep, SWAP_STEPS } from '@/features/plan/planLogic';
import { AnimatedGift } from './AnimatedGift';
import { CountdownBar, GlassButton, SwapGift, swapHero, SwapSky, TagPill } from './SwapHero';
import { isoToDay, SecretGiverCard, SwapSettings, swapDayLabel } from './SwapSettings';
import { exchangeLabel } from './occasion';
import { ShuffleWheel } from './ShuffleWheel';

export default function ShuffleScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const users = useAppStore((s) => s.users);
  const group = useAppStore((s) => s.groups.find((g) => g.id === groupId));
  const allAssignments = useAppStore((s) => s.assignments);
  const { updateGroup, setAssignments, clearAssignments, refreshFromCloud, deleteGroup } = useAppStore();
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const [spinKey, setSpinKey] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [pendingPairs, setPendingPairs] = useState<{ giverId: string; receiverId: string }[] | null>(null);
  const [pairPick, setPairPick] = useState<string | null>(null);
  const [revealFor, setRevealFor] = useState<GiftAssignment | null>(null);
  const [sendingLinks, setSendingLinks] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [step, setStep] = useState(0); // before the draw: who's playing → rules → draw
  const [tool, setTool] = useState<'progress' | 'settings' | null>(null); // organizer tools, opened from •••
  const [holding, setHolding] = useState(false); // press-and-hold on the big button shows your match
  const insets = useSafeAreaInsets();
  // Room for the keyboard, and scroll the secret-question box up above it while typing.
  const keyboard = useKeyboardHeight();
  const keepVisible = useKeepFieldVisible();
  const repeatNote = useRef(false); // a ref, because the wheel calls onSpinEnd from its own animation
  const wasSpinning = useRef(false);
  const [celebrate, setCelebrate] = useState(0); // bumps when the wheel finishes, so the gift's lid pops
  useEffect(() => {
    if (wasSpinning.current && !spinning) setCelebrate((c) => c + 1);
    wasSpinning.current = spinning;
  }, [spinning]);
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

  const ideas = useAppStore((s) => s.ideas);

  if (!group) return <Screen edges={['top']}><EmptyState emoji="🔍" title="Group not found" actionLabel="Back" onAction={() => router.back()} /></Screen>;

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
    <SwapSettings date={group.date} occasionLabel={group.occasionLabel}
      onOccasionLabel={(label) => updateGroup(group.id, { occasionLabel: label })}
      onDate={(iso) => updateGroup(group.id, { date: iso, ...(iso ? {} : { exchange: { ...exchange, earlyReveal: false } }) })}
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

  // ---------- what the hero says ----------
  const receiver = mine ? users[mine.receiverId] : undefined;
  const receiverFirst = receiver?.name.split(' ')[0];
  const wishCount = receiver ? ideas.filter((i) => i.forMemberId === receiver.id && !i.groupId).length : 0;
  const organizerName = users[group.createdBy]?.name.split(' ')[0];
  const canPeek = drawn && Boolean(mine) && (isCloud || Boolean(receiver));
  const tag = spinning ? 'Drawing names…' : !drawn ? `${exchangeLabel(group.occasionLabel)} · ${participants.length} people` : holding ? 'Only you can see this' : 'Names are drawn 🤫';
  const title = spinning ? 'Spinning…'
    : !drawn ? 'Ready to draw names'
    : holding && receiverFirst ? `You’re gifting ${receiverFirst}`
    : canPeek ? 'Who did you get?' : 'Names are drawn';
  const sub = spinning ? 'Everyone gets a match at once.'
    : !drawn ? (isOrganizer ? 'Pick who’s playing, set the rules, then draw names below.' : `${organizerName ?? 'The organizer'} will draw names soon.`)
    : holding && receiverFirst ? (wishCount ? `Their wishlist has ${wishCount} idea${wishCount === 1 ? '' : 's'}.` : 'No wishlist yet. Try a secret question below!')
    : canPeek ? 'Press and hold the button to peek. Let go to hide it.'
    : isCloud ? 'You’re not in this gift exchange.' : 'Pass the phone around: tap your name below to peek.';
  const daysLeft = group.date ? Math.max(0, Math.round((isoToDay(group.date).getTime() - new Date(new Date().toDateString()).getTime()) / 864e5)) : undefined;
  const showWho = () => Alert.alert(`Who’s in (${participants.length})`, participants.map((p) => `${p.avatarEmoji} ${p.name}`).join('\n') || 'Nobody yet.');
  const confirmRedraw = () => Alert.alert('Redraw everyone?', 'Everyone will get a new person. Anyone who already peeked will need to look again.', [
    { text: 'Keep current draw', style: 'cancel' }, { text: 'Redraw', style: 'destructive', onPress: () => clearAssignments(group.id) },
  ]);
  const confirmDelete = () => Alert.alert('Delete this gift exchange?', 'The draw, questions and ideas in it will be removed for everyone.', [
    { text: 'Keep it', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { deleteGroup(group.id); router.back(); } },
  ]);
  // Draw from step 3: scroll up so everyone watches the wheel in the hero.
  const startDraw = () => { keepVisible.ref.current?.scrollTo({ y: 0, animated: true }); spin(); };
  // the ⋯ menu: a bottom sheet, because Android pop-ups only fit three buttons. Everyone gets the
  // quick links; the organizer's tools (progress, match links, date, redraw, delete) live here too.
  const menu: { icon: keyof typeof Ionicons.glyphMap; label: string; danger?: boolean; onPress: () => void }[] = [
    { icon: 'people-outline', label: `Who’s in (${participants.length})`, onPress: showWho },
    { icon: 'heart-outline', label: 'Wishlists', onPress: () => router.push('/(tabs)/gifting') },
    ...(isCloud && isOrganizer && drawn ? [{ icon: 'bar-chart-outline' as const, label: 'Shopping progress', onPress: () => setTool('progress') }] : []),
    ...(isCloud && isOrganizer && drawn ? [{ icon: 'link-outline' as const, label: 'Send match links', onPress: () => setSendingLinks(true) }] : []),
    ...(isCloud && isOrganizer && drawn ? [{ icon: 'calendar-outline' as const, label: 'Exchange date and reveal', onPress: () => setTool('settings') }] : []),
    ...(isOrganizer && drawn ? [{ icon: 'refresh' as const, label: 'Redraw names', danger: true, onPress: confirmRedraw }] : []),
    ...(isOrganizer ? [{ icon: 'trash-outline' as const, label: 'Delete this gift exchange', danger: true, onPress: confirmDelete }] : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: swapHero.sky[0], zIndex: 2 }} />
      <ScrollView {...keepVisible} contentContainerStyle={{ paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 48 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        {/* ---------- Sunset hero ---------- */}
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 22, paddingBottom: 60, backgroundColor: swapHero.sky[1], overflow: 'visible' }}>
          <SwapSky />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <GlassButton icon="chevron-back" label="Back" onPress={() => router.back()} />
            <Text textBreakStrategy="simple" numberOfLines={1} style={{ flex: 1, textAlign: 'center', marginHorizontal: 10, fontFamily: fonts.displayMedium, fontSize: 16, color: swapHero.text }}>
              {group.emoji} {group.name}
            </Text>
            <GlassButton icon="ellipsis-horizontal" label="More options" onPress={() => setMenuOpen(true)} />
          </View>

          {/* the "portrait": the lit gift, or the wheel while names are drawn */}
          <View style={{ height: spinning ? 250 : 190, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
            {!drawn && participants.length >= 2 && (
              <View style={{ position: 'absolute', opacity: spinning ? 1 : 0 }} pointerEvents="none">
                <ShuffleWheel members={participants} spinKey={spinKey} onSpinEnd={onSpinEnd} size={236} />
              </View>
            )}
            {!spinning && <SwapGift size={170} celebrateKey={celebrate} open={holding} popScale={0.75} liftRoom={44} />}
          </View>

          <TagPill>{tag}</TagPill>
          <Text textBreakStrategy="simple" accessibilityLiveRegion="polite" style={{ marginTop: 10, fontFamily: fonts.displayMedium, fontSize: 32, lineHeight: 36, letterSpacing: -0.5, color: swapHero.text }}>{title}</Text>
          <Text textBreakStrategy="simple" style={{ marginTop: 6, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: swapHero.muted }}>{sub}</Text>

          {group.date && <CountdownBar swapDate={isoToDay(group.date)} buyByLabel={`Exchange ${swapDayLabel(group.date)}`} />}

          <Text textBreakStrategy="simple" style={{ marginTop: 14, fontFamily: fonts.bodyBold, fontSize: 13, color: swapHero.muted }}>
            {[`${participants.length} people`, exchange.budgetCap ? `up to $${exchange.budgetCap}` : 'no spending limit',
              daysLeft !== undefined ? (daysLeft === 0 ? 'exchange today!' : `exchange in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`) : ''].filter(Boolean).join(' · ')}
          </Text>

          {/* After the draw: one big button, press and hold to peek at your match. */}
          {drawn && (
            <View style={{ alignItems: 'center', marginTop: 22 }}>
              <ActionLabel text={canPeek ? (holding ? 'Let go to hide' : 'Hold to peek') : 'Drawn'} main>
              {canPeek ? (
                <Pressable onPressIn={() => { haptics.select(); setHolding(true); }} onPressOut={() => { setHolding(false); if (mine) useAppStore.getState().revealAssignment(mine.id); }}
                  accessibilityRole="button" accessibilityLabel={holding && receiverFirst ? `You’re gifting ${receiverFirst}` : 'Press and hold to see who you got'}
                  style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: holding ? colors.primary : swapHero.text === '#FFFFFF' ? '#FFFFFF' : colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={holding ? 'eye' : 'eye-outline'} size={30} color={holding ? colors.onPrimary : swapHero.text === '#FFFFFF' ? swapHero.ink : colors.onAccent} />
                </Pressable>
              ) : (
                <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: swapHero.glass, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="gift-outline" size={30} color={swapHero.text} />
                </View>
              )}
              </ActionLabel>
            </View>
          )}
        </View>

        {/* ---------- Everything else, on a paper sheet over the hero ---------- */}
        <View style={{ marginTop: -28, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', backgroundColor: colors.bg, paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
          {!drawn ? (
            <>
              {/* Before the draw: three short steps instead of one long page. */}
              <Text textBreakStrategy="simple" accessibilityRole="header" accessibilityLiveRegion="polite"
                style={{ marginTop: spacing.xs, marginLeft: 4, fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.textMuted }}>
                {`Step ${step + 1} of ${SWAP_STEPS.length} · ${SWAP_STEPS[step]}`}
              </Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, marginTop: spacing.sm, marginBottom: spacing.lg, overflow: 'hidden' }}
                accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: SWAP_STEPS.length, now: step + 1 }}>
                <View style={{ width: `${((step + 1) / SWAP_STEPS.length) * 100}%`, height: 6, borderRadius: 3, backgroundColor: colors.primary }} />
              </View>

              {step === 0 && (
                <>
                  <Text style={[type.small, { marginBottom: spacing.sm }]}>Tap to add or remove people. Everyone in gets someone to gift.</Text>
                  <ChipRow>{members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} selected={exchange.participantIds.includes(m.id)} onPress={() => toggleParticipant(m.id)} />)}</ChipRow>
                  {participants.length < 2 && <Text style={[type.small, { marginBottom: spacing.sm }]}>Add at least two people to draw names.</Text>}
                </>
              )}

              {step === 1 && (
                <>
                  <Card>
                    <Text style={type.label}>✓ Nobody draws themselves</Text>
                    {isCloud && (
                      <Pressable onPress={() => { haptics.select(); setExchange({ avoidRepeats: !(exchange.avoidRepeats ?? true) }); }}
                        accessibilityRole="switch" accessibilityState={{ checked: exchange.avoidRepeats ?? true }} hitSlop={6}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md }}>
                        <View style={{ flex: 1 }}>
                          <Text textBreakStrategy="simple" style={type.label}>Avoid last time’s matches</Text>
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
              )}

              {step === 2 && (
                <Card>
                  <Text style={type.label}>{participants.length} people · {exchange.exclusionPairs.length ? `${exchange.exclusionPairs.length} pair${exchange.exclusionPairs.length === 1 ? '' : 's'} kept apart` : 'no pairs kept apart'}</Text>
                  <Text style={[type.small, { marginTop: 2 }]}>{exchange.budgetCap ? `Spend up to $${exchange.budgetCap}` : 'No spending limit'}{group.date ? ` · exchange ${swapDayLabel(group.date)}` : ''}</Text>
                  <Text style={[type.small, { marginTop: spacing.sm }]}>
                    {isOrganizer ? 'Everyone gets a match at once, and only they can see who they got.' : `${organizerName ?? 'The organizer'} will draw names soon.`}
                  </Text>
                </Card>
              )}

              {step < 2 ? (
                <Button label={step === 0 ? 'Next: rules' : 'Next: draw names'} icon="arrow-forward" onPress={() => setStep(clampStep(step + 1))}
                  disabled={step === 0 && participants.length < 2} />
              ) : (
                <Button label={spinning ? 'Drawing names…' : 'Draw names'} icon="shuffle" loading={spinning} onPress={startDraw}
                  disabled={spinning || participants.length < 2 || !isOrganizer} />
              )}
              {step > 0 && <Button small variant="ghost" label="Back" icon="chevron-back" onPress={() => setStep(clampStep(step - 1))} style={{ alignSelf: 'center', marginTop: spacing.xs }} />}
              {step === 0 && isOrganizer && <Text style={[type.small, { textAlign: 'center', marginTop: spacing.sm }]}>Match links and redraw live under ••• once names are drawn.</Text>}
            </>
          ) : (
            <>
              {/* Demo family on one phone: pass it around and each person peeks at their own match. */}
              {!isCloud && (
                <>
                  <SectionHeader title="Who did you get?" />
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
                </>
              )}
              {mine && <Overline first>Your part</Overline>}
              {mine && (
                <Pressable onPress={() => toggleBought(mine)}
                  accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(mine.bought) }}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16,
                    borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, opacity: pressed ? 0.85 : 1,
                    borderColor: mine.bought ? colors.sage + '55' : colors.border, backgroundColor: mine.bought ? colors.sage + '14' : colors.surface })}>
                  <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: mine.bought ? colors.sage : colors.primary + '22' }}>
                    <Ionicons name={mine.bought ? 'checkmark' : 'bag-handle-outline'} size={22} color={mine.bought ? '#FFFFFF' : colors.primaryDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text textBreakStrategy="simple" style={type.label}>{mine.bought ? 'Gift bought' : 'Got your gift yet?'}</Text>
                    <Text textBreakStrategy="simple" style={type.small}>{mine.bought ? 'Nice work! Tap if you need to undo.' : 'Tap once it’s bought, so the organizer knows.'}</Text>
                  </View>
                </Pressable>
              )}
              {isCloud && mine && <SecretGiverCard key={`s-${exchange.drawnAt}`} groupId={group.id} liveKey={group} />}
              {isCloud && <SecretQuestions key={`q-${exchange.drawnAt}`} groupId={group.id} inSwap={Boolean(mine)} liveKey={group} />}
              <Pressable onPress={showWho} accessibilityRole="button" hitSlop={6}
                style={({ pressed }) => ({ flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 6, marginTop: spacing.md, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
                <Ionicons name="people-outline" size={16} color={colors.textMuted} />
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.textMuted }}>{`Who’s in · ${participants.length} people`}</Text>
              </Pressable>
              {isOrganizer && <Text style={[type.small, { textAlign: 'center' }]}>Organizer tools (progress, match links, redraw) are under •••.</Text>}
            </>
          )}
        </View>
      </ScrollView>

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={group.name}>
        {menu.map((m, i) => (
          <Pressable key={m.label} onPress={() => { setMenuOpen(false); setTimeout(m.onPress, 250); }} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, opacity: pressed ? 0.6 : 1,
              borderTopWidth: i ? 1 : 0, borderTopColor: colors.border })}>
            <Ionicons name={m.icon} size={22} color={m.danger ? colors.danger : colors.text} />
            <Text textBreakStrategy="simple" style={[type.label, { color: m.danger ? colors.danger : colors.text }]}>{m.label}</Text>
          </Pressable>
        ))}
      </Sheet>
      <Sheet visible={tool === 'progress'} onClose={() => setTool(null)} title="Shopping progress">
        {tool === 'progress' && <ShoppingProgress key={exchange.drawnAt} groupId={group.id} groupName={group.name} date={group.date} refreshKey={String(mine?.bought)} liveKey={group} />}
      </Sheet>
      <Sheet visible={tool === 'settings'} onClose={() => setTool(null)} title="Exchange date and reveal">
        {tool === 'settings' && swapSettings}
      </Sheet>
      {sendingLinks && <MatchLinksSheet groupId={group.id} groupName={group.name} onClose={() => setSendingLinks(false)} />}
      {revealFor && <RevealModal assignment={revealFor} budget={exchange.budgetCap} onClose={() => setRevealFor(null)} />}
    </View>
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
                  <Animated.View entering={FadeIn.duration(180)} style={{ alignItems: 'center' }}>
                    <AnimatedGift size={84} shadow={false} idle={false} open popScale={0.7} />
                    <Avatar user={receiver} size={72} />
                    <Text style={[type.title, { marginTop: spacing.sm }]}>{receiver?.name}</Text>
                  </Animated.View>
                ) : (
                  <View style={{ alignItems: 'center' }}>
                    <AnimatedGift size={96} shadow={false} />
                    <Text style={{ color: colors.onPrimary, fontSize: 20, fontFamily: fonts.bodyBold, textAlign: 'center', marginTop: 4 }}>Press & hold{'\n'}to reveal</Text>
                  </View>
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

/** A round hero button with a small caption under it, so every icon says what it does. */
function ActionLabel({ text, main, children }: { text: string; main?: boolean; children: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', width: main ? 96 : 64 }}>
      <View style={{ height: 76, justifyContent: 'center' }}>{children}</View>
      <Text textBreakStrategy="simple" numberOfLines={1} importantForAccessibility="no"
        style={{ marginTop: 8, fontFamily: main ? fonts.semibold : fonts.body, fontSize: 12, color: main ? swapHero.text : swapHero.muted }}>{text}</Text>
    </View>
  );
}

/** Small all-caps label that groups the cards on the sheet ("Your part", "Organizer"). */
function Overline({ children, first }: { children: string; first?: boolean }) {
  return (
    <Text textBreakStrategy="simple" accessibilityRole="header"
      style={{ marginTop: first ? spacing.xs : spacing.xl, marginBottom: spacing.sm, marginLeft: 4, fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.textMuted }}>
      {children}
    </Text>
  );
}
