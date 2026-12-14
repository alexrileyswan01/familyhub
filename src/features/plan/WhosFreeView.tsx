import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Avatar, Button, Glass, Segmented } from '@/components/ui';
import { isLimitedEditor } from '@/services/editRights';
import { useAppStore, useFamilyMembers } from '@/store/appStore';
import { merrily } from '@/components/MerrilyLogo';
import { colors, fonts, radius, scheme, spacing, type } from '@/theme';
import { AVAIL_LABEL, AVAIL_MARK, availabilityGrid, everyoneFree, visibleMemberIds, weekDays, type Avail } from './availability';

const tint = (a: Avail) => ({ free: colors.sage, maybe: merrily.honey, busy: colors.primary }[a]);

/**
 * Plan → Who's free?: a calm 7-day grid with one row per person (✓ free, ~ maybe, ✕ busy, so colour is never
 * the only signal), and an "Everyone's free" callout that starts a new event on that day.
 * Built on the phone from events everyone in the family can already see; titles are never shown.
 */
export function WhosFreeView({ onPlanDay }: { onPlanDay: (day: Date) => void }) {
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const rsvps = useAppStore((s) => s.rsvps) ?? []; // no RSVPs before 0020: assigned members only
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const limited = useAppStore((s) => isLimitedEditor(s.currentUserId ? s.users[s.currentUserId] : undefined, s.isGuest, s.mode));
  const [week, setWeek] = useState<'this' | 'next'>('this');

  const days = useMemo(() => weekDays(new Date(), week === 'next' ? 1 : 0), [week]);
  const rows = useMemo(() => {
    const ids = visibleMemberIds(members.map((m) => m.id), meId, limited);
    return members.filter((m) => ids.includes(m.id));
  }, [members, meId, limited]);
  const grid = useMemo(() => availabilityGrid(events, rsvps, rows.map((m) => m.id), days), [events, rsvps, rows, days]);
  const free = everyoneFree(grid);
  const dayName = (d: Date) => d.toLocaleDateString([], { weekday: 'short' });

  return (
    <View style={{ marginTop: spacing.md }}>
      <Segmented value={week} onChange={setWeek} options={[{ id: 'this', label: 'Next 7 days' }, { id: 'next', label: 'The 7 after' }]} />
      <Animated.View key={week} entering={FadeIn.duration(200)}>
        <Glass rounded={24} style={{ padding: spacing.md, marginTop: spacing.md }}>
          {/* day header */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 6 }}>
            <View style={{ width: 76 }} />
            {days.map((d, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.textMuted }}>{dayName(d).slice(0, 3)}</Text>
                <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: free.includes(i) ? colors.sage : colors.text }}>{d.getDate()}</Text>
              </View>
            ))}
          </View>
          {rows.map((m) => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderTopWidth: 1, borderTopColor: colors.border }}
              accessible accessibilityLabel={m.name + ': ' + days.map((d, i) => dayName(d) + ' ' + AVAIL_LABEL[grid[m.id][i]]).join(', ')}>
              <View style={{ width: 76, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Avatar user={m} size={26} />
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 13, color: colors.text }}>{m.name.split(' ')[0]}</Text>
              </View>
              {grid[m.id].map((a, i) => (
                <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                  <View style={{ width: 30, height: 30, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
                    backgroundColor: tint(a) + (scheme === 'dark' ? '40' : '2E'), borderWidth: 1, borderColor: tint(a) + '66' }}>
                    <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: scheme === 'dark' ? colors.text : tint(a) }}>{AVAIL_MARK[a]}</Text>
                  </View>
                </View>
              ))}
            </View>
          ))}
          <Text style={[type.small, { marginTop: spacing.sm }]}>✓ free · ~ maybe · ✕ busy. All-day events count for the whole day. Only free or busy shows, never what the plan is.</Text>
          {limited && <Text style={[type.small, { marginTop: 4 }]}>You see your own row. Grown-ups and admins see the whole family.</Text>}
        </Glass>

        {free.length > 0 && (
          <Glass tint="mint" rounded={24} style={{ padding: spacing.md, marginTop: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm }}>
              <Ionicons name="sunny-outline" size={18} color={colors.text} />
              <Text style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>
                Everyone’s free {free.map((i) => dayName(days[i]) + ' ' + days[i].getDate()).slice(0, 3).join(', ')}{free.length > 3 ? ' +' + (free.length - 3) + ' more' : ''}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {free.slice(0, 3).map((i) => (
                <Pressable key={i} onPress={() => onPlanDay(days[i])} accessibilityRole="button" accessibilityLabel={'Plan something on ' + days[i].toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
                  style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}>
                  <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onPrimary }}>Plan something {dayName(days[i])}</Text>
                </Pressable>
              ))}
            </View>
          </Glass>
        )}
        {free.length === 0 && rows.length > 1 && (
          <Text style={[type.small, { marginTop: spacing.md, textAlign: 'center' }]}>No day in these 7 days where everyone’s free.</Text>
        )}
      </Animated.View>
    </View>
  );
}
