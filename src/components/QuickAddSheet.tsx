import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, ReduceMotion, cancelAnimation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBlur } from '@/components/ui';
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

const OPEN_MS = 280;
const CLOSE_MS = 220;
const OUT = Easing.out(Easing.cubic);
const IN = Easing.in(Easing.cubic);

/**
 * Thumb-first "Add something" drawer, opened from the + in the middle of the tab bar.
 * It's drawn in the app itself (not an Android Modal window), so every way out works the same everywhere:
 * swipe it down (it follows your finger, then slides away or eases back into place, no bounce), tap the handle, tap the dimmed
 * area above it, or press the phone's Back button / gesture. The parent just flips "visible"; the + reverses with it.
 * The slide and fade also play with reduce-motion on (they are plain movement, not bounces).
 */
export function QuickAddSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0); // 0 = hidden, 1 = open
  const drag = useSharedValue(0); // finger offset while swiping down
  const sheetH = useSharedValue(Math.round(screenH * 0.6));

  // Navigate just after the close slide finishes, so the new screen never starts under a half-closed sheet.
  // One action per opening: a quick double tap can't push two screens. The timer is cleared if the tabs unmount.
  const went = useRef(false);
  const goTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(goTimer.current), []);
  const go = (href: string) => {
    if (went.current) return;
    went.current = true;
    onClose();
    goTimer.current = setTimeout(() => router.push(href as never), CLOSE_MS + 10);
  };

  useEffect(() => {
    if (visible) {
      went.current = false;
      cancelAnimation(drag);
      drag.value = 0;
      setMounted(true);
      progress.value = withTiming(1, { duration: OPEN_MS, easing: OUT, reduceMotion: ReduceMotion.Never });
    } else {
      progress.value = withTiming(0, { duration: CLOSE_MS, easing: IN, reduceMotion: ReduceMotion.Never }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [visible, progress, drag]);

  // Android Back button / gesture closes the drawer first, instead of leaving the screen behind it.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [visible, onClose]);

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-30, 30])
    .onBegin(() => { cancelAnimation(drag); })
    .onUpdate((e) => { drag.value = e.translationY > 0 ? e.translationY : e.translationY * 0.12; })
    .onEnd((e) => {
      if (e.translationY > 90 || e.velocityY > 800) {
        runOnJS(onClose)(); // flips visible: the + turns back and the sheet slides the rest of the way down
      } else {
        drag.value = withTiming(0, { duration: 200, easing: OUT, reduceMotion: ReduceMotion.Never });
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * sheetH.value + drag.value }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * interpolate(drag.value, [0, sheetH.value], [1, 0.2], 'clamp'),
  }));

  if (!mounted) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 100 }]} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(8,6,16,0.55)' : 'rgba(43,35,80,0.28)' }, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View onLayout={(e) => { sheetH.value = e.nativeEvent.layout.height; }}
          style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 34, borderTopRightRadius: 34, overflow: 'hidden' }, sheetStyle]}
          accessibilityViewIsModal>
          {useBlur && <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={70} style={StyleSheet.absoluteFill} />}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(30,26,46,0.92)' : 'rgb(251,248,255)' }]} />
          <View style={{ padding: spacing.xl, paddingTop: 0, paddingBottom: insets.bottom + spacing.xl }}>
            <Pressable onPress={onClose} hitSlop={{ left: 60, right: 60, bottom: 6 }} accessibilityRole="button" accessibilityLabel="Close" accessibilityHint="Swipe down or tap to close"
              style={{ alignSelf: 'stretch', alignItems: 'center', paddingTop: 20, paddingBottom: 20 }}>{/* real padding (45dp row): slop above the sheet's top edge wouldn't register */}
              <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
            </Pressable>
          <Text textBreakStrategy="simple" style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text, marginBottom: spacing.md }} accessibilityRole="header">Add something</Text>
          <View style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: scheme === 'dark' ? colors.surface : '#FFFFFF', paddingHorizontal: spacing.md }}>
            {ACTIONS.map((a, i) => (
              <Pressable key={a.title} onPress={() => go(a.href)} accessibilityRole="button" accessibilityLabel={`${a.title}: ${a.sub}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: 10, opacity: pressed ? 0.7 : 1,
                  borderTopWidth: i ? 1 : 0, borderTopColor: colors.border })}>
                <View style={{ width: 44, height: 44, borderRadius: radius.sm, borderCurve: 'continuous', backgroundColor: a.tint, alignItems: 'center', justifyContent: 'center' }}>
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
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
