import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { Easing as RNEasing, Pressable, View, type View as RNView } from 'react-native';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import Animated, {
  Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';
import type { ViewStyle } from 'react-native';
import { colors } from '@/theme';

/**
 * Calm tab bar motion (the soft fade between tab screens is set in app/(tabs)/_layout.tsx).
 * Design rule: smooth and slow, never springy. Everything here is withTiming with an ease curve,
 * so nothing overshoots or bounces back (scripts/test-logic.ts checks there is no withSpring here).
 * - A soft lavender pill glides behind the selected tab's icon over ~400ms (ease-in-out).
 * - The selected tab's icon just switches to its filled version; no pop.
 * - The coral + opens the quick-add drawer with a gentle eased pulse when tapped, and keeps its 220ms spin.
 * The pill and the + animate on the UI thread through reanimated shared values; React state is not involved.
 * With the phone's reduce-motion setting on, the pill jumps straight to the new tab and the + doesn't pulse.
 */

export const PILL_W = 46;
export const PILL_H = 30;
export const PILL_MS = 400;
const PILL_GLIDE = { duration: PILL_MS, easing: Easing.inOut(Easing.cubic), reduceMotion: ReduceMotion.System };
// The + pulse: up to 1.06 and back, both legs eased timing, so it rises and settles without overshooting.
const PULSE_UP = { duration: 160, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System };
const PULSE_DOWN = { duration: 240, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System };
const PRESS_OUT = { duration: 200, easing: Easing.out(Easing.cubic) };

type PillCtx = {
  barRef: React.RefObject<RNView | null>;
  pillStyle: AnimatedStyle<ViewStyle>;
  register: (name: string, node: RNView | null) => void;
  remeasure: () => void;
  moveTo: (name: string | undefined) => void;
};
const Ctx = createContext<PillCtx | null>(null);

/** Owns the gliding pill's position. Wrap the tabs layout in this. */
export function TabPillProvider({ children }: { children: React.ReactNode }) {
  const barRef = useRef<RNView | null>(null);
  const markers = useRef<Record<string, RNView | null>>({});
  const spots = useRef<Record<string, { x: number; y: number }>>({});
  const active = useRef<string | undefined>(undefined);
  const placed = useRef(false);
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const shown = useSharedValue(0);

  const place = useCallback((animate: boolean) => {
    const name = active.current;
    const spot = name ? spots.current[name] : undefined;
    if (!spot) { // e.g. the Helper screen, which isn't one of the tabs: fade the pill away
      shown.value = withTiming(0, { duration: reduced ? 0 : 150 });
      return;
    }
    if (!placed.current || !animate || reduced) {
      x.value = spot.x;
      y.value = spot.y;
    } else {
      x.value = withTiming(spot.x, PILL_GLIDE);
      y.value = withTiming(spot.y, PILL_GLIDE);
    }
    placed.current = true;
    shown.value = withTiming(1, { duration: reduced ? 0 : 150 });
  }, [reduced, shown, x, y]);

  // Measure every tab marker against the bar, so the pill's coordinates match the bar's own.
  const remeasure = useCallback(() => {
    const bar = barRef.current;
    if (!bar) return;
    for (const [name, node] of Object.entries(markers.current)) {
      if (!node) continue;
      node.measureLayout(bar, (mx, my, w, h) => {
        spots.current[name] = { x: mx + (w - PILL_W) / 2, y: my + (h - PILL_H) / 2 };
        if (name === active.current) place(false);
      }, () => undefined);
    }
  }, [place]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));

  const ctx = useMemo<PillCtx>(() => ({
    barRef,
    pillStyle,
    register: (name, node) => { markers.current[name] = node; },
    remeasure,
    moveTo: (name) => {
      const changed = name !== active.current;
      active.current = name;
      if (changed && placed.current) place(true);
      else remeasure();
    },
  }), [pillStyle, place, remeasure]);

  return <Ctx.Provider value={ctx}>{children}</Ctx.Provider>;
}

/**
 * The bar's background layer: give it the bar ref (the pill measures against it) and draw the pill.
 * Render it as the first child of the bar background so it sits behind the icons.
 */
export function useTabBarRef() {
  return useContext(Ctx)?.barRef;
}

export function GlidingPill() {
  const ctx = useContext(Ctx);
  const remeasure = ctx?.remeasure;
  useEffect(() => { remeasure?.(); }, [remeasure]);
  if (!ctx) return null;
  return (
    <Animated.View pointerEvents="none" onLayout={() => ctx.remeasure()}
      style={[{ position: 'absolute', left: 0, top: 0, width: PILL_W, height: PILL_H, borderRadius: 12, borderCurve: 'continuous', backgroundColor: colors.tabPill }, ctx.pillStyle]} />
  );
}

/** Tells the pill which tab is selected now. The custom tab bar renders it on every focus change. */
export function PillTarget({ name }: { name: string | undefined }) {
  const ctx = useContext(Ctx);
  const moveTo = ctx?.moveTo;
  useEffect(() => { moveTo?.(name); }, [moveTo, name]);
  return null;
}

const TAB_NAMES = new Set(['index', 'plan', 'gifting', 'games']);

/**
 * The default tab button with an invisible marker the size of the old per-tab pill behind the icon.
 * The marker's position inside the bar tells the gliding pill where each tab is.
 */
export function MeasuredTabButton({ name, ...props }: BottomTabBarButtonProps & { name: string }) {
  const ctx = useContext(Ctx);
  const register = ctx?.register;
  const remeasure = ctx?.remeasure;
  const setRef = useCallback((node: RNView | null) => { register?.(name, node); }, [register, name]);
  if (!TAB_NAMES.has(name)) return <PlatformPressable {...props} />;
  return (
    <PlatformPressable {...props} onLayout={() => remeasure?.()}>
      <View pointerEvents="none" style={{ position: 'absolute', top: 5, left: 0, right: 0, alignItems: 'center' }}>
        <View ref={setRef} onLayout={() => remeasure?.()} style={{ width: PILL_W, height: PILL_H }} />
      </View>
      {props.children}
    </PlatformPressable>
  );
}

/** Tab icon: outline when idle, filled when selected. No pop: the gliding pill already shows the change. */
export function TabIcon({ icon, iconActive, color, focused }: {
  icon: keyof typeof Ionicons.glyphMap; iconActive: keyof typeof Ionicons.glyphMap; color: string; focused: boolean;
}) {
  return (
    <View style={{ width: PILL_W, height: PILL_H, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={focused ? iconActive : icon} size={22} color={color} />
    </View>
  );
}

/** The round coral + in the middle of the bar: opens the thumb-first "Add something" drawer. */
export function PlusButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  const press = useSharedValue(1);
  const spin = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    spin.value = withTiming(open ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never });
  }, [open, spin]);
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value * 45}deg` }, { scale: pulse.value * press.value }],
  }));
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable
        onPress={() => {
          if (!reduced) pulse.value = withSequence(withTiming(1.06, PULSE_UP), withTiming(1, PULSE_DOWN));
          onPress();
        }}
        onPressIn={() => { cancelAnimation(press); press.value = withTiming(0.94, { duration: 80 }); }}
        onPressOut={() => { press.value = withTiming(1, PRESS_OUT); }}
        accessibilityRole="button" accessibilityLabel="Add something" accessibilityState={{ expanded: open }}>
        <Animated.View style={[{
          width: 54, height: 54, marginTop: 7, borderRadius: 27, backgroundColor: colors.primary,
          alignItems: 'center', justifyContent: 'center',
          shadowColor: colors.primary, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5,
        }, style]}>
          <Ionicons name="add" size={32} color={colors.onPrimary} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

/**
 * Soft page fade between tabs. It always runs, even when the phone's reduce-motion / "Remove animations"
 * setting is on (a quiet cross-fade is gentle enough, and skipping it made tabs look like they snap).
 * Normal: a slow ~450ms ease-in-out fade (the new screen comes in a bit faster than the old one leaves, see TAB_FADE_HOLD) plus a small 12dp rise (about as slow as the 400ms pill glide). Reduce motion: a plainer, shorter fade with no movement.
 * It runs on bottom-tabs' own native-driver Animated value, so it isn't tied to the JS thread or the OS animator scale.
 */
export const TAB_FADE_MS = 450;
export const TAB_FADE_REDUCED_MS = 200;
/**
 * Overlap: a screen is fully opaque while it is within this share of "current" (|progress| <= 0.45) and only fades
 * outside it. So the new screen reaches full opacity in the first ~55% of the 450ms, while the old one holds until
 * ~45% and then fades out. They overlap in the middle, which removes the faint dip a plain 50/50 crossfade shows.
 */
export const TAB_FADE_HOLD = 0.45;
export function tabFadeOptions(reduced: boolean): Pick<BottomTabNavigationOptions, 'animation' | 'transitionSpec' | 'sceneStyleInterpolator'> {
  return {
    animation: 'fade',
    transitionSpec: {
      animation: 'timing',
      config: { duration: reduced ? TAB_FADE_REDUCED_MS : TAB_FADE_MS, easing: RNEasing.inOut(RNEasing.cubic) },
    },
    sceneStyleInterpolator: ({ current }) => ({
      sceneStyle: {
        opacity: current.progress.interpolate({ inputRange: [-1, -TAB_FADE_HOLD, TAB_FADE_HOLD, 1], outputRange: [0, 1, 1, 0] }),
        ...(reduced ? null : {
          transform: [{ translateY: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [12, 0, 12] }) }],
        }),
      },
    }),
  };
}
