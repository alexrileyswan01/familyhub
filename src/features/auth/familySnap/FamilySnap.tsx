import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '@/theme';
import { camera, CAST, CastMember, DOG, dogPose, Hair, lerp, pose, SNAP } from './timing';

/**
 * The "family snap": two people stand in the middle, the family runs in from both sides in two waves (legs and arms
 * swinging, the dog trotting) and gathers close: grown-ups across the back, kids and cousins in front, the dog at
 * their feet. A few raise one hand in a friendly wave with a bent elbow and a gentle sway; everyone else
 * keeps their arms relaxed. Everyone smiles at the camera for a beat; then a shutter, one soft flash, and the moment
 * settles into a polaroid with a caption. It plays on its own, once.
 * - One shared progress value drives every layer through the pure functions in ./timing (one timing table).
 * - Reduce Motion shows the finished photo straight away. No haptics, no sound.
 * - Colors come from the theme (colors.snap and colors.sunset), so light and dark both work.
 * - Decorative: it never takes touches, and screen readers get one label.
 * Pass "at" to show a fixed moment (0..1) instead of playing, e.g. at={1} for the still photo.
 */
export function FamilySnap({ width = 292, caption = 'Everyone’s here.', at }: { width?: number; caption?: string; at?: number }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(at ?? (reduce ? 1 : 0));
  useEffect(() => {
    if (at != null) { t.value = at; return; }
    if (reduce) { t.value = 1; return; }
    t.value = 0;
    t.value = withDelay(SNAP.delay, withTiming(1, { duration: SNAP.duration, easing: Easing.linear }));
    return () => cancelAnimation(t);
  }, [at, reduce, t]);

  const photoW = width - 24;
  const k = photoW / 300; // px per scene unit
  const photoH = Math.round(228 * k);
  const snap = colors.snap;

  const card = useAnimatedStyle(() => {
    const f = camera(t.value).frame;
    return { transform: [{ scale: lerp(1.05, 0.95, f) }, { rotate: lerp(0, -3, f) + 'deg' }] };
  });
  const paper = useAnimatedStyle(() => {
    const f = camera(t.value).frame;
    return { opacity: f, shadowOpacity: 0.28 * f };
  });
  const photo = useAnimatedStyle(() => ({ borderRadius: lerp(18, 3, camera(t.value).frame) }));
  const corners = useAnimatedStyle(() => ({ opacity: 0.85 * camera(t.value).corners }));
  const shutter = useAnimatedStyle(() => ({ height: (photoH / 2) * camera(t.value).shutter }));
  const develop = useAnimatedStyle(() => ({ opacity: camera(t.value).develop }));
  const captionStyle = useAnimatedStyle(() => ({ opacity: camera(t.value).caption }));
  const flashPeak = snap.flashPeak;
  const flash = useAnimatedStyle(() => ({ opacity: camera(t.value, flashPeak).flash }));

  return (
    <View pointerEvents="none" style={{ alignItems: 'center' }} accessible accessibilityRole="image" accessibilityLabel={'Family photo, ' + caption}>
      <Animated.View style={[{ width, paddingTop: 12, paddingHorizontal: 12, paddingBottom: 54 }, card]}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 6, backgroundColor: snap.paper,
          shadowColor: colors.shadowColor, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 0 }, paper]} />
        <Animated.View style={[{ width: photoW, height: photoH, overflow: 'hidden' }, photo]}>
          <Scene w={photoW} h={photoH} />
          <Family t={t} k={k} />
          <Dog t={t} k={k} />
          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, corners]}>
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={{ position: 'absolute', width: 22, height: 22, borderRadius: 4, borderColor: '#FFFFFF',
                top: i < 2 ? 12 : undefined, bottom: i >= 2 ? 12 : undefined, left: i % 2 === 0 ? 12 : undefined, right: i % 2 === 1 ? 12 : undefined,
                borderTopWidth: i < 2 ? 3 : 0, borderBottomWidth: i >= 2 ? 3 : 0, borderLeftWidth: i % 2 === 0 ? 3 : 0, borderRightWidth: i % 2 === 1 ? 3 : 0 }} />
            ))}
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: snap.shutter }, shutter]} />
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: snap.shutter }, shutter]} />
          <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#FFFFFF' }, develop]} />
        </Animated.View>
        <Animated.Text textBreakStrategy="simple" numberOfLines={1} adjustsFontSizeToFit
          style={[{ position: 'absolute', left: 12, right: 12, bottom: 14, textAlign: 'center', fontFamily: fonts.displayMedium, fontSize: 20, color: snap.caption }, captionStyle]}>
          {caption}
        </Animated.Text>
      </Animated.View>
      {/* the soft flash spills past the photo */}
      <Animated.View style={[{ position: 'absolute', top: -600, bottom: -600, left: -400, right: -400, backgroundColor: '#FFFFFF' }, flash]} />
    </View>
  );
}

/** Sky, sun and hills: the same sunset as Home and sign-in. */
function Scene({ w, h }: { w: number; h: number }) {
  const s = colors.sunset;
  return (
    <Svg width={w} height={h} viewBox="0 0 300 228" style={{ position: 'absolute' }}>
      <Defs>
        <LinearGradient id="snapSky" x1="0" y1="0" x2="0.3" y2="1"><Stop offset="0" stopColor={s.sky1} /><Stop offset="1" stopColor={s.sky2} /></LinearGradient>
        <RadialGradient id="snapGlow" cx="0.78" cy="0.26" r="0.5"><Stop offset="0" stopColor={s.sun} stopOpacity={0.75} /><Stop offset="1" stopColor={s.sun} stopOpacity={0} /></RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={300} height={228} fill="url(#snapSky)" />
      <Rect x={0} y={0} width={300} height={228} fill="url(#snapGlow)" />
      <Circle cx={236} cy={58} r={24} fill={s.sunDisc} />
      <Path d="M -10 170 Q 70 128 160 150 T 320 136 L 320 228 L -10 228 Z" fill={s.hill2} />
      <Path d="M -10 186 Q 90 156 190 176 T 320 166 L 320 228 L -10 228 Z" fill={s.hill1} />
      <Path d="M -10 198 Q 120 184 320 196 L 320 228 L -10 228 Z" fill={s.hill3} />
    </Svg>
  );
}

function HairShape({ hair, color }: { hair: Hair; color: string }) {
  const cap = 'M -14.6 -77 A 14.6 14.6 0 0 1 14.6 -77 Q 4 -88 -14.6 -77 Z';
  switch (hair) {
    case 'short': return <Path d="M -14.8 -76 A 14.8 14.8 0 0 1 14.8 -76 L 14 -80 Q 2 -86 -10 -82 Q -14 -80 -14.8 -76 Z" fill={color} />;
    case 'side': return <G><Path d="M -14.6 -74 Q -16 -84 -9 -86 L -9 -80 Q -12 -78 -12.5 -72 Z" fill={color} /><Path d="M 14.6 -74 Q 16 -84 9 -86 L 9 -80 Q 12 -78 12.5 -72 Z" fill={color} /></G>;
    case 'bun': return <G><Circle cx={0} cy={-95} r={6.5} fill={color} /><Path d={cap} fill={color} /></G>;
    case 'long': return <Path d="M -15 -78 A 15 15 0 0 1 15 -78 L 16 -60 Q 13 -57 10.5 -61 L 10 -75 Q 0 -84 -10 -75 L -10.5 -61 Q -13 -57 -16 -60 Z" fill={color} />;
    case 'curly': return <G>{[[-10, -85], [-4, -90], [4, -90], [10, -85], [0, -87]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={6.5} fill={color} />)}</G>;
    case 'pony': return <G><Path d={cap} fill={color} /><Path d="M 12 -86 Q 26 -84 22 -66 Q 18 -74 12 -78 Z" fill={color} /></G>;
  }
}

// Figure art box (figure units): x -40..40, y -110..2, feet at y = 0.
const BOX = { x: -40, y: -110, w: 80, h: 112 };
// One limb (figure units), drawn hanging from its pivot at (0, 0) so it can swing: box x -5..5, y -4..31.
const LIMB = { y: -4, w: 10, h: 35 };
const ARM_LEN = 26;
const LEG_LEN = 22;
const HIP_Y = -26;
const SHOULDER_Y = -56;
const origin = (box: { y: number; h: number }) => '50% ' + ((-box.y / box.h) * 100).toFixed(1) + '%';

/** Where a figure stands and how it leans; shared by its body layer and its arm layer. */
function useFigureStyle(c: CastMember, t: SharedValue<number>, k: number) {
  const u = c.s * k;
  const frame = { position: 'absolute' as const, left: (c.x + BOX.x * c.s) * k, top: c.ground * k + BOX.y * u, width: BOX.w * u, height: BOX.h * u, transformOrigin: origin(BOX) };
  const style = useAnimatedStyle(() => {
    const p = pose(t.value, c);
    return { opacity: p.opacity, transform: [{ translateX: p.dx * k }, { translateY: p.dy * k }, { rotate: p.lean + 'deg' }] };
  });
  return { u, frame, style };
}

/** A limb box hanging from (px, py) in figure units. */
const limbBox = (px: number, py: number, u: number) => ({ position: 'absolute' as const, left: (px - LIMB.w / 2 - BOX.x) * u, top: (py + LIMB.y - BOX.y) * u,
  width: LIMB.w * u, height: LIMB.h * u, transformOrigin: origin(LIMB) });
const limbView = LIMB.w / -2 + ' ' + LIMB.y + ' ' + LIMB.w + ' ' + LIMB.h;

/** Legs, body, head and face. Legs swing from the hips while running. */
function PersonBody({ c, t, k }: { c: CastMember; t: SharedValue<number>; k: number }) {
  const { u, frame, style } = useFigureStyle(c, t, k);
  const shirt = colors.snap.outfits[c.outfit];
  const ink = colors.snap.ink;
  const legL = useAnimatedStyle(() => ({ transform: [{ rotate: pose(t.value, c).legL + 'deg' }] }));
  // both legs use the same rotation sense, so one steps forward while the other steps back (alternating steps, not a scissor)
  const legR = useAnimatedStyle(() => ({ transform: [{ rotate: -pose(t.value, c).legR + 'deg' }] }));
  const leg = (
    <Svg width="100%" height="100%" viewBox={limbView}>
      <Rect x={-4.5} y={-2} width={9} height={LEG_LEN + 4} rx={4.5} fill={colors.snap.legs} />
    </Svg>
  );
  // the friendly smile for the photo fades in over the everyday face
  const smile = useAnimatedStyle(() => ({ opacity: pose(t.value, c).smile }));
  return (
    <Animated.View style={[frame, style]}>
      <Animated.View style={[limbBox(-6.5, HIP_Y, u), legL]}>{leg}</Animated.View>
      <Animated.View style={[limbBox(6.5, HIP_Y, u), legR]}>{leg}</Animated.View>
      <Svg width="100%" height="100%" viewBox={BOX.x + ' ' + BOX.y + ' ' + BOX.w + ' ' + BOX.h} style={{ position: 'absolute' }}>
        <Rect x={-16} y={-65} width={32} height={42} rx={15} fill={shirt} />
        <Circle cx={0} cy={-78} r={14} fill={c.skin} />
        <HairShape hair={c.hair} color={c.hairColor} />
        <Circle cx={-5} cy={-77.5} r={1.8} fill={ink} />
        <Circle cx={5} cy={-77.5} r={1.8} fill={ink} />
        {c.glasses && <G><Circle cx={-5} cy={-77.5} r={4.2} stroke={ink} strokeWidth={1.2} fill="none" /><Circle cx={5} cy={-77.5} r={4.2} stroke={ink} strokeWidth={1.2} fill="none" /><Path d="M -0.8 -77.5 L 0.8 -77.5" stroke={ink} strokeWidth={1.2} /></G>}
        <Circle cx={-9} cy={-72.5} r={2.6} fill={colors.snap.blush} opacity={0.45} />
        <Circle cx={9} cy={-72.5} r={2.6} fill={colors.snap.blush} opacity={0.45} />
        <Path d="M -4.5 -72 Q 0 -68 4.5 -72" stroke={ink} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      </Svg>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, smile]}>
        <Svg width="100%" height="100%" viewBox={BOX.x + ' ' + BOX.y + ' ' + BOX.w + ' ' + BOX.h}>
          {/* happy eyes: little upward curves, and a big open smile */}
          <Circle cx={-5} cy={-77.5} r={3} fill={c.skin} />
          <Circle cx={5} cy={-77.5} r={3} fill={c.skin} />
          <Path d="M -7.4 -77 Q -5 -80.2 -2.6 -77" stroke={ink} strokeWidth={1.7} fill="none" strokeLinecap="round" />
          <Path d="M 2.6 -77 Q 5 -80.2 7.4 -77" stroke={ink} strokeWidth={1.7} fill="none" strokeLinecap="round" />
          {c.glasses && <G><Circle cx={-5} cy={-77.5} r={4.2} stroke={ink} strokeWidth={1.2} fill="none" /><Circle cx={5} cy={-77.5} r={4.2} stroke={ink} strokeWidth={1.2} fill="none" /><Path d="M -0.8 -77.5 L 0.8 -77.5" stroke={ink} strokeWidth={1.2} /></G>}
          <G transform={c.front ? 'translate(0 -71.5) scale(1.25) translate(0 71.5)' : undefined}>
            <Path d="M -6 -72.6 Q 0 -65.6 6 -72.6 Z" fill={ink} />
            <Path d="M -3.2 -69.2 Q 0 -67.4 3.2 -69.2 Q 0 -71.4 -3.2 -69.2 Z" fill={colors.snap.blush} />
          </G>
          <Circle cx={-9.5} cy={-72.5} r={3} fill={colors.snap.blush} opacity={0.6} />
          <Circle cx={9.5} cy={-72.5} r={3} fill={colors.snap.blush} opacity={0.6} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

const UPPER_LEN = 13;
const FORE_LEN = 14;
// upper-arm box (figure units): pivot at (0, 0), elbow at y = UPPER_LEN
const UPPER = { y: -4, w: 10, h: UPPER_LEN + 9 };
// forearm box: pivot (the elbow) at (0, 0)
const FORE = { y: -4, w: 10, h: FORE_LEN + 10 };

/**
 * Arms, drawn in a layer just above this person's body, and behind the next person along the row, so a relaxed arm
 * never shows across a neighbour. Each arm has an upper arm and a forearm joined at the elbow. They swing straight
 * while running and hang relaxed at the sides for the photo, except a few people who raise their outer hand in a
 * friendly wave: upper arm out to the side, forearm bent up, with a gentle sway.
 * The couple's inner arms are left out, so their hands never meet in the middle and look like holding hands.
 * Positive angles swing an arm outward: clockwise for the left arm, anticlockwise for the right.
 */
function PersonArms({ c, t, k }: { c: CastMember; t: SharedValue<number>; k: number }) {
  const { u, frame, style } = useFigureStyle(c, t, k);
  const shirt = colors.snap.outfits[c.outfit];
  const left = useAnimatedStyle(() => ({ transform: [{ rotate: pose(t.value, c).armL + 'deg' }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ rotate: -pose(t.value, c).armR + 'deg' }] }));
  const foreL = useAnimatedStyle(() => ({ transform: [{ rotate: pose(t.value, c).foreL + 'deg' }] }));
  const foreR = useAnimatedStyle(() => ({ transform: [{ rotate: -pose(t.value, c).foreR + 'deg' }] }));
  const upperBox = (px: number) => ({ position: 'absolute' as const, left: (px - UPPER.w / 2 - BOX.x) * u, top: (SHOULDER_Y + UPPER.y - BOX.y) * u,
    width: UPPER.w * u, height: UPPER.h * u, transformOrigin: origin(UPPER) });
  // the forearm sits inside the upper-arm view, hinged at the elbow
  const foreBox = { position: 'absolute' as const, left: 0, top: (UPPER_LEN - FORE.y + UPPER.y) * u, width: FORE.w * u, height: FORE.h * u,
    transformOrigin: origin(FORE) };
  const upper = (
    <Svg width="100%" height="100%" viewBox={UPPER.w / -2 + ' ' + UPPER.y + ' ' + UPPER.w + ' ' + UPPER.h} style={{ position: 'absolute' }}>
      <Path d={'M 0 0 L 0 ' + UPPER_LEN} stroke={shirt} strokeWidth={8} strokeLinecap="round" />
    </Svg>
  );
  const fore = (
    <Svg width="100%" height="100%" viewBox={FORE.w / -2 + ' ' + FORE.y + ' ' + FORE.w + ' ' + FORE.h}>
      <Path d={'M 0 -1 L 0 ' + FORE_LEN} stroke={shirt} strokeWidth={7.5} strokeLinecap="round" />
      <Circle cx={0} cy={FORE_LEN + 0.5} r={4.6} fill={c.skin} />
    </Svg>
  );
  return (
    <>
    <Animated.View pointerEvents="none" style={[frame, style]}>
      {c.tuck !== 'L' && <Animated.View style={[upperBox(-12), left]}>
        {upper}
        <Animated.View style={[foreBox, foreL]}>{fore}</Animated.View>
      </Animated.View>}
      {c.tuck !== 'R' && <Animated.View style={[upperBox(12), right]}>
        {upper}
        <Animated.View style={[foreBox, foreR]}>{fore}</Animated.View>
      </Animated.View>}
    </Animated.View>
    </>
  );
}

/**
 * Each row back to front; within a row, left to right, each person's body then their arms, so the next person's
 * body covers the inner arm of the one before. The front row (kids and cousins) covers the grown-ups' lower bodies.
 */
export function Family({ t, k }: { t: SharedValue<number>; k: number }) {
  const back = CAST.filter((c) => !c.front).sort((p, q) => p.x - q.x);
  const front = CAST.filter((c) => c.front).sort((p, q) => p.x - q.x);
  return (
    <>
      {back.map((c) => <React.Fragment key={c.id}><PersonBody c={c} t={t} k={k} /><PersonArms c={c} t={t} k={k} /></React.Fragment>)}
      {front.map((c) => <React.Fragment key={c.id}><PersonBody c={c} t={t} k={k} /><PersonArms c={c} t={t} k={k} /></React.Fragment>)}
    </>
  );
}

// Dog art box (scene units): x -30..30, y -36..2, paws at y = 0. Legs hang from y = -10.
const DOG_BOX = { x: -30, y: -36, w: 60, h: 38 };
const PAW = { y: -2, w: 6, h: 14 };

function Dog({ t, k }: { t: SharedValue<number>; k: number }) {
  const d = colors.snap;
  const style = useAnimatedStyle(() => {
    const p = dogPose(t.value);
    return { transform: [{ translateX: p.dx * k }, { rotate: p.lean + 'deg' }] };
  });
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: dogPose(t.value).legA + 'deg' }] }));
  const b = useAnimatedStyle(() => ({ transform: [{ rotate: dogPose(t.value).legB + 'deg' }] }));
  const tail = useAnimatedStyle(() => ({ transform: [{ rotate: -dogPose(t.value).tail + 'deg' }] }));
  const paw = (x: number, color: string, anim: typeof a) => (
    <Animated.View key={x} style={[{ position: 'absolute', left: (x - PAW.w / 2 - DOG_BOX.x) * k, top: (-10 + PAW.y - DOG_BOX.y) * k, width: PAW.w * k, height: PAW.h * k,
      transformOrigin: '50% ' + ((-PAW.y / PAW.h) * 100).toFixed(1) + '%' }, anim]}>
      <Svg width="100%" height="100%" viewBox={PAW.w / -2 + ' ' + PAW.y + ' ' + PAW.w + ' ' + PAW.h}><Rect x={-2.3} y={-1} width={4.6} height={11} rx={2.3} fill={color} /></Svg>
    </Animated.View>
  );
  return (
    <Animated.View style={[{ position: 'absolute', left: (DOG.x + DOG_BOX.x) * k, top: (DOG.ground + DOG_BOX.y) * k, width: DOG_BOX.w * k, height: DOG_BOX.h * k,
      transformOrigin: origin(DOG_BOX) }, style]}>
      {/* far legs (darker), then near legs, swinging in pairs: a trot */}
      {paw(-9, d.dogEar, b)}{paw(7, d.dogEar, a)}
      <Animated.View style={[{ position: 'absolute', left: (-14 - 6 - DOG_BOX.x) * k, top: (-16 - 14 - DOG_BOX.y) * k, width: 12 * k, height: 16 * k, transformOrigin: '50% 87%' }, tail]}>
        <Svg width="100%" height="100%" viewBox="-6 -14 12 16"><Path d="M 0 0 Q -5 -4 -3 -12" stroke={d.dog} strokeWidth={3.6} strokeLinecap="round" fill="none" /></Svg>
      </Animated.View>
      {paw(-5, d.dog, a)}{paw(11, d.dog, b)}
      <Svg width="100%" height="100%" viewBox={DOG_BOX.x + ' ' + DOG_BOX.y + ' ' + DOG_BOX.w + ' ' + DOG_BOX.h} style={{ position: 'absolute' }}>
        <Ellipse cx={0} cy={-14} rx={16} ry={8.5} fill={d.dog} />
        <Circle cx={14} cy={-24} r={8} fill={d.dog} />
        <Ellipse cx={20.5} cy={-22} rx={4.5} ry={3.2} fill={d.dogSnout} />
        <Circle cx={24} cy={-23} r={1.8} fill={d.ink} />
        <Circle cx={15.5} cy={-26.5} r={1.4} fill={d.ink} />
        <Ellipse cx={9.5} cy={-25} rx={3.4} ry={6} fill={d.dogEar} transform="rotate(18 9.5 -25)" />
        <Path d="M 8 -17.5 Q 13 -15 18 -17.5" stroke={d.collar} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}
