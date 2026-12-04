import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NotificationBadge } from '@/components/NotificationBadge';
import { Avatar, balanced, Card, Glass } from '@/components/ui';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { haptics } from '@/services/haptics';
import { pickProfilePhoto } from '@/services/photoService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, type } from '@/theme';
import type { EventKind } from '@/types/models';
import { HeroArt, HeroIconButton, HouseMark, hero } from './HomeHero';

type Kind = EventKind | 'todo';
/** One line on Home: a calendar event, an automatic birthday, or an open to-do (reminder). */
type HomeItem = Pick<AgendaItem, 'id' | 'title' | 'start' | 'allDay' | 'notes' | 'assignedMemberIds' | 'emoji' | 'href'> & { kind: Kind };

const FILTERS: { label: string; kinds: Kind[] | null }[] = [
  { label: 'All', kinds: null },
  { label: 'To-dos', kinds: ['todo'] },
  { label: 'Birthdays', kinds: ['birthday'] },
  { label: 'Events', kinds: ['event'] },
  { label: 'Holidays', kinds: ['holiday'] },
  { label: 'Gifts', kinds: ['gift-deadline'] },
];
const EMOJI: Record<Kind, string> = { todo: '✅', birthday: kindStyle.birthday.emoji, event: kindStyle.event.emoji, holiday: kindStyle.holiday.emoji, 'gift-deadline': kindStyle['gift-deadline'].emoji };

const timeOf = (e: Pick<HomeItem, 'allDay' | 'start'>) => (e.allDay ? 'All day' : new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
const dayLabel = (iso: string) => {
  const rel = relativeDay(iso);
  return rel === 'Today' || rel === 'Tomorrow' ? rel : new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const reminders = useAppStore((s) => s.reminders);
  const groups = useAppStore((s) => s.groups);
  const family = useAppStore((s) => s.family);
  const setMemberPhoto = useAppStore((s) => s.setMemberPhoto);
  const [filter, setFilter] = useState(FILTERS[0]);
  const [scrolled, setScrolled] = useState(false); // the clock's backdrop only shows once the page moves

  // White status bar text over the navy hero. Rendered only while Home is on screen: the newest
  // <StatusBar> wins, and when this one goes away the app's normal one takes over again.
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  // Events, birthdays and open to-dos in one list, soonest first (overdue to-dos stay at the top).
  const items = useMemo<HomeItem[]>(() => {
    const todos: HomeItem[] = reminders
      .filter((r) => !r.completed && r.dueAt && (r.shared || r.createdBy === me?.id))
      .map((r) => ({ id: r.id, title: r.title, start: r.dueAt!, allDay: false, assignedMemberIds: r.assignedMemberId ? [r.assignedMemberId] : [], kind: 'todo' }));
    // Soonest first; on the same day, the family's own plans come before a holiday.
    const rank = (e: HomeItem) => (e.kind === 'holiday' ? 1 : 0);
    return [...buildAgenda(events, members, new Date(), 60, groups), ...todos]
      .sort((a, b) => a.start.localeCompare(b.start) || rank(a) - rank(b));
  }, [events, members, reminders, me?.id, groups]);
  // On "All", holidays shouldn't crowd out the family's own plans: just the next two, then "See all".
  const shown = useMemo(() => {
    if (filter.kinds) return items.filter((e) => filter.kinds!.includes(e.kind));
    let holidays = 0;
    return items.filter((e) => e.kind !== 'holiday' || ++holidays <= 2);
  }, [items, filter]);
  const next = shown[0];
  const comingUp = shown.slice(1, 4);
  const weekCount = useMemo(() => {
    const in7 = Date.now() + 7 * 864e5;
    return items.filter((e) => new Date(e.start).getTime() <= in7).length;
  }, [items]);
  // the bell's badge: reminders due by the end of today (overdue ones included) that aren't done yet
  const dueNow = useMemo(() => {
    const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
    return reminders.filter((r) => !r.completed && (r.shared || r.createdBy === me?.id)
      && r.dueAt && new Date(r.dueAt) <= endOfToday).length;
  }, [reminders, me?.id]);
  const exchange = groups.find((g) => g.exchange && !g.exchange.drawnAt);
  const people = next ? members.filter((m) => next.assignedMemberIds.includes(m.id)) : [];
  const needPhotos = members.some((m) => !m.photoUri);
  const editPhoto = (id: string, hasPhoto: boolean) => pickProfilePhoto({
    hasPhoto, onPicked: (uri) => setMemberPhoto(id, uri), onRemove: () => setMemberPhoto(id, undefined),
  });
  const familyLabel = family?.name ? (/^the\s/i.test(family.name) ? family.name : `the ${family.name}`) : 'your family';
  const dateOf = (e: HomeItem) => encodeURIComponent(e.start);
  /** Tapping a row: look at it. */
  const view = (e: HomeItem) => {
    if (e.kind === 'todo') return router.push('/reminders');
    if (e.href) return router.push(e.href as never);
    if (e.kind === 'birthday') return router.push('/(tabs)/gifting');
    router.push(`/(tabs)/calendar?date=${dateOf(e)}`);
  };
  /** The big button under "Up next": the most useful next step for that kind of thing. */
  const act = (e?: HomeItem) => {
    if (!e) return router.push(filter.kinds?.[0] === 'todo' ? '/reminders?new=1' : '/(tabs)/calendar?new=1');
    if (e.kind === 'holiday') return router.push(`/(tabs)/calendar?new=1&date=${dateOf(e)}&title=${encodeURIComponent(e.title)}`);
    view(e);
  };
  const action: Record<Kind, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
    event: { label: 'See details', icon: 'calendar-outline' },
    holiday: { label: 'Plan something', icon: 'add' },
    birthday: { label: 'Plan a gift', icon: 'gift-outline' },
    'gift-deadline': { label: 'Open gift swap', icon: 'gift-outline' },
    todo: { label: 'Open to-dos', icon: 'checkbox-outline' },
  };
  const isTodos = filter.kinds?.[0] === 'todo';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {focused && <StatusBar style="light" />}
      {/* keeps the clock readable once the page scrolls under it; at the top the sky shows through */}
      {scrolled && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: hero.sky[0], zIndex: 2 }} />}
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false} scrollEventThrottle={32}
        onScroll={(ev) => { const y = ev.nativeEvent.contentOffset.y > 8; if (y !== scrolled) setScrolled(y); }}>
        {/* ---------- Golden hour hero ---------- */}
        <View style={{ paddingTop: insets.top + spacing.md, paddingHorizontal: 24, paddingBottom: 52, backgroundColor: hero.sky[1], overflow: 'hidden' }}>
          <HeroArt />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <HouseMark />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <HeroIconButton icon={dueNow > 0 ? 'notifications' : 'notifications-outline'}
                label={dueNow > 0 ? `Reminders, ${dueNow} due today` : 'Reminders'} onPress={() => router.push('/reminders')}>
                <NotificationBadge count={dueNow} />
              </HeroIconButton>
              <HeroIconButton icon="options-outline" label="Settings and sign out" onPress={() => router.push('/family')} />
              {me && <Avatar user={me} size={44} onEditPhoto={() => editPhoto(me.id, Boolean(me.photoUri))} />}
            </View>
          </View>

          <Text textBreakStrategy="simple" style={{ marginTop: 22, fontFamily: fonts.light, fontSize: 34, letterSpacing: -0.5, color: hero.text }} accessibilityRole="header">
            Hi, {me?.name?.split(' ')[0] ?? 'friend'}!
          </Text>
          <Text textBreakStrategy="simple" style={{ marginTop: 2, fontFamily: fonts.light, fontSize: 15, color: hero.muted }}>
            {weekCount === 0 ? `A quiet week for ${familyLabel}` : `${weekCount} thing${weekCount === 1 ? '' : 's'} this week for ${familyLabel}`}
          </Text>

          <View style={{ height: Math.min(48, screenH * 0.05) }} />

          {/* Up next */}
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.18)' }}>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.3, color: hero.text }}>
              {next ? `${next.kind === 'todo' ? 'To-do' : 'Up next'} · ${dayLabel(next.start)}` : filter.kinds ? `No ${filter.label.toLowerCase()} coming up` : 'Nothing planned yet'}
            </Text>
          </View>
          <Text {...balanced} numberOfLines={3} style={{ marginTop: 12, fontFamily: fonts.light, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: hero.text }}>
            {next ? next.title.replace(/\s*🎂$/, '') : isTodos ? 'All caught up' : 'Plan something together'}
          </Text>
          <Text textBreakStrategy="simple" numberOfLines={2} style={{ marginTop: 10, maxWidth: 300, fontFamily: fonts.light, fontSize: 15, lineHeight: 21, color: hero.muted }}>
            {next ? [timeOf(next), next.notes].filter(Boolean).join(' · ') : isTodos ? 'No open to-dos. Enjoy the quiet.' : 'Add a dinner, a game night or a birthday, and everyone will see it here.'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20 }}>
            <Pressable onPress={() => { haptics.tap(); act(next); }} accessibilityRole="button"
              style={({ pressed }) => ({ height: 48, paddingLeft: 18, paddingRight: 22, borderRadius: 24, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.85 : 1 })}>
              <Ionicons name={next ? action[next.kind].icon : 'add'} size={17} color={hero.play} />
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 15, color: hero.ink }}>{next ? action[next.kind].label : isTodos ? 'Add a to-do' : 'Add an event'}</Text>
            </Pressable>
            {people.length > 0 && (
              <View style={{ flexDirection: 'row' }} accessibilityLabel={`${people.length} people`}>
                {people.slice(0, 5).map((m, i) => (
                  <View key={m.id} style={{ marginLeft: i ? -8 : 0, borderRadius: 17, borderWidth: 2, borderColor: hero.ring }}>
                    <Avatar user={m} size={30} />
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Filters for "Up next" and "Coming up" */}
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginTop: 28, padding: 4, gap: 2, borderRadius: 22, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}>
            {FILTERS.map((f) => {
              const on = f.label === filter.label;
              return (
                <Pressable key={f.label} onPress={() => { haptics.select(); setFilter(f); }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={f.label}
                  style={{ flex: f.label === 'All' ? 0.7 : 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, backgroundColor: on ? '#FFFFFF' : 'transparent' }}>
                  <Text textBreakStrategy="simple" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
                    style={{ fontFamily: on ? fonts.bodyBold : fonts.semibold, fontSize: 12, color: on ? hero.play : hero.text }}>{f.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Coming up (events, birthdays and to-dos), on frosted glass inside the hero */}
          {comingUp.length > 0 && (
            <View style={{ marginTop: 16, borderRadius: 22, borderCurve: 'continuous', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 14, paddingVertical: 6 }}>
              {comingUp.map((e, i) => (
                <Pressable key={e.id} onPress={() => { haptics.tap(); view(e); }} accessibilityRole="button"
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1,
                    borderTopWidth: i ? 1 : 0, borderTopColor: 'rgba(255,255,255,0.14)' })}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 17 }}>{e.emoji ?? EMOJI[e.kind]}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 15, color: hero.text }}>{e.title}</Text>
                    <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.light, fontSize: 13, color: hero.muted }}>
                      {relativeDay(e.start)}{e.allDay ? '' : ` · ${timeOf(e)}`}{e.kind === 'todo' ? ' · to-do' : e.href ? ' · gift swap' : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={hero.muted} />
                </Pressable>
              ))}
              <Pressable onPress={() => router.push(isTodos ? '/reminders' : '/(tabs)/calendar')} hitSlop={6} accessibilityRole="button"
                style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)' }}>
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 13, color: hero.text, textAlign: 'center' }}>
                  {isTodos ? 'See all to-dos' : filter.kinds?.[0] === 'holiday' ? 'See all holidays' : 'See all'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* ---------- Everything else, on a paper sheet that overlaps the hero ---------- */}
        <View style={{ marginTop: -28, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', backgroundColor: colors.bg, paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
          {exchange && (
            <Card onPress={() => router.push(`/shuffle/${exchange.id}`)} style={{ backgroundColor: colors.primary }}>
              <Text textBreakStrategy="simple" style={[type.h2, { color: colors.onPrimary }]}>🎡 {exchange.name} is ready to spin!</Text>
              <Text textBreakStrategy="simple" style={{ color: colors.onPrimary, marginTop: 4 }}>{exchange.exchange!.participantIds.length} people · tap to draw names</Text>
            </Card>
          )}

          <Glass tint="lavender" rounded={radius.lg} style={{ paddingVertical: spacing.md, paddingHorizontal: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 17, color: colors.text }}>Family</Text>
              <Pressable onPress={() => router.push('/family')} hitSlop={10} accessibilityRole="button">
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.primaryDark }}>{needPhotos ? 'Add photos' : 'See all'}</Text>
              </Pressable>
            </View>
            {/* faces in a row from the left, then a dashed "+ Invite" circle (scrolls sideways once the family grows) */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.sm }}>
              {members.filter((m) => m.id !== me?.id).map((m) => (
                <View key={m.id} style={{ alignItems: 'center', gap: 4, width: 60 }}>
                  <Avatar user={m} size={52} onEditPhoto={() => editPhoto(m.id, Boolean(m.photoUri))} />
                  <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.text }}>{m.name.replace(/^(Grandma|Grandpa)\s+/, '')}</Text>
                </View>
              ))}
              <Pressable onPress={() => router.push('/family')} accessibilityRole="button" accessibilityLabel="Invite family"
                style={({ pressed }) => ({ alignItems: 'center', gap: 4, width: 60, opacity: pressed ? 0.7 : 1 })}>
                <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primaryDark,
                  alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '14' }}>
                  <Ionicons name="add" size={24} color={colors.primaryDark} />
                </View>
                <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.primaryDark }}>Invite</Text>
              </Pressable>
            </ScrollView>
          </Glass>
        </View>
      </ScrollView>
    </View>
  );
}
