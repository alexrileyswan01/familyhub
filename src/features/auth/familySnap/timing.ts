/**
 * The "family snap" on the welcome screen: one progress value (0 → 1) drives everything, and this
 * table says when each beat happens, as a share of the whole run. Tune the timing here, not in the drawing code.
 *
 * Story: two people stand in the middle; the family runs in from both sides in two waves (the kids, cousins and the
 * dog first, then the grandparents, aunt and uncle), with legs and arms swinging, leaning into the run and the dog
 * trotting. They gather close in the v3 huddle: grown-ups across the back, kids and cousins in front, the dog at
 * their feet. A few of them raise one hand in a friendly wave (bent elbow, forearm up, a gentle sway);
 * everyone else keeps their arms relaxed at their sides. Everyone smiles at the camera for a beat; then the
 * shutter, one soft flash, and the moment settles into a polaroid.
 *
 * Pure math only (no React Native imports), so the logic tests can check it. Every function is a Reanimated
 * worklet so the animation runs on the UI thread. Arrivals use ease-out cubic and poses ease-in-out: nothing
 * overshoots, bounces or shakes. The run cycle is tied to the distance travelled, so feet never slide and the
 * swing fades to a standstill as each person arrives.
 */

export type Win = readonly [number, number];

/** Total run and the pause before it starts, in ms. */
export const SNAP = { delay: 300, duration: 5800 } as const;

export const TIMING = {
  couple: [0, 0.08], // the two people in the middle fade up
  // first wave from both sides: the kids, the cousins and the dog
  dog: [0.05, 0.46],
  kid1: [0.06, 0.46],
  kid2: [0.07, 0.47],
  cousin1: [0.08, 0.48],
  cousin2: [0.09, 0.49],
  // second wave from both sides: the grandparents, the aunt and the uncle
  grandpa: [0.13, 0.52],
  grandma: [0.14, 0.53],
  uncle: [0.16, 0.54],
  aunt: [0.17, 0.55],
  smile: [0.52, 0.6], // everyone smiles at the camera...
  wave: [0.52, 0.6], // ...while the wavers raise one hand...
  sway: [0.6, 0.715], // ...and gives one gentle sway
  // the full smile (and the raised hands) hold until the shutter at 0.72
  corners: [0.52, 0.62], // viewfinder corners fade in...
  cornersOff: 0.745, // ...and go when the shutter closes
  shutterClose: [0.72, 0.76],
  shutterOpen: [0.76, 0.82],
  flash: [0.76, 0.9], // one soft white flash, never repeated
  develop: [0.79, 1], // the photo "develops" from slightly washed out
  frame: [0.79, 0.96], // the polaroid paper and tilt settle in
  caption: [0.87, 1],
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
export type CastId = 'uncle' | 'grandpa' | 'kid1' | 'cousin1' | 'a' | 'b' | 'kid2' | 'cousin2' | 'grandma' | 'aunt';
export type CastMember = {
  id: CastId;
  /** Where they end up in the photo (scene units, 300 × 228), where they start, and the ground line under their feet. */
  x: number; from: number; ground: number;
  /** Size: grown-ups at the back, kids and cousins smaller and in front. */
  s: number;
  /** Index into colors.snap.outfits. */
  outfit: number;
  skin: string; hair: Hair; hairColor: string; glasses?: boolean;
  front?: boolean;
  /** Their run window; the couple in the middle has none (they are already standing there). */
  win?: Win;
  /** Which hand this person waves with in the photo (the outer hand, away from the group). */
  wave?: 'L' | 'R';
  /** Inner arm not drawn (the couple's inner hands would otherwise meet and look like holding hands). */
  tuck?: 'L' | 'R';
};

// The v3 huddle, widened for the extended family. Back row, left to right: uncle, grandpa, the couple, grandma, aunt.
// Front row: cousin, kid, (dog), kid, cousin. Each person has a different silhouette.
export const CAST: readonly CastMember[] = [
  { id: 'uncle', x: 46, from: -70, ground: 212, s: 1.22, outfit: 4, skin: '#C68B66', hair: 'short', hairColor: '#3A2A22', wave: 'L', win: TIMING.uncle },
  { id: 'grandpa', x: 84, from: -60, ground: 212, s: 1.24, outfit: 0, skin: '#E3B48F', hair: 'side', hairColor: '#CFC8DD', glasses: true, win: TIMING.grandpa },
  { id: 'a', x: 123, from: 123, ground: 214, s: 1.3, outfit: 2, skin: '#F2CDB0', hair: 'long', hairColor: '#6B3F2A', tuck: 'R' },
  { id: 'b', x: 177, from: 177, ground: 214, s: 1.35, outfit: 3, skin: '#8D5A41', hair: 'short', hairColor: '#1F1A2E', tuck: 'L' },
  { id: 'grandma', x: 216, from: 360, ground: 212, s: 1.2, outfit: 5, skin: '#D9A27E', hair: 'bun', hairColor: '#D8D2E6', win: TIMING.grandma },
  { id: 'aunt', x: 254, from: 370, ground: 212, s: 1.22, outfit: 1, skin: '#A86F4E', hair: 'long', hairColor: '#1F1A2E', wave: 'R', win: TIMING.aunt },
  { id: 'cousin1', x: 60, from: -50, ground: 238, s: 0.8, outfit: 3, skin: '#E3B48F', hair: 'short', hairColor: '#5A3A24', front: true, win: TIMING.cousin1 },
  { id: 'kid1', x: 106, from: -40, ground: 238, s: 0.92, outfit: 1, skin: '#B97F5E', hair: 'curly', hairColor: '#2B2028', front: true, wave: 'L', win: TIMING.kid1 },
  { id: 'kid2', x: 194, from: 340, ground: 238, s: 0.88, outfit: 4, skin: '#F2CDB0', hair: 'pony', hairColor: '#A0612F', front: true, win: TIMING.kid2 },
  { id: 'cousin2', x: 240, from: 350, ground: 238, s: 0.8, outfit: 0, skin: '#C68B66', hair: 'curly', hairColor: '#1F1A2E', front: true, win: TIMING.cousin2 },
];
export const DOG = { x: 150, from: -50, ground: 232 } as const;

/**
 * Stride lengths (scene units per radian of the run cycle). Longer strides mean a calmer cadence: about 3 steps a
 * second for people and about 6 for the dog at the fastest moment, so the run never reads as a buzz or shake.
 */
export const STRIDE = { person: 11, dog: 6.4 } as const;

/** Arms in the photo: relaxed, hanging at the sides, a few degrees out. */
export const RELAXED_ARM = 8;
/** A wave: the upper arm lifts out to the side (degrees from hanging down) and the forearm bends up at the elbow. */
export const WAVE_UPPER = 62;
export const WAVE_FORE = 112;
/** How far the forearm sways either side while waving (degrees), and how many sways. */
export const SWAY = { deg: 9, count: 1 } as const;

export type Pose = {
  dx: number; dy: number; lean: number; armL: number; armR: number; foreL: number; foreR: number;
  legL: number; legR: number; opacity: number; smile: number;
};

/** One person at progress t. dx/dy: offset (scene units) from where they finally stand. Angles in degrees. */
export function pose(t: number, c: CastMember): Pose {
  'worklet';
  const smile = easeInOut(seg(t, TIMING.smile));
  const raise = easeInOut(seg(t, TIMING.wave));
  const sp = seg(t, TIMING.sway);
  // one gentle sway, fading in and out so the hand starts and ends still
  const sway = SWAY.deg * Math.sin(2 * Math.PI * SWAY.count * sp) * Math.sin(Math.PI * sp);
  const upper = lerp(RELAXED_ARM, WAVE_UPPER, raise);
  const fore = lerp(0, WAVE_FORE, raise) + sway * raise;
  const waveL = c.wave === 'L';
  const waveR = c.wave === 'R';
  const arms = {
    armL: waveL ? upper : RELAXED_ARM,
    armR: waveR ? upper : RELAXED_ARM,
    foreL: waveL ? fore : 0,
    foreR: waveR ? fore : 0,
  };
  if (!c.win) {
    const p = easeOut(seg(t, TIMING.couple));
    return { dx: 0, dy: 5 * (1 - p), lean: 0, ...arms, legL: 0, legR: 0, opacity: p, smile };
  }
  const m = seg(t, c.win);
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
    ...arms,
    armL: lerp(RELAXED_ARM + arm * swing, arms.armL, smile),
    armR: lerp(RELAXED_ARM - arm * swing, arms.armR, smile),
    legL: stride * swing,
    legR: stride * swing, // same phase value; the right leg view turns it the other way, so the legs step alternately
    opacity: 1,
    smile,
  };
}

/** The dog trots in from the left with the first wave and sits at everyone's feet. */
export function dogPose(t: number) {
  'worklet';
  const m = seg(t, TIMING.dog);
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
