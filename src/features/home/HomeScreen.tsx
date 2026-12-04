import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NotificationBadge } from '@/components/NotificationBadge';
import { Avatar, AvatarStack, balanced, Card, EmptyState, Glass, SectionHeader } from '@/components/ui';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { ReminderRow } from '@/features/calendar-reminders/ReminderRow';
import { haptics } from '@/services/haptics';
import { pickProfilePhoto } from '@/services/photoService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, type } from '@/theme';
import type { EventKind } from '@/types/models';
import { HeroArt, HeroIconButton, HouseMark, hero } from './HomeHero';

const FILTERS: { label: string; kinds: EventKind[] | null }[] = [
  { label: 'All', kinds: null },
  { label: 'Birthdays', kinds: ['birthday'] },
  { label: 'Events', kinds: ['event'] },
  { label: 'Holidays', kinds: ['holiday'] },
  { label: 'Gifts', kinds: ['gift-deadline'] },
];

const timeOf = (e: AgendaItem) => (e.allDay ? 'All day' : new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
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

  // White status bar text over the navy hero. Rendered only while Home is on screen: the newest
  // <StatusBar> wins, and when this one goes away the app's normal one takes over again.
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  const agenda = useMemo(() => buildAgenda(events, members, new Date(), 60), [events, members]);
  const shown = filter.kinds ? agenda.filter((e) => filter.kinds!.includes(e.kind)) : agenda;
  const next = shown[0];
  const comingUp = shown.slice(1, 5);
  const weekCount = useMemo(() => {
    const in7 = Date.now() + 7 * 864e5;
    return agenda.filter((e) => new Date(e.start).getTime() <= in7).length
      + reminders.filter((r) => !r.completed && r.dueAt && new Date(r.dueAt).getTime() <= in7 && (r.shared || r.createdBy === me?.id)).length;
  }, [agenda, reminders, me?.id]);
  const myReminders = useMemo(() => reminders
    .filter((r) => !r.completed && (r.shared || r.createdBy === me?.id))
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'))
    .slice(0, 3), [reminders, me?.id]);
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
  const openNext = () => {
    if (!next) return router.push('/(tabs)/calendar?new=1');
    if (next.kind === 'birthday') return router.push('/(tabs)/gifting');
    router.push('/(tabs)/calendar');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {focused && <StatusBar style="light" />}
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {/* ---------- Golden hour hero ---------- */}
        <View style={{ minHeight: Math.max(560, screenH * 0.74), paddingTop: insets.top + spacing.md, paddingHorizontal: 24, paddingBottom: 56, backgroundColor: hero.sky[1], overflow: 'hidden' }}>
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

          <Text textBreakStrategy="simple" style={{ marginTop: 30, fontFamily: fonts.light, fontSize: 34, letterSpacing: -0.5, color: hero.text }} accessibilityRole="header">
            Hi, {me?.name?.split(' ')[0] ?? 'friend'}!
          </Text>
          <Text textBreakStrategy="simple" style={{ marginTop: 2, fontFamily: fonts.light, fontSize: 15, color: hero.muted }}>
            {weekCount === 0 ? `A quiet week for ${familyLabel}` : `${weekCount} thing${weekCount === 1 ? '' : 's'} this week for ${familyLabel}`}
          </Text>

          <View style={{ flex: 1, minHeight: 80 }} />

          {/* Up next */}
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.18)' }}>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.3, color: hero.text }}>
              {next ? `Up next · ${dayLabel(next.start)}` : filter.kinds ? `No ${filter.label.toLowerCase()} coming up` : 'Nothing planned yet'}
            </Text>
          </View>
          <Text {...balanced} numberOfLines={3} style={{ marginTop: 12, fontFamily: fonts.light, fontSize: 40, lineHeight: 44, letterSpacing: -1, color: hero.text }}>
            {next ? next.title.replace(/\s*🎂$/, '') : 'Plan something together'}
          </Text>
          <Text textBreakStrategy="simple" numberOfLines={2} style={{ marginTop: 10, maxWidth: 300, fontFamily: fonts.light, fontSize: 15, lineHeight: 21, color: hero.muted }}>
            {next ? [timeOf(next), next.notes].filter(Boolean).join(' · ') : 'Add a dinner, a game night or a birthday, and everyone will see it here.'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20 }}>
            <Pressable onPress={() => { haptics.tap(); openNext(); }} accessibilityRole="button"
              style={({ pressed }) => ({ height: 48, paddingLeft: 18, paddingRight: 22, borderRadius: 24, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.85 : 1 })}>
              <Ionicons name={next ? 'play' : 'add'} size={16} color={hero.play} />
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 15, color: hero.ink }}>{next ? 'See the plan' : 'Add an event'}</Text>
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 28, marginHorizontal: -24 }}
            contentContainerStyle={{ paddingHorizontal: 24, gap: 8 }} accessibilityRole="tablist">
            {FILTERS.map((f) => {
              const on = f.label === filter.label;
              return (
                <Pressable key={f.label} onPress={() => { haptics.select(); setFilter(f); }} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={4}
                  style={{ height: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.16)' }}>
                  <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 13, color: on ? hero.play : hero.text }}>{f.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* ---------- Everything else, on a paper sheet that overlaps the hero ---------- */}
        <View style={{ marginTop: -28, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', backgroundColor: colors.bg, paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
          {exchange && (
            <Card onPress={() => router.push(`/shuffle/${exchange.id}`)} style={{ backgroundColor: colors.primary }}>
              <Text textBreakStrategy="simple" style={[type.h2, { color: colors.onPrimary }]}>🎡 {exchange.name} is ready to spin!</Text>
              <Text textBreakStrategy="simple" style={{ color: colors.onPrimary, marginTop: 4 }}>{exchange.exchange!.participantIds.length} people · tap to draw names</Text>
            </Card>
          )}

          <SectionHeader title="Coming up" action="See all" onAction={() => router.push('/(tabs)/calendar')} />
          {comingUp.length === 0 ? (
            <Text textBreakStrategy="simple" style={[type.small, { marginBottom: spacing.md }]}>{next ? 'That’s everything for now.' : 'Nothing on the calendar yet.'}</Text>
          ) : comingUp.map((e, i) => (
            <Card key={e.id} index={i} onPress={() => router.push(e.kind === 'birthday' ? '/(tabs)/gifting' : '/(tabs)/calendar')}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <View style={{ width: 48, height: 48, borderRadius: radius.sm, backgroundColor: kindStyle[e.kind].color + '22', alignItems: 'center', justifyContent: 'center' }}>
                  <Text textBreakStrategy="simple" style={{ fontSize: 24 }}>{kindStyle[e.kind].emoji}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text textBreakStrategy="simple" style={type.label}>{e.title}</Text>
                  <Text textBreakStrategy="simple" style={type.small}>{relativeDay(e.start)}{e.allDay ? '' : ` · ${timeOf(e)}`}</Text>
                </View>
                <AvatarStack users={members.filter((m) => e.assignedMemberIds.includes(m.id))} size={28} />
              </View>
            </Card>
          ))}

          <SectionHeader title="To-dos" action="All reminders" onAction={() => router.push('/reminders')} />
          {myReminders.length === 0
            ? <EmptyState emoji="✅" title="All caught up!" body="Enjoy the quiet. Or add a reminder for the next big day." />
            : myReminders.map((r) => <ReminderRow key={r.id} reminder={r} />)}

          <Glass tint="lavender" rounded={radius.lg} style={{ paddingVertical: spacing.md, paddingHorizontal: spacing.sm, marginTop: spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
              <Text textBreakStrategy="simple" style={{ fontFamily: fonts.displayMedium, fontSize: 16, color: colors.text }}>Family</Text>
              <Pressable onPress={() => router.push('/family')} hitSlop={10} accessibilityRole="button">
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.primaryDark }}>{needPhotos ? 'Add photos' : 'See all'}</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
              {members.filter((m) => m.id !== me?.id).slice(0, 5).map((m) => (
                <View key={m.id} style={{ alignItems: 'center', gap: 4, width: 60 }}>
                  <Avatar user={m} size={52} onEditPhoto={() => editPhoto(m.id, Boolean(m.photoUri))} />
                  <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.text }}>{m.name.replace(/^(Grandma|Grandpa)\s+/, '')}</Text>
                </View>
              ))}
            </View>
          </Glass>
        </View>
      </ScrollView>
    </View>
  );
}
