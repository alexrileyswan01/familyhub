import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors, fonts, radius, shadow, spacing } from '@/theme';

type Tone = 'info' | 'success' | 'warn';
type Action = { label: string; onPress: () => void };
const useToastStore = create<{ msg: string | null; tone: Tone; key: number; action?: Action }>(() => ({ msg: null, tone: 'info', key: 0 }));

/** Friendly, non-blocking feedback. Call from anywhere: toast('Saved!', 'success'). */
export const toast = (msg: string, tone: Tone = 'info', action?: Action) =>
  useToastStore.setState((s) => ({ msg, tone, action, key: s.key + 1 }));

/**
 * Do it now, offer a way back. Used instead of "Are you sure?" pop-ups for things that are easy to put back.
 * undoToast('Reminder deleted', () => restoreReminder(r))
 */
export const undoToast = (msg: string, onUndo: () => void) =>
  toast(msg, 'info', { label: 'Undo', onPress: onUndo });

export function ToastHost() {
  const { msg, tone, key, action } = useToastStore();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!msg) return;
    // give people time to reach the Undo button
    const t = setTimeout(() => useToastStore.setState({ msg: null, action: undefined }), action ? 5500 : 3200);
    return () => clearTimeout(t);
  }, [key, msg, action]);
  if (!msg) return null;
  // accent/onAccent flips correctly in Light and Dark; success/warn use solid fills with white text
  const bg = { info: colors.accent, success: '#2E8F69', warn: '#A8341B' }[tone];
  const fg = tone === 'info' ? colors.onAccent : colors.white;
  return (
    <Animated.View key={key} entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} pointerEvents="box-none"
      style={[styles.toast, { top: insets.top + spacing.sm, backgroundColor: bg }]} accessibilityLiveRegion="polite">
      <View style={styles.row} pointerEvents="box-none">
        <Text textBreakStrategy="simple" style={[styles.text, { color: fg }, action && { textAlign: 'left', flex: 1 }]}>{msg}</Text>
        {action ? (
          <Pressable
            onPress={() => { useToastStore.setState({ msg: null, action: undefined }); action.onPress(); }}
            hitSlop={12} accessibilityRole="button" accessibilityLabel={action.label}
            style={({ pressed }) => [styles.action, { borderColor: fg, opacity: pressed ? 0.6 : 1 }]}>
            <Text textBreakStrategy="simple" style={[styles.actionText, { color: fg }]}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: spacing.lg, right: spacing.lg, padding: spacing.md, borderRadius: radius.md, borderCurve: 'continuous', ...shadow, zIndex: 999 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { fontSize: 15, fontFamily: fonts.bodyBold, textAlign: 'center', flex: 1 },
  action: { minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1.5, justifyContent: 'center', flexShrink: 0 },
  // no flex here: on web "flex: 0" squeezed the Undo label into one letter per line
  actionText: { fontSize: 15, fontFamily: fonts.bodyBold, textAlign: 'center' },
});
