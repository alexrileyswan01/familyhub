import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { OrbitMark } from '@/components/MerrilyLogo';
import { colors } from '@/theme';

/**
 * Sunset pastel hero art (the "New Home" board): a peach-to-lavender sky, a soft sun, and three
 * rolling hills in coral, lavender and mint. The hills drift very slowly so the scene feels alive
 * without anything bouncing; off when the phone asks for reduced motion. In dark mode it turns
 * into a plum dusk. Every value is read from the live theme, so Light/Dark switches apply.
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

// One slow, endless back-and-forth drift.
function useDrift(dx: number, dy: number, ms: number) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) { t.value = 0; return; }
    t.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [reduce, ms, t]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: (t.value - 0.5) * dx }, { translateY: (t.value - 0.5) * dy }] }));
}

function useBreathe(ms: number) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduce) { t.value = 1; return; }
    t.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [reduce, ms, t]);
  return useAnimatedStyle(() => ({ opacity: 0.75 + t.value * 0.25 }));
}

/**
 * The moving backdrop. Fills its parent; content goes on top.
 * sunScale shrinks the sun disc (the short sign-in hero uses a smaller sun so it stays clear of the title).
 * hillsDrop moves the hills down by that fraction of the height, so on a short hero they don't swallow the sun
 * and the title still sits on the sky.
 */
export function HeroArt({ sunScale = 1, hillsDrop = 0 }: { sunScale?: number; hillsDrop?: number } = {}) {
  const glow = useBreathe(6000);
  const near = useDrift(18, 6, 12000); // the far hill
  const far = useDrift(-22, 4, 16000); // the near hills, drifting the other way
  const sun = colors.sunset;
  const box = { viewBox: '0 0 350 286', preserveAspectRatio: 'none' as const, width: '100%', height: '100%' };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg {...box} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0.3" y2="1">
            <Stop offset="0" stopColor={sun.sky1} /><Stop offset="1" stopColor={sun.sky2} />
          </LinearGradient>
        </Defs>
        <Rect width="350" height="286" fill="url(#sky)" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Svg {...box}>
          <Defs>
            <RadialGradient id="glow" cx="0.78" cy="0.3" r="0.4">
              <Stop offset="0" stopColor={sun.sun} stopOpacity="0.95" />
              <Stop offset="1" stopColor={sun.sun} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="350" height="286" fill="url(#glow)" />
        </Svg>
      </Animated.View>
      <Svg viewBox="0 0 350 286" preserveAspectRatio="xMaxYMin slice" style={StyleSheet.absoluteFill}>
        <Circle cx="272" cy="86" r={26 * sunScale} fill={sun.sunDisc} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', left: -24, right: -24, top: `${hillsDrop * 100}%`, bottom: `${-hillsDrop * 100}%` }, near]}>
        <Svg {...box}>
          <Path d="M0 180 C70 150 130 175 190 160 C250 145 300 120 350 128 L350 286 L0 286 Z" fill={sun.hill1} />
        </Svg>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: -24, right: -24, top: `${hillsDrop * 100}%`, bottom: `${-hillsDrop * 100}%` }, far]}>
        <Svg {...box}>
          <Path d="M0 214 C80 190 150 220 230 200 C290 186 320 178 350 182 L350 286 L0 286 Z" fill={sun.hill2} />
          <Path d="M0 246 C90 230 170 256 260 238 C300 230 330 228 350 230 L350 286 L0 286 Z" fill={sun.hill3} />
        </Svg>
      </Animated.View>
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
