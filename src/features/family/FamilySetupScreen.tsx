import React, { useState } from 'react';
import { Text } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

export default function FamilySetupScreen() {
  const user = useCurrentUser();
  const { createFamilyCloud, joinFamilyCloud, loadSampleFamily, signOut } = useAppStore();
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
    <Screen title="Welcome! 👋" subtitle={user?.email ? `Signed in as ${user.email}` : 'Let’s get your family space set up.'} edges={['top', 'bottom']}>
      <Card>
        <Field label="Your name" value={myName} onChangeText={setMyName} placeholder="e.g. Maria" autoComplete="name" />
        <Text style={type.small}>This is how your family will see you.</Text>
      </Card>
      <Card>
        <Text style={type.h2}>Join your family</Text>
        <Text style={[type.small, { marginVertical: spacing.sm }]}>Someone shared a 6-character code with you? Pop it in here.</Text>
        <Field label="Family or invite code" value={code} onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          placeholder="e.g. 7F3K2Q" autoCapitalize="characters" maxLength={6} />
        <Button label="Join family" disabled={code.length < 6 || !myName.trim() || busy !== null} loading={busy === 'join'} onPress={join} />
      </Card>
      <Card>
        <Text style={type.h2}>Or start a new family space</Text>
        <Text style={[type.small, { marginVertical: spacing.sm }]}>You’ll be the admin and can invite everyone next.</Text>
        <Field label="Family name" value={familyName} onChangeText={setFamilyName} placeholder="The Rivera Family" />
        <Button label="Create family space" icon="home" variant="secondary" loading={busy === 'create'}
          disabled={!familyName.trim() || !myName.trim() || busy !== null} onPress={create} />
      </Card>
      <Button label="Explore the sample family instead" variant="ghost" onPress={loadSampleFamily} />
      <Button label="Sign out" variant="ghost" onPress={signOut} style={{ marginTop: spacing.sm }} />
      <Text style={[type.small, { textAlign: 'center', color: colors.textMuted }]}>The sample family stays on this phone and never mixes with your real one.</Text>
    </Screen>
  );
}
