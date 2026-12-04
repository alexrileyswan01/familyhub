import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Share, Text, View } from 'react-native';
import { Button, Sheet } from '@/components/ui';
import { toast } from '@/components/Toast';
import { MatchLink, matchLinksFor } from '@/services/cloud';
import { haptics } from '@/services/haptics';
import { colors, fonts, radius, spacing, type } from '@/theme';

/**
 * Organizer screen: send each person their own private match link (by text, WhatsApp, email…).
 * Meant for family without the app, like kids and grandparents; anyone can use one, though.
 * The organizer only ever sees names and links here, never who drew whom.
 */
export function MatchLinksSheet({ groupId, groupName, onClose }: { groupId: string; groupName: string; onClose: () => void }) {
  const [links, setLinks] = useState<MatchLink[] | null>(null);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    const r = await matchLinksFor(groupId);
    if (r.ok) { setLinks(r.data); setError(undefined); } else setError(r.error);
  }, [groupId]);
  useEffect(() => { load(); }, [load]);

  const send = async (l: MatchLink) => {
    haptics.tap();
    const first = l.name.split(' ')[0];
    try {
      await Share.share({
        message: `Hi ${first}! 🎁 Here’s your secret match for ${groupName}: ${l.url}\n\nIt’s just for you, so don’t show anyone!`,
      });
    } catch {
      toast('Couldn’t open sharing. Try again.', 'warn');
    }
  };

  const withoutApp = links?.filter((l) => !l.hasApp) ?? [];
  const withApp = links?.filter((l) => l.hasApp) ?? [];

  return (
    <Sheet visible onClose={onClose} title="Send match links">
      <Text style={[type.small, { marginBottom: spacing.md }]}>
        Each link shows only that person’s match and their wishlist. Great for kids and grandparents without the app.
        You won’t see anyone’s match here. 🤫
      </Text>
      {error ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.danger }}>{error}</Text>
          <Button label="Try again" variant="secondary" onPress={load} />
        </View>
      ) : !links ? (
        <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.xl }} />
      ) : (
        <>
          {withoutApp.length > 0 && <Text style={[type.label, { marginBottom: 6 }]}>Not on the app yet</Text>}
          {withoutApp.map((l) => <LinkRow key={l.memberId} link={l} onSend={() => send(l)} />)}
          {withApp.length > 0 && <Text style={[type.label, { marginTop: spacing.md, marginBottom: 6 }]}>Already on the app (they can also check there)</Text>}
          {withApp.map((l) => <LinkRow key={l.memberId} link={l} onSend={() => send(l)} />)}
          <Button label="Refresh" variant="ghost" icon="refresh" onPress={load} style={{ marginTop: spacing.sm }} />
        </>
      )}
    </Sheet>
  );
}

function LinkRow({ link, onSend }: { link: MatchLink; onSend: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <View style={{ flex: 1 }}>
        <Text textBreakStrategy="simple" style={type.label}>{link.name}</Text>
        <Text textBreakStrategy="simple" style={[type.small, link.opened && { color: colors.sage }]}>{link.opened ? 'Opened ✓' : 'Not opened yet'}</Text>
      </View>
      <Pressable onPress={onSend} accessibilityRole="button" accessibilityLabel={`Send ${link.name} their link`} hitSlop={8}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderCurve: 'continuous', backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}>
        <Ionicons name="share-outline" size={16} color={colors.onPrimary} />
        <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: colors.onPrimary }}>Send</Text>
      </Pressable>
    </View>
  );
}
