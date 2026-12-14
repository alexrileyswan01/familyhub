import React, { useEffect, useId, useRef } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing, cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { swapHero } from './SwapHero';

/**
 * The gift swap's present, brought to life: it bobs gently, the lid rocks a little, and a few
 * sparkles twinkle around it. When names are drawn (or someone peeks at their match) the lid pops
 * off and confetti bursts out.
 *
 * Drawn as the same SVG box as the old static gift, split into two layers (box, lid + bow) so the
 * lid can move on its own. Every moving piece is a plain View transform driven by Reanimated, so
 * it all runs on the UI thread. Colours come from the live swap palette, so dark mode matches.
 *
 * With the phone's reduce-motion setting on, the idle loop is a very small, slow bob (no rocking
 * lid, no twinkles), and opening swaps to a lid-lifted pose with still sparkles instead of a burst.
 */
export function AnimatedGift({ size = 170, celebrateKey = 0, open = false, idle = true, shadow = true, popScale = 1, liftRoom = 0 }: {
  size?: number;
  /** Bump to play the lid-pop + confetti once (e.g. right after names are drawn). */
  celebrateKey?: number;
  /** Keep the lid lifted while true (e.g. while pressing and holding to peek). */
  open?: boolean;
  /** Run the gentle idle loop. Turn off for tiny thumbnails that sit in a list. */
  idle?: boolean;
  shadow?: boolean;
  /** How far the lid flies when it pops, as a fraction of the full flight (1). Lower keeps it inside tight spaces. */
  popScale?: number;
  /** Extra transparent space above the gift, in px, so the popped lid isn't clipped by a parent or hidden under a toast. */
  liftRoom?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduce = useReducedMotion();
  const t = useSharedValue(0); // idle loop 0..1
  const lift = useSharedValue(0); // 0 = lid closed, 1 = lid popped off
  const burst = useSharedValue(0); // 0..1 confetti flight
  const glow = useSharedValue(0); // sparkle twinkle 0..1
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!idle) { t.value = 0; return; }
    t.value = withRepeat(withTiming(1, { duration: reduce ? 2600 : 1500, easing: Easing.inOut(Easing.sin) }), -1, true);
    if (!reduce) glow.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => { cancelAnimation(t); cancelAnimation(glow); };
  }, [idle, reduce, t, glow]);

  // Hold to peek: lid rises and stays up; let go and it drops back.
  useEffect(() => {
    if (open) {
      lift.value = reduce ? 1 : withSpring(1, { damping: 9, stiffness: 180, mass: 0.7 });
      burst.value = 0;
      burst.value = reduce ? 0.5 : withTiming(0.7, { duration: 900, easing: Easing.out(Easing.cubic) }); // stop before the fade so confetti stays while held
    } else if (wasOpen.current) {
      lift.value = reduce ? 0 : withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) });
      burst.value = withTiming(0, { duration: 200 });
    }
    wasOpen.current = open;
  }, [open, reduce, lift, burst]);

  // Names drawn: pop the lid, let confetti fly, then settle closed again.
  useEffect(() => {
    if (!celebrateKey || open) return;
    if (reduce) {
      lift.value = withSequence(withTiming(1, { duration: 200 }), withDelay(1100, withTiming(0, { duration: 300 })));
      burst.value = 0.5;
      return;
    }
    lift.value = withSequence(
      withSpring(1.15, { damping: 7, stiffness: 220, mass: 0.6 }),
      withDelay(900, withSpring(0, { damping: 8, stiffness: 160, mass: 0.8 })),
    );
    burst.value = 0;
    burst.value = withSequence(withTiming(0.7, { duration: 900, easing: Easing.out(Easing.cubic) }), withDelay(900, withTiming(1, { duration: 450 })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebrateKey]);

  const h = size * 0.92;
  const u = size / 230; // viewBox units -> px
  const bobPx = (reduce ? 1.5 : 7) * u * 1.4;

  const whole = useAnimatedStyle(() => {
    const b = (t.value - 0.5) * 2; // -1..1
    return { transform: [{ translateY: b * bobPx }, { rotate: `${reduce ? 0 : b * 1.2}deg` }] };
  });
  const boxStyle = useAnimatedStyle(() => {
    // the box squashes a touch as the lid pops, then springs back
    const s = Math.min(1, Math.max(0, lift.value));
    return { transform: [{ scaleY: 1 - s * 0.05 }, { scaleX: 1 + s * 0.03 }] };
  });
  const lidStyle = useAnimatedStyle(() => {
    const rock = reduce || !idle ? 0 : Math.sin(t.value * Math.PI * 2 + 0.8) * 2.4;
    const l = lift.value;
    return {
      transform: [
        { translateY: -l * 40 * u * popScale },
        { translateX: l * 24 * u * popScale },
        { rotate: `${rock + l * 20}deg` },
      ],
    };
  });
  const shadowStyle = useAnimatedStyle(() => {
    const b = (t.value - 0.5) * 2;
    return { transform: [{ scaleX: 1 - b * 0.06 }], opacity: 0.35 - b * 0.07 };
  });
  const twinkle = useAnimatedStyle(() => ({ opacity: reduce ? 0.7 : 0.25 + glow.value * 0.75 }));
  const twinkle2 = useAnimatedStyle(() => ({ opacity: reduce ? 0.6 : 1 - glow.value * 0.7 }));

  const box = swapHero.box; const side = swapHero.side;
  const grads = (
    <Defs>
      <LinearGradient id={`ag-box${id}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={box[0]} /><Stop offset="1" stopColor={box[1]} /></LinearGradient>
      <LinearGradient id={`ag-side${id}`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={side[0]} /><Stop offset="1" stopColor={side[1]} /></LinearGradient>
    </Defs>
  );
  const layer = { position: 'absolute' as const, left: 0, top: liftRoom, width: size, height: h };
  const sparkSize = Math.max(8, size * 0.1);

  return (
    <View style={{ width: size, height: h + liftRoom, marginTop: -liftRoom }} pointerEvents="none" accessible={false}>
      {shadow && (
        <Animated.View style={[layer, shadowStyle]}>
          <Svg width={size} height={h} viewBox="90 190 230 212">
            <Path d="M95 392 a110 12 0 1 0 220 0 a110 12 0 1 0 -220 0" fill={swapHero.shadow} />
          </Svg>
        </Animated.View>
      )}
      <Animated.View style={[layer, whole]}>
        {/* box */}
        <Animated.View style={[layer, boxStyle, { transformOrigin: '50% 92%' } as object]}>
          <Svg width={size} height={h} viewBox="90 190 230 212">
            {grads}
            <G transform="rotate(-6 205 300)">
              <Rect x="130" y="250" width="150" height="140" rx="16" fill={`url(#ag-box${id})`} />
              <Rect x="250" y="250" width="30" height="140" rx="12" fill={`url(#ag-side${id})`} opacity={0.55} />
              <Rect x="194" y="250" width="22" height="140" fill={swapHero.ribbon} />
            </G>
          </Svg>
        </Animated.View>
        {/* lid + bow, hinged at its bottom middle */}
        <Animated.View style={[layer, lidStyle, { transformOrigin: `${((205 - 90) / 230) * 100}% ${((262 - 190) / 212) * 100}%` } as object]}>
          <Svg width={size} height={h} viewBox="90 190 230 212">
            <G transform="rotate(-6 205 300)">
              <Rect x="120" y="222" width="170" height="40" rx="14" fill={swapHero.lid} />
              <Rect x="194" y="222" width="22" height="40" fill={swapHero.ribbon} />
              <Path d="M205 222c-22-36-62-22-44-4s44 4 44 4zm0 0c22-36 62-22 44-4s-44 4-44 4z" fill="none" stroke={swapHero.ribbon} strokeWidth={9} strokeLinejoin="round" />
            </G>
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* idle twinkles */}
      {idle && (
        <>
          <Animated.View style={[{ position: 'absolute', left: size * 0.08, top: liftRoom + h * 0.18 }, twinkle]}><Sparkle size={sparkSize} color={swapHero.spark} /></Animated.View>
          <Animated.View style={[{ position: 'absolute', right: size * 0.06, top: liftRoom + h * 0.08 }, twinkle2]}><Sparkle size={sparkSize * 0.8} color={swapHero.ribbon} /></Animated.View>
          <Animated.View style={[{ position: 'absolute', right: size * 0.12, top: liftRoom + h * 0.5 }, twinkle]}><Sparkle size={sparkSize * 0.6} color={swapHero.spark} /></Animated.View>
        </>
      )}

      {/* confetti / sparkles on open */}
      {CONFETTI.map((c, i) => (
        <Confetto key={i} c={c} burst={burst} lift={lift} size={size} h={h} reduce={reduce} liftRoom={liftRoom} />
      ))}
    </View>
  );
}

const CONFETTI = [
  { dx: -0.42, dy: -0.55, r: -220, kind: 'rect', color: '#C63F22' },
  { dx: -0.28, dy: -0.72, r: 180, kind: 'spark', color: '#FFB38A' },
  { dx: -0.12, dy: -0.8, r: -140, kind: 'rect', color: '#7C6BD6' },
  { dx: 0.05, dy: -0.86, r: 200, kind: 'spark', color: '#FFFFFF' },
  { dx: 0.2, dy: -0.76, r: -190, kind: 'rect', color: '#2E8F69' },
  { dx: 0.36, dy: -0.6, r: 160, kind: 'spark', color: '#FFD9CC' },
  { dx: 0.46, dy: -0.38, r: 240, kind: 'rect', color: '#C9BDF6' },
  { dx: -0.5, dy: -0.32, r: -260, kind: 'rect', color: '#FFB38A' },
  { dx: -0.34, dy: -0.42, r: 120, kind: 'dot', color: '#FFFFFF' },
  { dx: 0.3, dy: -0.46, r: -120, kind: 'dot', color: '#7C6BD6' },
] as const;

function Confetto({ c, burst, lift, size, h, reduce, liftRoom }: {
  c: (typeof CONFETTI)[number]; burst: { value: number }; lift: { value: number }; size: number; h: number; reduce: boolean; liftRoom: number;
}) {
  const w = Math.max(5, size * (c.kind === 'spark' ? 0.09 : 0.05));
  const style = useAnimatedStyle(() => {
    const p = burst.value;
    const shown = Math.min(1, Math.max(0, lift.value)) * (p <= 0 ? 0 : 1);
    const fade = p < 0.12 ? p / 0.12 : p > 0.75 ? Math.max(0, 1 - (p - 0.75) / 0.25) : 1;
    if (reduce) {
      // still sparkles resting around the open lid
      return { opacity: shown * 0.9, transform: [{ translateX: c.dx * size * 0.8 }, { translateY: c.dy * h * 0.7 }] };
    }
    const e = p;
    return {
      opacity: shown * fade,
      transform: [
        { translateX: c.dx * size * 1.05 * e },
        // fly up, then drift down a little like real confetti
        { translateY: c.dy * h * 1.05 * e + interpolate(e, [0, 0.6, 1], [0, 0, h * 0.22]) },
        { rotate: `${c.r * e}deg` },
        { scale: 0.4 + Math.min(1, e * 3) * 0.6 },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: size * 0.5 - w / 2, top: liftRoom + h * 0.42 }, style]}>
      {c.kind === 'spark' ? <Sparkle size={w * 1.6} color={c.color} /> : (
        <View style={{ width: w, height: c.kind === 'dot' ? w : w * 1.8, borderRadius: c.kind === 'dot' ? w : w * 0.3, backgroundColor: c.color }} />
      )}
    </Animated.View>
  );
}

function Sparkle({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 0c1 7 5 11 12 12-7 1-11 5-12 12-1-7-5-11-12-12 7-1 11-5 12-12z" fill={color} />
    </Svg>
  );
}
