import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBlur } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { colors, fonts, radius, scheme, spacing } from '@/theme';

type Action = { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; tint: string; href: string };

// The one place to add things. Soft sunset pastel tiles (lavender, peach, apricot, mint) keep dark ink in both modes.
const ACTIONS: Action[] = [
  { icon: 'calendar-outline', title: 'Event', sub: 'Add to the family calendar', tint: '#E6E0FF', href: '/(tabs)/plan?new=event' },
  { icon: 'alarm-outline', title: 'To-do', sub: 'Remind someone later', tint: '#FFE2D8', href: '/(tabs)/plan?new=todo' },
  { icon: 'heart-outline', title: 'Gift idea', sub: 'Save to a wishlist', tint: '#FFEBDD', href: '/(tabs)/gifting?new=idea' },
  { icon: 'sync-circle-outline', title: 'Gift exchange', sub: 'Draw names, for any occasion', tint: '#D6F2E4', href: '/(tabs)/gifting?new=swap' },
];
const INK = '#2B2350';

/** Thumb-first "Add something" drawer, opened from the + in the middle of the tab bar. */
export function QuickAddSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const go = (href: string) => { haptics.tap(); onClose(); setTimeout(() => router.push(href as never), 180); };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(8,6,16,0.55)' : 'rgba(43,35,80,0.28)' }]}
        onPress={onClose} accessibilityLabel="Close" />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: 'hidden' }}
        accessibilityViewIsModal>
        {useBlur && <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={70} style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(30,26,46,0.92)' : 'rgba(251,248,255,0.90)' }]} />
        <View style={{ padding: spacing.xl, paddingTop: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.md }} />
          <Text textBreakStrategy="simple" style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text, marginBottom: spacing.md }} accessibilityRole="header">Add something</Text>
          <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: scheme === 'dark' ? colors.surface : '#FFFFFF', paddingHorizontal: spacing.md }}>
            {ACTIONS.map((a, i) => (
              <Pressable key={a.title} onPress={() => go(a.href)} accessibilityRole="button" accessibilityLabel={`${a.title}: ${a.sub}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: 10, opacity: pressed ? 0.7 : 1,
                  borderTopWidth: i ? 1 : 0, borderTopColor: colors.border })}>
                <View style={{ width: 44, height: 44, borderRadius: 14, borderCurve: 'continuous', backgroundColor: a.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={a.icon} size={22} color={INK} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text }}>{a.title}</Text>
                  <Text textBreakStrategy="simple" style={{ fontFamily: fonts.body, fontSize: 13, color: colors.textMuted }}>{a.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => go('/(tabs)/assistant')} accessibilityRole="button"
            style={({ pressed }) => ({ marginTop: 12, minHeight: 56, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
              backgroundColor: scheme === 'dark' ? colors.surface : '#FFFFFF', flexDirection: 'row',
              alignItems: 'center', justifyContent: 'center', gap: spacing.sm, opacity: pressed ? 0.85 : 1 })}>
            <Ionicons name="sparkles" size={20} color={colors.plum} />
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text }}>Ask the Family Helper</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
