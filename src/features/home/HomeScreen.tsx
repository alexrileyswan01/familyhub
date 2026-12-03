import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Avatar, AvatarStack, Card, EmptyState, Glass, Screen, SectionHeader } from '@/components/ui';
import { buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { ReminderRow } from '@/features/calendar-reminders/ReminderRow';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, GlassTint, radius, spacing, touch, type } from '@/theme';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

export default function HomeScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const reminders = useAppStore((s) => s.reminders);
  const groups = useAppStore((s) => s.groups);
  const family = useAppStore((s) => s.family);

  const upcoming = useMemo(() => buildAgenda(events, members, new Date(), 45).slice(0, 4), [events, members]);
  const myReminders = useMemo(() => reminders
    .filter((r) => !r.completed && (r.shared || r.createdBy === me?.id))
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'))
    .slice(0, 3), [reminders, me?.id]);
  const exchange = groups.find((g) => g.exchange && !g.exchange.drawnAt);
  const ideas = useAppStore((s) => s.ideas);
  const nextBday = useMemo(() => buildAgenda(events, members, new Date(), 366).find((e) => e.kind === 'birthday'), [events, members]);
  const bdayPerson = members.find((m) => nextBday?.assignedMemberIds.includes(m.id));
  const bdayDays = nextBday ? Math.max(0, Math.round((new Date(nextBday.start).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)) : 0;
  const bdayIsMe = bdayPerson?.id === me?.id; // never show claim counts for your own birthday (spoilers)
  const bdayGroup = bdayIsMe ? undefined : groups.find((g) => bdayPerson && g.recipientIds.includes(bdayPerson.id));
  const bdayIdeas = ideas.filter((i) => bdayGroup && i.groupId === bdayGroup.id);

  const quick: { icon: 'people' | 'alarm' | 'sparkles' | 'gift'; label: string; onPress: () => void; tint: GlassTint; iconColor: string }[] = [
    { icon: 'people', label: 'Family', onPress: () => router.push('/family'), tint: 'lavender', iconColor: '#6F5BD3' },
    { icon: 'alarm', label: 'Reminders', onPress: () => router.push('/reminders'), tint: 'peach', iconColor: '#D9553A' },
    { icon: 'sparkles', label: 'Ask Helper', onPress: () => router.push('/(tabs)/assistant'), tint: 'butter', iconColor: '#B7860B' },
    { icon: 'gift', label: 'Wishlists', onPress: () => router.push('/(tabs)/gifting'), tint: 'mint', iconColor: '#2E8F69' },
  ];

  return (
    <Screen
      title={`${greeting()}, ${me?.name ?? 'friend'}`}
      subtitle={family?.name}
      right={<Pressable onPress={() => router.push('/family')} accessibilityLabel="Family and settings"><Avatar user={me} size={48} /></Pressable>}
    >
      {nextBday && bdayPerson && (
        <Card style={{ backgroundColor: colors.hero, borderRadius: radius.lg }} onPress={() => router.push(bdayGroup ? `/gifting/${bdayGroup.id}` : '/(tabs)/gifting')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, letterSpacing: 1, color: colors.heroMuted }}>NEXT BIRTHDAY</Text>
              <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.heroText, marginTop: 4 }}>{bdayPerson.name}</Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.heroMuted, marginTop: 6 }}>
                {bdayIsMe ? 'That’s you! Surprises stay hidden.' : bdayIdeas.length ? `${bdayIdeas.length} gift ideas · ${bdayIdeas.filter((i) => i.claimedById).length} claimed` : 'Tap to start a gift plan'}
              </Text>
            </View>
            <View style={{ width: 96, height: 96, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={96} height={96} style={{ position: 'absolute' }}>
                <Circle cx={48} cy={48} r={40} stroke="rgba(255,255,255,0.75)" strokeWidth={9} fill="none" />
                <Circle cx={48} cy={48} r={40} stroke="#FF8A65" strokeWidth={9} fill="none" strokeLinecap="round"
                  strokeDasharray={`${Math.max(8, (1 - Math.min(bdayDays, 30) / 30) * 251)} 251`} transform="rotate(-90 48 48)" />
              </Svg>
              <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.heroText }}>{bdayDays}</Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.heroMuted, marginTop: -4 }}>{bdayDays === 1 ? 'day' : 'days'}</Text>
            </View>
          </View>
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
        {quick.map((q) => (
          <Pressable key={q.label} onPress={() => { haptics.tap(); q.onPress(); }} accessibilityRole="button" accessibilityLabel={q.label}
            style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.8 : 1 })}>
            <Glass tint={q.tint} style={{ alignItems: 'center', paddingVertical: spacing.md, minHeight: touch }}>
              <Ionicons name={q.icon} size={24} color={q.iconColor} />
              <Text style={[type.small, { color: colors.text, marginTop: 6, fontFamily: fonts.bodyBold }]}>{q.label}</Text>
            </Glass>
          </Pressable>
        ))}
      </View>

      {exchange && (
        <Card onPress={() => router.push(`/shuffle/${exchange.id}`)} style={{ backgroundColor: colors.primary }}>
          <Text style={[type.h2, { color: colors.white }]}>🎡 {exchange.name} is ready to spin!</Text>
          <Text style={{ color: colors.white, marginTop: 4 }}>{exchange.exchange!.participantIds.length} people · tap to draw names</Text>
        </Card>
      )}

      <SectionHeader title="Coming up" action="See all" onAction={() => router.push('/(tabs)/calendar')} />
      {upcoming.length === 0 ? (
        <EmptyState emoji="🗓️" title="Nothing on the calendar" body="Add birthdays and family plans so no one misses a thing." actionLabel="Add an event" onAction={() => router.push('/(tabs)/calendar')} />
      ) : upcoming.map((e, i) => (
        <Card key={e.id} index={i}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ width: 48, height: 48, borderRadius: radius.sm, backgroundColor: kindStyle[e.kind].color + '33', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 24 }}>{kindStyle[e.kind].emoji}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.label}>{e.title}</Text>
              <Text style={type.small}>{relativeDay(e.start)}{e.allDay ? '' : ` · ${new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}</Text>
            </View>
            <AvatarStack users={members.filter((m) => e.assignedMemberIds.includes(m.id))} size={28} />
          </View>
        </Card>
      ))}

      <SectionHeader title="To-dos" action="All reminders" onAction={() => router.push('/reminders')} />
      {myReminders.length === 0
        ? <EmptyState emoji="✅" title="All caught up!" body="Enjoy the quiet. Or add a reminder for the next big day." />
        : myReminders.map((r) => <ReminderRow key={r.id} reminder={r} />)}

      <SectionHeader title="The family" />
      <Card onPress={() => router.push('/family')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AvatarStack users={members} size={40} />
          <Text style={[type.small, { color: colors.primaryDark, fontWeight: '700' }]}>Invite more →</Text>
        </View>
      </Card>
    </Screen>
  );
}
