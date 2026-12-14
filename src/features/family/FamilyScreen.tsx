import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import { Avatar, AvatarStack, Button, Card, Chip, ChipRow, Field, Screen, SectionHeader, Segmented, Sheet } from '@/components/ui';
import { toast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { pickProfilePhoto } from '@/services/photoService';
import { dispatchZap } from '@/services/zapierService';
import { sendInviteEmail } from '@/services/cloud';
import { useAppStore, useCurrentUser, useFamilyMembers, useThemePreference } from '@/store/appStore';
import { colors, fonts, spacing, ThemePreference, type } from '@/theme';
import type { FamilyInvite, FamilyRole, User } from '@/types/models';
import { makeId } from '@/utils/id';
import { AddEmailCard } from './AddEmailCard';

const EMOJIS = ['🌻', '🎸', '🎨', '🦖', '🌹', '🎣', '🐶', '🚀', '⚽', '📚', '🍪', '🦄'];
const ROLES: { id: FamilyRole; label: string }[] = [
  { id: 'admin', label: 'Admin / Parent' }, { id: 'member', label: 'Member' }, { id: 'kid', label: 'Kid-friendly' },
];
const APPEARANCE: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'Auto' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' },
];
// Web page that opens the app (or explains how to get it), hosted on GitHub Pages: docs/join.html.
// An empty value (e.g. a copied .env with the line left blank) falls back to the default too.
const JOIN_PAGE = process.env.EXPO_PUBLIC_INVITE_BASE_URL?.trim() || 'https://alexrileyswan01.github.io/familyhub/join.html';
const joinLink = (code: string, familyName: string) => `${JOIN_PAGE}?code=${code}&f=${encodeURIComponent(familyName)}`;

export default function FamilyScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const { family, invites, createInvite, createInviteCloud, addMember, updateMember, setMemberPhoto, signOut, loadSampleFamily, resetAll } = useAppStore();
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const refreshFromCloud = useAppStore((s) => s.refreshFromCloud);
  const isGuest = useAppStore((s) => s.mode === 'cloud' && s.isGuest);
  const newFamilyCode = useAppStore((s) => s.newFamilyCode);
  const removeMember = useAppStore((s) => s.removeMember);
  const [newCodeBusy, setNewCodeBusy] = useState(false);
  const [editing, setEditing] = useState<Partial<User> | null>(null);
  const [inviteTo, setInviteTo] = useState('');
  const [inviteRole, setInviteRole] = useState<FamilyRole>('member');
  const [sending, setSending] = useState(false);
  const [interestsText, setInterestsText] = useState('');
  const themePref = useThemePreference();
  const setThemePreference = useAppStore((s) => s.setThemePreference);
  const openEditor = (u: Partial<User>) => { setInterestsText((u.interests ?? []).join(', ')); setEditing(u); };
  const isAdmin = me?.role === 'admin';
  if (!family) return null;

  const link = joinLink(family.inviteCode, family.name);
  const shareLink = () => Share.share({ message: `Join ${family.name} on Merrily 🏡\n${link}\nOr enter code: ${family.inviteCode}` });

  const sendInvite = async () => {
    const to = inviteTo.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to);
    const isPhone = /^[+\d][\d\s()-]{6,}$/.test(to);
    if (!isEmail && !isPhone) return toast('Enter an email address or phone number.', 'warn');
    setSending(true);

    if (isEmail && isCloud) {
      // The server makes the code, saves the invite and emails it.
      const r = await sendInviteEmail({ id: makeId('inv'), role: inviteRole, email: to });
      setSending(false);
      await refreshFromCloud(); // picks up the saved invite (and its final code)
      if (!r.ok) return toast(r.error, 'warn');
      setInviteTo('');
      if (!r.data.sent) {
        toast(r.data.note ?? 'Invite saved, but email isn’t on yet. Share the link instead.', 'warn');
        return Share.share({ message: `Join ${family.name} on Merrily 🏡\n${joinLink(r.data.code, family.name)}\nOr enter code: ${r.data.code}` });
      }
      haptics.success();
      return toast(`Invite emailed to ${to} 💌`, 'success');
    }

    // Texts (and the sample family) still go through the Zapier hook, or demo mode when none is set.
    let invite: FamilyInvite;
    if (isCloud) { // the server makes the code
      const made = await createInviteCloud(isEmail ? 'email' : 'sms', inviteRole, to);
      if (!made.invite) { setSending(false); return toast(made.error ?? 'Couldn’t make the invite. Try again.', 'warn'); }
      invite = made.invite;
    } else invite = createInvite(isEmail ? 'email' : 'sms', inviteRole, to);
    const r = await dispatchZap({ type: 'invite.send', invite, familyName: family.name, inviterName: me?.name ?? 'Your family', inviteUrl: joinLink(invite.code, family.name) });
    setSending(false);
    if (!r.ok) return toast(`Invite saved, but sending failed (${r.error}). You can share the link instead.`, 'warn');
    haptics.success();
    setInviteTo('');
    toast(r.dryRun ? `Invite created (demo: no ${isEmail ? 'email' : 'text'} actually sent)` : 'Invite sent! 💌', 'success');
  };

  const makeNewCode = () => Alert.alert('Make a new family code?',
    'The current code stops working right away. Everyone already in the family stays in. Only share the new code with family.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Make new code', onPress: async () => {
        setNewCodeBusy(true);
        const err = await newFamilyCode();
        setNewCodeBusy(false);
        if (err) toast(err, 'warn'); else toast('New family code ready', 'success');
      } },
    ]);

  const confirmRemove = (m: Partial<User>) => Alert.alert(`Remove ${m.name} from ${family.name}?`,
    'They won’t see the family any more. Gift ideas they added, their claims and their gift exchange draws go too. ' +
    'If they still have the family code, make a new code as well.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        const err = await removeMember(m.id!);
        if (err) return toast(err, 'warn');
        setEditing(null);
        toast(`${m.name} was removed`, 'success');
      } },
    ]);

  const saveMember = () => {
    if (!editing?.name?.trim()) return toast('Every family member needs a name.', 'warn');
    if (editing.birthday && !/^\d{2}-\d{2}$/.test(editing.birthday)) return toast('Birthday format is MM-DD, like 04-17.', 'warn');
    const interests = interestsText.split(',').map((t) => t.trim()).filter(Boolean);
    if (editing.id) {
      const { photoUri: _photo, id: _id, ...fields } = editing; // photos are saved separately, as soon as they're picked
      updateMember(editing.id, { ...fields, interests });
    }
    else addMember({ name: editing.name.trim(), email: editing.email?.trim() || undefined, avatarEmoji: editing.avatarEmoji ?? '🙂', role: editing.role ?? 'member', birthday: editing.birthday, relationship: editing.relationship, interests });
    haptics.success();
    setEditing(null);
  };

  return (
    <Screen edges={[]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, marginBottom: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={type.title} numberOfLines={2}>{family.name}</Text>
          <Text style={type.small}>{members.length} member{members.length === 1 ? '' : 's'}</Text>
        </View>
        <AvatarStack users={members} size={30} />
      </View>

      <SectionHeader title="Members" action={isAdmin ? '+ Add' : undefined} onAction={() => openEditor({ avatarEmoji: '🙂', role: 'member' })} />
      {members.map((m, i) => (
        <Card key={m.id} index={i} onPress={isAdmin || m.id === me?.id ? () => openEditor(m) : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Avatar user={m} />
            <View style={{ flex: 1 }}>
              <Text style={type.label}>{m.name}{m.id === me?.id ? ' (you)' : ''}</Text>
              <Text style={type.small}>{[m.relationship, m.birthday && `🎂 ${m.birthday}`, ROLES.find((r) => r.id === m.role)?.label].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>
        </Card>
      ))}

      <SectionHeader title="Invite family" />
      <Card>
        <Text style={type.small}>Family code</Text>
        <Text selectable style={{ fontSize: 32, fontFamily: fonts.bodyBold, letterSpacing: 6, color: colors.primaryDark, marginVertical: spacing.sm }}>{family.inviteCode}</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button small label="Copy code" icon="copy-outline" variant="secondary" style={{ flex: 1 }}
            onPress={async () => { await Clipboard.setStringAsync(family.inviteCode); toast('Code copied!', 'success'); }} />
          <Button small label="Share link" icon="share-outline" style={{ flex: 1 }} onPress={shareLink} />
        </View>
        <Text style={[type.small, { marginTop: spacing.sm }]}>Anyone with this code can join with just their name, so only share it with family.</Text>
        {isAdmin && <Button small variant="ghost" label="Make a new code" icon="refresh-outline" loading={newCodeBusy} onPress={makeNewCode} style={{ marginTop: spacing.xs }} />}
      </Card>
      <Card>
        <Field label="Send an invite by email or text" value={inviteTo} onChangeText={setInviteTo} placeholder="grandpa@example.com or +1 555 123 4567" autoCapitalize="none" keyboardType="email-address" />
        <Text style={[type.label, { marginBottom: 6 }]}>Their role</Text>
        <ChipRow>{ROLES.map((r) => <Chip key={r.id} label={r.label} selected={inviteRole === r.id} onPress={() => setInviteRole(r.id)} />)}</ChipRow>
        <Button label="Send invite" icon="paper-plane-outline" onPress={sendInvite} loading={sending} disabled={!isAdmin} />
        {!isAdmin && <Text style={[type.small, { marginTop: 6 }]}>Only admins can send invites. Share the code instead!</Text>}
      </Card>
      {invites.length > 0 && (
        <Card>
          <Text style={[type.label, { marginBottom: spacing.xs }]}>Recent invites</Text>
          {invites.slice(0, 5).map((inv, i) => (
            <View key={inv.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>{inv.sentTo ?? inv.channel}</Text>
              <Text style={[type.small, { textTransform: 'capitalize' }]}>{inv.status}</Text>
            </View>
          ))}
        </Card>
      )}

      <SectionHeader title="Appearance" />
      <Card tint="lavender">
        <Text style={[type.small, { marginBottom: spacing.sm }]}>Auto matches your phone. Just for you: everyone in the family picks their own.</Text>
        <Segmented options={APPEARANCE} value={themePref} onChange={(id) => me && setThemePreference(me.id, id)} style={{ marginBottom: 0 }} />
      </Card>

      <SectionHeader title="Account" />
      {isGuest && <AddEmailCard />}
      {isCloud && <Text style={[type.small, { marginBottom: spacing.sm }]}>{isGuest
        ? 'Signed in with the family code on this phone · everything syncs with your family.'
        : `Signed in as ${me?.email ?? 'you'} · everything syncs with your family.`}</Text>}
      <Button label="Sign out" variant="secondary" icon="log-out-outline" onPress={() => Alert.alert('Sign out?', isGuest
        ? 'You haven’t added an email yet, so you can’t sign back in to this account. You’d join again with the family code as a new person, and your gift ideas and claims would stay with the old one. Add your email first to keep them.'
        : isCloud
        ? 'Your family’s things stay saved. Sign back in with your email any time.'
        : 'The sample family stays on this phone. Sign back in any time.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: signOut },
      ])} />
      {isCloud && <Button label="Delete my account" variant="ghost" icon="trash-outline" onPress={() => router.push('/delete-account')} />}
      {!isCloud && <Button label="Reload sample family" variant="ghost" onPress={() => Alert.alert('Reload sample family?', 'This replaces everything on this device with the Rivera family demo.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Reload', onPress: loadSampleFamily },
      ])} />}
      {!isCloud && <Button label="Erase all data on this device" variant="danger" onPress={() => Alert.alert('Erase everything?', 'This can’t be undone.', [
        { text: 'Keep my data', style: 'cancel' }, { text: 'Erase', style: 'destructive', onPress: resetAll },
      ])} />}

      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit member' : 'Add a family member'}>
        {editing && (
          <>
            {editing.id ? (
              <View style={{ alignItems: 'center', marginBottom: spacing.md }}>
                <Avatar user={{ name: editing.name ?? '', avatarColor: editing.avatarColor ?? colors.plum, photoUri: editing.photoUri }} size={88}
                  onEditPhoto={() => pickProfilePhoto({
                    hasPhoto: Boolean(editing.photoUri),
                    onPicked: (uri) => { setMemberPhoto(editing.id!, uri); setEditing({ ...editing, photoUri: uri }); },
                    onRemove: () => { setMemberPhoto(editing.id!, undefined); setEditing({ ...editing, photoUri: undefined }); },
                  })} />
                <Text style={[type.small, { marginTop: 6 }]}>Tap the camera to {editing.photoUri ? 'change' : 'add'} a photo</Text>
              </View>
            ) : (
              <Text style={[type.small, { marginBottom: spacing.sm }]}>You can add a photo after saving.</Text>
            )}
            <Text style={[type.label, { marginBottom: 6 }]}>Fun emoji (games and the gift wheel)</Text>
            <ChipRow>{EMOJIS.map((e) => <Chip key={e} label={e} selected={editing.avatarEmoji === e} onPress={() => setEditing({ ...editing, avatarEmoji: e })} />)}</ChipRow>
            <Field label="Name" value={editing.name ?? ''} onChangeText={(name) => setEditing({ ...editing, name })} placeholder="Grandma Rosa" />
            {isAdmin && editing.id !== me?.id && (
              <Field label="Their email (optional)" value={editing.email ?? ''} onChangeText={(email) => setEditing({ ...editing, email })}
                placeholder="grandma@example.com" keyboardType="email-address" autoCapitalize="none" />
            )}
            {isAdmin && editing.id !== me?.id && isCloud && (
              <Text style={[type.small, { marginTop: -spacing.sm, marginBottom: spacing.md }]}>If they sign in with this email and join, this profile becomes theirs.</Text>
            )}
            <Field label="Relationship (optional)" value={editing.relationship ?? ''} onChangeText={(relationship) => setEditing({ ...editing, relationship })} placeholder="Grandma, Cousin, Uncle…" />
            <Field label="Birthday (MM-DD)" value={editing.birthday ?? ''} onChangeText={(birthday) => setEditing({ ...editing, birthday })} placeholder="04-17" keyboardType="numbers-and-punctuation" maxLength={5} />
            <Field label="Interests (comma separated)" value={interestsText} onChangeText={setInterestsText} placeholder="baking, jazz, crosswords" />
            {isAdmin && <ChipRow>{ROLES.map((r) => <Chip key={r.id} label={r.label} selected={editing.role === r.id} onPress={() => setEditing({ ...editing, role: r.id })} />)}</ChipRow>}
            <Button label="Save" onPress={saveMember} />
            {isAdmin && editing.id && editing.id !== me?.id && (
              <Button label="Remove from family" variant="danger" icon="person-remove-outline" onPress={() => confirmRemove(editing)} style={{ marginTop: spacing.sm }} />
            )}
          </>
        )}
      </Sheet>
    </Screen>
  );
}
