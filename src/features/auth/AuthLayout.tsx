import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '@/components/ui';
import { HeroArt, hero, HouseMark } from '@/features/home/HomeHero';
import { colors, fonts, spacing } from '@/theme';

/**
 * Golden hour layout for sign-in and family setup, matching Home: the drifting navy evening sky
 * with the house mark and a big airy title, then a paper sheet that overlaps it for the form.
 */
export function AuthLayout({ title, sub, children, heroExtra }: { title: string; sub: string; children: ReactNode; heroExtra?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // While typing, the sky folds down to just the FamilyHub row so the field stays above the keyboard.
  const keyboard = useKeyboardHeight();
  const typing = keyboard > 0;
  const scroll = useRef<ScrollView>(null);
  useEffect(() => { if (typing) scroll.current?.scrollTo({ y: 0, animated: false }); }, [typing]);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {focused && <StatusBar style="light" />}
      <ScrollView ref={scroll} contentContainerStyle={{ flexGrow: 1, paddingBottom: (typing ? keyboard : insets.bottom) + spacing.xl }} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        {/* The sky runs up behind the clock, and is tall enough that the form sits in the lower half, near your thumb. */}
        <View style={{ minHeight: typing ? undefined : Math.max(380, height * 0.52), justifyContent: 'space-between', paddingTop: insets.top + spacing.lg, paddingHorizontal: 24, paddingBottom: typing ? 48 : 64, backgroundColor: hero.sky[1], overflow: 'hidden' }}>
          <HeroArt />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <HouseMark size={36} />
            <Text textBreakStrategy="simple" style={{ fontFamily: fonts.semibold, fontSize: 17, letterSpacing: 0.2, color: hero.text }}>FamilyHub</Text>
          </View>
          {!typing && <View style={{ marginTop: 40 }}>
            <Text textBreakStrategy="simple" accessibilityRole="header"
              style={{ fontFamily: fonts.light, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: hero.text }}>
              {title}
            </Text>
            <Text textBreakStrategy="simple" style={{ marginTop: 10, maxWidth: 320, fontFamily: fonts.light, fontSize: 16, lineHeight: 22, color: hero.muted }}>
              {sub}
            </Text>
            {heroExtra}
          </View>}
        </View>

        <View style={{ flexGrow: 1, marginTop: -28, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous',
          backgroundColor: colors.bg, paddingHorizontal: spacing.lg, paddingTop: spacing.xl }}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

/** A section heading inside the sheet: same airy type as the hero, in ink. */
export function SheetTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text textBreakStrategy="simple" accessibilityRole="header" style={{ fontFamily: fonts.semibold, fontSize: 22, color: colors.text }}>{children}</Text>
      {sub ? <Text textBreakStrategy="simple" style={{ marginTop: 4, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.textMuted }}>{sub}</Text> : null}
    </View>
  );
}
