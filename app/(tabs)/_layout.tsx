import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { QuickAddSheet } from '@/components/QuickAddSheet';
import { useBlur } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { colors, fonts, scheme } from '@/theme';

// The selected tab sits on a soft lavender pill (Sunset pastel design board).
const tab = (icon: keyof typeof Ionicons.glyphMap, iconActive: keyof typeof Ionicons.glyphMap) =>
  ({ color, focused }: { color: string; focused: boolean }) => (
    <View style={{ width: 46, height: 30, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? colors.tabPill : 'transparent' }}>
      <Ionicons name={focused ? iconActive : icon} size={22} color={color} />
    </View>
  );

// Our own tab label: Android measured the default one too narrow ("Ho…", "Tod…"), especially with
// the phone's larger text setting. A fixed-width, centered label with capped text scaling always fits.
const tabLabel = (title: string) => ({ color }: { color: string }) => (
  <Text numberOfLines={1} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit minimumFontScale={0.85}
    style={{ width: 68, textAlign: 'center', fontSize: 11, fontFamily: fonts.bodyBold, color, marginTop: 2 }}>
    {title}
  </Text>
);

const FADE = 32; // how far above the bar page content starts fading out

/**
 * Floating tab bar. The bar itself is solid (bright cards like the coral gift-swap banner used to show
 * through it), and behind it a page-colored backdrop with a soft fade on top fills the space around its
 * rounded corners, so scrolled content melts away before it reaches the bar instead of peeking past it.
 */
function GlassBar({ below }: { below: number }) {
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: -16, right: -16, top: -FADE, bottom: -below }}>
        <Svg width="100%" height={FADE}>
          <Defs>
            <LinearGradient id="tabFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={FADE} fill="url(#tabFade)" />
        </Svg>
        <View style={{ flex: 1, backgroundColor: colors.bg }} />
      </View>
      <View style={[StyleSheet.absoluteFill, { borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: colors.glassEdge }]}>
        {useBlur && <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={60} style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? '#1E1A2E' : '#FFFFFF' }]} />
      </View>
    </>
  );
}

/** The round coral + in the middle of the bar: opens the thumb-first "Add something" drawer. */
function PlusButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable onPress={() => { haptics.tap(); onPress(); }} accessibilityRole="button" accessibilityLabel="Add something"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({
          width: 54, height: 54, marginTop: 7, borderRadius: 27, backgroundColor: colors.primary,
          alignItems: 'center', justifyContent: 'center', transform: [{ rotate: open ? '45deg' : '0deg' }, { scale: pressed ? 0.94 : 1 }],
          shadowColor: colors.primary, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5,
        })}>
        <Ionicons name="add" size={32} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const insets = useSafeAreaInsets(); // keeps the bar above Android's own nav buttons / the iPhone home bar
  return (
    <>
      <Tabs
        safeAreaInsets={{ bottom: 0 }} // we place the bar ourselves; don't let it add padding that pushes labels down
        screenListeners={{ tabPress: () => haptics.select() }}
        screenOptions={{
          headerShown: false,
          animation: 'fade', // switching sections cross-fades quietly: no sliding or shaking
          lazy: false, // build every section at launch so the first tap on Calendar or Gifting is instant
          tabBarHideOnKeyboard: true, // get the floating bar out of the way while typing
          tabBarActiveTintColor: colors.tabActive,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarBackground: () => <GlassBar below={insets.bottom + 12} />,
          tabBarStyle: {
            position: 'absolute', marginHorizontal: 16, bottom: insets.bottom + 12,
            height: 72, paddingBottom: 8, paddingTop: 8, borderRadius: 28, borderTopWidth: 0,
            backgroundColor: 'transparent', elevation: 0,
            shadowColor: colors.shadowColor, shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 10 },
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarLabel: tabLabel('Home'), tabBarIcon: tab('home-outline', 'home') }} />
        <Tabs.Screen name="calendar" options={{ title: 'Today', tabBarLabel: tabLabel('Today'), tabBarIcon: tab('calendar-outline', 'calendar') }} />
        <Tabs.Screen name="add" options={{ title: 'Add', tabBarButton: () => <PlusButton open={sheetOpen} onPress={() => setSheetOpen(true)} /> }} />
        <Tabs.Screen name="gifting" options={{ title: 'Gifting', tabBarLabel: tabLabel('Gifting'), tabBarIcon: tab('gift-outline', 'gift') }} />
        <Tabs.Screen name="games" options={{ title: 'Games', tabBarLabel: tabLabel('Games'), tabBarIcon: tab('game-controller-outline', 'game-controller') }} />
        {/* Helper lives in the + drawer now; the screen stays reachable, just not as a tab. */}
        <Tabs.Screen name="assistant" options={{ title: 'Helper', href: null }} />
      </Tabs>
      {/* A solid strip under the floating bar, so scrolled content never shows in the phone's own navigation area. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom + 12, backgroundColor: colors.bg }} />
      <QuickAddSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
}
