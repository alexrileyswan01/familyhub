import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, AvatarStack, Card, EmptyState, Screen, SectionHeader } from '@/components/ui';
import { buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { ReminderRow } from '@/features/calendar-reminders/ReminderRow';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, radius, spacing, touch, type } from '@/theme';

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

  const quick = [
    { icon: 'people' as const, label: 'Family', onPress: () => router.push('/family'), color: colors.sky },
    { icon: 'alarm' as const, label: 'Reminders', onPress: () => router.push('/reminders'), color: colors.sun },
    { icon: 'sparkles' as const, label: 'Ask Helper', onPress: () => router.push('/(tabs)/assistant'), color: colors.plum },
    { icon: 'gift' as const, label: 'Wishlists', onPress: () => router.push('/(tabs)/gifting'), color: colors.sage },
  ];

  return (
    <Screen
      title={`${greeting()}, ${me?.name ?? 'friend'}`}
      subtitle={family?.name}
      right={<Pressable onPress={() => router.push('/family')} accessibilityLabel="Family and settings"><Avatar user={me} size={48} /></Pressable>}
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
        {quick.map((q) => (
          <Pressable key={q.label} onPress={() => { haptics.tap(); q.onPress(); }} accessibilityRole="button" accessibilityLabel={q.label}
            style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1, minHeight: touch })}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: q.color, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={q.icon} size={22} color={colors.white} />
            </View>
            <Text style={[type.small, { color: colors.text, marginTop: 6, fontWeight: '600' }]}>{q.label}</Text>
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
