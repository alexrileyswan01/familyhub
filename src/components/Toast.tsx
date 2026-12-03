import React, { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors, fonts, radius, shadow, spacing } from '@/theme';

type Tone = 'info' | 'success' | 'warn';
const useToastStore = create<{ msg: string | null; tone: Tone; key: number }>(() => ({ msg: null, tone: 'info', key: 0 }));

/** Friendly, non-blocking feedback. Call from anywhere: toast('Saved!', 'success'). */
export const toast = (msg: string, tone: Tone = 'info') =>
  useToastStore.setState((s) => ({ msg, tone, key: s.key + 1 }));

export function ToastHost() {
  const { msg, tone, key } = useToastStore();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => useToastStore.setState({ msg: null }), 3200);
    return () => clearTimeout(t);
  }, [key, msg]);
  if (!msg) return null;
  // accent/onAccent flips correctly in Light and Dark; success/warn use solid fills with white text
  const bg = { info: colors.accent, success: '#2E8F69', warn: '#A8341B' }[tone];
  const fg = tone === 'info' ? colors.onAccent : colors.white;
  return (
    <Animated.View key={key} entering={FadeInUp} exiting={FadeOutUp} pointerEvents="none"
      style={[styles.toast, { top: insets.top + spacing.sm, backgroundColor: bg }]} accessibilityLiveRegion="polite">
      <Text style={[styles.text, { color: fg }]}>{msg}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: spacing.lg, right: spacing.lg, padding: spacing.md, borderRadius: radius.md, ...shadow, zIndex: 999 },
  text: { fontSize: 15, fontFamily: fonts.bodyBold, textAlign: 'center' },
});
