import { Platform } from 'react-native';

export const colors = {
  bg: '#FFF8F0', // warm cream
  surface: '#FFFFFF',
  surfaceAlt: '#FBEFE3',
  primary: '#E07A5F', // terracotta
  primaryDark: '#C4604A',
  sage: '#81B29A',
  sun: '#F2CC8F',
  sky: '#8FB8DE',
  plum: '#B5838D',
  text: '#3D405B',
  textMuted: '#7A7D96',
  border: '#EADBC8',
  danger: '#D1495B',
  white: '#FFFFFF',
};

export const avatarPalette = ['#E07A5F', '#81B29A', '#F2CC8F', '#8FB8DE', '#B5838D', '#9C89B8'];

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };

/** Minimum touch target: 44pt (iOS HIG) / 48dp (Material). We use 48 everywhere. */
export const touch = 48;

export const type = {
  title: { fontSize: 28, fontWeight: '800' as const, color: colors.text },
  h2: { fontSize: 20, fontWeight: '700' as const, color: colors.text },
  body: { fontSize: 16, color: colors.text, lineHeight: 22 },
  small: { fontSize: 13, color: colors.textMuted },
  label: { fontSize: 14, fontWeight: '600' as const, color: colors.text },
};

export const shadow = Platform.select({
  ios: { shadowColor: '#8A6A4F', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 3 },
  default: {},
});
