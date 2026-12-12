import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field } from '@/components/ui';
import { AuthLayout, SheetTitle } from '@/features/auth/AuthLayout';
import { cleanCode } from '@/utils/id';
import { toast } from '@/components/Toast';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

export default function FamilySetupScreen() {
  const router = useRouter();
  const user = useCurrentUser();
  const { createFamilyCloud, joinFamilyCloud, loadSampleFamily, signOut } = useAppStore();
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const [myName, setMyName] = useState(user?.name ?? '');
  const [familyName, setFamilyName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);

  const create = async () => {
    setBusy('create');
    const err = await createFamilyCloud(familyName.trim(), myName.trim());
    setBusy(null);
    if (err) toast(err, 'warn'); else toast('Your family space is ready! Invite everyone from Family & settings.', 'success');
  };
  const join = async () => {
    setBusy('join');
    const err = await joinFamilyCloud(code, myName.trim());
    setBusy(null);
    if (err) toast(err, 'warn'); else toast('Welcome to the family! 🎉', 'success');
  };

  return (
    <AuthLayout title="Let’s set up your family" sub={user?.email ? `Signed in as ${user.email}` : 'Join your family, or start a new family space.'}>
      <Field label="Your name" value={myName} onChangeText={setMyName} placeholder="e.g. Maria" autoComplete="name" />
      <Text textBreakStrategy="simple" style={[type.small, { marginTop: -spacing.sm, marginBottom: spacing.lg }]}>This is how your family will see you.</Text>

      <Card>
        <SheetTitle sub="Someone shared a family or invite code with you? Pop it in here.">Join your family</SheetTitle>
        <Field label="Family or invite code" value={code} onChangeText={(t) => setCode(cleanCode(t))}
          placeholder="e.g. 7F3K2QHM" autoCapitalize="characters" autoCorrect={false} maxLength={8} />
        <Button label="Join family" icon="people-outline" disabled={code.length < 6 || !myName.trim() || busy !== null} loading={busy === 'join'} onPress={join} />
      </Card>
      <Card>
        <SheetTitle sub="You’ll be the admin and can invite everyone next.">Or start a new family space</SheetTitle>
        <Field label="Family name" value={familyName} onChangeText={setFamilyName} placeholder="The Rivera Family" />
        <Button label="Create family space" icon="home-outline" variant="secondary" loading={busy === 'create'}
          disabled={!familyName.trim() || !myName.trim() || busy !== null} onPress={create} />
      </Card>

      <View style={{ marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Button label="Explore the sample family instead" icon="sparkles-outline" variant="ghost" onPress={loadSampleFamily} />
        <Text textBreakStrategy="simple" style={[type.small, { textAlign: 'center', color: colors.textMuted, marginBottom: spacing.sm }]}>
          The sample family stays on this phone and never mixes with your real one.
        </Text>
        <Button label="Sign out" variant="ghost" onPress={signOut} />
        {isCloud && <Button label="Delete my account" variant="ghost" onPress={() => router.push('/delete-account')} />}
      </View>
    </AuthLayout>
  );
}
