import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field } from '@/components/ui';
import { toast } from '@/components/Toast';
import { cloudAuth } from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import { cleanCode } from '@/utils/id';
import { colors, spacing, type } from '@/theme';
import { AuthLayout, SheetTitle } from './AuthLayout';

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/**
 * Passwordless sign-in: we email a one-time code (6–10 digits, set in Supabase). New emails get an account automatically,
 * so there's no separate "sign up" and nothing to forget.
 * Or "Have a family code?": the family code plus a name, no email. That makes a guest account on this phone,
 * which can add an email later in Family & settings.
 */
export default function SignInScreen() {
  const startCloudSession = useAppStore((s) => s.startCloudSession);
  const loadSample = useAppStore((s) => s.loadSampleFamily);
  const joinWithFamilyCode = useAppStore((s) => s.joinWithFamilyCode);
  const [useFamilyCode, setUseFamilyCode] = useState(false);
  const [familyCode, setFamilyCode] = useState('');
  const [myName, setMyName] = useState('');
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

  const joinWithCode = async () => {
    if (familyCode.length < 6) return setError('Family codes are 6 to 8 letters and numbers.');
    if (!myName.trim()) return setError('Add your name so your family knows it’s you.');
    setBusy(true); setError(undefined);
    const err = await joinWithFamilyCode(familyCode, myName.trim());
    setBusy(false);
    if (err) return setError(err);
    toast('Welcome to the family! 🎉', 'success');
  };
  const switchTo = (code: boolean) => { setUseFamilyCode(code); setError(undefined); };

  return (
    <AuthLayout
      title={sentTo ? 'Check your email' : 'Welcome home.'}
      sub={sentTo ? `We sent a sign-in code to ${sentTo}.` : 'Birthdays, reminders, gifts and games for the whole family, all in one warm place.'}>
      {useFamilyCode && !sentTo ? (
        <>
          <SheetTitle sub="Got a code from your family? Add your name and you’re in. No email needed.">Join with a family code</SheetTitle>
          <Field label="Family code" value={familyCode} onChangeText={(t) => setFamilyCode(cleanCode(t))} placeholder="e.g. 7F3K2QHM"
            autoCapitalize="characters" autoCorrect={false} maxLength={8} style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }} />
          <Field label="Your name" value={myName} onChangeText={setMyName} placeholder="e.g. Grandma Rosa" autoComplete="name"
            textContentType="name" onSubmitEditing={joinWithCode} returnKeyType="go" />
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Join my family" icon="people-outline" onPress={joinWithCode} loading={busy}
            disabled={familyCode.length < 6 || !myName.trim()} />
          <Text textBreakStrategy="simple" style={[type.small, { marginTop: spacing.sm }]}>
            You’ll stay signed in on this phone. Add your email later in Family & settings so you can sign in on a new phone too.
          </Text>
          <Button small variant="ghost" label="Sign in with email instead" onPress={() => switchTo(false)} style={{ marginTop: spacing.sm }} />
        </>
      ) : !sentTo ? (
        <>
          <SheetTitle sub="No password needed. We’ll email you a sign-in code.">Sign in or join</SheetTitle>
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
            autoCapitalize="none" autoComplete="email" textContentType="emailAddress" onSubmitEditing={sendCode} returnKeyType="send" />
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Email me a code" icon="mail-outline" onPress={sendCode} loading={busy} />
          <Button variant="secondary" label="Have a family code?" icon="key-outline" onPress={() => switchTo(true)} style={{ marginTop: spacing.sm }} />
        </>
      ) : (
        <>
          <SheetTitle sub="Type in the newest code. It can take a minute, so check spam too.">Enter your code</SheetTitle>
          <Field label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))} placeholder="Code from the email"
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={10} autoFocus
            style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }} onSubmitEditing={verify} />
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Sign in" icon="arrow-forward" onPress={verify} loading={busy} disabled={code.length < 6} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm }}>
            <Button small variant="ghost" label="Use another email" onPress={() => { setSentTo(null); setError(undefined); }} />
            <Button small variant="ghost" label="Send a new code" onPress={async () => {
              const r = await cloudAuth.requestCode(sentTo);
              if (r.ok) toast('New code sent', 'success'); else setError(r.error);
            }} />
          </View>
        </>
      )}

      {/* Quiet way in for people who just want to look around */}
      <View style={{ marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Text textBreakStrategy="simple" style={type.label}>Just looking around?</Text>
        <Text textBreakStrategy="simple" style={[type.small, { marginTop: 4, marginBottom: spacing.md }]}>
          Try the Rivera family: six members, events, gift groups and a gift swap ready to draw. It stays on this phone only.
        </Text>
        <Button label="Explore the sample family" icon="sparkles-outline" variant="secondary" onPress={loadSample} />
      </View>
    </AuthLayout>
  );
}
