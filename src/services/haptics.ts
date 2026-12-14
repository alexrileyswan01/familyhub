import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const safe = (fn: () => Promise<void>) => {
  if (Platform.OS === 'web') return;
  fn().catch(() => undefined); // haptics are a nicety; never crash for them
};

// Everyday taps stay silent: buzzing on every button felt busy. Only the gift-wheel spin keeps a vibration.
const silent = () => undefined;

export const haptics = {
  tap: silent,
  select: silent,
  success: silent,
  warn: silent,
  heavy: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  // The lively tab bar: one light tick when you switch tabs. Kept apart from the silent everyday taps.
  tab: () => safe(() => Haptics.selectionAsync()),
};
