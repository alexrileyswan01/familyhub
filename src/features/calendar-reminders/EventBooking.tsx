import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Avatar, AvatarStack, Chip, ChipRow } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { useAppStore, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, scheme, spacing, type } from '@/theme';
import type { EventSlot, User } from '@/types/models';
import {
  nextRsvp, parseSlotLabels, RSVP_OPTIONS, SLOT_TEMPLATES, slotAction, slotsFor, summarizeRsvps,
} from './booking';

const names = (ids: string[], users: Record<string, User>) => ids.map((id) => users[id]?.name ?? 'Someone').join(', ');

/**
 * RSVP + sign-up slots inside the event sheet. Everyone can answer for themselves and claim an open slot,
 * even on an event they can't edit. The host side (adding and removing slots) only shows when canHost.
 *
 * For a brand-new event (no id yet) only the slot list shows, kept as a draft until the event is saved.
 */
export function EventBooking({ eventId, canHost, draft, onDraftChange }: {
  eventId?: string; canHost: boolean; draft?: string[]; onDraftChange?: (labels: string[]) => void;
}) {
  const users = useAppStore((s) => s.users);
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const rsvps = useAppStore((s) => s.rsvps);
  const allSlots = useAppStore((s) => s.slots);
  const { setRsvp, addSlots, removeSlot, toggleSlot } = useAppStore();
  const members = useFamilyMembers();
  const order = useMemo(() => members.map((m) => m.id), [members]);
  const [newSlot, setNewSlot] = useState('');

  const isDraft = !eventId;
  const summary = eventId ? summarizeRsvps(rsvps, eventId, meId, order) : null;
  const slots: EventSlot[] = eventId ? slotsFor(allSlots, eventId) : (draft ?? []).map((label, i) => ({ id: 'draft' + i, eventId: '', label, position: i }));
  const existing = slots.map((s) => s.label);
  const waiting = summary ? members.filter((m) => !summary.going.includes(m.id) && !summary.maybe.includes(m.id) && !summary.no.includes(m.id)) : [];

  const add = (labels: string[]) => {
    if (!labels.length) return;
    haptics.select();
    if (isDraft) onDraftChange?.([...(draft ?? []), ...labels]);
    else addSlots(eventId!, labels);
  };
  const addTyped = () => { add(parseSlotLabels(newSlot, existing)); setNewSlot(''); };

  return (
    <View style={{ marginBottom: spacing.md }}>
      {summary && (
        <View style={{ marginBottom: spacing.lg }}>
          <Text style={[type.label, { marginBottom: 6 }]} accessibilityRole="header">Are you going?</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {RSVP_OPTIONS.map((o) => {
              const on = summary.mine === o.id;
              const count = summary[o.id].length;
              return (
                <Pressable key={o.id} onPress={() => { haptics.select(); setRsvp(eventId!, nextRsvp(summary.mine, o.id)); }}
                  accessibilityRole="button" accessibilityState={{ selected: on }}
                  accessibilityLabel={o.label + (count ? ', ' + count : '') + (on ? ', your answer. Tap again to clear' : '')}
                  style={({ pressed }) => ({
                    flex: 1, minHeight: 56, borderRadius: radius.sm, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
                    borderWidth: 1.5, borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.accent : colors.surface,
                    opacity: pressed ? 0.8 : 1,
                  })}>
                  <Text style={{ fontSize: 18 }}>{o.emoji}</Text>
                  <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: on ? colors.onAccent : colors.text }}>
                    {o.label}{count ? ' · ' + count : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {(['going', 'maybe', 'no'] as const).filter((k) => summary[k].length).map((k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
              <AvatarStack users={summary[k].map((id) => users[id]).filter(Boolean)} size={24} />
              <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>
                <Text style={{ fontFamily: fonts.bodyBold, color: colors.text }}>{RSVP_OPTIONS.find((o) => o.id === k)!.label}: </Text>
                {names(summary[k], users)}
              </Text>
            </View>
          ))}
          {waiting.length > 0 && summary.going.length + summary.maybe.length + summary.no.length > 0 && (
            <Text style={[type.small, { marginTop: spacing.sm }]}>Haven’t answered: {names(waiting.map((m) => m.id), users)}</Text>
          )}
        </View>
      )}

      {(slots.length > 0 || canHost) && (
        <View>
          <Text style={[type.label, { marginBottom: 2 }]} accessibilityRole="header">Sign-up slots</Text>
          <Text style={[type.small, { marginBottom: spacing.sm }]}>
            {!slots.length ? 'Let people claim a dish, a ride or a time.' : isDraft ? 'People can claim these once you save.' : 'Tap a slot to claim it. Everyone sees who took what.'}
          </Text>
          {slots.map((slot) => {
            const claimedBy = slot.claimedById ? users[slot.claimedById] : undefined;
            const action = isDraft ? 'none' : slotAction(slot, meId, canHost);
            const mine = claimedBy && claimedBy.id === meId;
            const actionLabel = { claim: 'I’ll take it', release: 'Release', free: 'Free up', none: '' }[action];
            return (
              <View key={slot.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingVertical: 6,
                paddingHorizontal: spacing.md, marginBottom: 6, borderRadius: radius.sm, borderCurve: 'continuous',
                backgroundColor: mine ? colors.accent + '1F' : colors.surfaceAlt }}>
                {claimedBy ? <Avatar user={claimedBy} size={28} /> : slot.claimedByGuest ? (
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.sky, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 12 }}>👋</Text></View>
                ) : (
                  <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.textMuted }} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }} numberOfLines={2}>{slot.label}</Text>
                  <Text style={type.small}>{isDraft ? 'Open once saved' : claimedBy ? (mine ? 'You’re on it ✓' : claimedBy.name) : slot.claimedByGuest ? 'A guest' : 'Open'}</Text>
                </View>
                {action !== 'none' && (
                  <Pressable onPress={() => { haptics.select(); toggleSlot(slot.id); }} hitSlop={6} accessibilityRole="button"
                    accessibilityLabel={actionLabel + ': ' + slot.label}
                    style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, justifyContent: 'center',
                      backgroundColor: action === 'claim' ? colors.primary : 'transparent', borderWidth: action === 'claim' ? 0 : 1, borderColor: colors.border,
                      opacity: pressed ? 0.8 : 1 })}>
                    <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: action === 'claim' ? colors.onPrimary : colors.text }}>{actionLabel}</Text>
                  </Pressable>
                )}
                {canHost && (
                  <Pressable onPress={() => { haptics.select(); if (isDraft) onDraftChange?.((draft ?? []).filter((_, i) => 'draft' + i !== slot.id)); else removeSlot(slot.id); }}
                    hitSlop={8} accessibilityRole="button" accessibilityLabel={'Remove ' + slot.label}
                    style={{ width: 32, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </Pressable>
                )}
              </View>
            );
          })}
          {canHost && (
            <>
              {slots.length === 0 && (
                <ChipRow>
                  {SLOT_TEMPLATES.map((t) => <Chip key={t.id} label={t.emoji + ' ' + t.label} onPress={() => add(parseSlotLabels(t.slots.join('\n'), existing))} />)}
                </ChipRow>
              )}
              <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                <TextInput value={newSlot} onChangeText={setNewSlot} onSubmitEditing={addTyped} returnKeyType="done" blurOnSubmit={false}
                  placeholder="Add a slot, e.g. Dessert or Pick-up 3pm" placeholderTextColor={colors.textMuted} keyboardAppearance={scheme}
                  accessibilityLabel="New slot name"
                  style={{ flex: 1, minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
                    paddingHorizontal: spacing.md, fontFamily: fonts.body, fontSize: 15, color: colors.text }} />
                <Pressable onPress={addTyped} disabled={!newSlot.trim()} accessibilityRole="button" accessibilityLabel="Add slot"
                  style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: colors.accent, opacity: !newSlot.trim() ? 0.4 : pressed ? 0.8 : 1 })}>
                  <Ionicons name="add" size={24} color={colors.onAccent} />
                </Pressable>
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}
