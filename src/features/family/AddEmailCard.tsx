import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field } from '@/components/ui';
import { toast } from '@/components/Toast';
import { cloudAuth } from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/**
 * For people who joined with a family code: their account only lives on this phone.
 * Adding an email (confirmed with a code) lets them sign in again on a new phone.
 */
export function AddEmailCard() {
  const emailLinked = useAppStore((s) => s.emailLinked);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const send = async (to = email) => {
    if (!validEmail(to)) return setError('That email doesn’t look quite right.');
    setBusy(true); setError(undefined);
    const r = await cloudAuth.addEmail(to);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSentTo(to.trim().toLowerCase());
    setCode('');
  };

  const confirm = async () => {
    if (!sentTo) return;
    setBusy(true); setError(undefined);
    const r = await cloudAuth.confirmEmail(sentTo, code);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    emailLinked(r.data);
    toast('Email added. You can now sign in with it on any phone.', 'success');
  };

  return (
    <Card tint="peach">
      <Text textBreakStrategy="simple" style={type.label}>Keep your account</Text>
      <Text textBreakStrategy="simple" style={[type.small, { marginTop: 4, marginBottom: spacing.md }]}>
        You joined with the family code, so your account is only on this phone. Add your email so you can sign in again if you get a new phone.
      </Text>
      {!sentTo ? (
        <>
          <Field label="Your email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
            autoCapitalize="none" autoComplete="email" textContentType="emailAddress" onSubmitEditing={() => send()} returnKeyType="send" />
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Email me a code" icon="mail-outline" onPress={() => send()} loading={busy} disabled={!email.trim()} />
        </>
      ) : (
        <>
          <Field label={`Code sent to ${sentTo}`} value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))}
            placeholder="Code from the email" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode"
            maxLength={10} autoFocus style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }} onSubmitEditing={confirm} />
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Add my email" icon="checkmark" onPress={confirm} loading={busy} disabled={code.length < 6} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm }}>
            <Button small variant="ghost" label="Use another email" onPress={() => { setSentTo(null); setError(undefined); }} />
            <Button small variant="ghost" label="Send a new code" onPress={() => send(sentTo)} />
          </View>
        </>
      )}
    </Card>
  );
}
