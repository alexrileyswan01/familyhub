import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Glass } from '@/components/ui';
import { colors, fonts } from '@/theme';
import { nextSevenDays } from './homeStrip';

type Item = { id: string; start: string; kind: string; assignedMemberIds: string[] };

/**
 * The next 7 days, starting today (the same window as the "This week" rows and the count under the greeting).
 * Up to three dots a day, coloured by kind; each day reads out how many things it has. Tapping a day opens Plan on it.
 */
export function WeekRibbon({ items, onDay }: { items: Item[]; onDay: (d: Date) => void }) {
  const dot: Record<string, string> = { todo: colors.plum, birthday: colors.primary, event: colors.sage, holiday: colors.primaryDark, 'gift-deadline': colors.primary };
  return (
    <Glass rounded={22} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 10, marginBottom: 10 }}>
      {nextSevenDays(items).map(({ date, items: mine }, i) => {
        const wd = date.toLocaleDateString([], { weekday: 'short' });
        const today = i === 0;
        return (
          <Pressable key={date.toISOString()} onPress={() => onDay(date)} accessibilityRole="button"
            accessibilityLabel={(today ? 'Today, ' : '') + wd + ' ' + date.getDate() + ', ' + (mine.length ? mine.length + (mine.length === 1 ? ' thing' : ' things') : 'nothing planned')}
            style={({ pressed }) => ({ alignItems: 'center', width: 42, paddingVertical: 6, borderRadius: 16, backgroundColor: today ? colors.accent : 'transparent', opacity: pressed ? 0.75 : 1 })}>
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 11, color: today ? colors.onAccent : colors.textMuted }}>{today ? 'Today' : wd.slice(0, 3)}</Text>
            <Text style={{ fontFamily: fonts.displayMedium, fontSize: 17, color: today ? colors.onAccent : colors.text, marginTop: 1 }}>{date.getDate()}</Text>
            <View style={{ flexDirection: 'row', gap: 3, height: 6, marginTop: 4 }}>
              {mine.slice(0, 3).map((it) => <View key={it.id} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: today ? colors.onAccent : dot[it.kind] ?? colors.plum }} />)}
            </View>
          </Pressable>
        );
      })}
    </Glass>
  );
}
