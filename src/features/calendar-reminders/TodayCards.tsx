import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, scheme } from '@/theme';
import { buildAgenda, relativeDay } from './agenda';

/**
 * Today · Sunset pastel: "What's the family up to today?" with big illustrated cards for the next
 * birthday, the gift swap and a game night, plus open to-dos. Peach, lavender and mint like the
 * Home hills; a plum dusk version for dark mode.
 */
const INK = '#2B2350';
const INK_SUB = 'rgba(43,35,80,0.72)';
const LIGHT = {
  birthday: { from: '#FFE2D2', to: '#F6B29A', glow: '#FFFFFF', hill: '#E8907A', cake: '#FFFFFF', icing: '#E0705A', candle: '#FFF6EE', flame: '#C63F22', text: INK, sub: INK_SUB },
  swap: { from: '#EDE8FF', to: '#C9BDF6', hill: '#A99BEA', box: '#FFFFFF', lid: '#FFE2D2', ribbon: '#C63F22', text: INK, sub: INK_SUB },
  game: { from: '#E0F5EA', to: '#BFE6D2', moon: '#FFFFFF', moonCut: '#CBEBDB', hill: '#94CDB3', die: '#FFFFFF', pip: '#2E8F69', text: '#1D4636', sub: 'rgba(29,70,54,0.75)' },
  todo: { from: '#FFE2D2', to: '#E3DBFF', hill: '#C9BDF6', paper: '#FFFFFF', line: '#C9BDF6', check: '#C63F22', text: INK, sub: INK_SUB },
};
const W = '#FFFFFF';
const W_SUB = 'rgba(255,255,255,0.78)';
const DARK: typeof LIGHT = {
  birthday: { from: '#5B2F3E', to: '#3A1E2A', glow: '#F47A3C', hill: '#4A2433', cake: '#FFE2D2', icing: '#E0705A', candle: '#FFF6EE', flame: '#F47A3C', text: W, sub: W_SUB },
  swap: { from: '#3A2350', to: '#2A1E44', hill: '#4E3363', box: '#F3EFFF', lid: '#FFD9CC', ribbon: '#D9482A', text: W, sub: W_SUB },
  game: { from: '#2B4A40', to: '#1D3B33', moon: '#CFF2E1', moonCut: '#264438', hill: '#1A332B', die: '#E0F5EA', pip: '#2E8F69', text: W, sub: W_SUB },
  todo: { from: '#3A2350', to: '#1E1838', hill: '#4E3363', paper: '#F3EFFF', line: '#9B8BE8', check: '#F47A3C', text: W, sub: W_SUB },
};
const pal = () => (scheme === 'dark' ? DARK : LIGHT);
type Kind = keyof typeof LIGHT;
const CHIPS: { label: string; kinds: Kind[] }[] = [
  { label: 'All', kinds: ['birthday', 'swap', 'game'] },
  { label: 'Birthdays', kinds: ['birthday'] },
  { label: 'Exchanges', kinds: ['swap'] },
  { label: 'Games', kinds: ['game'] },
  { label: 'To-dos', kinds: ['todo'] },
];

function Art({ kind }: { kind: Kind }) {
  const id = `today-${kind}`;
  const c = pal()[kind] as Record<string, string>;
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 350 150" preserveAspectRatio="xMaxYMid slice">
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={c.from} /><Stop offset="1" stopColor={c.to} /></LinearGradient></Defs>
      <Rect width="350" height="150" fill={`url(#${id})`} />
      {kind === 'birthday' && (
        <>
          <Circle cx="270" cy="40" r="70" fill={c.glow} opacity={0.35} />
          <Path d="M180 150 C210 110 250 120 280 95 C305 75 330 80 350 70 L350 150 Z" fill={c.hill} opacity={0.6} />
          <Rect x="236" y="82" width="70" height="40" rx="10" fill={c.cake} />
          <Path d="M236 96 c8 6 14 6 23 0 s15-6 23 0 15 6 24 0" stroke={c.icing} strokeWidth={4} fill="none" />
          <Rect x="252" y="62" width="4" height="20" rx="2" fill={c.candle} /><Rect x="269" y="58" width="4" height="24" rx="2" fill={c.candle} /><Rect x="286" y="62" width="4" height="20" rx="2" fill={c.candle} />
          <Path d="M254 52c3 4 3 7 0 9-3-2-3-5 0-9zM271 48c3 4 3 7 0 9-3-2-3-5 0-9zM288 52c3 4 3 7 0 9-3-2-3-5 0-9z" fill={c.flame} />
        </>
      )}
      {kind === 'swap' && (
        <>
          <Path d="M150 150 C190 120 230 135 270 110 C300 92 330 100 350 92 L350 150 Z" fill={c.hill} opacity={0.5} />
          <Rect x="240" y="52" width="74" height="70" rx="12" fill={c.box} />
          <Rect x="240" y="52" width="74" height="18" rx="9" fill={c.lid} />
          <Rect x="272" y="52" width="10" height="70" fill={c.ribbon} />
          <Path d="M277 52c-10-16-28-10-20-2s20 2 20 2zm0 0c10-16 28-10 20-2s-20 2-20 2z" fill="none" stroke={c.ribbon} strokeWidth={4} strokeLinejoin="round" />
        </>
      )}
      {kind === 'game' && (
        <>
          <Circle cx="285" cy="45" r="18" fill={c.moon} opacity={0.9} />
          <Circle cx="292" cy="40" r="16" fill={c.moonCut} />
          <Path d="M140 150 C185 115 225 130 265 108 C300 90 330 96 350 88 L350 150 Z" fill={c.hill} opacity={0.7} />
          <Rect x="236" y="92" width="30" height="30" rx="7" fill={c.die} transform="rotate(-12 251 107)" />
          <Circle cx="245" cy="101" r="2.6" fill={c.pip} /><Circle cx="256" cy="112" r="2.6" fill={c.pip} />
          <Rect x="272" y="96" width="30" height="30" rx="7" fill={c.die} transform="rotate(10 287 111)" />
          <Circle cx="281" cy="104" r="2.6" fill={c.pip} /><Circle cx="287" cy="111" r="2.6" fill={c.pip} /><Circle cx="293" cy="118" r="2.6" fill={c.pip} />
        </>
      )}
      {kind === 'todo' && (
        <>
          <Path d="M160 150 C200 118 238 130 272 108 C302 90 330 98 350 90 L350 150 Z" fill={c.hill} opacity={0.7} />
          <Rect x="244" y="40" width="70" height="88" rx="10" fill={c.paper} transform="rotate(6 279 84)" />
          <Path d="M258 64h30M258 82h36M258 100h24" stroke={c.line} strokeWidth={5} strokeLinecap="round" transform="rotate(6 279 84)" />
          <Path d="M296 58l6 6 12-14" stroke={c.check} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </Svg>
  );
}

function TodayCard({ kind, title, sub, icon, label, onPress }: { kind: Kind; title: string; sub: string; icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const c = pal()[kind];
  return (
    <Pressable onPress={() => { haptics.tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={`${title.replace('\n', ' ')}. ${sub}. ${label}`}
      style={({ pressed }) => ({ height: 150, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', marginTop: 12, opacity: pressed ? 0.92 : 1 })}>
      <Art kind={kind} />
      <View style={{ paddingVertical: 18, paddingHorizontal: 20, maxWidth: '62%' }}>
        <Text textBreakStrategy="simple" style={{ fontFamily: fonts.displayMedium, fontSize: 20, lineHeight: 24, color: c.text }}>{title}</Text>
        <Text textBreakStrategy="simple" style={{ marginTop: 6, fontFamily: fonts.body, fontSize: 13, color: c.sub }}>{sub}</Text>
      </View>
      <View style={{ position: 'absolute', right: 16, bottom: 16, width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={16} color={INK} />
      </View>
    </Pressable>
  );
}

/** heading={false}: the Today screen shows its own title, so just the filter and the cards. */
export function TodayCards({ heading = true }: { heading?: boolean } = {}) {
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const groups = useAppStore((s) => s.groups);
  const reminders = useAppStore((s) => s.reminders);
  const [chip, setChip] = useState(CHIPS[0]);

  const birthday = useMemo(() => buildAgenda(events, members, new Date(), 365).find((e) => e.kind === 'birthday'), [events, members]);
  const swap = useMemo(() => {
    const swaps = groups.filter((g) => g.exchange);
    // the soonest dated one, else any
    return swaps.filter((g) => g.date).sort((a, b) => a.date!.localeCompare(b.date!))[0] ?? swaps[0];
  }, [groups]);
  const openTodos = reminders.filter((r) => !r.completed && (r.shared || r.createdBy === me?.id));

  const daysUntil = (iso: string) => {
    const d = new Date(iso); const now = new Date();
    return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
  };

  const cards = chip.kinds.map((kind) => {
    if (kind === 'birthday') {
      if (!birthday) return <TodayCard key={kind} kind={kind} title={'Add\nbirthdays'} sub="Never miss a big day" icon="add" label="Add birthdays" onPress={() => router.push('/family')} />;
      const n = daysUntil(birthday.start);
      const name = birthday.title.replace(/'s Birthday.*$/, '');
      return <TodayCard key={kind} kind={kind} title={`${name}’s\nbirthday`} icon="arrow-forward" label="Plan a gift" onPress={() => router.push('/(tabs)/gifting')}
        sub={`${new Date(birthday.start).toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${n === 0 ? 'today!' : n === 1 ? 'tomorrow' : `in ${n} days`}`} />;
    }
    if (kind === 'swap') {
      if (!swap) return <TodayCard key={kind} kind={kind} title={'Start a\ngift exchange'} sub="Draw names for any occasion" icon="add" label="Start a gift exchange" onPress={() => router.push('/(tabs)/gifting')} />;
      const n = swap.exchange!.participantIds.length;
      const status = !swap.exchange!.drawnAt ? 'ready to draw names' : swap.date ? `exchange ${relativeDay(swap.date).toLowerCase() === 'today' ? 'is today!' : `on ${new Date(swap.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}`}` : 'names drawn';
      return <TodayCard key={kind} kind={kind} title={swap.name.length > 18 ? swap.name : swap.name.replace(/ (\S+)$/, '\n$1')} sub={`${n} people · ${status}`}
        icon="arrow-forward" label="Open gift exchange" onPress={() => router.push(`/shuffle/${swap.id}`)} />;
    }
    if (kind === 'game') {
      return <TodayCard key={kind} kind={kind} title={'Family\ngame night'} sub="Trivia · 10 min · everyone" icon="play" label="Play family trivia" onPress={() => router.push('/games/trivia')} />;
    }
    return <TodayCard key={kind} kind={kind} title={openTodos.length ? `${openTodos.length} open\nto-do${openTodos.length === 1 ? '' : 's'}` : 'All\ncaught up'}
      sub={openTodos[0]?.title ?? 'Nothing on the list'} icon="arrow-forward" label="Open to-dos" onPress={() => router.push('/reminders')} />;
  });

  return (
    <View style={{ marginBottom: 20 }}>
      {heading && <Text accessibilityRole="header" style={{ fontFamily: fonts.displayMedium, fontSize: 30, lineHeight: 35, letterSpacing: -0.5, color: colors.text }}>
        What’s the{'\n'}<Text style={{ color: colors.primaryDark }}>family</Text> up to today?
      </Text>}
      {/* Segmented control: all five filters fit the width, no sideways scrolling. */}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginTop: heading ? 18 : 0, padding: 4, gap: 4, borderRadius: 22, borderCurve: 'continuous',
        backgroundColor: colors.surfaceAlt }}>
        {CHIPS.map((c) => {
          const on = c.label === chip.label;
          return (
            <Pressable key={c.label} onPress={() => { haptics.select(); setChip(c); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
              style={{ flex: 1, height: 36, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2,
                backgroundColor: on ? colors.accent : 'transparent' }}>
              <Text textBreakStrategy="simple" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                style={{ fontFamily: on ? fonts.bodyBold : fonts.semibold, fontSize: 13, color: on ? colors.onAccent : colors.textMuted }}>{c.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {cards}
    </View>
  );
}
