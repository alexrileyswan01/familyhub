import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Chip, ChipRow, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import { authService } from '@/services/authService';
import { haptics } from '@/services/haptics';
import { useAppStore } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

type Mode = 'sign-in' | 'sign-up' | 'magic';

export default function SignInScreen() {
  const signIn = useAppStore((s) => s.signIn);
  const loadSample = useAppStore((s) => s.loadSampleFamily);
  const [mode, setMode] = useState<Mode>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async () => {
    setBusy(true); setError(undefined);
    const r = mode === 'sign-up' ? await authService.signUp(name, email, password)
      : mode === 'magic' ? await authService.sendMagicLink(email)
      : await authService.signInWithPassword(email, password);
    setBusy(false);
    if (!r.ok) { haptics.warn(); return setError(r.error); }
    if (mode === 'magic') return toast(r.message ?? 'Check your email!', 'success');
    haptics.success();
    signIn({ name: r.name ?? 'Friend', email: r.email });
  };

  const oauth = async (p: 'apple' | 'google') => {
    const r = await authService.signInWithOAuth(p);
    if (!r.ok) toast(r.error ?? 'Not available yet', 'warn');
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
        <ChipRow>
          <Chip label="Sign in" selected={mode === 'sign-in'} onPress={() => setMode('sign-in')} />
          <Chip label="New here" selected={mode === 'sign-up'} onPress={() => setMode('sign-up')} />
          <Chip label="Email me a link" selected={mode === 'magic'} onPress={() => setMode('magic')} />
        </ChipRow>
        {mode === 'sign-up' && <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Maria" autoComplete="name" />}
        <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        {mode !== 'magic' && <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry autoComplete="password" />}
        {error ? <Text style={{ color: colors.danger, marginBottom: spacing.md }}>{error}</Text> : null}
        <Button label={mode === 'sign-up' ? 'Create account' : mode === 'magic' ? 'Send magic link' : 'Sign in'} onPress={submit} loading={busy} />
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
          <Button label="Apple" icon="logo-apple" variant="secondary" onPress={() => oauth('apple')} style={{ flex: 1 }} />
          <Button label="Google" icon="logo-google" variant="secondary" onPress={() => oauth('google')} style={{ flex: 1 }} />
        </View>
      </Card>

      <Card style={{ backgroundColor: colors.surfaceAlt }}>
        <Text style={type.label}>Just looking around?</Text>
        <Text style={[type.small, { marginVertical: spacing.sm }]}>Load the Rivera family: six members, events, gift groups and a ready-to-spin gift swap.</Text>
        <Button label="Explore the sample family" icon="sparkles" variant="secondary" onPress={() => { haptics.success(); loadSample(); }} />
      </Card>
    </Screen>
  );
}
