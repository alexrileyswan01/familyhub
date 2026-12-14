import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AvatarStack, Button, Card, EmptyState, IconBadge, Screen, SectionHeader } from '@/components/ui';
import { relativeDay } from '@/features/calendar-reminders/agenda';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';
import type { GiftIdea } from '@/types/models';
import { IdeaCard, IdeaEditor, isVisibleTo } from './IdeaComponents';

export default function GiftGroupScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const group = useAppStore((s) => s.groups.find((g) => g.id === groupId));
  const allIdeas = useAppStore((s) => s.ideas);
  const deleteGroup = useAppStore((s) => s.deleteGroup);
  const [editing, setEditing] = useState<GiftIdea | 'new' | null>(null);

  if (!group) return <Screen><EmptyState emoji="🔍" title="This group isn’t here anymore" actionLabel="Back to Gifting" onAction={() => router.back()} /></Screen>;

  const groupIdeas = allIdeas.filter((i) => i.groupId === group.id);
  const visible = groupIdeas.filter((i) => isVisibleTo(i, me?.id));
  const hiddenCount = groupIdeas.length - visible.length;
  const recipients = members.filter((m) => group.recipientIds.includes(m.id));
  // Recipients' own wishlist items make great group ideas.
  const fromWishlists = allIdeas.filter((i) => !i.groupId && group.recipientIds.includes(i.forMemberId) && i.forMemberId !== me?.id);
  const claimedCount = visible.filter((i) => i.claimedById && i.forMemberId !== me?.id).length;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: group.name }} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <IconBadge emoji={group.emoji} color={colors.plum} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={type.h2} numberOfLines={2}>{group.name}</Text>
            <Text style={[type.small, { marginTop: 2 }]}>
              {[group.date && relativeDay(group.date), group.budgetCap && `$${group.budgetCap} limit`, recipients.length > 0 && `for ${recipients.map((r) => r.name).join(' & ')}`].filter(Boolean).join(' · ') || 'Plan a gift together'}
            </Text>
          </View>
        </View>
        <View style={{ marginTop: spacing.md }}><AvatarStack users={members.filter((m) => group.memberIds.includes(m.id))} /></View>
      </Card>

      {group.exchange && (
        <Card style={{ backgroundColor: colors.primary }} onPress={() => router.push(`/shuffle/${group.id}`)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.onPrimary }]}>Open gift exchange</Text>
              <Text style={[type.small, { color: colors.onPrimary, marginTop: 2 }]}>
                {group.exchange.drawnAt ? 'Names are drawn. Peek privately at who you got.' : 'Set the rules and draw names.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.onPrimary} />
          </View>
        </Card>
      )}

      {group.recipientIds.includes(me?.id ?? '') && hiddenCount > 0 && (
        <Card><Text style={type.body}>🤫 {hiddenCount} surprise{hiddenCount > 1 ? 's are' : ' is'} hidden from you. No peeking!</Text></Card>
      )}

      <SectionHeader title="Gift ideas" action="+ Add" onAction={() => setEditing('new')} />
      {!group.exchange && visible.length > 0 && <Text style={[type.small, { marginBottom: spacing.sm }]}>{claimedCount} of {visible.length} claimed</Text>}
      {visible.length === 0
        ? <EmptyState emoji="💡" title="No ideas yet" body="Toss in anything. The family can claim ideas so nobody buys the same thing twice." actionLabel="Add the first idea" onAction={() => setEditing('new')} />
        : visible.map((idea, i) => <IdeaCard key={idea.id} idea={idea} index={i} onEdit={() => setEditing(idea)} />)}

      {fromWishlists.length > 0 && (
        <>
          <SectionHeader title="From their wishlist" />
          {fromWishlists.map((idea, i) => <IdeaCard key={idea.id} idea={idea} index={i} onEdit={() => setEditing(idea)} />)}
        </>
      )}

      {(group.createdBy === me?.id || me?.role === 'admin') && (
        <Button label="Delete group" variant="danger" style={{ marginTop: spacing.xl }} onPress={() =>
          Alert.alert('Delete this group?', 'Its ideas and any drawn names will be removed.', [
            { text: 'Keep it', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { deleteGroup(group.id); router.back(); } },
          ])} />
      )}

      {editing && <IdeaEditor initial={editing === 'new' ? undefined : editing} groupId={group.id} defaultForId={group.recipientIds[0]} onClose={() => setEditing(null)} />}
    </Screen>
  );
}
