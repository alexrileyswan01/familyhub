import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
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

export default function TabsLayout() {
  return (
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
      <Tabs.Screen name="gifting" options={{ title: 'Gifting', tabBarIcon: tab('gift-outline', 'gift') }} />
      <Tabs.Screen name="assistant" options={{ title: 'Helper', tabBarIcon: tab('sparkles-outline', 'sparkles') }} />
      <Tabs.Screen name="games" options={{ title: 'Games', tabBarIcon: tab('game-controller-outline', 'game-controller') }} />
    </Tabs>
  );
}
