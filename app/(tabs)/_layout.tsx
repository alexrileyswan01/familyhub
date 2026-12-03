import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { QuickAddSheet } from '@/components/QuickAddSheet';
import { haptics } from '@/services/haptics';
import { colors, fonts, glassTint, scheme } from '@/theme';

const tab = (icon: keyof typeof Ionicons.glyphMap, iconActive: keyof typeof Ionicons.glyphMap) =>
  ({ color, focused }: { color: string; focused: boolean }) => <Ionicons name={focused ? iconActive : icon} size={24} color={color} />;

/** Floating Liquid Glass tab bar: frosted, rounded, lifted off the bottom edge. */
function GlassBar() {
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius: 34, overflow: 'hidden', borderWidth: 1, borderColor: colors.glassEdge }]}>
      <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={60}
        experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: glassTint('clear') }]} />
    </View>
  );
}

/** The raised coral + in the middle of the bar: opens the thumb-first "Add something" drawer. */
function PlusButton({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable onPress={() => { haptics.tap(); onPress(); }} accessibilityRole="button" accessibilityLabel="Add something"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({
          width: 62, height: 62, marginTop: -26, borderRadius: 31, backgroundColor: colors.primary, borderWidth: 4, borderColor: colors.bg,
          alignItems: 'center', justifyContent: 'center', transform: [{ rotate: open ? '45deg' : '0deg' }, { scale: pressed ? 0.94 : 1 }],
          shadowColor: colors.primary, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 6,
        })}>
        <Ionicons name="add" size={32} color={colors.white} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const [sheetOpen, setSheetOpen] = useState(false);
  return (
    <>
      <Tabs
        screenListeners={{ tabPress: () => haptics.select() }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: { fontSize: 11, fontFamily: fonts.bodyBold },
          tabBarBackground: () => <GlassBar />,
          tabBarStyle: {
            position: 'absolute', left: 16, right: 16, bottom: Platform.OS === 'ios' ? 28 : 16,
            height: 68, paddingBottom: 8, paddingTop: 6, borderRadius: 34, borderTopWidth: 0,
            backgroundColor: 'transparent', elevation: 0,
            shadowColor: colors.shadowColor, shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 10 },
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tab('home-outline', 'home') }} />
        <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: tab('calendar-outline', 'calendar') }} />
        <Tabs.Screen name="add" options={{ title: 'Add', tabBarButton: () => <PlusButton open={sheetOpen} onPress={() => setSheetOpen(true)} /> }} />
        <Tabs.Screen name="gifting" options={{ title: 'Gifting', tabBarIcon: tab('gift-outline', 'gift') }} />
        <Tabs.Screen name="games" options={{ title: 'Games', tabBarIcon: tab('game-controller-outline', 'game-controller') }} />
        {/* Helper lives in the + drawer now; the screen stays reachable, just not as a tab. */}
        <Tabs.Screen name="assistant" options={{ title: 'Helper', href: null }} />
      </Tabs>
      <QuickAddSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
}
