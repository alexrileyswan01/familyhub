import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { Button, Card, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { useAppStore } from '@/store/appStore';
import { spacing, type } from '@/theme';

/** Deep link target: familyhub://join/ABC123 (or the Lovable-hosted https invite page). */
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const joinFamily = useAppStore((s) => s.joinFamily);
  const router = useRouter();
  return (
    <Screen>
      <Card>
        <Text style={{ fontSize: 48, textAlign: 'center' }}>💌</Text>
        <Text style={[type.h2, { textAlign: 'center' }]}>You’ve been invited!</Text>
        <Text style={[type.body, { textAlign: 'center', marginVertical: spacing.md }]}>Invite code <Text style={{ fontWeight: '800' }}>{code}</Text></Text>
        <Button label="Join this family" onPress={() => {
          if (code && joinFamily(code)) { toast('You’re in! 🎉', 'success'); router.replace('/(tabs)'); }
          else toast('This invite has expired or isn’t valid. Ask for a fresh one.', 'warn');
        }} />
      </Card>
    </Screen>
  );
}
