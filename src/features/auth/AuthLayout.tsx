import React, { createContext, ReactNode, useContext } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepFieldVisible, useKeyboardHeight } from '@/components/ui';
import { OrbitMark } from '@/components/MerrilyLogo';
import { HeroArt, hero } from '@/features/home/HomeHero';
import { colors, fonts, spacing } from '@/theme';

/**
 * How roomy the sign-in / family-setup page is on this screen.
 * - compact: shorter phones (under ~880dp tall). Tighter hero and sheet spacing.
 * - short: small phones (under ~780dp tall). Also hides the hero subtitle and uses a smaller headline,
 *   so the whole form fits on one screen without scrolling.
 */
export type AuthDensity = { compact: boolean; short: boolean };
const DensityContext = createContext<AuthDensity>({ compact: false, short: false });
export const useAuthDensity = () => useContext(DensityContext);

/**
 * Sunset pastel layout for sign-in and family setup, matching Home: the drifting sunset sky
 * with the orbit mark, the Merrily wordmark and the title, then a paper sheet that overlaps it for the form.
 * The sky is kept short and adapts to the screen height, so the form below fits on one screen.
 */
export function AuthLayout({ title, sub, children, heroExtra }: { title: string; sub: string; children: ReactNode; heroExtra?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // While typing, the sky folds down to just the Merrily row so the field stays above the keyboard.
  const keyboard = useKeyboardHeight();
  const typing = keyboard > 0;
  // Scrolls the field you tapped (the code box, the family name) just above the keyboard.
  const keepVisible = useKeepFieldVisible();

  const density: AuthDensity = { compact: height < 880, short: height < 780 };
  const { compact, short } = density;
  // Old hero: at least 380dp and 52% of the screen (about 476dp on a 915dp phone). Now a short band that grows a little on tall phones.
  const heroHeight = short ? 168 : compact ? 196 : Math.min(290, Math.round(height * 0.3));
  const markSize = short ? 34 : compact ? 38 : 42;

  return (
    <DensityContext.Provider value={density}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView {...keepVisible} contentContainerStyle={{ flexGrow: 1, paddingBottom: typing ? keyboard + spacing.xl : insets.bottom + (compact ? spacing.md : spacing.lg) }} keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
          {/* The sky runs up behind the clock. */}
          <View style={{ minHeight: typing ? undefined : heroHeight, justifyContent: 'space-between', paddingTop: insets.top + (compact ? spacing.sm : spacing.md),
            paddingHorizontal: 24, paddingBottom: typing ? 40 : compact ? 36 : 44, backgroundColor: hero.sky[0], overflow: 'hidden' }}>
            <HeroArt sunScale={compact ? 0.7 : 0.8} hillsDrop={0.3} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <OrbitMark size={markSize} spin monogram={hero.text} />
              <Text textBreakStrategy="simple" style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: compact ? 20 : 22, paddingRight: 4, color: hero.text }}>Merrily</Text>
            </View>
            {!typing && <View style={{ marginTop: short ? 8 : compact ? 12 : 16 }}>
              <Text textBreakStrategy="simple" accessibilityRole="header"
                style={{ fontFamily: fonts.displayMedium, fontSize: short ? 28 : compact ? 30 : 34, lineHeight: short ? 32 : compact ? 34 : 38, letterSpacing: -0.6, color: hero.text }}>
                {title}
              </Text>
              {!short && <Text textBreakStrategy="simple" numberOfLines={2} style={{ marginTop: 4, maxWidth: 320, fontFamily: fonts.body, fontSize: compact ? 14 : 15, lineHeight: compact ? 19 : 21, color: hero.muted }}>
                {sub}
              </Text>}
              {heroExtra}
            </View>}
          </View>

          <View style={{ flexGrow: 1, marginTop: -24, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous',
            backgroundColor: colors.bg, paddingHorizontal: spacing.lg, paddingTop: short ? spacing.md : compact ? spacing.lg : spacing.xl }}>
            {children}
          </View>
        </ScrollView>
      </View>
    </DensityContext.Provider>
  );
}

/** A section heading inside the sheet: same airy type as the hero, in ink. */
export function SheetTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  const { compact, short } = useAuthDensity();
  return (
    <View style={{ marginBottom: short ? spacing.sm : compact ? 10 : spacing.md }}>
      <Text textBreakStrategy="simple" accessibilityRole="header" style={{ fontFamily: fonts.displayMedium, fontSize: 22, color: colors.text }}>{children}</Text>
      {sub ? <Text textBreakStrategy="simple" style={{ marginTop: short ? 2 : 4, fontFamily: fonts.body, fontSize: short ? 14 : 15, lineHeight: short ? 19 : 21, color: colors.textMuted }}>{sub}</Text> : null}
    </View>
  );
}
