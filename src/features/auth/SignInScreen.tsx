import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Button, Field } from '@/components/ui';
import { toast } from '@/components/Toast';
import { TurnstileCheck } from '@/components/TurnstileCheck';
import { cloudAuth } from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import { cleanCode } from '@/utils/id';
import { colors, fonts, spacing, type } from '@/theme';
import { AuthLayout, SheetTitle } from './AuthLayout';

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const ROBOT_WAIT = 'One moment: we’re checking you’re not a robot.';

/**
 * Passwordless sign-in: we email a one-time code (6–10 digits, set in Supabase). New emails get an account automatically,
 * so there's no separate "sign up" and nothing to forget.
 * Or "Have a family code?": the family code plus a name, no email. That makes a guest account on this phone,
 * which can add an email later in Settings.
 * Every code request and guest sign-in carries a Cloudflare Turnstile token (Supabase CAPTCHA protection).
 */
export default function SignInScreen() {
  const startCloudSession = useAppStore((s) => s.startCloudSession);
  const loadSample = useAppStore((s) => s.loadSampleFamily);
  const joinWithFamilyCode = useAppStore((s) => s.joinWithFamilyCode);
  // The welcome screen's "I have a family code" opens this form on the family-code side.
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [useFamilyCode, setUseFamilyCode] = useState(mode === 'family-code');
  const [familyCode, setFamilyCode] = useState('');
  const [myName, setMyName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // Turnstile tokens work once: after each use, remount the check for a fresh one.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const freshCheck = () => { setCaptchaToken(null); setCaptchaKey((k) => k + 1); };

  const sendCode = async () => {
    if (!validEmail(email)) return setError('That email doesn’t look quite right.');
    if (!captchaToken) return setError(ROBOT_WAIT);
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
    if (!captchaToken) return setError(ROBOT_WAIT);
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

  const joinWithCode = async () => {
    if (familyCode.length < 6) return setError('Family codes are 6 to 8 letters and numbers.');
    if (!myName.trim()) return setError('Add your name so your family knows it’s you.');
    if (!captchaToken) return setError(ROBOT_WAIT);
    setBusy(true); setError(undefined);
    // Make (or reuse) this phone's guest account with the Turnstile token; joinWithFamilyCode then reuses it.
    const guest = await cloudAuth.guestSignIn(captchaToken);
    freshCheck();
    if (!guest.ok) { setBusy(false); return setError(guest.error); }
    const err = await joinWithFamilyCode(familyCode, myName.trim());
    setBusy(false);
    if (err) return setError(err);
    toast('Welcome to the family! 🎉', 'success');
  };
  const switchTo = (useCode: boolean) => { setUseFamilyCode(useCode); setError(undefined); };

  const check = <TurnstileCheck key={captchaKey} onToken={setCaptchaToken} onError={setError} />;
  // On short phones the gaps between the form's rows shrink a little so everything fits without scrolling.
  const { height } = useWindowDimensions();
  const compact = height < 880;
  const short = height < 780;
  const gap = short ? spacing.xs : compact ? 6 : spacing.sm;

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
          {check}
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Join my family" icon="people-outline" onPress={joinWithCode} loading={busy}
            disabled={familyCode.length < 6 || !myName.trim() || !captchaToken} />
          <Text textBreakStrategy="simple" style={[type.small, { marginTop: gap }]}>
            You’ll stay signed in on this phone. Add your email later in Settings so you can sign in on a new phone too.
          </Text>
          <Button small variant="ghost" label="Sign in with email instead" onPress={() => switchTo(false)} style={{ marginTop: gap }} />
        </>
      ) : !sentTo ? (
        <>
          <SheetTitle sub="No password needed. We’ll email you a sign-in code.">Sign in or join</SheetTitle>
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"
            autoCapitalize="none" autoComplete="email" textContentType="emailAddress" onSubmitEditing={sendCode} returnKeyType="send" />
          {check}
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          <Button label="Email me a code" icon="mail-outline" onPress={sendCode} loading={busy} disabled={!captchaToken} />
          <Button variant="ghost" label="I have a family code" onPress={() => switchTo(true)} style={{ marginTop: gap }} />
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

      {/* Quiet way in for people who just want to look around: one line, not a second form. */}
      {!sentTo && (
        <Pressable onPress={loadSample} accessibilityRole="button" accessibilityHint="Opens the Rivera family demo. It stays on this phone only."
          hitSlop={6} style={({ pressed }) => ({ minHeight: 48, marginTop: short ? 0 : compact ? spacing.xs : spacing.sm, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text textBreakStrategy="simple" style={[type.small, { fontSize: 14 }]}>
            Just looking? <Text style={{ fontFamily: fonts.bodyBold, color: colors.primaryDark }}>Try the sample family →</Text>
          </Text>
        </Pressable>
      )}
    </AuthLayout>
  );
}
