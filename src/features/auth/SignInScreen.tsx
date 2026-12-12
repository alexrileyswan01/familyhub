import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field } from '@/components/ui';
import { toast } from '@/components/Toast';
import { TurnstileCheck } from '@/components/TurnstileCheck';
import { cloudAuth } from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';
import { AuthLayout, SheetTitle } from './AuthLayout';

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/**
 * Passwordless sign-in: we email a one-time code (6–10 digits, set in Supabase). New emails get an account automatically,
 * so there's no separate "sign up" and nothing to forget.
 * Every code request carries a Cloudflare Turnstile token, so bots can't make Merrily send email.
 */
export default function SignInScreen() {
  const startCloudSession = useAppStore((s) => s.startCloudSession);
  const loadSample = useAppStore((s) => s.loadSampleFamily);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Turnstile tokens work once: after each code request, remount the check for a fresh one.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const freshCheck = () => { setCaptchaToken(null); setCaptchaKey((k) => k + 1); };

  const sendCode = async () => {
    if (!validEmail(email)) return setError('That email doesn’t look quite right.');
    if (!captchaToken) return setError('One moment: we’re checking you’re not a robot.');
    setBusy(true); setError(undefined);
    const r = await cloudAuth.requestCode(email, captchaToken);
    freshCheck();
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setSentTo(email.trim().toLowerCase());
    setCode('');
  };

  const resend = async () => {
    if (!sentTo) return;
    if (!captchaToken) return setError('One moment: we’re checking you’re not a robot.');
    setError(undefined);
    const r = await cloudAuth.requestCode(sentTo, captchaToken);
    freshCheck();
    if (r.ok) toast('New code sent', 'success'); else setError(r.error);
  };

  const verify = async () => {
    if (!sentTo) return;
    setBusy(true); setError(undefined);
    const r = await cloudAuth.verifyCode(sentTo, code);
    if (!r.ok) { setBusy(false); return setError(r.error); }
    await startCloudSession(r.data);
    setBusy(false);
  };

  const check = <TurnstileCheck key={captchaKey} onToken={setCaptchaToken} onError={setError} />;

  return (
    <AuthLayout
      title={sentTo ? 'Check your email' : 'Welcome home.'}
      sub={sentTo ? `We sent a sign-in code to ${sentTo}.` : 'Birthdays, reminders, gifts and games for the whole family, all in one warm place.'}>
      {!sentTo ? (
        <>
          <SheetTitle sub="No password needed. We’ll email you a sign-in code.">Sign in or join</SheetTitle>
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
            autoCapitalize="none" autoComplete="email" textContentType="emailAddress" onSubmitEditing={sendCode} returnKeyType="send" />
          {check}
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Email me a code" icon="mail-outline" onPress={sendCode} loading={busy} disabled={!captchaToken} />
        </>
      ) : (
        <>
          <SheetTitle sub="Type in the newest code. It can take a minute, so check spam too.">Enter your code</SheetTitle>
          <Field label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))} placeholder="Code from the email"
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={10} autoFocus
            style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }} onSubmitEditing={verify} />
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Sign in" icon="arrow-forward" onPress={verify} loading={busy} disabled={code.length < 6} />
          <View style={{ marginTop: spacing.md }}>{check}</View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm }}>
            <Button small variant="ghost" label="Use another email" onPress={() => { setSentTo(null); setError(undefined); }} />
            <Button small variant="ghost" label="Send a new code" onPress={resend} disabled={!captchaToken} />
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
