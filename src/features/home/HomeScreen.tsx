import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, balanced, Glass, GlowBackground } from '@/components/ui';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { needsAnswer } from '@/features/calendar-reminders/booking';
import { canSeeTodo, homeFeed } from '@/features/plan/planLogic';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, scheme, shadow, spacing } from '@/theme';
import type { EventKind } from '@/types/models';
import { HeroArt, hero } from './HomeHero';
import { BAND_CHECK_MS, getDayBand } from './dayBand';
import { FamilyStrip } from './FamilyStrip';
import { birthdaysSoon } from './homeStrip';
import { NEEDS_ANSWER_CAP, NeedsAnswerCard } from './NeedsAnswerCard';
import { WeekRibbon } from './WeekRibbon';

type Kind = EventKind | 'todo';
/** One line on Home: a calendar event, an automatic birthday, or an open to-do (reminder). */
type HomeItem = Pick<AgendaItem, 'id' | 'title' | 'start' | 'allDay' | 'notes' | 'assignedMemberIds' | 'emoji' | 'href'> & { kind: Kind };

const EMOJI: Record<Kind, string> = { todo: '✅', birthday: kindStyle.birthday.emoji, event: kindStyle.event.emoji, holiday: kindStyle.holiday.emoji, 'gift-deadline': kindStyle['gift-deadline'].emoji };

const timeOf = (e: Pick<HomeItem, 'allDay' | 'start'>) => (e.allDay ? 'All day' : new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
const dayLabel = (iso: string) => {
  const rel = relativeDay(iso);
  return rel === 'Today' || rel === 'Tomorrow' ? rel : new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};

/**
 * Home, kept calm: a greeting and your avatar (it opens Family), the one thing up next with one action,
 * "Needs your answer" only when something is waiting (one quiet line when there are 2+), a 7-day ribbon and three rows
 * for this week with a link to Plan, a small row of family faces (birthdays first), and at most one nudge (a gift
 * exchange waiting for its draw). Everything else lives in Plan, Gifts and Family.
 */
export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const reminders = useAppStore((s) => s.reminders);
  const groups = useAppStore((s) => s.groups);
  const rsvps = useAppStore((s) => s.rsvps);
  const slots = useAppStore((s) => s.slots);
  const bookingReady = useAppStore((s) => s.bookingReady);

  // Events, birthdays and open to-dos in one list, soonest first (overdue to-dos stay at the top).
  const items = useMemo<HomeItem[]>(() => {
    const todos: HomeItem[] = reminders
      .filter((r) => !r.completed && r.dueAt && canSeeTodo(r, me?.id))
      .map((r) => ({ id: r.id, title: r.title, start: r.dueAt!, allDay: false, assignedMemberIds: r.assignedMemberId ? [r.assignedMemberId] : [], kind: 'todo' }));
    return [...buildAgenda(events, members, new Date(), 60, groups), ...todos];
  }, [events, members, reminders, me?.id, groups]);
  const { next, thisWeek, weekCount } = useMemo(() => homeFeed(items), [items]);
  // "Needs your answer": events I haven't answered, below the hero (and never the hero's own event twice).
  // Events I answer stay on the card as a summary until Home next comes into focus. Nothing is stored.
  const shownIds = useRef(new Set<string>());
  const [focusKey, setFocusKey] = useState(0);
  useFocusEffect(useCallback(() => { shownIds.current = new Set(); setFocusKey((k) => k + 1); }, []));
  // The hero's time of day (device clock, no location) and whether its slow loops should run: only while Home is
  // on screen and the app is in the foreground. Re-checked on focus, on return to the app, and once a minute while visible.
  const [band, setBand] = useState(() => getDayBand(new Date()));
  const [focused, setFocused] = useState(false); // useFocusEffect turns it on once Home is really on screen (tabs are built eagerly)
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useFocusEffect(useCallback(() => { setFocused(true); setBand(getDayBand(new Date())); return () => setFocused(false); }, []));
  // While Home is focused and the app is in the foreground, re-check once a minute so the hero follows the clock
  // even if Home stays open across 05:00, 12:00 or 19:00. No timer runs otherwise. Same band = no re-render; a
  // change starts the slow crossfade (a fade already running is never interrupted, see HeroArt).
  useEffect(() => {
    if (!focused || !appActive) return;
    const id = setInterval(() => setBand(getDayBand(new Date())), BAND_CHECK_MS);
    return () => clearInterval(id);
  }, [focused, appActive]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { setAppActive(s === 'active'); if (s === 'active') setBand(getDayBand(new Date())); });
    return () => sub.remove();
  }, []);
  const needing = useMemo(() => {
    if (!bookingReady || !me?.id) return [];
    // Hero ids that aren't stored events (to-dos, automatic birthdays, holidays) never match, so excluding them is harmless.
    return needsAnswer(events, rsvps, slots, me.id, new Date(), { keepIds: shownIds.current, excludeId: next?.id });
    // focusKey: re-check "now" each time Home comes back into view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingReady, me?.id, events, rsvps, slots, next?.id, focusKey]);
  const needingShown = needing.slice(0, NEEDS_ANSWER_CAP);
  // Remember what was shown after the render commits, so answering keeps that row as a summary.
  useEffect(() => { needingShown.forEach((e) => shownIds.current.add(e.id)); });
  const soon = useMemo(() => birthdaysSoon(items), [items]);
  const exchange = groups.find((g) => g.exchange && !g.exchange.drawnAt);
  const people = next ? members.filter((m) => next.assignedMemberIds.includes(m.id)) : [];
  const dateOf = (e: HomeItem) => encodeURIComponent(e.start);

  /** Tapping a row: look at it where it lives. */
  const view = (e: HomeItem) => {
    if (e.kind === 'todo') return router.push('/(tabs)/plan?view=todos' as never);
    if (e.href) return router.push(e.href as never);
    if (e.kind === 'birthday') return router.push('/(tabs)/gifting');
    router.push(`/(tabs)/plan?view=calendar&date=${dateOf(e)}` as never);
  };
  /** The one button under "Up next": the most useful next step for that kind of thing. */
  const act = (e?: HomeItem) => {
    if (!e) return router.push('/(tabs)/plan?new=event' as never);
    if (e.kind === 'holiday') return router.push(`/(tabs)/plan?new=event&date=${dateOf(e)}&title=${encodeURIComponent(e.title)}` as never);
    view(e);
  };
  const action: Record<Kind, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
    event: { label: 'See details', icon: 'calendar-outline' },
    holiday: { label: 'Plan something', icon: 'add' },
    birthday: { label: 'Plan a gift', icon: 'gift-outline' },
    'gift-deadline': { label: 'Open gift exchange', icon: 'gift-outline' },
    todo: { label: 'Open to-do', icon: 'checkbox-outline' },
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const tileTint: Record<Kind, string> = { todo: colors.sky, birthday: colors.sun, event: colors.sky, holiday: colors.sun, 'gift-deadline': colors.sun };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <GlowBackground />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingHorizontal: 20, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {/* ---------- Greeting + me (opens Family) ---------- */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text textBreakStrategy="simple" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.3} accessibilityRole="header"
              style={{ fontFamily: fonts.displayMedium, fontSize: 21, lineHeight: 26, letterSpacing: -0.2, color: colors.text }}>
              {greeting}, {me?.name?.split(' ')[0] ?? 'friend'}
            </Text>
            <Text textBreakStrategy="simple" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted }}>
              {weekCount === 0 ? 'A quiet week' : `${weekCount} thing${weekCount === 1 ? '' : 's'} this week`}
            </Text>
          </View>
          {me && (
            <Pressable onPress={() => { router.push('/family'); }} accessibilityRole="button" accessibilityLabel="Family, members and settings" hitSlop={6}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
              <Avatar user={me} size={44} />
            </Pressable>
          )}
        </View>

        {/* ---------- Up next: the sunset card with one action ---------- */}
        <View style={{ marginTop: 18, minHeight: Math.min(280, Math.max(250, screenH * 0.3)), borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden',
          backgroundColor: hero.sky[0], ...shadow }}>
          <HeroArt band={band} active={focused && appActive} />
          <View style={{ padding: 22, flex: 1, justifyContent: 'space-between' }}>
            <View>
              <View style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: hero.pill }}>
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: hero.text }}>
                  {next ? `${next.kind === 'todo' ? 'To-do' : 'Up next'} · ${dayLabel(next.start)}${next.allDay ? '' : `, ${timeOf(next)}`}` : 'Nothing planned yet'}
                </Text>
              </View>
              <Text {...balanced} numberOfLines={3} style={{ marginTop: 14, maxWidth: '78%', fontFamily: fonts.displayMedium, fontSize: 32, lineHeight: 36, letterSpacing: -0.6, color: hero.text }}>
                {next ? next.title.replace(/\s*🎂$/, '') : 'Plan something together'}
              </Text>
              <Text textBreakStrategy="simple" numberOfLines={2} style={{ marginTop: 8, maxWidth: '80%', fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: hero.muted }}>
                {next ? ([next.notes, next.kind === 'todo' ? 'Shared with the family' : next.allDay ? 'All day' : ''].find(Boolean) ?? '') : 'Add a dinner, a game night or a birthday, and everyone will see it here.'}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 }}>
              <Pressable onPress={() => { act(next); }} accessibilityRole="button"
                style={({ pressed }) => ({ height: 44, paddingLeft: 14, paddingRight: 18, borderRadius: radius.pill, backgroundColor: hero.cta, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}>
                <Ionicons name={next ? action[next.kind].icon : 'add'} size={16} color={hero.ink} />
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: hero.ink }}>{next ? action[next.kind].label : 'Add an event'}</Text>
              </Pressable>
              {people.length > 0 && (
                <View style={{ flexDirection: 'row' }} accessibilityLabel={`${people.length} people`}>
                  {people.slice(0, 5).map((m, i) => (
                    <View key={m.id} style={{ marginLeft: i ? -8 : 0, borderRadius: 17, borderWidth: 2, borderColor: hero.pill }}>
                      <Avatar user={m} size={30} />
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        </View>

        {/* ---------- Needs your answer: its own section just below the hero ---------- */}
        <NeedsAnswerCard key={focusKey} events={needingShown} total={needing.length}
          onOpen={(e) => router.push(`/(tabs)/plan?view=calendar&date=${encodeURIComponent(e.start)}` as never)}
          onSeeAll={() => router.push('/(tabs)/plan?view=calendar' as never)} />

        {/* ---------- This week: the next 7 days, three rows, the rest is in Plan ---------- */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 8 }}>
          <Text textBreakStrategy="simple" accessibilityRole="header" style={{ fontFamily: fonts.displayMedium, fontSize: 20, color: colors.text }}>This week</Text>
          <Pressable onPress={() => router.push('/(tabs)/plan' as never)} hitSlop={10} accessibilityRole="button" accessibilityLabel="See the whole plan" style={{ minHeight: 40, justifyContent: 'center' }}>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: colors.primaryDark }}>See plan</Text>
          </Pressable>
        </View>
        <WeekRibbon items={items} onDay={(d) => router.push(('/(tabs)/plan?view=calendar&date=' + encodeURIComponent(d.toISOString())) as never)} />
        <Glass variant="solid" rounded={radius.md} style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          {thisWeek.map((e, i) => (
            <Pressable key={e.id} onPress={() => { view(e); }} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1,
                borderTopWidth: i ? 1 : 0, borderTopColor: colors.border })}>
              <View style={{ width: 40, height: 40, borderRadius: 13, borderCurve: 'continuous', backgroundColor: tileTint[e.kind] + (scheme === 'dark' ? '30' : 'AA'), alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 18 }}>{e.emoji ?? EMOJI[e.kind]}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>{e.title}</Text>
                <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 13, color: colors.textMuted }}>
                  {relativeDay(e.start)}{e.allDay ? '' : ` · ${timeOf(e)}`}{e.kind === 'todo' ? ' · to-do' : e.href ? ' · gift exchange' : ''}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
          {thisWeek.length === 0 && (
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.body, fontSize: 14, color: colors.textMuted, paddingVertical: 14 }}>
              Nothing else this week. Tap + to add something.
            </Text>
          )}
        </Glass>

        {/* ---------- Your family: a small row of faces under the week, birthdays first ---------- */}
        <FamilyStrip compact members={members} soon={soon} meId={me?.id} onOpen={() => router.push('/family')} />

        {/* ---------- One nudge: a gift exchange waiting for its draw ---------- */}
        {exchange && (
          <Pressable onPress={() => { router.push(`/shuffle/${exchange.id}`); }} accessibilityRole="button"
            style={({ pressed }) => ({ marginTop: 14, opacity: pressed ? 0.85 : 1 })}>
            <Glass variant="solid" tint="mint" rounded={24} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, borderCurve: 'continuous', backgroundColor: scheme === 'dark' ? colors.surfaceAlt : '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 20 }}>{exchange.emoji || '🎁'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>{exchange.name} is ready</Text>
                <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 13, color: colors.textMuted }}>
                  {exchange.exchange!.participantIds.length} people · tap to draw names
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Glass>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}
