import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Button, Card, Chip, ChipRow, Field, Sheet } from '@/components/ui';
import { toast, undoToast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { parseProductUrl, retailerLabel, safeWebUrl } from '@/services/retailers';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, radius, spacing, type } from '@/theme';
import type { GiftIdea, Priority } from '@/types/models';

/** Spoiler rule: the recipient never sees claim/purchase status for their own gifts. */
export const canSeeClaims = (idea: GiftIdea, viewerId?: string) => idea.forMemberId !== viewerId;

/** In a group, ideas *others* added for me are surprises and stay hidden entirely. */
export const isVisibleTo = (idea: GiftIdea, viewerId?: string) =>
  idea.forMemberId !== viewerId || idea.addedById === viewerId || !idea.groupId;

const PRIORITY: Record<Priority, { label: string; color: string }> = {
  high: { label: '💖 Really wants', color: colors.primary },
  medium: { label: '🙂 Would like', color: colors.sun },
  low: { label: '🤷 Nice to have', color: colors.border },
};

const price = (i: GiftIdea) =>
  i.priceMin && i.priceMax ? `$${i.priceMin}–${i.priceMax}` : i.priceMax ? `up to $${i.priceMax}` : i.priceMin ? `from $${i.priceMin}` : null;

export function IdeaCard({ idea, index, onEdit }: { idea: GiftIdea; index: number; onEdit: () => void }) {
  const me = useCurrentUser();
  const users = useAppStore((s) => s.users);
  const { toggleClaim, updateIdea } = useAppStore();
  const showClaims = canSeeClaims(idea, me?.id);
  const claimer = idea.claimedById ? users[idea.claimedById] : undefined;
  const mine = idea.claimedById === me?.id;

  return (
    <Card index={index} onPress={onEdit}>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Avatar user={users[idea.forMemberId]} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={[type.label, showClaims && idea.purchased && { textDecorationLine: 'line-through', color: colors.textMuted }]}>{idea.title}</Text>
          <Text style={type.small}>{[PRIORITY[idea.priority].label, price(idea), idea.retailer && retailerLabel(idea.retailer)].filter(Boolean).join(' · ')}</Text>
          {idea.notes ? <Text style={[type.small, { marginTop: 2, fontStyle: 'italic' }]}>{idea.notes}</Text> : null}
        </View>
        {idea.link ? (
          <Pressable onPress={() => {
            // Re-checked here: the link comes from the shared database, so only plain web links are opened.
            const url = safeWebUrl(idea.link);
            if (!url) return toast('That link isn’t a web address, so Merrily won’t open it.', 'warn');
            Linking.openURL(url).catch(() => toast('Couldn’t open that link.', 'warn'));
          }}
            accessibilityLabel="Open product link" hitSlop={10} style={{ padding: 6 }}>
            <Ionicons name="open-outline" size={22} color={colors.primaryDark} />
          </Pressable>
        ) : null}
      </View>

      {showClaims ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, alignItems: 'center' }}>
          {claimer && !mine ? (
            <Text style={[type.small, { flex: 1 }]}>{claimer.avatarEmoji} {claimer.name} has this{idea.purchased ? ' · bought ✓' : ''}</Text>
          ) : (
            <>
              <Button small label={mine ? 'Unclaim' : 'I’ll get this'} variant={mine ? 'secondary' : 'primary'} icon={mine ? 'close' : 'hand-left-outline'}
                onPress={() => { haptics.success(); toggleClaim(idea.id); }} style={{ flex: 1 }} />
              {mine && (
                <Button small label={idea.purchased ? 'Bought ✓' : 'Mark bought'} variant="secondary"
                  onPress={() => updateIdea(idea.id, { purchased: !idea.purchased })} style={{ flex: 1 }} />
              )}
            </>
          )}
        </View>
      ) : (
        <View style={{ marginTop: spacing.sm, backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, padding: spacing.sm }}>
          <Text style={type.small}>🤫 On your list. Who’s getting it stays a surprise.</Text>
        </View>
      )}
    </Card>
  );
}

export function IdeaEditor({ initial, groupId, defaultForId, onClose }: {
  initial?: GiftIdea; groupId?: string; defaultForId?: string; onClose: () => void;
}) {
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const { addIdea, updateIdea, deleteIdea, restoreIdea } = useAppStore();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [forMemberId, setFor] = useState(initial?.forMemberId ?? defaultForId ?? me?.id ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [link, setLink] = useState(initial?.link ?? '');
  const [priceMax, setPriceMax] = useState(initial?.priceMax ? String(initial.priceMax) : '');
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'medium');
  const parsed = link ? parseProductUrl(link) : null;

  const save = () => {
    if (!title.trim()) return toast('Give the gift idea a name.', 'warn');
    if (link && !parsed) return toast('That link doesn’t look right. Paste the full product URL.', 'warn');
    const data = {
      title: title.trim(), forMemberId, notes: notes || undefined, link: parsed?.url, retailer: parsed?.retailer,
      priceMax: priceMax ? Number(priceMax.replace(/[^\d.]/g, '')) || undefined : undefined, priority,
      groupId: initial?.groupId ?? groupId, purchased: initial?.purchased ?? false, claimedById: initial?.claimedById,
    };
    if (initial) updateIdea(initial.id, data); else addIdea(data);
    haptics.success();
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={initial ? 'Edit gift idea' : 'Add a gift idea'}>
      <Field label="Gift idea" value={title} onChangeText={setTitle} placeholder="Pour-over coffee set" />
      <Text style={[type.label, { marginBottom: 6 }]}>For</Text>
      <ChipRow>{members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.id === me?.id ? 'Me' : m.name}`} selected={forMemberId === m.id} onPress={() => setFor(m.id)} />)}</ChipRow>
      <Field label="Product link (optional)" value={link} onChangeText={setLink} placeholder="Paste an Amazon, Target or any store link" autoCapitalize="none" keyboardType="url" />
      {parsed && parsed.retailer !== 'other' && <Text style={[type.small, { marginTop: -6, marginBottom: spacing.md, color: colors.sage }]}>✓ {retailerLabel(parsed.retailer)} item detected{parsed.productId ? ` (#${parsed.productId})` : ''}</Text>}
      <Field label="Budget, up to $ (optional)" value={priceMax} onChangeText={setPriceMax} keyboardType="decimal-pad" placeholder="50" />
      <ChipRow>{(Object.keys(PRIORITY) as Priority[]).map((p) => <Chip key={p} label={PRIORITY[p].label} selected={priority === p} onPress={() => setPriority(p)} />)}</ChipRow>
      <Field label="Notes (size, color…)" value={notes} onChangeText={setNotes} multiline placeholder="Medium, prefers blue" />
      <Button label="Save idea" onPress={save} />
      {initial && (initial.addedById === me?.id || me?.role === 'admin') &&
        <Button label="Remove idea" variant="danger" style={{ marginTop: spacing.sm }} onPress={() => {
          const removed = useAppStore.getState().ideas.find((i) => i.id === initial.id);
          deleteIdea(initial.id); onClose();
          if (removed) undoToast('Idea removed', () => restoreIdea(removed));
        }} />}
    </Sheet>
  );
}
