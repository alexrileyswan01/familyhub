import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Button, Field, Segmented } from '@/components/ui';
import { toast } from '@/components/Toast';
import { TurnstileCheck } from '@/components/TurnstileCheck';
import { cloudAuth } from '@/services/cloud';
import { useAppStore } from '@/store/appStore';
import { cleanCode } from '@/utils/id';
import { colors, fonts, spacing, type } from '@/theme';
import { AuthLayout, SheetTitle } from './AuthLayout';
import { CodeBoxes } from './CodeBoxes';
import { boxesFit, formatWait, isRateLimit, OTP_LENGTH, RESEND_SECONDS, shouldAutoSubmit } from './otp';

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const ROBOT_WAIT = 'One moment: we’re checking you’re not a robot.';

/**
 * Passwordless sign-in: we email a one-time code (OTP_LENGTH digits, default 6; it must match the Supabase email OTP length). New emails get an account automatically,
 * so there's no separate "sign up" and nothing to forget.
 * Two tabs, Email | Family code. The family code plus a name needs no email: That makes a guest account on this phone,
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
  // "Send a new code" waits RESEND_SECONDS after each send, so nobody hits the server's rate limit.
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const codeInput = useRef<TextInput>(null);
  const lastTried = useRef<string | null>(null);
  const boxes = boxesFit(OTP_LENGTH);
  const [canOpenMail, setCanOpenMail] = useState(Platform.OS === 'ios');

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
    lastTried.current = null;
    setWait(RESEND_SECONDS);
  };

  const resend = async () => {
    if (!sentTo || wait > 0) return;
    if (!captchaToken) return setError(ROBOT_WAIT);
    setError(undefined);
    const r = await cloudAuth.requestCode(sentTo, captchaToken);
    freshCheck();
    // Count down after a new code, or after a rate-limit error (instead of showing it again); other errors leave the button free.
    if (r.ok || isRateLimit(r.error)) setWait(RESEND_SECONDS);
    if (r.ok) { toast('New code sent', 'success'); setCode(''); lastTried.current = null; } else if (!isRateLimit(r.error)) setError(r.error);
  };

  const verify = async () => {
    if (!sentTo || busy) return;
    lastTried.current = code;
    setBusy(true); setError(undefined);
    const r = await cloudAuth.verifyCode(sentTo, code);
    if (!r.ok) {
      // Clear the boxes so a wrong code isn't left sitting there, and put the cursor back.
      setBusy(false); setCode(''); codeInput.current?.focus();
      return setError(r.error);
    }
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
  // Signs in by itself once the last digit is in (paste and autofill included). Verify needs no Turnstile token.
  useEffect(() => {
    if (code.length < OTP_LENGTH) lastTried.current = null; // retyping the same code after a failure tries it again
    if (sentTo && boxes && shouldAutoSubmit(code, OTP_LENGTH, busy, lastTried.current)) void verify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, sentTo]);
  // Typed email and name stay put when switching tabs; each tab gets a fresh Turnstile check (tokens work once).
  const switchTo = (useCode: boolean) => { if (useCode === useFamilyCode) return; setUseFamilyCode(useCode); setError(undefined); freshCheck(); };
  const openMail = () => { Linking.openURL('message://').catch(() => setCanOpenMail(false)); };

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
      {!sentTo && (
        <Segmented options={[{ id: 'email', label: 'Email' }, { id: 'family', label: 'Family code' }]} value={useFamilyCode ? 'family' : 'email'}
          onChange={(id) => switchTo(id === 'family')} />
      )}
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
        </>
      ) : !sentTo ? (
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
          {boxes ? (
            <>
              <SheetTitle sub={'It’s ' + OTP_LENGTH + ' digits. Paste or type it and we’ll sign you in when it’s complete.'}>Enter your code</SheetTitle>
              <CodeBoxes ref={codeInput} value={code} length={OTP_LENGTH} onChange={setCode} />
            </>
          ) : (
            <>
              <SheetTitle sub="Type in the newest code. It can take a minute, so check spam too.">Enter your code</SheetTitle>
              <Field label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, OTP_LENGTH))} placeholder="Code from the email"
                keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus
                style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }} onSubmitEditing={verify} />
            </>
          )}
          {error ? <Text textBreakStrategy="simple" style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
          {boxes ? (
            busy ? <Button label="Signing you in…" onPress={() => {}} loading /> : canOpenMail ? <Button variant="secondary" label="Open my email" icon="mail-open-outline" onPress={openMail} /> : null
          ) : (
            <Button label="Sign in" icon="arrow-forward" onPress={verify} loading={busy} disabled={code.length < OTP_LENGTH} />
          )}
          <View style={{ marginTop: spacing.md }}>{check}</View>
          <Text textBreakStrategy="simple" style={[type.small, { textAlign: 'center' }]}>No email yet? It can take a minute, so check spam too.</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm }}>
            <Button small variant="ghost" label="Use another email" onPress={() => { setSentTo(null); setError(undefined); setCode(''); }} />
            <Button small variant="ghost" label={wait > 0 ? 'New code in ' + formatWait(wait) : 'Send a new code'} onPress={resend} disabled={wait > 0 || !captchaToken} />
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
