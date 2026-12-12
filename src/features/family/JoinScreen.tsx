import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { TurnstileCheck } from '@/components/TurnstileCheck';
import { cloudAuth } from '@/services/cloud';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { fonts, spacing, type } from '@/theme';

/** Deep link target: familyhub://join/ABC123 (or the Lovable-hosted https invite page). */
export default function JoinScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const me = useCurrentUser();
  const signedIn = useAppStore((s) => s.mode === 'cloud' && Boolean(s.currentUserId));
  const inFamily = useAppStore((s) => Boolean(s.family));
  const joinFamilyCloud = useAppStore((s) => s.joinFamilyCloud);
  const joinWithFamilyCode = useAppStore((s) => s.joinWithFamilyCode);
  const router = useRouter();
  const [name, setName] = useState(me?.name ?? '');
  const [busy, setBusy] = useState(false);
  // Guest sign-in needs a Turnstile token (Supabase CAPTCHA protection); each token works once.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  const joinAsGuest = async () => {
    if (!captchaToken) return toast('One moment: we’re checking you’re not a robot.', 'warn');
    setBusy(true);
    const guest = await cloudAuth.guestSignIn(captchaToken);
    setCaptchaToken(null); setCaptchaKey((k) => k + 1);
    if (!guest.ok) { setBusy(false); return toast(guest.error, 'warn'); }
    const err = await joinWithFamilyCode(code ?? '', name.trim());
    setBusy(false);
    if (err) return toast(err, 'warn');
    toast('You’re in! 🎉', 'success');
    router.replace('/(tabs)');
  };

  return (
    <Screen>
      <Card>
        <Text style={{ fontSize: 48, textAlign: 'center' }}>💌</Text>
        <Text style={[type.h2, { textAlign: 'center' }]}>You’ve been invited!</Text>
        <Text style={[type.body, { textAlign: 'center', marginVertical: spacing.md }]}>Invite code <Text style={{ fontFamily: fonts.bodyBold }}>{code}</Text></Text>
        {!signedIn ? (
          <>
            {/* Family-code sign-in: no email needed. They can add one later in Family & settings. */}
            <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Dan" autoComplete="name" />
            <TurnstileCheck key={captchaKey} onToken={setCaptchaToken} onError={(m) => toast(m, 'warn')} />
            <Button label="Join this family" icon="people-outline" loading={busy} disabled={!name.trim() || !code || !captchaToken} onPress={joinAsGuest} />
            <Button small variant="ghost" label="Sign in with email instead" onPress={() => router.replace('/(auth)/sign-in')} style={{ marginTop: spacing.sm }} />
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
