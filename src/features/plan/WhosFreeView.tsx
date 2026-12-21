import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Avatar, Button, Glass, Segmented } from '@/components/ui';
import { isLimitedEditor } from '@/services/editRights';
import { toast, undoToast } from '@/components/Toast';
import { markBusyEnabled, useAppStore, useFamilyMembers } from '@/store/appStore';
import type { BusyMark } from '@/types/models';
import { merrily } from '@/components/MerrilyLogo';
import { colors, fonts, radius, scheme, spacing, type } from '@/theme';
import { AVAIL_LABEL, AVAIL_MARK, availabilityGrid, dayKey, everyoneFree, markOn, rangeText, visibleMemberIds, weekDays, type Avail } from './availability';
import { MarkBusySheet, type MarkBusyRequest } from './MarkBusySheet';

const NO_MARKS: BusyMark[] = [];
// Width of the name column. Wide enough for a first name like “Grandma” next to a 22 px avatar.
const NAME_COL = 84;
const tint = (a: Avail) => ({ free: colors.sage, maybe: merrily.honey, busy: colors.primary }[a]);

/**
 * Plan → Who's free?: a calm 7-day grid with one row per person (✓ free, ~ maybe, ✕ busy, so colour is never
 * the only signal), and an "Everyone's free" callout that starts a new event on that day.
 * Built on the phone from events everyone in the family can already see; titles are never shown.
 * "Mark myself busy" (issue #59): tap a day in your own row, or the button under the grid. A violet dot marks your
 * own marks and only you see it. On in the sample family; shared families wait for migration 0023.
 */
export function WhosFreeView({ onPlanDay }: { onPlanDay: (day: Date) => void }) {
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const rsvps = useAppStore((s) => s.rsvps) ?? []; // no RSVPs before 0020: assigned members only
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const limited = useAppStore((s) => isLimitedEditor(s.currentUserId ? s.users[s.currentUserId] : undefined, s.isGuest, s.mode));
  const [week, setWeek] = useState<'this' | 'next'>('this');
  const marks = useAppStore((s) => s.busy) ?? NO_MARKS; // older saved data has no busy list
  const canMark = useAppStore((s) => markBusyEnabled(s) && Boolean(s.currentUserId));
  const saveBusyMark = useAppStore((s) => s.saveBusyMark);
  const removeBusyMark = useAppStore((s) => s.removeBusyMark);
  const restoreBusyMark = useAppStore((s) => s.restoreBusyMark);
  const [request, setRequestState] = useState<MarkBusyRequest | null>(null);
  // the last request stays on screen while the sheet slides closed; a new key on each open refills it
  const [shown, setShown] = useState<{ req: MarkBusyRequest; key: number } | null>(null);
  const setRequest = (r: MarkBusyRequest | null) => {
    setRequestState(r);
    if (r) setShown((p) => ({ req: r, key: (p?.key ?? 0) + 1 }));
  };

  const days = useMemo(() => weekDays(new Date(), week === 'next' ? 1 : 0), [week]);
  const rows = useMemo(() => {
    const ids = visibleMemberIds(members.map((m) => m.id), meId, limited);
    return members.filter((m) => ids.includes(m.id));
  }, [members, meId, limited]);
  const grid = useMemo(() => availabilityGrid(events, rsvps, rows.map((m) => m.id), days, marks), [events, rsvps, rows, days, marks]);
  const free = everyoneFree(grid);
  const dayName = (d: Date) => d.toLocaleDateString([], { weekday: 'short' });
  const longName = (d: Date) => d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  const openDay = (d: Date) => { const key = dayKey(d); setRequest({ day: key, mark: markOn(marks, meId, key) }); };
  const save = (input: Pick<BusyMark, 'fromDay' | 'toDay' | 'status'> & { id?: string }) => {
    const before = input.id ? marks.find((x) => x.id === input.id) : undefined;
    const saved = saveBusyMark(input);
    if (!saved) return toast('Couldn’t save those days. You can have up to 100 upcoming busy marks.', 'warn');
    setRequest(null);
    const what = (saved.status === 'busy' ? 'Busy ' : 'Maybe busy ') + rangeText(saved);
    if (before) undoToast('Changed: ' + what, () => restoreBusyMark(before));
    else toast('Marked: ' + what, 'success');
  };
  const remove = (mark: BusyMark) => {
    const removed = removeBusyMark(mark.id);
    setRequest(null);
    if (removed) undoToast('Busy mark removed', () => restoreBusyMark(removed));
  };
  const cell = (a: Avail, dot: boolean) => (
    <View style={{ width: 28, height: 28, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
      backgroundColor: tint(a) + (scheme === 'dark' ? '40' : '2E'), borderWidth: 1, borderColor: tint(a) + '66' }}>
      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: scheme === 'dark' ? colors.text : tint(a) }}>{AVAIL_MARK[a]}</Text>
      {dot && <View style={{ position: 'absolute', top: -3, right: -3, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.plum, borderWidth: 1.5, borderColor: colors.bg }} />}
    </View>
  );

  return (
    <View style={{ marginTop: spacing.md }}>
      <Segmented value={week} onChange={setWeek} options={[{ id: 'this', label: 'Next 7 days' }, { id: 'next', label: 'The 7 after' }]} />
      <Animated.View key={week} entering={FadeIn.duration(200)}>
        <Glass variant="solid" rounded={radius.md} style={{ padding: spacing.md, marginTop: spacing.md }}>
          {/* day header */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 6 }}>
            <View style={{ width: NAME_COL }} />
            {days.map((d, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={{ fontFamily: fonts.body, fontSize: 11, color: colors.textMuted }}>{dayName(d).slice(0, 3)}</Text>
                <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: free.includes(i) ? colors.sage : colors.text }}>{d.getDate()}</Text>
              </View>
            ))}
          </View>
          {rows.map((m) => {
            const mine = canMark && m.id === meId;
            return (
              <View key={m.id} style={[{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderTopWidth: 1, borderTopColor: colors.border },
                mine && { paddingVertical: 0, borderWidth: 1.5, borderColor: colors.plum + '88', borderRadius: radius.sm, marginHorizontal: -6, paddingHorizontal: 5, marginVertical: 2 }]}
                accessible={!mine} accessibilityLabel={mine ? undefined : m.name + ': ' + days.map((d, i) => dayName(d) + ' ' + AVAIL_LABEL[grid[m.id][i]]).join(', ')}>
                <View style={{ width: mine ? NAME_COL - 5 : NAME_COL, flexDirection: 'row', alignItems: 'center', gap: 4 }} accessible={mine} accessibilityLabel={mine ? m.name + ', your row' : undefined}>
                  <Avatar user={m} size={22} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.text }}>{m.name.split(' ')[0]}</Text>
                    {mine && <Text style={{ fontFamily: fonts.body, fontSize: 10, color: colors.textMuted, marginTop: -2 }}>you</Text>}
                  </View>
                </View>
                {grid[m.id].map((a, i) => {
                  if (!mine) return <View key={i} style={{ flex: 1, alignItems: 'center' }}>{cell(a, false)}</View>;
                  const marked = Boolean(markOn(marks, meId, dayKey(days[i])));
                  return (
                    // the whole column, 48 high, is the tap target; the cell itself looks the same as everyone else's
                    <Pressable key={i} onPress={() => openDay(days[i])} accessibilityRole="button"
                      accessibilityLabel={longName(days[i]) + ', you are ' + AVAIL_LABEL[a].toLowerCase() + (marked ? ', marked by you. Tap to change or remove.' : '. Tap to mark busy.')}
                      style={({ pressed }) => ({ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                      {cell(a, marked)}
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
          <Text style={[type.small, { marginTop: spacing.sm }]}>✓ free · ~ maybe · ✕ busy. All-day events count for the whole day. Only free or busy shows, never what the plan is.</Text>
          {limited && <Text style={[type.small, { marginTop: 4 }]}>You see your own row. Grown-ups and admins see the whole family.</Text>}
          {canMark && (
            <View style={{ marginTop: spacing.md }}>
              <Text style={[type.small, { marginBottom: spacing.sm }]}>
                <Text style={{ color: colors.plum, fontFamily: fonts.bodyBold }}>●</Text> marked by you (only you see the dot). Tap a day in your row to mark it busy.
              </Text>
              <Button label="Mark myself busy" icon="moon-outline" variant="secondary" small onPress={() => setRequest({ day: dayKey(days[0]) })} />
            </View>
          )}
        </Glass>

        {free.length > 0 && (
          <Glass variant="solid" tint="mint" rounded={radius.md} style={{ padding: spacing.md, marginTop: spacing.md }}>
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
      {canMark && shown && <MarkBusySheet key={shown.key} visible={request !== null} request={shown.req} onClose={() => setRequest(null)} onSave={save} onRemove={remove} />}
    </View>
  );
}
