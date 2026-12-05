import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, fonts, radius } from '@/theme';

/**
 * Gift swap · Sunset pastel: the same peach-to-lavender sky and coral / lavender / mint hills as
 * Home, with a softly lit gift as the "portrait". Read from the live theme so dark mode turns it
 * into a plum dusk.
 */
const S = () => colors.sunset;
const isDark = () => colors.bg === '#14121F';
export const swapHero = {
  get sky() { return [S().sky1, S().sky1, S().sky2]; },
  get glow() { return [S().sun, S().sun, S().sun]; },
  get hill() { return S().hill2; },
  get hill1() { return S().hill1; },
  get hill3() { return S().hill3; },
  get shadow() { return isDark() ? '#000000' : '#6E50AA'; },
  get box() { return isDark() ? ['#F3EFFF', '#CDB4FF'] : ['#FFFFFF', '#E6E0FF']; },
  get side() { return isDark() ? ['#9B8BE8', '#7C6BD6'] : ['#C9BDF6', '#A99BEA']; },
  lid: '#FFF6EE',
  ribbon: '#C63F22',
  get spark() { return isDark() ? '#FFD9CC' : '#FFFFFF'; },
  get text() { return S().ink; },
  get muted() { return S().muted; },
  get faint() { return S().muted; },
  get glass() { return S().glass; },
  get tile() { return S().glass; },
  get track() { return S().track; },
  get ink() { return colors.accent === '#CDB4FF' ? '#2B2350' : colors.accent; }, // icon on the big white button
};

/** The sky, glow, hill and sparkles behind everything. Fills its parent. */
export function SwapSky() {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 390 640" preserveAspectRatio="xMidYMid slice" pointerEvents="none">
      <Defs>
        <LinearGradient id="sw-bg" x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0" stopColor={swapHero.sky[0]} /><Stop offset="0.6" stopColor={swapHero.sky[1]} /><Stop offset="1" stopColor={swapHero.sky[2]} />
        </LinearGradient>
        <RadialGradient id="sw-glow" cx="0.52" cy="0.3" r="0.5">
          <Stop offset="0" stopColor={swapHero.glow[0]} stopOpacity="0.95" />
          <Stop offset="0.5" stopColor={swapHero.glow[1]} stopOpacity="0.35" />
          <Stop offset="1" stopColor={swapHero.glow[2]} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect width="390" height="640" fill="url(#sw-bg)" />
      <Rect width="390" height="640" fill="url(#sw-glow)" />
      <Path d="M0 330 C90 290 170 330 250 305 C320 283 360 270 390 274 L390 640 L0 640 Z" fill={swapHero.hill1} opacity={0.55} />
      <Path d="M0 420 C90 395 170 425 260 405 C320 392 360 388 390 390 L390 640 L0 640 Z" fill={swapHero.hill} opacity={0.5} />
      <Path d="M0 520 C90 505 170 530 260 512 C320 502 360 500 390 502 L390 640 L0 640 Z" fill={swapHero.hill3} opacity={0.45} />
      <Circle cx="70" cy="110" r="3" fill={swapHero.spark} opacity={0.8} />
      <Circle cx="320" cy="90" r="2.2" fill={swapHero.spark} opacity={0.7} />
      <Circle cx="338" cy="190" r="3.4" fill={swapHero.spark} opacity={0.6} />
      <Circle cx="50" cy="220" r="2" fill={swapHero.spark} opacity={0.7} />
    </Svg>
  );
}

/** The softly lit gift box. */
export function SwapGift({ size = 210 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.92} viewBox="90 190 230 212" accessible={false}>
      <Defs>
        <LinearGradient id="sw-box" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={swapHero.box[0]} /><Stop offset="1" stopColor={swapHero.box[1]} /></LinearGradient>
        <LinearGradient id="sw-side" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={swapHero.side[0]} /><Stop offset="1" stopColor={swapHero.side[1]} /></LinearGradient>
      </Defs>
      <Ellipse cx="205" cy="392" rx="110" ry="12" fill={swapHero.shadow} opacity={0.35} />
      <G transform="rotate(-6 205 300)">
        <Rect x="130" y="250" width="150" height="140" rx="16" fill="url(#sw-box)" />
        <Rect x="250" y="250" width="30" height="140" rx="12" fill="url(#sw-side)" opacity={0.55} />
        <Rect x="120" y="222" width="170" height="40" rx="14" fill={swapHero.lid} />
        <Rect x="194" y="222" width="22" height="168" fill={swapHero.ribbon} />
        <Path d="M205 222c-22-36-62-22-44-4s44 4 44 4zm0 0c22-36 62-22 44-4s-44 4-44 4z" fill="none" stroke={swapHero.ribbon} strokeWidth={9} strokeLinejoin="round" />
      </G>
    </Svg>
  );
}

/** Frosted round button on the hero (back, more, who's in, wishlists). */
export function GlassButton({ icon, label, onPress, size = 40 }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; size?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: swapHero.glass, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}>
      <Ionicons name={icon} size={size > 44 ? 21 : 19} color={swapHero.text} />
    </Pressable>
  );
}

/** "Today → Swap day" line with a dot for where we are now. */
export function CountdownBar({ swapDate, buyByLabel }: { swapDate: Date; buyByLabel: string }) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.max(0, Math.round((swapDate.getTime() - start.getTime()) / 864e5));
  // the bar fills over the last 30 days before the swap
  const pct = Math.min(1, Math.max(0.04, 1 - daysLeft / 30));
  return (
    <View style={{ marginTop: 20 }} accessible accessibilityLabel={`${daysLeft} days until the swap`}>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: swapHero.track }}>
        <View style={{ width: `${pct * 100}%`, height: 4, borderRadius: 2, backgroundColor: swapHero.text }} />
        <View style={{ position: 'absolute', left: `${pct * 100}%`, top: -5, width: 14, height: 14, marginLeft: -7, borderRadius: 7, backgroundColor: swapHero.text }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <Text textBreakStrategy="simple" style={[st.small, { color: swapHero.muted }]}>Today, {now.toLocaleDateString([], { month: 'short', day: 'numeric' })}</Text>
        <Text textBreakStrategy="simple" style={[st.small, { color: swapHero.muted }]}>{buyByLabel}</Text>
      </View>
    </View>
  );
}

export function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, borderCurve: 'continuous', backgroundColor: swapHero.tile }}>
      <Text textBreakStrategy="simple" style={[st.small, { color: swapHero.muted, marginTop: 0 }]}>{label}</Text>
      <Text textBreakStrategy="simple" numberOfLines={1} style={{ marginTop: 2, fontFamily: fonts.displayMedium, fontSize: 20, color: swapHero.text }}>{value}</Text>
    </View>
  );
}

export function TagPill({ children }: { children: ReactNode }) {
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.sunset.pill }}>
      <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.3, color: swapHero.text }}>{children}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  small: { fontFamily: fonts.body, fontSize: 12, color: 'rgba(255,255,255,0.78)' },
});
