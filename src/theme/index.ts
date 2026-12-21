import { Platform } from 'react-native';

/**
 * Sunset pastel theme (Liquid Glass surfaces), light + dark.
 *
 * `colors` and `type` are live objects: applyTheme() swaps their values in place, and the root
 * layout remounts the app when the scheme changes, so every screen picks up the new palette
 * without each file needing a hook. Components that need a re-render on change use useThemeScheme().
 */

export type Scheme = 'light' | 'dark';
export type ThemePreference = 'system' | Scheme;
export type GlassTint = 'peach' | 'mint' | 'lavender' | 'butter' | 'clear';

// "Sunset pastel": peach sky, lavender and mint hills, deep violet ink and a coral + button
// (the "New Home" boards on the design canvas, Dec 2026).
const light = {
  bg: '#FBF8FF', // lavender-white paper
  surface: 'rgba(255,255,255,0.82)',
  surfaceAlt: 'rgba(236,231,250,0.92)',
  primary: '#C63F22', // coral: main buttons and the + (white text on it)
  onPrimary: '#FFFFFF',
  primaryDark: '#A8341B', // links and ghost buttons
  sage: '#237A58', // darkened from #2E8F69 so small green text passes AA (4.5:1) on mint cards
  sun: '#FFD9CC', // peach (dark text on it)
  sky: '#DCD3FF', // lavender (dark text on it)
  mint: '#CFF2E1', // pastel mint tile (dark text on it), the third pastel tile color next to sun and sky; not the glassTint 'mint'
  plum: '#7C6BD6', // violet, for tags and second picks
  text: '#2B2350', // deep violet ink
  textMuted: '#5F5880', // darkened from #6B6489: passes AA on every light card tint, lavender included
  border: '#E6DFF5',
  danger: '#B3261E',
  white: '#FFFFFF',
  accent: '#3B2F7A', // selected chips, filter bars, chat
  onAccent: '#FFFFFF',
  hero: '#3B2F7A',
  heroText: '#FFFFFF',
  heroMuted: '#DCD3FF',
  glassEdge: 'rgba(255,255,255,0.9)',
  shadowColor: '#6E50AA',
  glows: ['#FFD9CC', '#DCD3FF', '#CFF2E1', '#FFE2D2'], // peach, lavender, mint, apricot
  tabActive: '#3B2F7A',
  tabPill: '#ECE7FF',
  // the sunset scene on Home, the gift swap and sign-in
  sunset: {
    sky1: '#FFE2D2', sky2: '#E3DBFF', sun: '#FFB38A', sunDisc: 'rgba(255,255,255,0.85)',
    hill1: '#F6B29A', hill2: '#C9BDF6', hill3: '#BFE6D2',
    ink: '#2B2350', muted: '#4A3F96', pill: 'rgba(255,255,255,0.7)', glass: 'rgba(255,255,255,0.6)',
    cta: '#2B2350', ctaInk: '#FFFFFF', track: 'rgba(43,35,80,0.15)', shadow: 'rgba(110,80,170,0.20)',
  },
  // Home hero art by time of day (see features/home/dayBand.ts). Only the art changes; hero text colors stay the
  // sunset ones above, and every sky keeps ink >= 9:1 and muted >= 5:1. "sunset" matches the scene above.
  sunsetBands: {
    morning: { sky1: '#FFF3D1', sky2: '#CFE6FF', sun: '#FFD98A', sunDisc: 'rgba(255,255,255,0.9)', hill1: '#F6B29A', hill2: '#C9BDF6', hill3: '#BFE6D2', cloud: 'rgba(255,255,255,0.75)' },
    sunset: { sky1: '#FFE2D2', sky2: '#E3DBFF', sun: '#FFB38A', sunDisc: 'rgba(255,255,255,0.85)', hill1: '#F6B29A', hill2: '#C9BDF6', hill3: '#BFE6D2', cloud: 'rgba(255,255,255,0.6)' },
    dusk: { sky1: '#F6CFDA', sky2: '#D2C6F5', sun: '#FFAA8E', sunDisc: 'rgba(255,236,226,0.85)', hill1: '#E99F8C', hill2: '#B3A5EE', hill3: '#AFDCC6', cloud: 'rgba(255,255,255,0.45)' },
  },
  // the "family snap" on the welcome screen: outfits (grandpa, kid, the couple, kid, grandma), the dog and the polaroid
  snap: {
    outfits: ['#3B2F7A', '#C63F22', '#FFB38A', '#7C6BD6', '#2E8F69', '#F6B29A'],
    legs: '#2B2350', ink: '#2B2350', blush: '#FF8F7A',
    dog: '#D9A23A', dogEar: '#A8742A', dogSnout: '#F3D49B', collar: '#C63F22',
    paper: '#FFFFFF', caption: '#2B2350', shutter: '#1E1838', flashPeak: 0.88,
  },
};

const dark: typeof light = {
  bg: '#14121F', // deep plum night
  surface: '#241F36',
  surfaceAlt: '#2E2846',
  primary: '#D9482A',
  onPrimary: '#FFFFFF',
  primaryDark: '#FFA48C',
  sage: '#5BC99A',
  sun: '#FFB38A',
  sky: '#CDB4FF',
  mint: '#A8E6C8', // bright pastel mint, same lightness as sky and sun in dark mode
  plum: '#9B8BE8',
  text: '#F3EFFF',
  textMuted: '#B8B0D6',
  border: 'rgba(255,255,255,0.14)',
  danger: '#FF8A80',
  white: '#FFFFFF',
  accent: '#CDB4FF', // soft violet on plum
  onAccent: '#1E1838',
  hero: '#3A2350',
  heroText: '#FFFFFF',
  heroMuted: '#B8B0D6',
  glassEdge: 'rgba(255,255,255,0.14)',
  shadowColor: '#000000',
  glows: ['#4A2C36', '#2F2860', '#1D3B33', '#3A2350'],
  tabActive: '#CDB4FF',
  tabPill: 'rgba(205,180,255,0.16)',
  sunset: {
    sky1: '#3A2350', sky2: '#1E1838', sun: '#F47A3C', sunDisc: 'rgba(255,180,140,0.85)',
    hill1: '#4E3363', hill2: '#5B2F3E', hill3: '#2B4A40',
    ink: '#FFFFFF', muted: 'rgba(255,255,255,0.78)', pill: 'rgba(255,255,255,0.16)', glass: 'rgba(255,255,255,0.14)',
    cta: '#FFFFFF', ctaInk: '#2B2350', track: 'rgba(255,255,255,0.22)', shadow: 'rgba(0,0,0,0.45)',
  },
  sunsetBands: {
    morning: { sky1: '#3E3160', sky2: '#22304A', sun: '#E8A05A', sunDisc: 'rgba(255,214,170,0.85)', hill1: '#56406E', hill2: '#5B3A4A', hill3: '#2E5046', cloud: 'rgba(255,255,255,0.12)' },
    sunset: { sky1: '#3A2350', sky2: '#1E1838', sun: '#F47A3C', sunDisc: 'rgba(255,180,140,0.85)', hill1: '#4E3363', hill2: '#5B2F3E', hill3: '#2B4A40', cloud: 'rgba(255,255,255,0.10)' },
    dusk: { sky1: '#2A1D45', sky2: '#15122A', sun: '#C8603A', sunDisc: 'rgba(255,170,130,0.75)', hill1: '#3F2A55', hill2: '#4A2734', hill3: '#233D35', cloud: 'rgba(255,255,255,0.08)' },
  },
  // brighter outfits so the family stands out on the dusk sky
  snap: {
    outfits: ['#9B8BE8', '#E5603F', '#FFB38A', '#CDB4FF', '#5BC99A', '#F6B29A'],
    legs: '#1E1838', ink: '#1E1838', blush: '#FF8F7A',
    dog: '#E8B36A', dogEar: '#B5803A', dogSnout: '#F7DDAE', collar: '#E5603F',
    paper: '#F6F2FF', caption: '#2B2350', shutter: '#0E0C16', flashPeak: 0.55, // a gentler flash on the dark screen
  },
};

const tints: Record<Scheme, Record<GlassTint, string>> = {
  light: { peach: 'rgba(255,226,216,0.72)', mint: 'rgba(214,242,228,0.72)', lavender: 'rgba(230,224,255,0.72)', butter: 'rgba(255,240,214,0.72)', clear: 'rgba(255,255,255,0.72)' },
  // Dark glass is mostly solid: the see-through version let background blobs muddy the cards.
  dark: { peach: 'rgba(74,44,54,0.92)', mint: 'rgba(30,58,50,0.92)', lavender: 'rgba(47,40,96,0.92)', butter: 'rgba(70,52,36,0.92)', clear: 'rgba(36,32,54,0.92)' },
};

export const palettes = { light, dark };
export const colors = { ...light };
export let scheme: Scheme = 'light';
export const glassTint = (t: GlassTint = 'clear') => tints[scheme][t];

/**
 * Opaque warm fills for content cards (Glass variant="solid"). Apple's guidance: Liquid Glass is for controls and
 * navigation that float above content; content itself sits on calm, solid surfaces, so its text contrast is
 * dependable (no glow blobs showing through) and Reduce Transparency changes nothing.
 * Light fills are the old 72% tints over white, a touch lighter; dark fills are the old 92% tints made opaque.
 */
const solids: Record<Scheme, Record<GlassTint, string>> = {
  light: { peach: '#FFEDE6', mint: '#E3F6EC', lavender: '#F0ECFF', butter: '#FFF5E3', clear: '#FFFFFF' },
  dark: { peach: '#4A2C36', mint: '#1E3A32', lavender: '#2F2860', butter: '#463424', clear: '#241F36' }, // clear = colors.surface, so solid cards match other dark surfaces
};
/** Edge of a solid card: the soft light border in light mode; in dark mode about 0.26 white, chosen so cards show on OLED (0.14 was too faint; don't drop it back in a tidy-up). */
export const solidEdge = () => (scheme === 'dark' ? 'rgba(255,255,255,0.26)' : colors.border);
export const solidFill = (t: GlassTint = 'clear') => solids[scheme][t];

export const fonts = {
  display: 'Fredoka_700Bold',
  displayMedium: 'Fredoka_600SemiBold',
  body: 'Nunito_400Regular',
  bodyBold: 'Nunito_700Bold',
  light: 'Nunito_300Light', // big, airy hero titles (Golden hour Home)
  semibold: 'Nunito_600SemiBold',
};

export const avatarPalette = ['#E0705A', '#7C6BD6', '#2E8F69', '#D97A9A', '#5B8FD6', '#E09A3C'];

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
// Use these, not numbers (#79): sm = small square-ish tiles and cells (icon tiles, day cells, code boxes),
// md = cards and boxes inside sheets, lg = big surfaces (hero, empty states), pill = any fixed-height button, chip or thumb.
// Circles (size / 2), dots, the tab bar and the Who's free day cells (10) keep their own for now.
export const radius = { sm: 12, md: 22, lg: 30, pill: 999 };

/** Minimum touch target: 44pt (iOS HIG) / 48dp (Material). We use 48 everywhere. */
export const touch = 48;

export const type = {
  // Sunset pastel: rounded Fredoka headings, Nunito for everything else.
  title: { fontSize: 28, fontFamily: fonts.displayMedium, letterSpacing: -0.3, color: colors.text },
  h2: { fontSize: 20, fontFamily: fonts.displayMedium, letterSpacing: -0.2, color: colors.text },
  body: { fontSize: 16, fontFamily: fonts.body, color: colors.text, lineHeight: 22 },
  small: { fontSize: 13, fontFamily: fonts.body, color: colors.textMuted },
  label: { fontSize: 14, fontFamily: fonts.bodyBold, color: colors.text },
};

/** Same-width digits, so counters, scores and prices don't jiggle as they change. Spread into a text style. */
export const tabular = { fontVariant: ['tabular-nums'] } as { fontVariant: ['tabular-nums'] };

export const shadow = Platform.select({
  ios: { shadowColor: '#6E50AA', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  android: { elevation: 2 },
  default: {},
}) as object;

/**
 * Swap the live palette. Call during render, before children render (root layout does this).
 * React Native freezes style objects once they are used, so each text style is REPLACED with a
 * fresh copy rather than edited in place.
 */
export function applyTheme(next: Scheme) {
  scheme = next;
  Object.assign(colors, palettes[next]);
  type.title = { ...type.title, color: colors.text };
  type.h2 = { ...type.h2, color: colors.text };
  type.body = { ...type.body, color: colors.text };
  type.small = { ...type.small, color: colors.textMuted };
  type.label = { ...type.label, color: colors.text };
}

/** Soft pastel version of a member's color (for avatar circles) and a deep ink to write on it. */
const mix = (hex: string, target: number, amt: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (target - c) * amt));
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
};
export const pastelOf = (hex: string) => mix(hex, 255, 0.68);
export const inkOf = (hex: string) => mix(hex, 0, 0.45);

/**
 * Light mode only for now (#80). While this is true the app is always light: a saved "Dark" or "Auto" choice and the
 * phone's dark setting are ignored, and Settings hides the Appearance row. The dark palette and every dark branch
 * stay in code. To bring dark mode back:
 *   1. set FORCE_LIGHT = false (Settings shows Appearance again by itself);
 *   2. set "userInterfaceStyle" back to "automatic" in app.json (a local app.config.js that sets it would win over app.json);
 *   3. update or delete the "light only" test in scripts/test-logic.ts, which fails on purpose once the flag flips;
 *   4. make a new native build and check the dark screens once (Home, Plan, Gifts, Games, the + sheet, the tab bar
 *      blur, Settings), since nothing exercises them while this is on.
 */
export const FORCE_LIGHT = true;

export const resolveScheme = (pref: ThemePreference, system: string | null | undefined): Scheme =>
  FORCE_LIGHT ? 'light' : pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
