import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NotificationBadge } from '@/components/NotificationBadge';
import { Avatar, balanced, Card, Glass, GlowBackground } from '@/components/ui';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { haptics } from '@/services/haptics';
import { pickProfilePhoto } from '@/services/photoService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, scheme, shadow, spacing, type } from '@/theme';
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
    'gift-deadline': { label: 'Open gift exchange', icon: 'gift-outline' },
    todo: { label: 'Open to-dos', icon: 'checkbox-outline' },
  };
  const isTodos = filter.kinds?.[0] === 'todo';

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const tileTint: Record<Kind, string> = { todo: colors.sky, birthday: colors.sun, event: colors.sky, holiday: colors.sun, 'gift-deadline': colors.sun };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <GlowBackground />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingHorizontal: 20, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {/* ---------- Header: mark, greeting, bell, settings, me ---------- */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <HouseMark size={30} />
          <View style={{ flex: 1 }}>
            {/* Merrily board: a smaller greeting that wraps to a second line instead of being cut off, and a short count line. */}
            <Text textBreakStrategy="simple" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.3} accessibilityRole="header"
              style={{ fontFamily: fonts.displayMedium, fontSize: 19, lineHeight: 24, letterSpacing: -0.2, color: colors.text }}>
              {greeting}, {me?.name?.split(' ')[0] ?? 'friend'}
            </Text>
            <Text textBreakStrategy="simple" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted }}>
              {weekCount === 0 ? 'A quiet week' : `${weekCount} thing${weekCount === 1 ? '' : 's'} this week`}
            </Text>
          </View>
          <HeroIconButton icon={dueNow > 0 ? 'notifications' : 'notifications-outline'}
            label={dueNow > 0 ? `Reminders, ${dueNow} due today` : 'Reminders'} onPress={() => router.push('/reminders')}>
            <NotificationBadge count={dueNow} />
          </HeroIconButton>
          <HeroIconButton icon="options-outline" label="Settings and sign out" onPress={() => router.push('/family')} />
          {me && <Avatar user={me} size={42} onEditPhoto={() => editPhoto(me.id, Boolean(me.photoUri))} />}
        </View>

        {/* ---------- Hero card: the sunset scene + the next thing ---------- */}
        <View style={{ marginTop: 18, minHeight: Math.min(300, Math.max(270, screenH * 0.34)), borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden',
          backgroundColor: hero.sky[0], ...shadow }}>
          <HeroArt />
          <View style={{ padding: 22, flex: 1, justifyContent: 'space-between' }}>
            <View>
              <View style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: hero.pill }}>
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: hero.text }}>
                  {next ? `${next.kind === 'todo' ? 'To-do' : 'Up next'} · ${dayLabel(next.start)}${next.allDay ? '' : `, ${timeOf(next)}`}` : filter.kinds ? `No ${filter.label.toLowerCase()} coming up` : 'Nothing planned yet'}
                </Text>
              </View>
              <Text {...balanced} numberOfLines={3} style={{ marginTop: 14, maxWidth: '78%', fontFamily: fonts.displayMedium, fontSize: 34, lineHeight: 38, letterSpacing: -0.6, color: hero.text }}>
                {next ? next.title.replace(/\s*🎂$/, '') : isTodos ? 'All caught up' : 'Plan something together'}
              </Text>
              <Text textBreakStrategy="simple" numberOfLines={2} style={{ marginTop: 8, maxWidth: '80%', fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: hero.muted }}>
                {next ? ([next.notes, next.kind === 'todo' ? 'To-do · shared with the family' : next.allDay ? 'All day' : ''].find(Boolean) ?? '') : isTodos ? 'No open to-dos. Enjoy the quiet.' : 'Add a dinner, a game night or a birthday, and everyone will see it here.'}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 }}>
              <Pressable onPress={() => { haptics.tap(); act(next); }} accessibilityRole="button"
                style={({ pressed }) => ({ height: 44, paddingLeft: 14, paddingRight: 18, borderRadius: 22, backgroundColor: hero.cta, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}>
                <Ionicons name={next ? action[next.kind].icon : 'add'} size={16} color={hero.ink} />
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: hero.ink }}>{next ? action[next.kind].label : isTodos ? 'Add a to-do' : 'Add an event'}</Text>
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

        {/* ---------- Filters for "Up next" and the list below ---------- */}
        {/* Pills size to their label and the row scrolls sideways, so no label is ever squeezed or cut off. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ marginTop: 16 }}
          contentContainerStyle={{ flexGrow: 1, padding: 4, gap: 4, borderRadius: 22, borderCurve: 'continuous', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.glassEdge }}>
          {FILTERS.map((f) => {
            const on = f.label === filter.label;
            return (
              <Pressable key={f.label} onPress={() => { haptics.select(); setFilter(f); }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={f.label}
                style={{ flexGrow: 1, minHeight: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: on ? colors.accent : 'transparent' }}>
                <Text textBreakStrategy="simple" numberOfLines={1}
                  style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: on ? colors.onAccent : colors.text }}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ---------- Coming up (events, birthdays, swaps and to-dos) ---------- */}
        <Glass rounded={24} style={{ marginTop: 14, paddingHorizontal: 16, paddingVertical: 4 }}>
          {comingUp.map((e, i) => (
            <Pressable key={e.id} onPress={() => { haptics.tap(); view(e); }} accessibilityRole="button"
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
          {comingUp.length === 0 ? (
            <Pressable onPress={() => router.push(isTodos ? '/reminders?new=1' : '/(tabs)/calendar?new=1')} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ width: 40, height: 40, borderRadius: 13, borderCurve: 'continuous', backgroundColor: colors.sky + (scheme === 'dark' ? '30' : 'AA'), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="gift-outline" size={20} color={colors.plum} />
              </View>
              <View style={{ flex: 1 }}>
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>Nothing else coming up</Text>
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.body, fontSize: 13, color: colors.textMuted }}>{isTodos ? 'Add a to-do for the family.' : 'Add a birthday so no one’s forgotten.'}</Text>
              </View>
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.primaryDark }}>Add</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => router.push(isTodos ? '/reminders' : '/(tabs)/calendar')} hitSlop={6} accessibilityRole="button"
              style={{ paddingVertical: 11, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.primaryDark, textAlign: 'center' }}>
                {isTodos ? 'See all to-dos' : filter.kinds?.[0] === 'holiday' ? 'See all holidays' : 'See all'}
              </Text>
            </Pressable>
          )}
        </Glass>

        {exchange && (
          <Card onPress={() => router.push(`/shuffle/${exchange.id}`)} style={{ backgroundColor: colors.primary, marginTop: 12, marginBottom: 0 }}>
            <Text textBreakStrategy="simple" style={[type.h2, { color: colors.onPrimary }]}>🎁 {exchange.name} is ready to draw!</Text>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.body, color: colors.onPrimary, marginTop: 4 }}>{exchange.exchange!.participantIds.length} people · tap to draw names</Text>
          </Card>
        )}

        {/* ---------- Family ---------- */}
        <Glass tint="mint" rounded={24} style={{ marginTop: 12, paddingVertical: 14, paddingHorizontal: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, marginBottom: 10 }}>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.displayMedium, fontSize: 17, color: colors.text }}>Family</Text>
            <Pressable onPress={() => router.push('/family')} hitSlop={10} accessibilityRole="button">
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.primaryDark }}>{needPhotos ? 'Add photos' : family?.inviteCode ? `Code ${family.inviteCode}` : 'See all'}</Text>
            </Pressable>
          </View>
          {/* faces in a row from the left, then a dashed "+ Invite" circle (scrolls sideways once the family grows) */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.sm }}>
            {members.filter((m) => m.id !== me?.id).map((m) => (
              <View key={m.id} style={{ alignItems: 'center', gap: 4, width: 60 }}>
                <Avatar user={m} size={50} onEditPhoto={() => editPhoto(m.id, Boolean(m.photoUri))} />
                <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.text }}>{m.name.replace(/^(Grandma|Grandpa)\s+/, '')}</Text>
              </View>
            ))}
            <Pressable onPress={() => router.push('/family')} accessibilityRole="button" accessibilityLabel="Invite family"
              style={({ pressed }) => ({ alignItems: 'center', gap: 4, width: 60, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ width: 50, height: 50, borderRadius: 25, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.textMuted + '88',
                alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="add" size={22} color={colors.textMuted} />
              </View>
              <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: colors.textMuted }}>Invite</Text>
            </Pressable>
          </ScrollView>
        </Glass>
      </ScrollView>
    </View>
  );
}
