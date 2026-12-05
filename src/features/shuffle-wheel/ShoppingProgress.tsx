import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Card } from '@/components/ui';
import { toast } from '@/components/Toast';
import { exchangeProgress, ShoppingStatus } from '@/services/cloud';
import { haptics } from '@/services/haptics';
import { colors, fonts, radius, spacing, tabular, type } from '@/theme';

/**
 * Organizer card: "3 of 5 bought", who's still shopping, and a Nudge button that texts a friendly
 * reminder (with their match link if they don't have the app). Never shows who has whom.
 */
export function ShoppingProgress({ groupId, groupName, date, refreshKey, liveKey }: { groupId: string; groupName: string; date?: string; refreshKey?: string; liveKey?: unknown }) {
  const [rows, setRows] = useState<ShoppingStatus[] | null>(null);

  const load = useCallback(() => {
    exchangeProgress(groupId).then((r) => { if (r.ok) setRows(r.data); });
  }, [groupId]);
  useFocusEffect(load); // refresh whenever the screen comes back into view
  // Refresh when someone ticks "bought" on any phone or link (liveKey), and shortly after the organizer ticks their own.
  useEffect(() => { const t = setTimeout(load, 900); return () => clearTimeout(t); }, [refreshKey, liveKey, load]);

  if (!rows || rows.length === 0) return null;
  const done = rows.filter((r) => r.bought).length;
  const shopping = rows.filter((r) => !r.bought);
  const when = date ? new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : undefined;

  const nudge = async (p: ShoppingStatus) => {
    haptics.tap();
    const first = p.name.split(' ')[0];
    const link = !p.hasApp && p.url ? `\n\nYour match and their wishlist: ${p.url}` : '';
    try {
      await Share.share({
        message: `Hi ${first}! 🎁 Friendly reminder for ${groupName}${when ? ` on ${when}` : ''}: got your gift yet? ` +
          `When you do, tap “I got the gift” so we know.${link}`,
      });
    } catch {
      toast('Couldn’t open sharing. Try again.', 'warn');
    }
  };

  return (
    <Card style={{ marginTop: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text style={type.label}>Shopping progress</Text>
        <Text style={[type.label, tabular, { color: colors.primaryDark }]}>{done} of {rows.length} bought</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, marginTop: spacing.sm, overflow: 'hidden' }}
        accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: rows.length, now: done }}>
        <View style={{ width: `${(done / rows.length) * 100}%`, height: '100%', backgroundColor: colors.primary, borderRadius: 4 }} />
      </View>

      {shopping.length === 0 ? (
        <Text style={[type.small, { marginTop: spacing.md }]}>Everyone has their gift. 🎉</Text>
      ) : (
        <>
          <Text style={[type.small, { marginTop: spacing.md, marginBottom: 2 }]}>Still shopping</Text>
          {shopping.map((p) => (
            <View key={p.memberId} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: spacing.md }}>
              <Text textBreakStrategy="simple" style={[type.body, { flex: 1 }]}>{p.name}</Text>
              <Pressable onPress={() => nudge(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Nudge ${p.name}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: spacing.md,
                  borderRadius: radius.pill, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.primary, opacity: pressed ? 0.7 : 1 })}>
                <Ionicons name="notifications-outline" size={15} color={colors.primaryDark} />
                <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: colors.primaryDark }}>Nudge</Text>
              </Pressable>
            </View>
          ))}
        </>
      )}
    </Card>
  );
}
