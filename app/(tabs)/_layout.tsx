import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import type { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Easing, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { BottomTabBar } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { QuickAddSheet } from '@/components/QuickAddSheet';
import { BouncyTabIcon, GlidingPill, MeasuredTabButton, PillTarget, PlusButton, TabPillProvider, useTabBarRef } from '@/components/TabMotion';
import { useBlur } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { colors, fonts, scheme } from '@/theme';

// The selected tab sits on a soft lavender pill that glides between tabs (see TabMotion).
const tab = (icon: keyof typeof Ionicons.glyphMap, iconActive: keyof typeof Ionicons.glyphMap) =>
  ({ color, focused }: { color: string; focused: boolean }) => (
    <BouncyTabIcon icon={icon} iconActive={iconActive} color={color} focused={focused} />
  );
const measuredTab = (name: string) => (props: BottomTabBarButtonProps) => <MeasuredTabButton name={name} {...props} />;

// Our own tab label: Android measured the default one too narrow ("Ho…", "Gif…"), especially with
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
  const barRef = useTabBarRef();
  return (
    <View ref={barRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill}>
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
      <GlidingPill />
    </View>
  );
}

const TAB_SCREENS = new Set(['index', 'plan', 'gifting', 'games']);

export default function TabsLayout() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets(); // keeps the bar above Android's own nav buttons / the iPhone home bar
  return (
    <TabPillProvider>
      <Tabs
        safeAreaInsets={{ bottom: 0 }} // we place the bar ourselves; don't let it add padding that pushes labels down
        tabBar={(props) => {
          const route = props.state.routes[props.state.index];
          return (
            <>
              <PillTarget name={TAB_SCREENS.has(route.name) ? route.name : undefined} />
              <BottomTabBar {...props} />
            </>
          );
        }}
        screenListeners={({ navigation }) => ({
          // One light tick when you switch to a different tab (not when re-tapping the one you're on).
          tabPress: () => { if (!navigation.isFocused()) haptics.tab(); },
        })}
        screenOptions={{
          headerShown: false,
          // Switching sections cross-fades quietly: no sliding or shaking. About 230ms (was the 150ms default).
          // With the phone's reduce-motion setting on, tabs switch instantly.
          animation: reduced ? 'none' : 'fade',
          transitionSpec: {
            animation: 'timing',
            config: { duration: 230, easing: Easing.out(Easing.cubic) },
          },
          lazy: false, // build every section at launch so the first tap on Plan or Gifts is instant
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
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarLabel: tabLabel('Home'), tabBarIcon: tab('home-outline', 'home'), tabBarButton: measuredTab('index') }} />
        <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarLabel: tabLabel('Plan'), tabBarIcon: tab('calendar-outline', 'calendar'), tabBarButton: measuredTab('plan') }} />
        <Tabs.Screen name="add" options={{ title: 'Add', tabBarButton: () => <PlusButton open={sheetOpen} onPress={() => setSheetOpen(true)} /> }} />
        <Tabs.Screen name="gifting" options={{ title: 'Gifts', tabBarLabel: tabLabel('Gifts'), tabBarIcon: tab('gift-outline', 'gift'), tabBarButton: measuredTab('gifting') }} />
        <Tabs.Screen name="games" options={{ title: 'Games', tabBarLabel: tabLabel('Games'), tabBarIcon: tab('game-controller-outline', 'game-controller'), tabBarButton: measuredTab('games') }} />
        {/* Helper lives in the + drawer now; the screen stays reachable, just not as a tab. */}
        <Tabs.Screen name="assistant" options={{ title: 'Helper', href: null }} />
      </Tabs>
      {/* A solid strip under the floating bar, so scrolled content never shows in the phone's own navigation area. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom + 12, backgroundColor: colors.bg }} />
      <QuickAddSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} />
    </TabPillProvider>
  );
}
