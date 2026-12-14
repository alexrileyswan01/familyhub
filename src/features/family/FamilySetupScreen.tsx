import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Field, Segmented } from '@/components/ui';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { cleanCode } from '@/utils/id';
import { toast } from '@/components/Toast';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, fonts, spacing, type } from '@/theme';

type Mode = 'create' | 'join';

/**
 * One step: your name, then either start a family or join one with a code (a toggle, not two
 * forms). The sample family is one quiet link. Sign out and account deletion live in Settings;
 * a small "Not you? Sign out" stays here so nobody gets stuck on the wrong account.
 */
export default function FamilySetupScreen() {
  const router = useRouter();
  const user = useCurrentUser();
  const { createFamilyCloud, joinFamilyCloud, loadSampleFamily, signOut } = useAppStore();
  const [mode, setMode] = useState<Mode>('create');
  const [myName, setMyName] = useState(user?.name ?? '');
  const [familyName, setFamilyName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    const err = await createFamilyCloud(familyName.trim(), myName.trim());
    setBusy(false);
    if (err) toast(err, 'warn'); else toast('Your family space is ready! Invite everyone from Family.', 'success');
  };
  const join = async () => {
    setBusy(true);
    const err = await joinFamilyCloud(code, myName.trim());
    setBusy(false);
    if (err) toast(err, 'warn'); else toast('Welcome to the family! 🎉', 'success');
  };

  return (
    <AuthLayout title="Let’s set up your family" sub={user?.email ? `Signed in as ${user.email}. One quick step and you’re in.` : 'One quick step and you’re in.'}>
      <Field label="Your name" value={myName} onChangeText={setMyName} placeholder="e.g. Maria" autoComplete="name" />
      <Segmented value={mode} onChange={setMode} options={[{ id: 'create', label: 'Start a family' }, { id: 'join', label: 'I have a code' }]} />
      {mode === 'create' ? (
        <>
          <Field label="Family name" value={familyName} onChangeText={setFamilyName} placeholder="The Rivera Family" />
          <Button label="Create family space" icon="home-outline" loading={busy} disabled={!familyName.trim() || !myName.trim() || busy} onPress={create} />
          <Text textBreakStrategy="simple" style={[type.small, { marginTop: spacing.sm }]}>You’ll be the admin and can invite everyone next.</Text>
        </>
      ) : (
        <>
          <Field label="Family or invite code" value={code} onChangeText={(t) => setCode(cleanCode(t))}
            placeholder="e.g. 7F3K2QHM" autoCapitalize="characters" autoCorrect={false} maxLength={8} />
          <Button label="Join family" icon="people-outline" disabled={code.length < 6 || !myName.trim() || busy} loading={busy} onPress={join} />
        </>
      )}

      <Pressable onPress={loadSampleFamily} accessibilityRole="button" accessibilityHint="The sample family stays on this phone and never mixes with your real one."
        hitSlop={6} style={({ pressed }) => ({ minHeight: 48, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Text textBreakStrategy="simple" style={[type.small, { fontSize: 14 }]}>
          Want to look first? <Text style={{ fontFamily: fonts.bodyBold, color: colors.primaryDark }}>Explore the sample family</Text>
        </Text>
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.lg, marginTop: spacing.xl }}>
        <Button small variant="ghost" label="Not you? Sign out" onPress={signOut} />
        <Button small variant="ghost" label="Settings" onPress={() => router.push('/settings')} />
      </View>
    </AuthLayout>
  );
}
