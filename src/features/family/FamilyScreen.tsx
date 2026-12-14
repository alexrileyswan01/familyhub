import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Avatar, AvatarStack, Button, Chip, ChipRow, Field, Glass, Screen, Sheet } from '@/components/ui';
import { toast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { pickProfilePhoto } from '@/services/photoService';
import { useAppStore, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { colors, spacing, type } from '@/theme';
import type { User } from '@/types/models';
import { InviteSheet, ROLES } from './InviteSheet';

const EMOJIS = ['🌻', '🎸', '🎨', '🦖', '🌹', '🎣', '🐶', '🚀', '⚽', '📚', '🍪', '🦄'];

/**
 * Family: who's in it (tap to edit), one Invite button (code, link and email/text invites in a
 * sheet) and the way to Settings. Appearance and account moved to Settings.
 */
export default function FamilyScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const members = useFamilyMembers();
  const { family, addMember, updateMember, setMemberPhoto } = useAppStore();
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const removeMember = useAppStore((s) => s.removeMember);
  const [editing, setEditing] = useState<Partial<User> | null>(null);
  const [inviting, setInviting] = useState(false);
  const [interestsText, setInterestsText] = useState('');
  const openEditor = (u: Partial<User>) => { setInterestsText((u.interests ?? []).join(', ')); setEditing(u); };
  const isAdmin = me?.role === 'admin';
  if (!family) return null;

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

      <Glass rounded={24} style={{ paddingHorizontal: spacing.lg, paddingVertical: 2, marginBottom: spacing.md }}>
        {members.map((m, i) => {
          const canEdit = isAdmin || m.id === me?.id;
          return (
            <Pressable key={m.id} disabled={!canEdit} onPress={() => openEditor(m)} accessibilityRole={canEdit ? 'button' : 'text'}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 12, opacity: pressed ? 0.7 : 1,
                borderTopWidth: i ? 1 : 0, borderTopColor: colors.border })}>
              <Avatar user={m} />
              <View style={{ flex: 1 }}>
                <Text style={type.label}>{m.name}{m.id === me?.id ? ' (you)' : ''}</Text>
                <Text style={type.small}>{[m.relationship, m.birthday && `🎂 ${m.birthday}`, ROLES.find((r) => r.id === m.role)?.label].filter(Boolean).join(' · ')}</Text>
              </View>
              {canEdit && <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />}
            </Pressable>
          );
        })}
      </Glass>
      {isAdmin && <Button small variant="ghost" label="Add a family member" icon="person-add-outline" onPress={() => openEditor({ avatarEmoji: '🙂', role: 'member' })} />}

      <Button label="Invite family" icon="people-outline" onPress={() => setInviting(true)} style={{ marginTop: spacing.sm }} />
      <Button label="Settings" variant="ghost" icon="settings-outline" onPress={() => router.push('/settings')} style={{ marginTop: spacing.xs }} />

      <InviteSheet visible={inviting} onClose={() => setInviting(false)} />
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
