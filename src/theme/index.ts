import { Platform } from 'react-native';

/**
 * Golden hour theme (Liquid Glass surfaces), light + dark.
 *
 * `colors` and `type` are live objects: applyTheme() swaps their values in place, and the root
 * layout remounts the app when the scheme changes, so every screen picks up the new palette
 * without each file needing a hook. Components that need a re-render on change use useThemeScheme().
 */

export type Scheme = 'light' | 'dark';
export type ThemePreference = 'system' | Scheme;
export type GlassTint = 'peach' | 'mint' | 'lavender' | 'butter' | 'clear';

// "Golden hour": deep navy, gold, rose and amber (picked on the design board, Dec 2026).
const light = {
  bg: '#F9F9FC', // paper
  surface: 'rgba(255,255,255,0.80)',
  surfaceAlt: 'rgba(232,237,247,0.85)',
  primary: '#D28517', // gold: buttons and the + (dark text on it; white on gold is too faint)
  onPrimary: '#16191F',
  primaryDark: '#8A5208', // links and ghost buttons: a deep gold that reads on paper
  sage: '#2E8F69',
  sun: '#EFBA6A', // amber
  sky: '#B9C9E6',
  plum: '#C2304A', // rose, deep enough for white text
  text: '#1F2A44',
  textMuted: '#5E6475',
  border: '#E2E6EF',
  danger: '#B3261E',
  white: '#FFFFFF',
  accent: '#284171', // deep navy: selected tab, chips, chat
  onAccent: '#FFFFFF',
  hero: '#284171', // navy hero cards
  heroText: '#FFFFFF',
  heroMuted: '#C9D4EC',
  glassEdge: 'rgba(255,255,255,0.85)',
  shadowColor: '#284171',
  glows: ['#FAEAD2', '#EAEFFA', '#F8E6EA', '#FCF4E8'], // amber, navy mist, rose, cream, kept soft so cards stand out
  tabActive: '#8A5208', // selected tab icon + label
  tabPill: '#FFEFD3', // soft cream pill behind the selected tab
};

const dark: typeof light = {
  bg: '#0F1830', // deep navy night
  surface: '#1B2846',
  surfaceAlt: '#24345A',
  primary: '#E09A2E',
  onPrimary: '#16191F',
  primaryDark: '#F2C27A',
  sage: '#5BC99A',
  sun: '#EFBA6A',
  sky: '#9FB4D9',
  plum: '#C2304A',
  text: '#F3F5FA',
  textMuted: '#AEB8CF',
  border: 'rgba(255,255,255,0.16)',
  danger: '#FF8A80',
  white: '#FFFFFF',
  accent: '#EFBA6A', // amber glows on navy
  onAccent: '#16191F',
  hero: '#2B4377',
  heroText: '#FFFFFF',
  heroMuted: '#C9D4EC',
  glassEdge: 'rgba(255,255,255,0.12)',
  shadowColor: '#000000',
  glows: ['#3A2A14', '#1E2C52', '#3A1E2A', '#2A2416'],
  tabActive: '#EFBA6A',
  tabPill: 'rgba(239,186,106,0.16)',
};

const tints: Record<Scheme, Record<GlassTint, string>> = {
  // names kept from the old palette; peach = rose, mint = slate, lavender = navy mist, butter = amber
  light: { peach: 'rgba(251,220,226,0.62)', mint: 'rgba(220,229,240,0.66)', lavender: 'rgba(220,229,247,0.66)', butter: 'rgba(255,239,211,0.70)', clear: 'rgba(255,255,255,0.60)' },
  // Dark glass is mostly solid: the see-through version let background blobs muddy the cards.
  dark: { peach: 'rgba(64,34,44,0.92)', mint: 'rgba(30,44,62,0.92)', lavender: 'rgba(32,44,78,0.92)', butter: 'rgba(62,48,26,0.92)', clear: 'rgba(27,40,70,0.92)' },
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
  light: 'Nunito_300Light', // big, airy hero titles (Golden hour Home)
  semibold: 'Nunito_600SemiBold',
};

export const avatarPalette = ['#DD5368', '#4161A8', '#D28517', '#547690', '#B5838D', '#E0905A'];

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 12, md: 22, lg: 30, pill: 999 };

/** Minimum touch target: 44pt (iOS HIG) / 48dp (Material). We use 48 everywhere. */
export const touch = 48;

export const type = {
  // Golden hour: headings in Nunito like Home (Fredoka stays for playful bits like games).
  title: { fontSize: 28, fontFamily: fonts.semibold, letterSpacing: -0.4, color: colors.text },
  h2: { fontSize: 20, fontFamily: fonts.semibold, letterSpacing: -0.2, color: colors.text },
  body: { fontSize: 16, fontFamily: fonts.body, color: colors.text, lineHeight: 22 },
  small: { fontSize: 13, fontFamily: fonts.body, color: colors.textMuted },
  label: { fontSize: 14, fontFamily: fonts.bodyBold, color: colors.text },
};

/** Same-width digits, so counters, scores and prices don't jiggle as they change. Spread into a text style. */
export const tabular = { fontVariant: ['tabular-nums'] } as { fontVariant: ['tabular-nums'] };

export const shadow = Platform.select({
  ios: { shadowColor: '#284171', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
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
