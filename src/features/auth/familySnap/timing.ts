/**
 * The "family snap" on the welcome screen: one progress value (0 → 1) drives everything, and this
 * table says when each beat happens, as a share of the whole run. Tune the timing here, not in the drawing code.
 *
 * Story: two people stand in the middle; the rest of the family runs in together from both sides with the same
 * run cycle (legs and arms swinging, leaning into the run, the dog trotting), all arriving at the same moment.
 * They settle side by side in a natural group-photo line-up: grown-ups at the back, kids in front, the dog at
 * their feet, arms relaxed at their sides. Everyone smiles at the camera for a beat; then the shutter, one soft
 * flash, and the moment settles into a polaroid.
 *
 * Pure math only (no React Native imports), so the logic tests can check it. Every function is a Reanimated
 * worklet so the animation runs on the UI thread. Arrivals use ease-out cubic and poses ease-in-out: nothing
 * overshoots, bounces or shakes. The run cycle is tied to the distance travelled, so feet never slide and the
 * swing fades to a standstill as each person arrives.
 */

export type Win = readonly [number, number];

/** Total run and the pause before it starts, in ms. */
export const SNAP = { delay: 300, duration: 5400 } as const;

export const TIMING = {
  couple: [0, 0.001], // the two people in the middle are already standing there from the first frame
  run: [0.06, 0.5], // everyone else (and the dog) runs in together and arrives at the same moment
  smile: [0.43, 0.53], // arms settle at their sides, everyone smiles at the camera...
  // ...and holds the smile for a beat (0.53–0.655, about 0.7 s) before the shutter
  corners: [0.5, 0.6], // viewfinder corners fade in...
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
  /** Where they stand in the photo (scene units, 300 × 228), where they start, and the ground line under their feet. */
  x: number; from: number; ground: number;
  /** Size: grown-ups at the back, grandparents a touch shorter, kids smaller and in front. */
  s: number;
  /** Index into colors.snap.outfits. */
  outfit: number;
  skin: string; hair: Hair; hairColor: string; glasses?: boolean;
  front?: boolean;
  /** True for the family who run in; the couple in the middle is already standing there. */
  runs?: boolean;
};

// Line-up, left to right: grandpa, the couple, grandma at the back; the two kids in front in the gaps; the dog
// at their feet in the middle. Each person has a different silhouette (glasses, long hair, short hair, bun, curls, ponytail).
export const CAST: readonly CastMember[] = [
  { id: 'grandpa', x: 68, from: -60, ground: 206, s: 1.18, outfit: 0, skin: '#E3B48F', hair: 'side', hairColor: '#CFC8DD', glasses: true, runs: true },
  { id: 'a', x: 120, from: 120, ground: 208, s: 1.26, outfit: 2, skin: '#F2CDB0', hair: 'long', hairColor: '#6B3F2A' },
  { id: 'b', x: 180, from: 180, ground: 208, s: 1.3, outfit: 3, skin: '#8D5A41', hair: 'short', hairColor: '#1F1A2E' },
  { id: 'grandma', x: 232, from: 360, ground: 206, s: 1.14, outfit: 5, skin: '#D9A27E', hair: 'bun', hairColor: '#D8D2E6', runs: true },
  { id: 'kid1', x: 94, from: -40, ground: 241, s: 0.86, outfit: 1, skin: '#B97F5E', hair: 'curly', hairColor: '#2B2028', front: true, runs: true },
  { id: 'kid2', x: 206, from: 340, ground: 241, s: 0.82, outfit: 4, skin: '#F2CDB0', hair: 'pony', hairColor: '#A0612F', front: true, runs: true },
];
export const DOG = { x: 150, from: -50, ground: 238 } as const;

/**
 * Stride lengths (scene units per radian of the run cycle). Longer strides mean a calmer cadence: about 3 steps a
 * second for people and about 6 for the dog at the fastest moment, so the run never reads as a buzz or shake.
 */
export const STRIDE = { person: 11, dog: 6.4 } as const;

/** Arms in the photo: relaxed, hanging at the sides, a few degrees out. Never raised or reaching across anyone. */
export const RELAXED_ARM = 7;

export type Pose = { dx: number; dy: number; lean: number; armL: number; armR: number; legL: number; legR: number; opacity: number; smile: number };

/** One person at progress t. dx/dy: offset (scene units) from where they finally stand. Angles in degrees. */
export function pose(t: number, c: CastMember): Pose {
  'worklet';
  const smile = easeInOut(seg(t, TIMING.smile));
  if (!c.runs) {
    const p = easeOut(seg(t, TIMING.couple));
    return { dx: 0, dy: 5 * (1 - p), lean: 0, armL: RELAXED_ARM, armR: RELAXED_ARM, legL: 0, legR: 0, opacity: p, smile };
  }
  const m = seg(t, TIMING.run);
  const e = easeOut(m);
  const dist = Math.abs(c.from - c.x);
  const dir = c.from < c.x ? 1 : -1;
  const rush = 1 - e; // how much of the run is left: lean and swing fade out smoothly as they arrive
  const phase = (dist * e) / STRIDE.person / c.s; // the stride follows the distance covered, so feet never slide
  const swing = Math.sin(phase);
  const stride = 28 * rush * (m > 0 ? 1 : 0);
  const arm = 30 * rush;
  return {
    dx: (c.from - c.x) * rush,
    dy: 0,
    lean: dir * 8 * rush,
    armL: lerp(RELAXED_ARM + arm * swing, RELAXED_ARM, smile),
    armR: lerp(RELAXED_ARM - arm * swing, RELAXED_ARM, smile),
    legL: stride * swing,
    legR: stride * swing, // same phase value; the right leg view turns it the other way, so the legs step alternately
    opacity: 1,
    smile,
  };
}

/** The dog trots in from the left with the family, arrives with them, and sits at their feet. */
export function dogPose(t: number) {
  'worklet';
  const m = seg(t, TIMING.run);
  const e = easeOut(m);
  const rush = 1 - e;
  const swing = Math.sin((Math.abs(DOG.from - DOG.x) * e) / STRIDE.dog);
  const legs = 30 * rush * (m > 0 ? 1 : 0);
  return { dx: (DOG.from - DOG.x) * rush, lean: 5 * rush, legA: legs * swing, legB: -legs * swing, tail: lerp(0, 18, easeInOut(seg(t, TIMING.smile))) };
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
