import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Card, Field, Screen } from '@/components/ui';
import { toast } from '@/components/Toast';
import * as cloud from '@/services/cloud';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';

const GOES = [
  'Your sign-in, so this email can’t be used to get back in',
  'Your profile: name, photo, birthday and interests',
  'Reminders you created, and gift ideas saved for you',
  'Your gift claims, gift exchange matches and questions',
];

function Bullet({ children }: { children: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: 6 }}>
      <Text style={type.body}>•</Text>
      <Text style={[type.body, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

export default function DeleteAccountScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const deleteAccount = useAppStore((s) => s.deleteAccount);
  // The sample family lives only on this phone, so there is no online family to check.
  const isSample = useAppStore((s) => s.mode === 'demo');
  const [families, setFamilies] = useState<cloud.DeletePreview[] | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isSample) return;
    // The technical reason stays out of the screen; people only need to know the check didn't work.
    cloud.deleteAccountPreview().then((r) => {
      if (r.ok) return setFamilies(r.data);
      if (__DEV__) console.warn('deleteAccountPreview failed', r.error); // dev builds only, never shown
      setPreviewError(true);
    });
  }, [isSample]);

  const confirmed = typed.trim().toUpperCase() === 'DELETE';
  const run = async () => {
    setBusy(true);
    const err = await deleteAccount();
    if (err) { setBusy(false); toast(err, 'warn'); return; }
    toast('Your Merrily account has been deleted.', 'success');
    // Signed out now, so the sign-in gate takes this phone back to the start screen.
  };

  return (
    <Screen edges={[]}>
      <Text style={[type.title, { marginTop: spacing.sm }]}>{isSample ? 'Clear the sample family' : 'Delete your account'}</Text>
      <Text style={[type.small, { marginBottom: spacing.md }]}>
        {!isSample && me?.email ? `Signed in as ${me.email}. ` : ''}{isSample ? 'This clears the sample family from this phone.' : 'This is permanent and can’t be undone.'}
      </Text>

      {!isSample && (
        <Card>
          <Text style={[type.label, { marginBottom: spacing.sm }]}>What gets deleted</Text>
          {GOES.map((g) => <Bullet key={g}>{g}</Bullet>)}
        </Card>
      )}

      <Card>
        <Text style={[type.label, { marginBottom: spacing.sm }]}>Your family space</Text>
        {isSample && <Text style={type.body}>This is the sample family. It only lives on this phone, so there’s nothing in the cloud to delete.</Text>}
        {!isSample && !families && !previewError && <ActivityIndicator color={colors.primaryDark} />}
        {previewError && <Text style={type.small}>We couldn’t check your family space right now. You can still delete your account.</Text>}
        {families?.length === 0 && <Text style={type.body}>You’re not in a family yet, so only your sign-in is deleted.</Text>}
        {families?.map((f) => (
          <Text key={f.familyName} style={[type.body, { marginBottom: 6 }]}>
            {f.familyDeleted
              ? `${f.familyName} will be deleted too, with its calendar, reminders, gift lists and gift exchanges, because no one else in it has an account.`
              : `${f.familyName} stays for the ${f.otherAccounts} other ${f.otherAccounts === 1 ? 'person' : 'people'} with an account. Events you added stay; you’re taken off them. If a gift exchange was already drawn, the organizer will need to redraw.`}
          </Text>
        ))}
      </Card>

      <Card>
        <Field label="Type DELETE to confirm" value={typed} onChangeText={setTyped} placeholder="DELETE"
          autoCapitalize="characters" autoCorrect={false} editable={!busy} />
        <Button label={isSample ? 'Clear sample family from this phone' : 'Delete my account permanently'} icon="trash-outline" variant="danger"
          disabled={!confirmed || busy} loading={busy} onPress={run} />
        <Button label="Keep my account" variant="ghost" disabled={busy} onPress={() => router.back()} />
      </Card>
    </Screen>
  );
}
