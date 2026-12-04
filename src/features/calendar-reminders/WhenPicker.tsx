import React from 'react';
import { Text, View } from 'react-native';
import { Chip, ChipRow, IconButton } from '@/components/ui';
import { colors, radius, spacing, type } from '@/theme';

/**
 * Big-target date/time picker that works the same on iOS and Android without a native module.
 * (Swap in @react-native-community/datetimepicker later if you want the platform wheels.)
 */
const TIMES = [
  { label: 'Morning 9am', h: 9, m: 0 }, { label: 'Noon', h: 12, m: 0 },
  { label: 'Afternoon 3pm', h: 15, m: 0 }, { label: 'Evening 6pm', h: 18, m: 0 }, { label: 'Night 8pm', h: 20, m: 0 },
];

export function WhenPicker({ value, onChange, allDay, onAllDayChange }: {
  value: Date; onChange: (d: Date) => void; allDay?: boolean; onAllDayChange?: (v: boolean) => void;
}) {
  const shift = (days: number) => { const d = new Date(value); d.setDate(d.getDate() + days); onChange(d); };
  const setDay = (offset: number) => {
    const d = new Date(); d.setDate(d.getDate() + offset);
    d.setHours(value.getHours(), value.getMinutes(), 0, 0); onChange(d);
  };
  const setTime = (h: number, m: number) => { const d = new Date(value); d.setHours(h, m, 0, 0); onChange(d); };
  // On Saturday or Sunday, "this weekend" means today; otherwise the coming Saturday.
  const weekday = new Date().getDay();
  const weekendOffset = weekday === 6 || weekday === 0 ? 0 : 6 - weekday;
  // How many days from today the chosen date is, so the matching day button lights up.
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOf(value) - startOf(new Date())) / 864e5);

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={[type.label, { marginBottom: 6 }]}>When</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.sm }}>
        <IconButton icon="chevron-back" label="Previous day" onPress={() => shift(-1)} />
        <Text style={[type.h2, { flex: 1, textAlign: 'center', fontSize: 17 }]} accessibilityLiveRegion="polite">
          {value.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
          {!allDay && `\n${value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
        </Text>
        <IconButton icon="chevron-forward" label="Next day" onPress={() => shift(1)} />
      </View>
      <ChipRow>
        <Chip label="Today" selected={dayDiff === 0} onPress={() => setDay(0)} />
        <Chip label="Tomorrow" selected={dayDiff === 1} onPress={() => setDay(1)} />
        <Chip label="This weekend" selected={dayDiff === weekendOffset && weekendOffset > 1} onPress={() => setDay(weekendOffset)} />
        <Chip label="Next week" selected={dayDiff === 7} onPress={() => setDay(7)} />
      </ChipRow>
      {onAllDayChange && <ChipRow><Chip label="All day" selected={allDay} onPress={() => onAllDayChange(!allDay)} /></ChipRow>}
      {!allDay && (
        <ChipRow>
          {TIMES.map((t) => (
            <Chip key={t.label} label={t.label} selected={value.getHours() === t.h && value.getMinutes() === t.m} onPress={() => setTime(t.h, t.m)} />
          ))}
          <Chip label="−30m" onPress={() => setTime(value.getHours(), value.getMinutes() - 30)} />
          <Chip label="+30m" onPress={() => setTime(value.getHours(), value.getMinutes() + 30)} />
        </ChipRow>
      )}
    </View>
  );
}
