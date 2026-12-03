import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from '@/components/Toast';
import { initNotifications } from '@/services/notificationService';
import { useAppStore } from '@/store/appStore';
import { colors } from '@/theme';

function useAuthGate() {
  const segments = useSegments();
  const router = useRouter();
  const hydrated = useAppStore((s) => s.hydrated);
  const userId = useAppStore((s) => s.currentUserId);
  const hasFamily = useAppStore((s) => Boolean(s.family && userId && s.family.memberIds.includes(userId)));

  useEffect(() => {
    if (!hydrated) return;
    const inAuth = segments[0] === '(auth)';
    const inJoin = segments[0] === 'join';
    if (!userId && !inAuth) router.replace('/(auth)/sign-in');
    else if (userId && !hasFamily && !inJoin && segments[1] !== 'family-setup') router.replace('/(auth)/family-setup');
    else if (userId && hasFamily && inAuth) router.replace('/(tabs)');
  }, [hydrated, userId, hasFamily, segments, router]);

  return hydrated;
}

export default function RootLayout() {
  const ready = useAuthGate();
  useEffect(() => { initNotifications(); }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        {/* Always mount the navigator (expo-router requires it before any redirect); cover it while hydrating. */}
        <Stack screenOptions={{
          headerTintColor: colors.primaryDark, headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false, headerTitleStyle: { color: colors.text, fontWeight: '700' },
          contentStyle: { backgroundColor: colors.bg }, headerBackButtonDisplayMode: 'minimal',
        }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="family" options={{ title: 'Family' }} />
          <Stack.Screen name="reminders" options={{ title: 'Reminders' }} />
          <Stack.Screen name="connected-accounts" options={{ title: 'Connected Stores' }} />
          <Stack.Screen name="gifting/[groupId]" options={{ title: '' }} />
          <Stack.Screen name="shuffle/[groupId]" options={{ title: 'Gift Exchange Shuffle' }} />
          <Stack.Screen name="games/trivia" options={{ title: 'Family Trivia' }} />
          <Stack.Screen name="games/memory" options={{ title: 'Memory Match' }} />
          <Stack.Screen name="games/emoji" options={{ title: 'Emoji Guess' }} />
          <Stack.Screen name="join/[code]" options={{ title: 'Join a family' }} />
        </Stack>
        {!ready && (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        )}
        <ToastHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
