import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { AvatarStack, Button, Card, Chip, ChipRow, EmptyState, Field, IconBadge, PersonPicker, Screen, SectionHeader, Sheet } from '@/components/ui';
import { relativeDay } from '@/features/calendar-reminders/agenda';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, radius, spacing, type, tabular } from '@/theme';
import type { GiftIdea, Occasion } from '@/types/models';
import { OccasionPicker } from '@/features/shuffle-wheel/OccasionPicker';
import { cleanOccasionLabel, exchangeLabel } from '@/features/shuffle-wheel/occasion';
import { IdeaCard, IdeaEditor } from './IdeaComponents';
import { AnimatedGift } from '@/features/shuffle-wheel/AnimatedGift';
import { IconTile } from '@/components/IconTile';

const OCCASIONS: { id: Occasion; label: string; emoji: string }[] = [
  { id: 'birthday', label: 'Birthday', emoji: '🎂' }, { id: 'holiday', label: 'Holiday', emoji: '🎄' },
  { id: 'exchange', label: 'Gift Exchange', emoji: '🎁' }, { id: 'other', label: 'Other', emoji: '✨' },
];

export default function GiftingScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const groups = useAppStore((s) => s.groups);
  const ideas = useAppStore((s) => s.ideas);
  const [creating, setCreating] = useState(false);
  const [editingIdea, setEditingIdea] = useState<GiftIdea | 'new' | null>(null);
  const [wishlistFor, setWishlistFor] = useState(me?.id);
  const [swapFirst, setSwapFirst] = useState(false);
  const { new: newParam } = useLocalSearchParams<{ new?: string }>();
  useEffect(() => { // from the + drawer
    if (newParam === 'idea') setEditingIdea('new');
    if (newParam === 'swap') { setSwapFirst(true); setCreating(true); }
    if (newParam) router.setParams({ new: undefined });
  }, [newParam]);

  const wishlist = ideas.filter((i) => !i.groupId && i.forMemberId === wishlistFor);

  // Connected stores moved to Settings; adding a group or idea also works from the + in the tab bar.
  return (
    <Screen title="Gifts" subtitle="Groups, wishlists and gift exchanges">
      <SectionHeader title="Gift groups" action="+ New" onAction={() => setCreating(true)} />
      {groups.length === 0 ? (
        <EmptyState emoji="🎁" art={<AnimatedGift size={104} />} title="No gift groups yet" body="Make one for Mom’s birthday or a gift exchange for any occasion, and plan it together." actionLabel="Create a group" onAction={() => setCreating(true)} />
      ) : groups.map((g, i) => {
        const count = ideas.filter((x) => x.groupId === g.id).length;
        return (
          // a gift swap opens straight on the swap screen; other groups open their idea board
          <Card key={g.id} index={i} onPress={() => router.push(g.exchange ? `/shuffle/${g.id}` : `/gifting/${g.id}`)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {g.exchange && (!g.emoji || g.emoji === '🎁')
                ? <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><AnimatedGift size={46} /></View>
                : <IconTile icon={g.exchange ? 'gift-outline' : 'bulb-outline'} tint={g.exchange ? colors.sun : colors.sky} size={48} rounded={radius.md} decoration={g.emoji} />}
              <View style={{ flex: 1 }}>
                <Text style={type.label} numberOfLines={1}>{g.name}</Text>
                <Text style={[type.small, tabular]} numberOfLines={1}>{[g.date && relativeDay(g.date), g.exchange ? (g.exchange.drawnAt ? 'Names drawn' : 'Ready to draw names') : `${count} idea${count === 1 ? '' : 's'}`, g.budgetCap && `$${g.budgetCap} limit`].filter(Boolean).join(' · ')}</Text>
              </View>
              <AvatarStack users={members.filter((m) => g.memberIds.includes(m.id))} size={26} />
            </View>
          </Card>
        );
      })}

      <SectionHeader title="Wishlists" action="+ Add idea" onAction={() => setEditingIdea('new')} />
      <PersonPicker people={members} value={wishlistFor} onChange={setWishlistFor} meId={me?.id} />
      {wishlist.length === 0 ? (
        <EmptyState emoji="📝" title={wishlistFor === me?.id ? 'Your wishlist is empty' : 'Nothing on this list yet'}
          body={wishlistFor === me?.id ? 'Add things you’d love so family can surprise you, without spoiling it.' : 'Add an idea you think they’d love.'}
          actionLabel="Add an idea" onAction={() => setEditingIdea('new')} />
      ) : wishlist.map((idea, i) => <IdeaCard key={idea.id} idea={idea} index={i} onEdit={() => setEditingIdea(idea)} />)}

      {creating && <NewGroupSheet startAsSwap={swapFirst} onClose={() => { setCreating(false); setSwapFirst(false); }} onCreated={(id, swap) => router.push(swap ? `/shuffle/${id}` : `/gifting/${id}`)} />}
      {editingIdea && <IdeaEditor initial={editingIdea === 'new' ? undefined : editingIdea} defaultForId={wishlistFor} onClose={() => setEditingIdea(null)} />}
    </Screen>
  );
}

function NewGroupSheet({ onClose, onCreated, startAsSwap }: { onClose: () => void; onCreated: (id: string, swap: boolean) => void; startAsSwap?: boolean }) {
  const members = useFamilyMembers();
  const addGroup = useAppStore((s) => s.addGroup);
  const [name, setName] = useState('');
  const [occasion, setOccasion] = useState<Occasion>(startAsSwap ? 'exchange' : 'birthday');
  const [memberIds, setMemberIds] = useState(members.map((m) => m.id));
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
  const [budget, setBudget] = useState('');
  const [occasionLabel, setOccasionLabel] = useState<string | undefined>();
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const create = () => {
    const isSwap = occasion === 'exchange';
    const cap = Number(budget) || undefined;
    const g = addGroup({
      name: name.trim() || (isSwap ? exchangeLabel(occasionLabel) : 'Gift Group'), occasion,
      occasionLabel: isSwap ? cleanOccasionLabel(occasionLabel) : undefined,
      emoji: OCCASIONS.find((o) => o.id === occasion)!.emoji,
      memberIds, recipientIds: isSwap ? [] : recipientIds, budgetCap: cap,
      exchange: isSwap ? { participantIds: memberIds, exclusionPairs: [], budgetCap: cap } : undefined,
    });
    onClose();
    onCreated(g.id, isSwap);
  };

  return (
    <Sheet visible onClose={onClose} title="New gifting group">
      <ChipRow>{OCCASIONS.map((o) => <Chip key={o.id} label={`${o.emoji} ${o.label}`} selected={occasion === o.id} onPress={() => setOccasion(o.id)} />)}</ChipRow>
      {occasion === 'exchange' && <OccasionPicker value={occasionLabel} onChange={setOccasionLabel} />}
      <Field label="Group name" value={name} onChangeText={setName} placeholder={occasion === 'exchange' ? exchangeLabel(occasionLabel) : "Mom's Birthday"} />
      <Text style={[type.label, { marginBottom: 6 }]}>{occasion === 'exchange' ? 'Who’s in the exchange?' : 'Who’s planning?'}</Text>
      <ChipRow>{members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} selected={memberIds.includes(m.id)} onPress={() => setMemberIds(toggle(memberIds, m.id))} />)}</ChipRow>
      {occasion !== 'exchange' && (
        <>
          <Text style={[type.label, { marginBottom: 6 }]}>Who are the gifts for? (we’ll keep it secret from them)</Text>
          <ChipRow>{members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} color={colors.plum} selected={recipientIds.includes(m.id)} onPress={() => setRecipientIds(toggle(recipientIds, m.id))} />)}</ChipRow>
        </>
      )}
      <Field label="Budget per gift, $ (optional)" value={budget} onChangeText={setBudget} keyboardType="number-pad" placeholder="40" />
      <Button label="Create group" onPress={create} disabled={memberIds.length < (occasion === 'exchange' ? 2 : 1)} />
    </Sheet>
  );
}
