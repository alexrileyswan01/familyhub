import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * Golden hour hero art for Home: a navy evening sky with a soft glow and flowing bands,
 * taken from the "Home · Golden hour" design board. The bands drift very slowly so the
 * screen feels alive without anything bouncing. Turned off when the phone asks for reduced motion.
 */
export const hero = {
  sky: ['#5B7BC6', '#4161A8', '#284171'],
  glow: ['#BCC5EB', '#7F96DA', '#6988D3'],
  band1: ['#8299DB', '#4B6AB6'],
  band2: ['#6481CB', '#345392'],
  band3: ['#4162A2', '#233963'],
  band4: '#213760',
  line: '#BCC5EB',
  ring: '#4766AE', // border around the little family faces
  text: '#FFFFFF',
  muted: 'rgba(255,255,255,0.80)',
  glass: 'rgba(255,255,255,0.16)',
  ink: '#16191F', // text on the white "See the plan" button
  play: '#4161A8',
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

/** The moving backdrop. Fills its parent; content goes on top. */
export function HeroArt() {
  const glow = useBreathe(6000);
  const near = useDrift(26, 14, 11000); // the bands on the right
  const far = useDrift(-30, 10, 15000); // the low hills, drifting the other way
  const box = { viewBox: '0 0 390 640', preserveAspectRatio: 'xMidYMid slice' as const, width: '100%', height: '100%' };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg {...box} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={hero.sky[0]} /><Stop offset="0.55" stopColor={hero.sky[1]} /><Stop offset="1" stopColor={hero.sky[2]} />
          </LinearGradient>
        </Defs>
        <Rect width="390" height="640" fill="url(#sky)" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Svg {...box}>
          <Defs>
            <RadialGradient id="glow" cx="0.78" cy="0.2" r="0.5">
              <Stop offset="0" stopColor={hero.glow[0]} stopOpacity="0.95" />
              <Stop offset="0.45" stopColor={hero.glow[1]} stopOpacity="0.45" />
              <Stop offset="1" stopColor={hero.glow[2]} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="390" height="640" fill="url(#glow)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, near]}>
        <Svg {...box}>
          <Defs>
            <LinearGradient id="b1" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={hero.band1[0]} /><Stop offset="1" stopColor={hero.band1[1]} /></LinearGradient>
            <LinearGradient id="b2" x1="1" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={hero.band2[0]} /><Stop offset="1" stopColor={hero.band2[1]} /></LinearGradient>
          </Defs>
          <Path d="M420 110 C300 170 330 260 250 300 C180 335 210 420 300 450 C340 463 380 470 420 468 Z" fill="url(#b1)" opacity={0.85} />
          <Path d="M420 220 C330 260 345 330 290 360 C240 388 262 455 330 480 C355 490 385 494 420 494 Z" fill="url(#b2)" opacity={0.9} />
          <Path d="M250 300 C200 330 215 400 285 432" stroke={hero.line} strokeOpacity={0.35} strokeWidth={1.5} fill="none" />
          <Path d="M300 250 C260 280 270 340 320 365" stroke={hero.line} strokeOpacity={0.25} strokeWidth={1.2} fill="none" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, far]}>
        <Svg {...box}>
          <Defs>
            <LinearGradient id="b3" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={hero.band3[0]} /><Stop offset="1" stopColor={hero.band3[1]} /></LinearGradient>
          </Defs>
          <Path d="M-40 520 C80 470 160 520 230 500 C300 480 340 430 430 440 L430 700 L-40 700 Z" fill="url(#b3)" opacity={0.75} />
          <Path d="M-40 590 C90 555 170 605 250 580 C320 558 360 535 430 540 L430 700 L-40 700 Z" fill={hero.band4} opacity={0.55} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Small frosted round button for the hero's top row (bell, settings). */
export function HeroIconButton({ icon, label, onPress, children }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; children?: ReactNode;
}) {
  return (
    <View>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: hero.glass, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Ionicons name={icon} size={21} color={hero.text} />
      </Pressable>
      {children}
    </View>
  );
}

/** The little house-with-a-heart mark from the design board. */
export function HouseMark({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 34 34" accessibilityLabel="FamilyHub">
      <Path d="M17 4 4 14v15a1 1 0 0 0 1 1h24a1 1 0 0 0 1-1V14z" fill="#FFFFFF" fillOpacity={0.92} />
      <Path d="M17 26s-6-3.6-6-7.6a3.2 3.2 0 0 1 6-1.6 3.2 3.2 0 0 1 6 1.6c0 4-6 7.6-6 7.6z" fill={hero.play} />
    </Svg>
  );
}
