import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { colors } from '@/theme';
import type { User } from '@/types/models';

// Pastel slices with dark ink labels: readable in both Light and Dark mode.
const SLICE_COLORS = ['#F6C98A', '#DCE5F7', '#F7C5CE', '#FFE3B3', '#B9C9E6', '#F2B3A0', '#EAD9C0', '#C9D6E3']; // Golden hour
const INK = '#1F2A44';

function slicePath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const rad = (a: number) => ((a - 90) * Math.PI) / 180;
  const [x0, y0] = [cx + r * Math.cos(rad(a0)), cy + r * Math.sin(rad(a0))];
  const [x1, y1] = [cx + r * Math.cos(rad(a1)), cy + r * Math.sin(rad(a1))];
  return `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1} Z`;
}

/**
 * Decorative spinning wheel. The draw itself happens in derangement.ts; the wheel is the show.
 * Increment `spinKey` to spin; `onSpinEnd` fires when it settles.
 */
export function ShuffleWheel({ members, spinKey, onSpinEnd, size = 300 }: {
  members: User[]; spinKey: number; onSpinEnd: () => void; size?: number;
}) {
  const rotation = useSharedValue(0);
  const firstRender = useRef(true);
  const n = Math.max(members.length, 1);
  const r = size / 2 - 8;
  const c = size / 2;

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const target = rotation.value + 360 * 6 + Math.random() * 360;
    rotation.value = withSequence(
      withTiming(rotation.value - 20, { duration: 220, easing: Easing.out(Easing.quad) }), // little wind-up
      withTiming(target, { duration: 4200, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(onSpinEnd)(); }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinKey]);

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  return (
    <View style={{ width: size, height: size + 16, alignItems: 'center' }} accessible accessibilityLabel={`Gift wheel with ${members.length} people`}>
      <Animated.View style={[{ width: size, height: size, marginTop: 16 }, style]}>
        <Svg width={size} height={size}>
          <Circle cx={c} cy={c} r={r + 6} fill={colors.surfaceAlt} />
          {members.map((m, i) => {
            const a0 = (360 / n) * i;
            const a1 = a0 + 360 / n;
            const mid = ((a0 + a1) / 2 - 90) * (Math.PI / 180);
            const tx = c + r * 0.64 * Math.cos(mid);
            const ty = c + r * 0.64 * Math.sin(mid);
            const label = m.name.length > 10 ? `${m.name.split(' ').pop()}` : m.name;
            return (
              <G key={m.id}>
                <Path d={n === 1 ? `M${c},${c - r} A${r},${r} 0 1 1 ${c - 0.01},${c - r} Z` : slicePath(c, c, r, a0, a1)}
                  fill={SLICE_COLORS[i % SLICE_COLORS.length]} stroke={colors.white} strokeWidth={3} />
                <SvgText x={tx} y={ty - 6} fontSize={22} textAnchor="middle">{m.avatarEmoji}</SvgText>
                <SvgText x={tx} y={ty + 16} fontSize={n > 8 ? 10 : 13} fontWeight="700" fill={INK} textAnchor="middle">{label}</SvgText>
              </G>
            );
          })}
          <Circle cx={c} cy={c} r={26} fill={colors.white} stroke={colors.primary} strokeWidth={4} />
          <SvgText x={c} y={c + 8} fontSize={22} textAnchor="middle">🎁</SvgText>
        </Svg>
      </Animated.View>
      {/* Pointer */}
      <Svg width={36} height={30} style={{ position: 'absolute', top: 0 }}>
        <Polygon points="4,0 32,0 18,28" fill={colors.text} stroke={colors.bg} strokeWidth={2} />
      </Svg>
    </View>
  );
}
