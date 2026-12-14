import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Card, Chip, ChipRow, IconButton } from '@/components/ui';
import { OccasionPicker } from './OccasionPicker';
import { toast } from '@/components/Toast';
import { mySecretSanta, SantaStatus } from '@/services/cloud';
import { haptics } from '@/services/haptics';
import { colors, fonts, radius, spacing, type } from '@/theme';

/** Swap dates are calendar days, stored as noon UTC so they never slip a day between time zones. */
export const dayToIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T12:00:00.000Z`;
export const isoToDay = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const swapDayLabel = (iso: string) => isoToDay(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

/** The coming Saturday (today if it's Saturday), plus some weeks. Works for any occasion. */
const comingSaturday = (weeksAhead = 0) => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7) + 7 * weeksAhead);
  return d;
};

/**
 * Organizer card: the swap day (shows on everyone's calendar and drives the "buy your gift" alerts)
 * the optional occasion (Holiday, New Year’s, Secret Santa, Birthday…), and the optional day-before reveal of who's buying for you.
 */
export function SwapSettings({ date, onDate, earlyReveal, onEarlyReveal, occasionLabel, onOccasionLabel }: {
  date?: string; onDate: (iso: string | undefined) => void; earlyReveal: boolean; onEarlyReveal: (v: boolean) => void;
  occasionLabel?: string; onOccasionLabel?: (label: string | undefined) => void;
}) {
  // Chips save right away; typing "Other" saves when typing ends.
  const [draftOccasion, setDraftOccasion] = useState<string | undefined>(occasionLabel);
  const day = date ? isoToDay(date) : undefined;
  const dayBefore = day ? new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : undefined;
  const shift = (n: number) => { const d = new Date(day ?? new Date()); d.setDate(d.getDate() + n); onDate(dayToIso(d)); };
  const quick = [
    { label: 'This Saturday', d: comingSaturday() },
    { label: 'Next Saturday', d: comingSaturday(1) },
    { label: 'In 2 weeks', d: (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 14); return d; })() },
  ];

  return (
    <Card style={{ marginTop: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={type.label}>Exchange day</Text>
        {date && (
          <Pressable onPress={() => { haptics.select(); onDate(undefined); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear exchange day">
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryDark }}>Clear</Text>
          </Pressable>
        )}
      </View>
      <Text style={[type.small, { marginBottom: spacing.sm }]}>Goes on everyone’s calendar. Givers get a reminder a week and 2 days before.</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.sm, marginBottom: spacing.sm }}>
        <IconButton icon="chevron-back" label="Day before" onPress={() => shift(-1)} />
        <Text textBreakStrategy="simple" style={[type.h2, { flex: 1, textAlign: 'center', fontSize: 17 }]} accessibilityLiveRegion="polite">
          {date ? swapDayLabel(date) : 'No day picked yet'}
        </Text>
        <IconButton icon="chevron-forward" label="Day after" onPress={() => shift(1)} />
      </View>
      <ChipRow>
        {quick.map((q) => (
          <Chip key={q.label} label={q.label} selected={Boolean(day) && day!.getTime() === q.d.getTime()} onPress={() => { haptics.select(); onDate(dayToIso(q.d)); }} />
        ))}
      </ChipRow>

      {onOccasionLabel && (
        <View style={{ marginTop: spacing.xs }}>
          <OccasionPicker value={draftOccasion} onChange={setDraftOccasion}
            onCommit={(label) => { if ((label ?? '') !== (occasionLabel ?? '')) onOccasionLabel(label); }} />
        </View>
      )}

      <Pressable onPress={() => { haptics.select(); onEarlyReveal(!earlyReveal); }} accessibilityRole="switch" accessibilityState={{ checked: earlyReveal }} hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text textBreakStrategy="simple" style={type.label}>Peek at who’s buying for you the day before</Text>
          <Text textBreakStrategy="simple" style={type.small}>
            {dayBefore ? `From ${dayBefore}, anyone can choose to see who’s buying for them.` : 'Pick an exchange day first.'}
          </Text>
        </View>
        <Switch value={earlyReveal} onValueChange={onEarlyReveal} disabled={!date}
          trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#fff" />
      </Pressable>
    </Card>
  );
}

/**
 * "Who's buying for me?": shown to people in the swap when the organizer switched it on. Nothing is
 * revealed until the person taps, and only from the day before the swap.
 */
export function SecretGiverCard({ groupId, liveKey }: { groupId: string; liveKey?: unknown }) {
  const [status, setStatus] = useState<SantaStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { mySecretSanta(groupId, false).then((r) => { if (r.ok) setStatus((s) => (s?.name ? s : r.data)); }); }, [groupId]);
  useFocusEffect(load);
  useEffect(() => { load(); }, [liveKey, load]);

  if (!status?.enabled) return null;

  const reveal = async () => {
    setBusy(true);
    const r = await mySecretSanta(groupId, true);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'warn');
    if (!r.data.name) return toast(r.data.available ? 'Nobody has drawn you in this gift exchange.' : 'Not yet! Check back the day before the exchange.', 'info');
    haptics.success();
    setStatus(r.data);
  };

  return (
    <Card style={{ marginTop: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '22' }}>
          <Text style={{ fontSize: 22 }}>🎁</Text>
        </View>
        <Text textBreakStrategy="simple" style={[type.label, { flex: 1 }]}>Who’s buying for me?</Text>
      </View>
      {status.name ? (
        <View style={{ alignItems: 'center', paddingVertical: spacing.md }}>
          <Text style={{ fontSize: 44 }}>{status.emoji ?? '🎁'}</Text>
          <Text style={[type.title, { marginTop: 4 }]}>{status.name}</Text>
          <Text style={type.small}>is buying for you!</Text>
        </View>
      ) : status.available ? (
        <>
          <Text style={[type.small, { marginTop: spacing.sm, marginBottom: spacing.md }]}>You can see who’s buying for you now, or keep it a surprise.</Text>
          <Button label={busy ? 'Revealing…' : 'Show me'} icon="eye-outline" onPress={reveal} disabled={busy} />
        </>
      ) : (
        <Text style={[type.small, { marginTop: spacing.sm }]}>
          Opens {status.opensOn ? swapDayLabel(`${status.opensOn}T12:00:00.000Z`) : 'the day before the exchange'}. You’ll get to choose whether to look.
        </Text>
      )}
    </Card>
  );
}
