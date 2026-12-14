/**
 * The "family snap" on the welcome screen: one progress value (0 → 1) drives everything, and this
 * table says when each beat happens, as a share of the whole run. Tune the timing here, not in the drawing code.
 *
 * Story: two people stand in the middle; the family runs in from both sides (legs and arms swinging, leaning
 * into the run, the dog trotting), everyone huddles close with arms around each other's shoulders, kids in front
 * and the dog at their feet; then the shutter, one soft flash, and the moment settles into a polaroid.
 *
 * Pure math only (no React Native imports), so the logic tests can check it. Every function is a Reanimated
 * worklet so the animation runs on the UI thread. Arrivals use ease-out cubic and poses ease-in-out: nothing
 * overshoots, bounces or shakes. The walk cycle is tied to the distance travelled, so feet never slide and the
 * swing fades to a standstill as each person arrives.
 */

export type Win = readonly [number, number];

/** Total run and the pause before it starts, in ms. */
export const SNAP = { delay: 300, duration: 5200 } as const;

export const TIMING = {
  couple: [0, 0.08], // the two people in the middle fade up
  dog: [0.05, 0.5], // then everyone runs in from both sides
  kid1: [0.07, 0.5],
  kid2: [0.09, 0.52],
  grandpa: [0.1, 0.55],
  grandma: [0.12, 0.57],
  huddle: [0.5, 0.64], // arms around shoulders, everyone leans in; kids' arms go up
  corners: [0.5, 0.62], // viewfinder corners fade in...
  cornersOff: 0.69, // ...and go when the shutter closes
  shutterClose: [0.655, 0.7],
  shutterOpen: [0.7, 0.77],
  flash: [0.7, 0.88], // one soft white flash, never repeated
  develop: [0.74, 1], // the photo "develops" from slightly washed out
  frame: [0.74, 0.95], // the polaroid paper and tilt settle in
  caption: [0.84, 1],
} as const satisfies Record<string, Win | number>;

export function clamp01(v: number) {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
export function seg(t: number, w: Win) {
  'worklet';
  return clamp01((t - w[0]) / (w[1] - w[0]));
}
export function easeOut(p: number) {
  'worklet';
  return 1 - (1 - p) * (1 - p) * (1 - p);
}
export function easeIn(p: number) {
  'worklet';
  return p * p * p;
}
export function easeInOut(p: number) {
  'worklet';
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}
export function lerp(a: number, b: number, p: number) {
  'worklet';
  return a + (b - a) * p;
}

export type Hair = 'short' | 'side' | 'bun' | 'long' | 'curly' | 'pony';
export type CastMember = {
  id: 'grandpa' | 'kid1' | 'a' | 'b' | 'kid2' | 'grandma';
  /** Where they end up in the photo (scene units, 300 × 228), where they start, and the ground line under their feet. */
  x: number; from: number; ground: number;
  /** Size: grown-ups at the back, grandparents a touch shorter, kids smaller and in front. */
  s: number;
  /** Index into colors.snap.outfits. */
  outfit: number;
  skin: string; hair: Hair; hairColor: string; glasses?: boolean;
  /** Arm angles in the huddle, degrees outward from hanging down (~100 = across the neighbour's shoulders). */
  hug: readonly [number, number];
  /** How far they lean in at the huddle (degrees, + leans right). */
  leanIn: number;
  front?: boolean;
  win?: Win;
};

// Back row: grandpa, the couple, grandma, shoulder to shoulder. Front row: the two kids. Each has a
// different silhouette (glasses, long hair, short hair, bun, curls, ponytail).
export const CAST: readonly CastMember[] = [
  { id: 'grandpa', x: 80, from: -60, ground: 212, s: 1.24, outfit: 0, skin: '#E3B48F', hair: 'side', hairColor: '#CFC8DD', glasses: true, hug: [14, 100], leanIn: 3, win: TIMING.grandpa },
  { id: 'a', x: 124, from: 124, ground: 214, s: 1.3, outfit: 2, skin: '#F2CDB0', hair: 'long', hairColor: '#6B3F2A', hug: [100, 100], leanIn: 1.5 },
  { id: 'b', x: 168, from: 168, ground: 214, s: 1.35, outfit: 3, skin: '#8D5A41', hair: 'short', hairColor: '#1F1A2E', hug: [100, 100], leanIn: -1.5 },
  { id: 'grandma', x: 212, from: 360, ground: 212, s: 1.2, outfit: 5, skin: '#D9A27E', hair: 'bun', hairColor: '#D8D2E6', hug: [100, 14], leanIn: -3, win: TIMING.grandma },
  { id: 'kid1', x: 104, from: -40, ground: 238, s: 0.92, outfit: 1, skin: '#B97F5E', hair: 'curly', hairColor: '#2B2028', hug: [148, 148], leanIn: 0, front: true, win: TIMING.kid1 },
  { id: 'kid2', x: 192, from: 340, ground: 238, s: 0.88, outfit: 4, skin: '#F2CDB0', hair: 'pony', hairColor: '#A0612F', hug: [148, 148], leanIn: 0, front: true, win: TIMING.kid2 },
];
export const DOG = { x: 150, from: -50, ground: 232 } as const;

export type Pose = { dx: number; dy: number; lean: number; armL: number; armR: number; legL: number; legR: number; opacity: number };

/** One person at progress t. dx/dy: offset (scene units) from where they finally stand. Angles in degrees. */
export function pose(t: number, c: CastMember): Pose {
  'worklet';
  const hug = easeInOut(seg(t, TIMING.huddle));
  if (!c.win) {
    const p = easeOut(seg(t, TIMING.couple));
    return { dx: 0, dy: 5 * (1 - p), lean: c.leanIn * hug, armL: lerp(8, c.hug[0], hug), armR: lerp(8, c.hug[1], hug), legL: 0, legR: 0, opacity: p };
  }
  const m = seg(t, c.win);
  const e = easeOut(m);
  const dist = Math.abs(c.from - c.x);
  const dir = c.from < c.x ? 1 : -1;
  const rush = 1 - e; // how much of the run is left: lean and swing fade out smoothly as they arrive
  const phase = (dist * e) / (6 * c.s); // the stride follows the distance covered, so feet never slide
  const swing = Math.sin(phase);
  const stride = 28 * rush * (m > 0 ? 1 : 0);
  const arm = 30 * rush;
  return {
    dx: (c.from - c.x) * rush,
    dy: 0,
    lean: dir * 8 * rush + c.leanIn * hug,
    armL: lerp(8 + arm * swing, c.hug[0], hug),
    armR: lerp(8 - arm * swing, c.hug[1], hug),
    legL: stride * swing,
    legR: -stride * swing,
    opacity: 1,
  };
}

/** The dog trots in from the left and sits up at everyone's feet. */
export function dogPose(t: number) {
  'worklet';
  const m = seg(t, TIMING.dog);
  const e = easeOut(m);
  const rush = 1 - e;
  const swing = Math.sin((Math.abs(DOG.from - DOG.x) * e) / 3.2);
  const legs = 30 * rush * (m > 0 ? 1 : 0);
  return { dx: (DOG.from - DOG.x) * rush, lean: 5 * rush, legA: legs * swing, legB: -legs * swing, tail: lerp(0, 18, easeInOut(seg(t, TIMING.huddle))) };
}

/** The camera beats at progress t, each 0..1. flashPeak comes from the theme (softer in dark mode). */
export function camera(t: number, flashPeak = 0.88) {
  'worklet';
  return {
    corners: t < TIMING.cornersOff ? easeOut(seg(t, TIMING.corners)) : 0,
    shutter: t < TIMING.shutterOpen[0] ? easeIn(seg(t, TIMING.shutterClose)) : 1 - easeOut(seg(t, TIMING.shutterOpen)),
    flash: t < TIMING.flash[0] ? 0 : flashPeak * (1 - easeOut(seg(t, TIMING.flash))),
    develop: t < TIMING.flash[0] ? 0 : 0.28 * (1 - easeInOut(seg(t, TIMING.develop))),
    frame: easeInOut(seg(t, TIMING.frame)),
    caption: easeOut(seg(t, TIMING.caption)),
  };
}
