import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';
import { haptics } from '@/services/haptics';
import { colors } from '@/theme';

const tab = (icon: keyof typeof Ionicons.glyphMap, iconActive: keyof typeof Ionicons.glyphMap) =>
  ({ color, focused }: { color: string; focused: boolean }) => <Ionicons name={focused ? iconActive : icon} size={24} color={color} />;

export default function TabsLayout() {
  return (
    <Tabs
      screenListeners={{ tabPress: () => haptics.select() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, ...(Platform.OS === 'android' ? { height: 64, paddingBottom: 8 } : {}) },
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
