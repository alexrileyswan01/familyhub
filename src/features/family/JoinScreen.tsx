import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { fonts, spacing, type } from '@/theme';

/** Deep link target: familyhub://join/ABC123 (or the Lovable-hosted https invite page). */
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const me = useCurrentUser();
  const signedIn = useAppStore((s) => s.mode === 'cloud' && Boolean(s.currentUserId));
  const inFamily = useAppStore((s) => Boolean(s.family));
  const joinFamilyCloud = useAppStore((s) => s.joinFamilyCloud);
  const router = useRouter();
  const [name, setName] = useState(me?.name ?? '');
  const [busy, setBusy] = useState(false);

  return (
    <Screen>
      <Card>
        <Text style={{ fontSize: 48, textAlign: 'center' }}>💌</Text>
        <Text style={[type.h2, { textAlign: 'center' }]}>You’ve been invited!</Text>
        <Text style={[type.body, { textAlign: 'center', marginVertical: spacing.md }]}>Invite code <Text style={{ fontFamily: fonts.bodyBold }}>{code}</Text></Text>
        {!signedIn ? (
          <>
            <Text style={[type.small, { textAlign: 'center', marginBottom: spacing.md }]}>Sign in with your email first, then enter this code on the next screen.</Text>
            <Button label="Sign in" onPress={() => router.replace('/(auth)/sign-in')} />
          </>
        ) : inFamily ? (
          <Text style={[type.small, { textAlign: 'center' }]}>You’re already in a family on this account.</Text>
        ) : (
          <>
            <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Dan" />
            <Button label="Join this family" loading={busy} disabled={!name.trim()} onPress={async () => {
              setBusy(true);
              const err = code ? await joinFamilyCloud(code, name.trim()) : 'Missing code';
              setBusy(false);
              if (err) return toast(err, 'warn');
              toast('You’re in! 🎉', 'success');
              router.replace('/(tabs)');
            }} />
          </>
        )}
      </Card>
    </Screen>
  );
}
