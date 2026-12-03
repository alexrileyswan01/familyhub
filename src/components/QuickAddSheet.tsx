import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/services/haptics';
import { colors, fonts, radius, scheme, spacing } from '@/theme';

type Action = { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; tint: string; href: string };

// Pastel tiles keep dark ink in both modes, like the mockup.
const ACTIONS: Action[] = [
  { icon: 'alarm-outline', title: 'Reminder', sub: 'Ping someone later', tint: '#FFE2D8', href: '/reminders?new=1' },
  { icon: 'calendar-outline', title: 'Event', sub: 'Add to the calendar', tint: '#E6E0FF', href: '/(tabs)/calendar?new=1' },
  { icon: 'heart-outline', title: 'Gift idea', sub: 'Save to a wishlist', tint: '#D6F2E4', href: '/(tabs)/gifting?new=idea' },
  { icon: 'sync-circle-outline', title: 'Gift swap', sub: 'Draw names', tint: '#FFF1C8', href: '/(tabs)/gifting?new=swap' },
];
const INK = '#2B2350';

/** Thumb-first "Add something" drawer, opened from the + in the middle of the tab bar. */
export function QuickAddSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const go = (href: string) => { haptics.tap(); onClose(); setTimeout(() => router.push(href as never), 180); };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(5,4,12,0.55)' : 'rgba(43,35,80,0.28)' }]}
        onPress={onClose} accessibilityLabel="Close" />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: 'hidden' }}
        accessibilityViewIsModal>
        <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={70} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(36,31,58,0.86)' : 'rgba(255,252,248,0.86)' }]} />
        <View style={{ padding: spacing.xl, paddingTop: spacing.md, paddingBottom: insets.bottom + spacing.xl }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.md }} />
          <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text, marginBottom: spacing.md }} accessibilityRole="header">Add something</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {ACTIONS.map((a) => (
              <Pressable key={a.title} onPress={() => go(a.href)} accessibilityRole="button" accessibilityLabel={`${a.title}: ${a.sub}`}
                style={({ pressed }) => ({ width: '48.5%', minHeight: 100, borderRadius: radius.md, padding: spacing.md, backgroundColor: a.tint,
                  justifyContent: 'space-between', opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                <Ionicons name={a.icon} size={26} color={INK} />
                <View>
                  <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: INK }}>{a.title}</Text>
                  <Text style={{ fontFamily: fonts.body, fontSize: 12, color: '#4A3F6E' }}>{a.sub}</Text>
                </View>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => go('/(tabs)/assistant')} accessibilityRole="button"
            style={({ pressed }) => ({ marginTop: 10, minHeight: 56, borderRadius: radius.md, backgroundColor: colors.accent, flexDirection: 'row',
              alignItems: 'center', justifyContent: 'center', gap: spacing.sm, opacity: pressed ? 0.85 : 1 })}>
            <Ionicons name="sparkles" size={20} color={colors.onAccent} />
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.onAccent }}>Ask the Family Helper</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
