import React, { useEffect, useId } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

/** Brand colors of the Merrily orbit: four family members, each on their own path around one home. */
export const merrily = {
  ember: '#EA6A3D', teal: '#2A9D8F', honey: '#D9A23A', peach: '#F29A72',
  ink: '#28324A', cream: '#FAF8F1', navy: '#1C2233',
};

type Arc = { r: number; from: number; to: number; color: string; dot: number };

// Full mark: four outer planets, two small inner ones, dotted trails. Used at 64px and up.
const FULL: Arc[] = [
  { r: 88, from: 155, to: 240, color: merrily.ember, dot: 9 },
  { r: 74, from: 205, to: 302, color: merrily.teal, dot: 9 },
  { r: 86, from: -25, to: 58, color: merrily.honey, dot: 9 },
  { r: 72, from: 22, to: 124, color: merrily.peach, dot: 9 },
  { r: 54, from: 262, to: 318, color: merrily.teal, dot: 6 },
  { r: 52, from: 78, to: 128, color: merrily.ember, dot: 6 },
];
// Small mark: four thicker arcs and bigger planets, so it still reads at header size.
const SMALL: Arc[] = [
  { r: 80, from: 150, to: 240, color: merrily.ember, dot: 13 },
  { r: 62, from: 215, to: 315, color: merrily.teal, dot: 13 },
  { r: 80, from: -30, to: 60, color: merrily.honey, dot: 13 },
  { r: 62, from: 35, to: 135, color: merrily.peach, dot: 13 },
];

const pt = (r: number, deg: number) => {
  const t = (deg * Math.PI) / 180;
  return { x: r * Math.cos(t), y: r * Math.sin(t) };
};

/** The orbit mark on its own. `spin` turns it slowly (once per `period`, 48 seconds by default), unless the phone asks for reduced motion. */
export function OrbitMark({ size = 40, spin = false, period = 48000, monogram }: { size?: number; spin?: boolean; period?: number; monogram?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const small = size < 64;
  const arcs = small ? SMALL : FULL;
  const stroke = small ? 10 : 5;
  const reduce = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!spin || reduce) return;
    turn.value = withRepeat(withTiming(360, { duration: period, easing: Easing.linear }), -1, false);
  }, [spin, reduce, turn, period]);
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="image" accessibilityLabel="Merrily">
      <Animated.View style={[{ position: 'absolute', width: size, height: size }, spinStyle]}>
        <Svg width={size} height={size} viewBox="-104 -104 208 208">
          <Defs>
            {arcs.map((a, i) => {
              const s = pt(a.r, a.from);
              const e = pt(a.r, a.to);
              return (
                <LinearGradient key={i} id={`${id}a${i}`} gradientUnits="userSpaceOnUse" x1={s.x} y1={s.y} x2={e.x} y2={e.y}>
                  <Stop offset="0" stopColor={a.color} stopOpacity={small ? 0.15 : 0} />
                  <Stop offset="1" stopColor={a.color} stopOpacity={1} />
                </LinearGradient>
              );
            })}
          </Defs>
          {arcs.map((a, i) => {
            const s = pt(a.r, a.from);
            const e = pt(a.r, a.to);
            const large = (((a.to - a.from) % 360) + 360) % 360 > 180 ? 1 : 0;
            return (
              <React.Fragment key={i}>
                <Path d={`M${s.x} ${s.y}A${a.r} ${a.r} 0 ${large} 1 ${e.x} ${e.y}`} fill="none" stroke={`url(#${id}a${i})`} strokeWidth={stroke} strokeLinecap="round" />
                {!small && [1, 2, 3, 4, 5].map((k) => {
                  const t = pt(a.r, a.from - 6 - k * 7);
                  return <Circle key={k} cx={t.x} cy={t.y} r={Math.max(0.9, 2.6 - k * 0.35)} fill={a.color} opacity={0.75 - k * 0.1} />;
                })}
                <Circle cx={e.x} cy={e.y} r={a.dot} fill={a.color} />
                <Circle cx={e.x - a.dot * 0.3} cy={e.y - a.dot * 0.32} r={a.dot * 0.32} fill="#FFFFFF" opacity={0.35} />
              </React.Fragment>
            );
          })}
        </Svg>
      </Animated.View>
      {monogram ? (
        // The "m" stays upright while the orbit turns around it.
        <Text textBreakStrategy="simple" allowFontScaling={false}
          style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: Math.round(size * 0.34), lineHeight: Math.round(size * 0.4), paddingHorizontal: 2, color: monogram, includeFontPadding: false, textAlign: 'center' }}>m</Text>
      ) : null}
    </View>
  );
}

/** "Merrily" set across the orbit, as on the brand board. */
export function MerrilyLockup({ width = 280, spin = true, ink = merrily.ink }: { width?: number; spin?: boolean; ink?: string }) {
  const mark = width * 0.68;
  return (
    <View style={{ width, height: width * 0.78, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="image" accessibilityLabel="Merrily">
      <View style={{ position: 'absolute' }}><OrbitMark size={mark} spin={spin} /></View>
      <Text textBreakStrategy="simple" style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: width * 0.165, paddingHorizontal: 4, color: ink, includeFontPadding: false }}>Merrily</Text>
    </View>
  );
}

/**
 * The opening screen: the orbit turns while the app loads, then "Merrily" fades in under it.
 * Shown over everything until the app is ready (and for at least a moment, so it never just flickers).
 */
export function MerrilyIntro({ dark, showWord }: { dark: boolean; showWord: boolean }) {
  const ink = dark ? '#F6F3EA' : merrily.ink;
  return (
    <View style={{ flex: 1, backgroundColor: dark ? merrily.navy : merrily.cream, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View entering={FadeIn.duration(450)} style={{ alignItems: 'center' }}>
        <View style={{ width: 300, height: 234, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ position: 'absolute' }}><OrbitMark size={204} spin period={9000} /></View>
          {showWord && (
            <Animated.Text entering={FadeIn.duration(400)} textBreakStrategy="simple"
              style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 50, paddingHorizontal: 6, color: ink, includeFontPadding: false }}>
              Merrily
            </Animated.Text>
          )}
        </View>
      </Animated.View>
    </View>
  );
}
