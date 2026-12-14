/**
 * The "family snap" on the welcome screen: one progress value (0 → 1) drives everything, and this
 * table says when each beat happens, as a share of the whole run. Tune the timing here, not in the drawing code.
 *
 * Pure math only (no React Native imports), so the logic tests can check it. Every function is a
 * Reanimated worklet so the animation runs on the UI thread.
 * Smooth easing only: ease-out cubic for arrivals, ease-in-out for poses. Nothing overshoots, bounces or shakes.
 */

export type Win = readonly [number, number];

/** Total run and the pause before it starts, in ms. */
export const SNAP = { delay: 350, duration: 4200 } as const;

export const TIMING = {
  couple: [0, 0.14], // the two people in the middle fade up
  kid1: [0.16, 0.5], // then everyone eases in from both sides
  dog: [0.14, 0.52],
  kid2: [0.19, 0.53],
  grandpa: [0.2, 0.58],
  grandma: [0.23, 0.61],
  cheer: [0.52, 0.64], // kids' arms up, grown-ups lean in
  corners: [0.46, 0.58], // viewfinder corners fade in...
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
  /** Where they stand in the photo (scene units, 300 × 228), and where they start. */
  x: number; from: number;
  /** Height: grown-ups ~1, grandparents a little shorter, kids clearly shorter. */
  s: number;
  /** Index into colors.snap.outfits. */
  outfit: number;
  skin: string; hair: Hair; hairColor: string; glasses?: boolean;
  /** Which arm reaches towards the middle. */
  armIn: 'L' | 'R' | 'both';
  kid?: boolean;
  win?: Win;
};

// Six people, each with a different silhouette (glasses, curls, long hair, short hair, ponytail, bun).
export const CAST: readonly CastMember[] = [
  { id: 'grandpa', x: 46, from: -70, s: 0.92, outfit: 0, skin: '#E3B48F', hair: 'side', hairColor: '#CFC8DD', glasses: true, armIn: 'R', win: TIMING.grandpa },
  { id: 'kid1', x: 90, from: -30, s: 0.64, outfit: 1, skin: '#B97F5E', hair: 'curly', hairColor: '#2B2028', armIn: 'both', kid: true, win: TIMING.kid1 },
  { id: 'a', x: 128, from: 128, s: 1, outfit: 2, skin: '#F2CDB0', hair: 'long', hairColor: '#6B3F2A', armIn: 'R' },
  { id: 'b', x: 172, from: 172, s: 1.04, outfit: 3, skin: '#8D5A41', hair: 'short', hairColor: '#1F1A2E', armIn: 'L' },
  { id: 'kid2', x: 211, from: 330, s: 0.6, outfit: 4, skin: '#F2CDB0', hair: 'pony', hairColor: '#A0612F', armIn: 'both', kid: true, win: TIMING.kid2 },
  { id: 'grandma', x: 254, from: 370, s: 0.9, outfit: 5, skin: '#D9A27E', hair: 'bun', hairColor: '#D8D2E6', armIn: 'L', win: TIMING.grandma },
];
export const GROUND = 200;
export const DOG = { x: 150, from: -40, ground: 210 } as const;

export type Pose = { dx: number; dy: number; lean: number; armL: number; armR: number; opacity: number };

/** One person at progress t. dx/dy are offsets (scene units) from where they finally stand; arms are degrees outward from hanging down. */
export function pose(t: number, c: CastMember): Pose {
  'worklet';
  const cheer = easeInOut(seg(t, TIMING.cheer));
  if (!c.win) {
    const p = easeOut(seg(t, TIMING.couple));
    const hand = lerp(12, 34, p); // the couple holds hands
    return { dx: 0, dy: 6 * (1 - p), lean: (c.armIn === 'R' ? 2 : -2) * cheer, armL: c.armIn === 'L' ? hand : 10, armR: c.armIn === 'R' ? hand : 10, opacity: p };
  }
  const e = easeOut(seg(t, c.win));
  const dir = c.from < c.x ? 1 : -1;
  const lean = dir * 9 * (1 - e) + (c.kid ? 0 : dir * 2 * cheer); // the rush lean fades out as they arrive
  if (c.kid) {
    const up = lerp(14, 150, cheer);
    return { dx: (c.from - c.x) * (1 - e), dy: 0, lean, armL: up, armR: up, opacity: 1 };
  }
  const toward = lerp(-10, 36, cheer);
  const swing = lerp(-18, 10, e);
  return { dx: (c.from - c.x) * (1 - e), dy: 0, lean, armL: c.armIn === 'L' ? toward : swing, armR: c.armIn === 'R' ? toward : swing, opacity: 1 };
}

/** The dog comes in from the left with the kids and settles at the couple's feet. */
export function dogPose(t: number) {
  'worklet';
  const e = easeOut(seg(t, TIMING.dog));
  return { dx: (DOG.from - DOG.x) * (1 - e), lean: 6 * (1 - e) };
}

/** The camera beats at progress t, each 0..1. */
export function camera(t: number) {
  'worklet';
  return {
    corners: t < TIMING.cornersOff ? easeOut(seg(t, TIMING.corners)) : 0,
    shutter: t < TIMING.shutterOpen[0] ? easeIn(seg(t, TIMING.shutterClose)) : 1 - easeOut(seg(t, TIMING.shutterOpen)),
    flash: t < TIMING.flash[0] ? 0 : 0.88 * (1 - easeOut(seg(t, TIMING.flash))),
    develop: t < TIMING.flash[0] ? 0 : 0.28 * (1 - easeInOut(seg(t, TIMING.develop))),
    frame: easeInOut(seg(t, TIMING.frame)),
    caption: easeOut(seg(t, TIMING.caption)),
  };
}
