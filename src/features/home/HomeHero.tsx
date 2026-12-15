import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useEffect, useId, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing, cancelAnimation, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { OrbitMark } from '@/components/MerrilyLogo';
import { colors } from '@/theme';
import type { DayBand } from './dayBand';

/**
 * Sunset pastel hero art (the "New Home" board): a peach-to-lavender sky, a soft sun, and three
 * rolling hills in coral, lavender and mint. The hills drift very slowly so the scene feels alive
 * without anything bouncing; off when the phone asks for reduced motion. In dark mode it turns
 * into a plum dusk. On Home the palette also follows the time of day (morning, sunset, dusk). Every value is read from the live theme, so Light/Dark switches apply.
 */
export const hero = {
  get sky() { return [colors.sunset.sky1, colors.sunset.sky2]; },
  get text() { return colors.sunset.ink; },
  get muted() { return colors.sunset.muted; },
  get glass() { return colors.sunset.glass; },
  get pill() { return colors.sunset.pill; },
  get ring() { return colors.bg; }, // border around the little family faces
  get ink() { return colors.sunset.ctaInk; }, // text on the main hero button
  get cta() { return colors.sunset.cta; },
  get play() { return colors.sunset.ctaInk; },
  get shadow() { return colors.sunset.shadow; },
};

// One slow, endless back-and-forth drift. Holds still while inactive (Home not on screen, app in background).
function useDrift(dx: number, dy: number, ms: number, active: boolean) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) { cancelAnimation(t); t.value = 0; return; }
    if (!active) { cancelAnimation(t); return; } // hold where it is
    // Ease back to the start from wherever it was paused, then the endless slow back-and-forth.
    t.value = withSequence(
      withTiming(0, { duration: ms * t.value, easing: Easing.inOut(Easing.sin) }),
      withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(t);
  }, [reduce, ms, t, active]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: (t.value - 0.5) * dx }, { translateY: (t.value - 0.5) * dy }] }));
}

function useBreathe(ms: number, active: boolean) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) { cancelAnimation(t); t.value = 1; return; }
    if (!active) { cancelAnimation(t); return; }
    t.value = withSequence(
      withTiming(0, { duration: ms * t.value, easing: Easing.inOut(Easing.sin) }),
      withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(t);
  }, [reduce, ms, t, active]);
  return useAnimatedStyle(() => ({ opacity: 0.75 + t.value * 0.25 }));
}

type Scene = { sky1: string; sky2: string; sun: string; sunDisc: string; hill1: string; hill2: string; hill3: string; cloud?: string };
type Motion = { glow: object; near: object; far: object; drift: object };

/** One full painting of the scene. Two of these stack only while a new time of day fades in. */
function SceneLayer({ p, m, sunScale, hillsDrop, clouds, id }: { p: Scene; m: Motion; sunScale: number; hillsDrop: number; clouds: boolean; id: string }) {
  const box = { viewBox: '0 0 350 286', preserveAspectRatio: 'none' as const, width: '100%', height: '100%' };
  const hills = { position: 'absolute' as const, left: -24, right: -24, top: `${hillsDrop * 100}%` as const, bottom: `${-hillsDrop * 100}%` as const };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg {...box} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={'sky' + id} x1="0" y1="0" x2="0.3" y2="1">
            <Stop offset="0" stopColor={p.sky1} /><Stop offset="1" stopColor={p.sky2} />
          </LinearGradient>
        </Defs>
        <Rect width="350" height="286" fill={`url(#sky${id})`} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, m.glow]}>
        <Svg {...box}>
          <Defs>
            <RadialGradient id={'glow' + id} cx="0.78" cy="0.3" r="0.4">
              <Stop offset="0" stopColor={p.sun} stopOpacity="0.95" />
              <Stop offset="1" stopColor={p.sun} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="350" height="286" fill={`url(#glow${id})`} />
        </Svg>
      </Animated.View>
      <Svg viewBox="0 0 350 286" preserveAspectRatio="xMaxYMin slice" style={StyleSheet.absoluteFill}>
        <Circle cx="272" cy="86" r={26 * sunScale} fill={p.sunDisc} />
      </Svg>
      {clouds && p.cloud && (
        // Two soft clouds in one layer, drifting across over ~50s. Low opacity, tinted by the time of day.
        <Animated.View style={[{ position: 'absolute', left: -40, right: -40, top: 0, bottom: 0 }, m.drift]}>
          <Svg {...box}>
            <Path d="M40 70 C40 58 56 52 66 58 C72 46 94 46 100 58 C112 54 124 62 120 72 Z" fill={p.cloud} />
            <Path d="M190 40 C190 32 200 28 207 32 C212 24 227 24 231 32 C239 30 247 35 244 42 Z" fill={p.cloud} />
          </Svg>
        </Animated.View>
      )}
      <Animated.View style={[hills, m.near]}>
        <Svg {...box}>
          <Path d="M0 180 C70 150 130 175 190 160 C250 145 300 120 350 128 L350 286 L0 286 Z" fill={p.hill1} />
        </Svg>
      </Animated.View>
      <Animated.View style={[hills, m.far]}>
        <Svg {...box}>
          <Path d="M0 214 C80 190 150 220 230 200 C290 186 320 178 350 182 L350 286 L0 286 Z" fill={p.hill2} />
          <Path d="M0 246 C90 230 170 256 260 238 C300 230 330 228 350 230 L350 286 L0 286 Z" fill={p.hill3} />
        </Svg>
      </Animated.View>
    </View>
  );
}

export const BAND_FADE_MS = 2500;

/**
 * The moving backdrop. Fills its parent; content goes on top.
 * sunScale shrinks the sun disc (the short sign-in hero uses a smaller sun so it stays clear of the title).
 * hillsDrop moves the hills down by that fraction of the height, so on a short hero they don't swallow the sun
 * and the title still sits on the sky.
 * band (Home only): paint that time of day, with two slow clouds. When it changes, the new scene is drawn as a
 * second layer and its opacity fades 0 -> 1 over 2.5s on the UI thread, then it becomes the base (instant with
 * reduced motion). Without band (welcome, sign-in) it's the classic sunset, exactly as before.
 * active=false pauses every loop (Home sets it while it's off screen or the app is in the background).
 */
export function HeroArt({ sunScale = 1, hillsDrop = 0, band, active = true }: { sunScale?: number; hillsDrop?: number; band?: DayBand; active?: boolean } = {}) {
  const reduce = useReducedMotion();
  const m: Motion = {
    glow: useBreathe(6000, active),
    near: useDrift(18, 6, 12000, active), // the far hill
    far: useDrift(-22, 4, 16000, active), // the near hills, drifting the other way
    drift: useDrift(40, 0, 50000, active && !!band), // clouds only show on Home
  };
  const [base, setBase] = useState<DayBand | undefined>(band);
  const [incoming, setIncoming] = useState<DayBand | undefined>(undefined);
  const fade = useSharedValue(0);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ''); // gradient ids are document-wide on web: keep each hero's own
  useEffect(() => () => cancelAnimation(fade), [fade]);
  useEffect(() => {
    // A fade in progress is never interrupted (no pop): when it finishes this runs again and starts the next one.
    if (incoming || band === base) return;
    if (reduce || !base || !band) { setBase(band); return; }
    fade.value = 0;
    setIncoming(band);
    fade.value = withTiming(1, { duration: BAND_FADE_MS, easing: Easing.inOut(Easing.sin) }, (done) => {
      if (done) { runOnJS(setBase)(band); runOnJS(setIncoming)(undefined); }
    });
  }, [band, base, incoming, reduce, fade]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const paint = (b?: DayBand): Scene => (b ? colors.sunsetBands[b] : colors.sunset);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <SceneLayer id={uid + "a"} p={paint(base)} m={m} sunScale={sunScale} hillsDrop={hillsDrop} clouds={!!band} />
      {incoming && (
        <Animated.View style={[StyleSheet.absoluteFill, fadeStyle]}>
          <SceneLayer id={uid + "b"} p={paint(incoming)} m={m} sunScale={sunScale} hillsDrop={hillsDrop} clouds />
        </Animated.View>
      )}
    </View>
  );
}

/** Small round glass button for the header row (bell, settings). onHero: sitting on the sunset art. */
export function HeroIconButton({ icon, label, onPress, children, onHero }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; children?: ReactNode; onHero?: boolean;
}) {
  return (
    <View>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
        style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: onHero ? hero.glass : colors.surface, borderWidth: 1, borderColor: onHero ? 'transparent' : colors.glassEdge,
          alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Ionicons name={icon} size={20} color={onHero ? hero.text : colors.text} />
      </Pressable>
      {children}
    </View>
  );
}

/** The app mark in headers: the Merrily orbit (kept under its old name so every screen picks it up). */
export function HouseMark({ size = 34 }: { size?: number }) {
  // The Merrily orbit, a touch larger than the old house so it reads the same weight in the header.
  return <OrbitMark size={Math.round(size * 1.3)} monogram={colors.text} />;
}
