import { Platform } from 'react-native';

/**
 * Pastel Liquid Glass theme, light + dark.
 *
 * `colors` and `type` are live objects: applyTheme() swaps their values in place, and the root
 * layout remounts the app when the scheme changes, so every screen picks up the new palette
 * without each file needing a hook. Components that need a re-render on change use useThemeScheme().
 */

export type Scheme = 'light' | 'dark';
export type ThemePreference = 'system' | Scheme;
export type GlassTint = 'peach' | 'mint' | 'lavender' | 'butter' | 'clear';

const light = {
  bg: '#FBF8FF',
  surface: 'rgba(255,255,255,0.72)',
  surfaceAlt: 'rgba(230,224,255,0.70)',
  primary: '#C63F22', // coral: buttons, white text passes contrast
  primaryDark: '#A8341B', // links and ghost buttons
  sage: '#2E8F69',
  sun: '#FFE08A',
  sky: '#A0C4FF',
  plum: '#CDB4FF',
  text: '#2B2350',
  textMuted: '#6B6489',
  border: '#E6DFF5',
  danger: '#B3261E',
  white: '#FFFFFF',
  accent: '#3B2F7A', // selected tab, chat bubbles
  onAccent: '#FFFFFF',
  hero: '#DCD4FF',
  heroText: '#2B2350',
  heroMuted: '#4A3F96',
  glassEdge: 'rgba(255,255,255,0.85)',
  shadowColor: '#6E50AA',
  glows: ['#FFD9CC', '#DCD3FF', '#CFF2E1', '#FFF0BF'],
};

const dark: typeof light = {
  bg: '#14121F',
  surface: '#221E33',
  surfaceAlt: '#2E2846',
  primary: '#C63F22',
  primaryDark: '#FFA48C',
  sage: '#5BC99A',
  sun: '#FFE08A',
  sky: '#A0C4FF',
  plum: '#CDB4FF',
  text: '#F3EFFF',
  textMuted: '#B8B0D6',
  border: 'rgba(255,255,255,0.18)',
  danger: '#FF8A80',
  white: '#FFFFFF',
  accent: '#CDB4FF',
  onAccent: '#1E1838',
  hero: '#DCD4FF',
  heroText: '#2B2350',
  heroMuted: '#4A3F96',
  glassEdge: 'rgba(255,255,255,0.14)',
  shadowColor: '#000000',
  glows: ['#4A2C36', '#2F2860', '#1D3B33', '#3A3020'],
};

const tints: Record<Scheme, Record<GlassTint, string>> = {
  light: { peach: 'rgba(255,226,216,0.62)', mint: 'rgba(214,242,228,0.62)', lavender: 'rgba(230,224,255,0.62)', butter: 'rgba(255,241,200,0.62)', clear: 'rgba(255,255,255,0.55)' },
  // Dark glass is mostly solid: the see-through version let background blobs muddy the cards.
  dark: { peach: 'rgba(66,42,48,0.92)', mint: 'rgba(30,58,50,0.92)', lavender: 'rgba(48,40,84,0.92)', butter: 'rgba(62,52,30,0.92)', clear: 'rgba(36,32,54,0.92)' },
};

export const palettes = { light, dark };
export const colors = { ...light };
export let scheme: Scheme = 'light';
export const glassTint = (t: GlassTint = 'clear') => tints[scheme][t];

export const fonts = {
  display: 'Fredoka_700Bold',
  displayMedium: 'Fredoka_600SemiBold',
  body: 'Nunito_400Regular',
  bodyBold: 'Nunito_700Bold',
};

export const avatarPalette = ['#E07A5F', '#81B29A', '#E0B04F', '#6F9BD8', '#B5838D', '#9C89B8'];

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 12, md: 22, lg: 30, pill: 999 };

/** Minimum touch target: 44pt (iOS HIG) / 48dp (Material). We use 48 everywhere. */
export const touch = 48;

export const type = {
  title: { fontSize: 28, fontFamily: fonts.display, color: colors.text },
  h2: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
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

export const resolveScheme = (pref: ThemePreference, system: string | null | undefined): Scheme =>
  pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
