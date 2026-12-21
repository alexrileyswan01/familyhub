import { Fredoka_600SemiBold, Fredoka_700Bold } from '@expo-google-fonts/fredoka';
import { Nunito_300Light, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold } from '@expo-google-fonts/nunito';
import { useFonts } from 'expo-font';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, useColorScheme, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from '@/components/Toast';
import { MerrilyIntro } from '@/components/MerrilyLogo';
import { useCloudSync } from '@/services/cloud/useCloudSync';
import { initNotifications } from '@/services/notificationService';
import { useEventAlerts } from '@/services/useEventAlerts';
import { useAppStore, useThemePreference } from '@/store/appStore';
import { useWelcomeSeen } from '@/store/welcomeSeen';
import { applyTheme, colors, resolveScheme } from '@/theme';

function useAuthGate(layoutSettled: boolean) {
  const segments = useSegments();
  const router = useRouter();
  // Don't redirect until the root navigator has mounted, or expo-router throws
  // "Attempted to navigate before mounting the Root Layout component".
  const navReady = Boolean(useRootNavigationState()?.key);
  const hydrated = useAppStore((s) => s.hydrated);
  // First open shows the welcome screen once; after that, signed-out people land on the sign-in form.
  const welcomeHydrated = useWelcomeSeen((s) => s.hydrated);
  const welcomeSeen = useWelcomeSeen((s) => s.seen);
  const userId = useAppStore((s) => s.currentUserId);
  const hasFamily = useAppStore((s) => Boolean(s.family && userId && s.family.memberIds.includes(userId)));

  useEffect(() => {
    // Wait for saved data, the navigator, and the font remount below, then redirect on the next tick
    // so the freshly mounted Stack is in place before we navigate.
    if (!hydrated || !welcomeHydrated || !navReady || !layoutSettled) return;
    const inAuth = segments[0] === '(auth)';
    const inJoin = segments[0] === 'join';
    // Settings (sign out, delete account) is reachable before joining a family too.
    const inAccount = segments[0] === 'delete-account' || segments[0] === 'settings';
    const t = setTimeout(() => {
      if (!userId && !inAuth && !inJoin) router.replace(welcomeSeen ? '/(auth)/sign-in' : '/(auth)/welcome'); // a join link can sign in with its code
      else if (userId && !hasFamily && !inJoin && !inAccount && (segments as string[])[1] !== 'family-setup') router.replace('/(auth)/family-setup');
      else if (userId && hasFamily && inAuth) router.replace('/(tabs)');
    }, 0);
    return () => clearTimeout(t);
  }, [hydrated, welcomeHydrated, welcomeSeen, navReady, layoutSettled, userId, hasFamily, segments, router]);

  return hydrated && welcomeHydrated;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Fredoka_600SemiBold, Fredoka_700Bold, Nunito_300Light, Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  const ready = useAuthGate(fontsLoaded || Boolean(fontError));
  useCloudSync();
  useEventAlerts();
  const pref = useThemePreference();
  const scheme = resolveScheme(pref, useColorScheme());
  applyTheme(scheme); // swap the live palette before any child renders
  useEffect(() => { initNotifications(); }, []);
  // The window behind the app (seen during transitions and the keyboard) follows the theme too.
  useEffect(() => { SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined); }, [scheme]);

  // The Merrily intro stays up while the app loads, and for at least 1.4 seconds so it never just flickers.
  const openedAt = useRef(Date.now());
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    if (!ready || !fontsLoaded) return;
    const t = setTimeout(() => setIntroDone(true), Math.max(0, 1400 - (Date.now() - openedAt.current)));
    return () => clearTimeout(t);
  }, [ready, fontsLoaded]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {/* key = scheme: switching Light/Dark remounts the screens so every color updates at once.
            Fonts too: Android measures text once, so text laid out before the fonts arrive gets cut off
            ("Email me a"). Remounting when they load makes every label re-measure in the right font. */}
        <View key={`${scheme}-${fontsLoaded ? 'f' : 'nf'}`} style={{ flex: 1 }}>
          <Stack screenOptions={{
            headerTintColor: colors.primaryDark, headerStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false, headerTitleStyle: { color: colors.text, fontFamily: 'Nunito_700Bold' },
            contentStyle: { backgroundColor: colors.bg }, headerBackButtonDisplayMode: 'minimal',
            // One calm, consistent page transition on both phones: slide in from the side, swipe back to return.
            // On Android 'slide_from_right' is the native ~400ms slide ('ios_from_right' is only ~200ms, easy to miss).
            animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right', gestureEnabled: true,
          }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="family" options={{ title: '' }} />
            <Stack.Screen name="settings" options={{ title: '' }} />
            <Stack.Screen name="delete-account" options={{ title: 'Delete account' }} />
            {/* Old addresses that only redirect to the Plan tab. They show nothing, so they skip the slide: sliding an empty page in and straight back out would look like a flicker. */}
            <Stack.Screen name="reminders" options={{ headerShown: false, animation: 'none' }} />
            <Stack.Screen name="calendar" options={{ headerShown: false, animation: 'none' }} />
            <Stack.Screen name="today" options={{ headerShown: false, animation: 'none' }} />
            <Stack.Screen name="connected-accounts" options={{ title: 'Connected stores' }} />
            <Stack.Screen name="gifting/[groupId]" options={{ title: '' }} />
            <Stack.Screen name="shuffle/[groupId]" options={{ headerShown: false }} />
            <Stack.Screen name="games/trivia" options={{ title: 'Family Trivia' }} />
            <Stack.Screen name="games/memory" options={{ title: 'Memory Match' }} />
            <Stack.Screen name="games/emoji" options={{ title: 'Emoji Guess' }} />
            <Stack.Screen name="join/[code]" options={{ title: 'Join a family' }} />
            {/* Unknown addresses: our own calm page instead of Expo's default, without a header. */}
            <Stack.Screen name="+not-found" options={{ headerShown: false }} />
          </Stack>
        </View>
        {!introDone && (
          <Animated.View exiting={FadeOut.duration(350)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <MerrilyIntro dark={scheme === 'dark'} showWord={fontsLoaded} />
          </Animated.View>
        )}
        <ToastHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
