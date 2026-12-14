import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui';
import { OrbitMark } from '@/components/MerrilyLogo';
import { HeroArt, hero } from '@/features/home/HomeHero';
import { useAppStore } from '@/store/appStore';
import { useWelcomeSeen } from '@/store/welcomeSeen';
import { colors, fonts, spacing, type } from '@/theme';
import { FamilySnap } from './familySnap/FamilySnap';

/**
 * First open only: the family snap on the sunset sky, "Welcome home." and three ways in.
 * "Get started" and "I have a family code" open the existing sign-in screen (pushed on top, so back returns here);
 * after either tap this phone goes straight to sign-in from then on. Client-only: no auth changes.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const markSeen = useWelcomeSeen((s) => s.markSeen);
  const loadSample = useAppStore((s) => s.loadSampleFamily);
  const short = height < 780;
  const compact = height < 880;
  const photo = short ? 236 : compact ? 268 : 292;

  const getStarted = () => { markSeen(); router.push('/(auth)/sign-in'); };
  const familyCode = () => { markSeen(); router.push({ pathname: '/(auth)/sign-in', params: { mode: 'family-code' } }); };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, overflow: 'hidden' }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + spacing.md }} showsVerticalScrollIndicator={false} bounces={false}>
        <View style={{ paddingTop: insets.top + (compact ? spacing.sm : spacing.md), paddingBottom: short ? 44 : 56, backgroundColor: hero.sky[0], overflow: 'hidden' }}>
          <HeroArt sunScale={0.6} hillsDrop={0.45} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 24 }}>
            <OrbitMark size={short ? 34 : 40} spin monogram={hero.text} />
            <Text textBreakStrategy="simple" style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: short ? 20 : 22, paddingRight: 4, color: hero.text }}>Merrily</Text>
          </View>
          <View style={{ marginTop: short ? 12 : 22 }}><FamilySnap width={photo} /></View>
        </View>
        <View style={{ flex: 1, marginTop: -26, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', backgroundColor: colors.bg,
          paddingHorizontal: 24, paddingTop: short ? 18 : 24 }}>
          <Text textBreakStrategy="simple" accessibilityRole="header"
            style={{ fontFamily: fonts.displayMedium, fontSize: short ? 28 : 34, lineHeight: short ? 32 : 38, letterSpacing: -0.6, color: colors.text, textAlign: 'center' }}>
            Welcome home.
          </Text>
          {!short && (
            <Text textBreakStrategy="simple" style={{ marginTop: 8, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.textMuted, textAlign: 'center' }}>
              Birthdays, reminders, gifts and games for the whole family, all in one warm place.
            </Text>
          )}
          <View style={{ height: short ? 14 : 20 }} />
          <Button label="Get started" icon="arrow-forward" onPress={getStarted} />
          <Button variant="secondary" label="I have a family code" icon="people-outline" onPress={familyCode} style={{ marginTop: spacing.sm }} />
          <Pressable onPress={() => { markSeen(); loadSample(); }} accessibilityRole="button" accessibilityHint="Opens the Rivera family demo. It stays on this phone only." hitSlop={6}
            style={({ pressed }) => ({ minHeight: 48, marginTop: spacing.xs, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Text textBreakStrategy="simple" style={[type.small, { fontSize: 14 }]}>
              Just looking? <Text style={{ fontFamily: fonts.bodyBold, color: colors.primaryDark }}>Try the sample family →</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
