import * as Clipboard from 'expo-clipboard';
import React, { useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { Button, Chip, ChipRow, Field, Sheet } from '@/components/ui';
import { toast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { dispatchZap } from '@/services/zapierService';
import { sendInviteEmail } from '@/services/cloud';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, fonts, radius, spacing, type } from '@/theme';
import type { FamilyInvite, FamilyRole } from '@/types/models';
import { makeId } from '@/utils/id';

export const ROLES: { id: FamilyRole; label: string }[] = [
  { id: 'admin', label: 'Admin / Parent' }, { id: 'member', label: 'Member' }, { id: 'kid', label: 'Kid-friendly' },
];
// Web page that opens the app (or explains how to get it), hosted on GitHub Pages: docs/join.html.
// An empty value (e.g. a copied .env with the line left blank) falls back to the default too.
const JOIN_PAGE = process.env.EXPO_PUBLIC_INVITE_BASE_URL?.trim() || 'https://alexrileyswan01.github.io/familyhub/join.html';
const joinLink = (code: string, familyName: string) => `${JOIN_PAGE}?code=${code}&f=${encodeURIComponent(familyName)}`;

/**
 * Invite family: the family code with Share and Copy up front. Sending a personal email or text
 * invite (with a role), recent invites and making a new code sit one tap further in.
 */
export function InviteSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const me = useCurrentUser();
  const family = useAppStore((s) => s.family);
  const invites = useAppStore((s) => s.invites);
  const createInvite = useAppStore((s) => s.createInvite);
  const createInviteCloud = useAppStore((s) => s.createInviteCloud);
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const refreshFromCloud = useAppStore((s) => s.refreshFromCloud);
  const newFamilyCode = useAppStore((s) => s.newFamilyCode);
  const [newCodeBusy, setNewCodeBusy] = useState(false);
  const [showSend, setShowSend] = useState(false);
  const [inviteTo, setInviteTo] = useState('');
  const [inviteRole, setInviteRole] = useState<FamilyRole>('member');
  const [sending, setSending] = useState(false);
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

  return (
    <Sheet visible={visible} onClose={onClose} title="Invite family">
      <Text style={[type.small, { marginBottom: spacing.md }]}>Anyone with this code can join with just their name, so only share it with family.</Text>
      <View style={{ borderRadius: radius.md, backgroundColor: colors.surfaceAlt, paddingVertical: spacing.lg, alignItems: 'center', marginBottom: spacing.md }}>
        <Text selectable accessibilityLabel={`Family code ${family.inviteCode.split('').join(' ')}`}
          style={{ fontSize: 32, fontFamily: fonts.bodyBold, letterSpacing: 6, color: colors.primaryDark }}>{family.inviteCode}</Text>
      </View>
      <Button label="Share invite link" icon="share-outline" onPress={shareLink} />
      <Button label="Copy code" icon="copy-outline" variant="secondary" style={{ marginTop: spacing.sm }}
        onPress={async () => { await Clipboard.setStringAsync(family.inviteCode); toast('Code copied!', 'success'); }} />
      {isAdmin && <Button small variant="ghost" label="Make a new code" icon="refresh-outline" loading={newCodeBusy} onPress={makeNewCode} style={{ marginTop: spacing.xs }} />}

      {!showSend ? (
        <Pressable onPress={() => setShowSend(true)} accessibilityRole="button" hitSlop={6} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.primaryDark }}>Send by email or text instead</Text>
        </Pressable>
      ) : (
        <View style={{ marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Field label="Send an invite by email or text" value={inviteTo} onChangeText={setInviteTo} placeholder="grandpa@example.com or +1 555 123 4567" autoCapitalize="none" keyboardType="email-address" />
          <Text style={[type.label, { marginBottom: 6 }]}>Their role</Text>
          <ChipRow>{ROLES.map((r) => <Chip key={r.id} label={r.label} selected={inviteRole === r.id} onPress={() => setInviteRole(r.id)} />)}</ChipRow>
          <Button label="Send invite" icon="paper-plane-outline" onPress={sendInvite} loading={sending} disabled={!isAdmin} />
          {!isAdmin && <Text style={[type.small, { marginTop: 6 }]}>Only admins can send invites. Share the code instead!</Text>}
          {invites.length > 0 && (
            <View style={{ marginTop: spacing.md }}>
              <Text style={[type.label, { marginBottom: spacing.xs }]}>Recent invites</Text>
              {invites.slice(0, 5).map((inv, i) => (
                <View key={inv.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>{inv.sentTo ?? inv.channel}</Text>
                  <Text style={[type.small, { textTransform: 'capitalize' }]}>{inv.status}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </Sheet>
  );
}
