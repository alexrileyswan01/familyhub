import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { cloudAuth } from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/**
 * Passwordless sign-in: we email a one-time code (6–10 digits, set in Supabase). New emails get an account automatically,
 * so there's no separate "sign up" and nothing to forget.
 */
export default function SignInScreen() {
  const startCloudSession = useAppStore((s) => s.startCloudSession);
  const loadSample = useAppStore((s) => s.loadSampleFamily);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const sendCode = async () => {
    if (!validEmail(email)) return setError('That email doesn’t look quite right.');
    setBusy(true); setError(undefined);
    const r = await cloudAuth.requestCode(email);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSentTo(email.trim().toLowerCase());
    setCode('');
  };

  const verify = async () => {
    if (!sentTo) return;
    setBusy(true); setError(undefined);
    const r = await cloudAuth.verifyCode(sentTo, code);
    if (!r.ok) { setBusy(false); return setError(r.error); }
    await startCloudSession(r.data);
    setBusy(false);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', marginVertical: spacing.xl }}>
        <Text style={{ fontSize: 64 }}>🏡</Text>
        <Text style={[type.title, { fontSize: 34 }]}>FamilyHub</Text>
        <Text style={[type.body, { color: colors.textMuted, textAlign: 'center', marginTop: 4 }]}>
          Birthdays, reminders, gifts and games, all in one cozy place.
        </Text>
      </View>

      <Card>
        {!sentTo ? (
          <>
            <Text style={type.h2}>Sign in or join</Text>
            <Text style={[type.small, { marginTop: 4, marginBottom: spacing.md }]}>No password needed. We’ll email you a sign-in code.</Text>
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
              autoCapitalize="none" autoComplete="email" textContentType="emailAddress" onSubmitEditing={sendCode} returnKeyType="send" />
            {error ? <Text style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
            <Button label="Email me a code" icon="mail-outline" onPress={sendCode} loading={busy} />
          </>
        ) : (
          <>
            <Text style={type.h2}>Check your email</Text>
            <Text style={[type.small, { marginTop: 4, marginBottom: spacing.md }]}>We sent a code to {sentTo}. Type in the newest one; it can take a minute, so check spam too.</Text>
            <Field label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))} placeholder="Code from the email"
              keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={10} autoFocus
              style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }} onSubmitEditing={verify} />
            {error ? <Text style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
            <Button label="Sign in" onPress={verify} loading={busy} disabled={code.length < 6} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm }}>
              <Button small variant="ghost" label="Use another email" onPress={() => { setSentTo(null); setError(undefined); }} />
              <Button small variant="ghost" label="Send a new code" onPress={async () => {
                const r = await cloudAuth.requestCode(sentTo);
                if (r.ok) toast('New code sent', 'success'); else setError(r.error);
              }} />
            </View>
          </>
        )}
      </Card>

      <Card style={{ backgroundColor: colors.surfaceAlt }}>
        <Text style={type.label}>Just looking around?</Text>
        <Text style={[type.small, { marginVertical: spacing.sm }]}>Try the Rivera family: six members, events, gift groups and a ready-to-spin gift swap. It stays on this phone only.</Text>
        <Button label="Explore the sample family" icon="sparkles" variant="secondary" onPress={loadSample} />
      </Card>
    </Screen>
  );
}
