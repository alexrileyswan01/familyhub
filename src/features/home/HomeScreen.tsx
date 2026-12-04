import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { NotificationBadge } from '@/components/NotificationBadge';
import { Avatar, AvatarStack, Card, EmptyState, Glass, IconButton, Screen, SectionHeader } from '@/components/ui';
import { buildAgenda, kindStyle, relativeDay } from '@/features/calendar-reminders/agenda';
import { ReminderRow } from '@/features/calendar-reminders/ReminderRow';
import { pickProfilePhoto } from '@/services/photoService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, type } from '@/theme';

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
  // the bell's badge: reminders due by the end of today (overdue ones included) that aren't done yet
  const dueNow = useMemo(() => {
    const endOfToday = new Date(); endOfToday.setHours(23, 59, 59, 999);
    return reminders.filter((r) => !r.completed && (r.shared || r.createdBy === me?.id)
      && r.dueAt && new Date(r.dueAt) <= endOfToday).length;
  }, [reminders, me?.id]);
  const exchange = groups.find((g) => g.exchange && !g.exchange.drawnAt);
  const ideas = useAppStore((s) => s.ideas);
  const nextBday = useMemo(() => buildAgenda(events, members, new Date(), 366).find((e) => e.kind === 'birthday'), [events, members]);
  const bdayPerson = members.find((m) => nextBday?.assignedMemberIds.includes(m.id));
  const bdayDays = nextBday ? Math.max(0, Math.round((new Date(nextBday.start).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5)) : 0;
  const bdayIsMe = bdayPerson?.id === me?.id; // never show claim counts for your own birthday (spoilers)
  const bdayGroup = bdayIsMe ? undefined : groups.find((g) => bdayPerson && g.recipientIds.includes(bdayPerson.id));
  const bdayIdeas = ideas.filter((i) => bdayGroup && i.groupId === bdayGroup.id);

  const setMemberPhoto = useAppStore((s) => s.setMemberPhoto);
  const editPhoto = (id: string, hasPhoto: boolean) => pickProfilePhoto({
    hasPhoto, onPicked: (uri) => setMemberPhoto(id, uri), onRemove: () => setMemberPhoto(id, undefined),
  });
  const needPhotos = members.some((m) => !m.photoUri);

  return (
    <Screen
      title={`${greeting()}, ${me?.name ?? 'friend'}`}
      subtitle={family?.name}
      right={me ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View>
            <IconButton icon={dueNow > 0 ? 'notifications' : 'notifications-outline'}
              label={dueNow > 0 ? `Reminders, ${dueNow} due today` : 'Reminders'} onPress={() => router.push('/reminders')} />
            <NotificationBadge count={dueNow} />
          </View>
          <IconButton icon="settings-outline" label="Settings and sign out" onPress={() => router.push('/family')} />
          <Avatar user={me} size={48} ring onEditPhoto={() => editPhoto(me.id, Boolean(me.photoUri))} />
        </View>
      ) : null}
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
                <Circle cx={48} cy={48} r={40} stroke="rgba(255,255,255,0.22)" strokeWidth={9} fill="none" />
                <Circle cx={48} cy={48} r={40} stroke="#EFBA6A" strokeWidth={9} fill="none" strokeLinecap="round"
                  strokeDasharray={`${Math.max(8, (1 - Math.min(bdayDays, 30) / 30) * 251)} 251`} transform="rotate(-90 48 48)" />
              </Svg>
              <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.heroText }}>{bdayDays}</Text>
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.heroMuted, marginTop: -4 }}>{bdayDays === 1 ? 'day' : 'days'}</Text>
            </View>
          </View>
        </Card>
      )}

      <Glass tint="mint" rounded={radius.lg} style={{ paddingVertical: spacing.md, paddingHorizontal: spacing.sm, marginBottom: spacing.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
          <Text style={{ fontFamily: fonts.displayMedium, fontSize: 16, color: colors.text }}>Family</Text>
          <Pressable onPress={() => router.push('/family')} hitSlop={10} accessibilityRole="button">
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accent }}>{needPhotos ? 'Add photos' : 'See all'}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          {members.filter((m) => m.id !== me?.id).slice(0, 5).map((m) => (
            <View key={m.id} style={{ alignItems: 'center', gap: 4, width: 60 }}>
              <Avatar user={m} size={52} onEditPhoto={() => editPhoto(m.id, Boolean(m.photoUri))} />
              <Text numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.text }}>{m.name.replace(/^(Grandma|Grandpa)\s+/, '')}</Text>
            </View>
          ))}
        </View>
      </Glass>

      {exchange && (
        <Card onPress={() => router.push(`/shuffle/${exchange.id}`)} style={{ backgroundColor: colors.primary }}>
          <Text style={[type.h2, { color: colors.onPrimary }]}>🎡 {exchange.name} is ready to spin!</Text>
          <Text style={{ color: colors.onPrimary, marginTop: 4 }}>{exchange.exchange!.participantIds.length} people · tap to draw names</Text>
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

    </Screen>
  );
}
