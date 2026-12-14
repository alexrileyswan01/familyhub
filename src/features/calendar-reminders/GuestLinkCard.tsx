import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Button, Chip } from '@/components/ui';
import { toast } from '@/components/Toast';
import * as cloud from '@/services/cloud';
import { colors, fonts, radius, spacing, type } from '@/theme';
import type { ID } from '@/types/models';
import { RSVP_OPTIONS } from './booking';
import { Alert } from '@/utils/alert';

/**
 * Host only, signed-in families only: share one event with people who don't have Merrily (migration 0022).
 * Off by default. The link is shown once when it's made (only its hash is stored); "Reset link" makes a new one
 * and keeps guest answers. Guests are listed with a "Guest" tag and can be removed. Hidden entirely until the
 * database has guest links, so the app can ship before the migration is applied.
 */
export function GuestLinkCard({ eventId, title }: { eventId: ID; title: string }) {
  const [status, setStatus] = useState<cloud.GuestLinkStatus | null>(null);
  const [freshLink, setFreshLink] = useState<string | null>(null);
  const [showNames, setShowNames] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await cloud.guestLinkStatus(eventId);
    setStatus(r.ok ? r.data : null);
    // Reset keeps the host's current choice instead of quietly falling back to "counts only".
    if (r.ok && r.data?.on) setShowNames(Boolean(r.data.showGuestList));
  }, [eventId]);
  useEffect(() => { load(); }, [load]);

  if (!status) return null; // not available yet (or offline): nothing to show

  const make = async () => {
    setBusy(true);
    const r = await cloud.createGuestLink(eventId, showNames);
    setBusy(false);
    if (!r.ok) return toast('Couldn’t make the link: ' + r.error, 'warn');
    setFreshLink(cloud.guestLinkUrl(r.data));
    load();
  };
  const turnOn = () => Alert.alert('Share a guest link?',
    'Anyone with the link can see the title, time and sign-up slots, and add their answer. Notes, your family and other events stay private. Please don’t put a child’s full name in the title.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Make link', onPress: make }]);
  const reset = () => Alert.alert('Reset the link?', 'The old link stops working. Guest answers stay, and guests who already answered keep their answer when they open the new link on the same phone.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Reset', onPress: make }]);
  const off = () => Alert.alert('Turn off the guest link?', 'Guests won’t be able to open it any more.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Turn off', onPress: async () => { const r = await cloud.disableGuestLink(eventId, false); if (!r.ok) toast(r.error, 'warn'); setFreshLink(null); load(); } },
    { text: 'Turn off and delete answers', style: 'destructive', onPress: async () => { const r = await cloud.disableGuestLink(eventId, true); if (!r.ok) toast(r.error, 'warn'); setFreshLink(null); load(); } },
  ]);
  const remove = (g: { id: ID; name: string }) => Alert.alert('Remove ' + g.name + '?', 'Their answer goes, and any slot they took opens up again. They still have the link, so to keep them out, reset the link too.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { const r = await cloud.removeEventGuest(g.id); if (!r.ok) toast(r.error, 'warn'); load(); } },
  ]);

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={[type.label, { marginBottom: 2 }]} accessibilityRole="header">Guest link</Text>
      <Text style={[type.small, { marginBottom: spacing.sm }]}>
        {status.on
          ? 'On · works until a day after the event (it moves if the event moves). ' + (status.showGuestList ? 'Guests see each other’s first names.' : 'Guests only see counts.')
          : 'Let people without Merrily answer and take a slot, from a link. Off until you turn it on.'}
      </Text>

      {freshLink && (
        <View style={{ padding: spacing.md, borderRadius: radius.sm, borderCurve: 'continuous', backgroundColor: colors.surfaceAlt, marginBottom: spacing.sm }}>
          <Text selectable style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.text }} numberOfLines={2}>{freshLink}</Text>
          <Text style={[type.small, { marginTop: 4 }]}>Copy or share it now: for safety, Merrily can’t show this link again. Reset makes a new one.</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
            <Button small label="Copy" variant="secondary" onPress={async () => { await Clipboard.setStringAsync(freshLink); toast('Link copied', 'success'); }} />
            <Button small label="Share" onPress={() => Share.share({ message: title + ' · tap to answer: ' + freshLink })} />
          </View>
        </View>
      )}

      {!status.on && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
          <Chip label={(showNames ? '✓ ' : '') + 'Guests see first names'} selected={showNames} onPress={() => setShowNames(!showNames)} />
          <Button small label="Turn on guest link" loading={busy} onPress={turnOn} />
        </View>
      )}
      {status.on && (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button small label="Reset link" variant="secondary" loading={busy} onPress={reset} />
          <Button small label="Turn off" variant="ghost" onPress={off} />
        </View>
      )}

      {status.guests.map((g) => (
        <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 6 }}>
          <Text style={{ fontSize: 16 }}>{RSVP_OPTIONS.find((o) => o.id === g.status)?.emoji}</Text>
          <Text style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }} numberOfLines={1}>{g.name}</Text>
          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.sky }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: '#2B2350' }}>Guest</Text>
          </View>
          <Pressable onPress={() => remove(g)} hitSlop={8} accessibilityRole="button" accessibilityLabel={'Remove guest ' + g.name} style={{ minHeight: 40, justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.primaryDark }}>Remove</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
