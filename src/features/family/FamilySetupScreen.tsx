import React, { useState } from 'react';
import { Text } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

export default function FamilySetupScreen() {
  const user = useCurrentUser();
  const { createFamily, joinFamily, loadSampleFamily, signOut } = useAppStore();
  const [name, setName] = useState(user ? `The ${user.name} Family` : '');
  const [code, setCode] = useState('');

  return (
    <Screen title={`Welcome${user ? `, ${user.name}` : ''}! 👋`} subtitle="Let’s get your family space set up." edges={['top', 'bottom']}>
      <Card index={0}>
        <Text style={type.h2}>Start a new family space</Text>
        <Text style={[type.small, { marginVertical: spacing.sm }]}>You’ll be the admin and can invite everyone next.</Text>
        <Field label="Family name" value={name} onChangeText={setName} placeholder="The Rivera Family" />
        <Button label="Create family space" icon="home" disabled={!name.trim()} onPress={() => { haptics.success(); createFamily(name.trim()); }} />
      </Card>
      <Card index={1}>
        <Text style={type.h2}>Join with a code</Text>
        <Text style={[type.small, { marginVertical: spacing.sm }]}>Someone shared a 6-letter code with you? Pop it in here.</Text>
        <Field label="Invite code" value={code} onChangeText={(t) => setCode(t.toUpperCase())} placeholder="e.g. RIVR26" autoCapitalize="characters" maxLength={6} />
        <Button label="Join family" variant="secondary" disabled={code.length < 6} onPress={() => {
          if (joinFamily(code)) { haptics.success(); toast('Welcome to the family! 🎉', 'success'); }
          else { haptics.warn(); toast('We couldn’t find that code. Double-check it with whoever invited you.', 'warn'); }
        }} />
      </Card>
      <Button label="Load the sample family instead" variant="ghost" onPress={loadSampleFamily} />
      <Button label="Sign out" variant="ghost" onPress={signOut} style={{ marginTop: spacing.sm }} />
      <Text style={[type.small, { textAlign: 'center', color: colors.textMuted }]}>Demo mode: join codes resolve locally until a backend is connected.</Text>
    </Screen>
  );
}
