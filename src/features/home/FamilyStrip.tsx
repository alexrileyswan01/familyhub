import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar } from '@/components/ui';
import { colors, fonts } from '@/theme';
import type { User } from '@/types/models';
import { birthdayLabel, stripMembers } from './homeStrip';

/**
 * "Your family": everyone at a glance. On Home it's a small row (compact: no heading, smaller faces) under "This week".
 * At most 6 circles (5 faces and "+N" when there
 * are more); birthdays in the next 14 days come first, soonest first, with a ring and a cake badge. Every tap opens Family. No haptics.
 */
export function FamilyStrip({ members, soon, meId, onOpen, compact = false }: {
  members: User[]; soon: Record<string, number>; meId?: string; onOpen: () => void; compact?: boolean;
}) {
  if (members.length < 2) return null;
  const { shown, extra } = stripMembers(members, soon, meId);
  const firstName = (m: User) => (m.id === meId ? 'You' : m.name.split(' ')[0]);
  const size = compact ? 40 : 46;
  return (
    <View style={{ marginTop: compact ? 16 : 22 }} accessibilityLabel={compact ? 'Your family' : undefined}>
      {!compact && <Text textBreakStrategy="simple" accessibilityRole="header" style={{ fontFamily: fonts.displayMedium, fontSize: 20, color: colors.text, marginBottom: 10 }}>Your family</Text>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {shown.map((m) => {
          const d = soon[m.id];
          return (
            <Pressable key={m.id} onPress={onOpen} accessibilityRole="button" hitSlop={4}
              accessibilityLabel={firstName(m) + (d != null ? ', birthday ' + birthdayLabel(d).toLowerCase() : '') + '. Opens Family'}
              style={({ pressed }) => ({ alignItems: 'center', flex: 1, maxWidth: 64, opacity: pressed ? 0.75 : 1 })}>
              <View>
                <Avatar user={m} size={size} ring={d != null} />
                {d != null && (
                  <View style={{ position: 'absolute', right: -4, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.sun, borderWidth: 2, borderColor: colors.bg,
                    alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 11 }}>🎂</Text>
                  </View>
                )}
              </View>
              <Text textBreakStrategy="simple" numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: 5, fontFamily: fonts.bodyBold, fontSize: 12, color: colors.text }}>{firstName(m)}</Text>
              <Text textBreakStrategy="simple" numberOfLines={1} adjustsFontSizeToFit style={{ minHeight: 15, fontFamily: fonts.body, fontSize: 11, color: d != null ? colors.primaryDark : colors.textMuted }}>
                {d != null ? birthdayLabel(d) : ''}
              </Text>
            </Pressable>
          );
        })}
        {extra > 0 && (
          <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={extra + ' more. Opens Family'} hitSlop={4}
            style={({ pressed }) => ({ alignItems: 'center', flex: 1, maxWidth: 64, opacity: pressed ? 0.75 : 1 })}>
            <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>+{extra}</Text>
            </View>
            <Text textBreakStrategy="simple" style={{ marginTop: 5, fontFamily: fonts.bodyBold, fontSize: 12, color: colors.text }}>More</Text>
          </Pressable>
        )}
        {/* keep the circles evenly spaced in small families */}
        {Array.from({ length: Math.max(0, 6 - shown.length - (extra > 0 ? 1 : 0)) }, (_, i) => <View key={'pad' + i} style={{ flex: 1, maxWidth: 64 }} />)}
      </View>
    </View>
  );
}
