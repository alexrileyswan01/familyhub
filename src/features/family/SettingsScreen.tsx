import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Button, Chip, ChipRow, Glass, Screen, SectionHeader, Segmented } from '@/components/ui';
import { toast } from '@/components/Toast';
import { ensurePermission } from '@/services/notificationService';
import { useEventAlertPrefs } from '@/store/eventAlertPrefs';
import { useAppStore, useCurrentUser, useThemePreference } from '@/store/appStore';
import { colors, FORCE_LIGHT, fonts, scheme, spacing, ThemePreference, type } from '@/theme';
import { AddEmailCard } from './AddEmailCard';
import { Alert } from '@/utils/alert';

const APPEARANCE: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'Auto' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' },
];

/** One row in the account card: a soft tile, a title and a detail line, optionally tappable. */
function Row({ icon, title, sub, onPress, first }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress?: () => void; first?: boolean }) {
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, borderCurve: 'continuous', backgroundColor: colors.sky + (scheme === 'dark' ? '30' : 'AA'), alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text textBreakStrategy="simple" style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>{title}</Text>
        <Text textBreakStrategy="simple" numberOfLines={2} style={type.small}>{sub}</Text>
      </View>
      {onPress && <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />}
    </View>
  );
  return onPress
    ? <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>{body}</Pressable>
    : body;
}

/**
 * Settings: appearance and everything about your account (connected stores, sign out, delete).
 * It used to share a page with the family; it opens from Family now, and from family setup
 * before you've joined one.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const me = useCurrentUser();
  const { signOut, loadSampleFamily, resetAll } = useAppStore();
  const isCloud = useAppStore((s) => s.mode === 'cloud');
  const isGuest = useAppStore((s) => s.mode === 'cloud' && s.isGuest);
  const hasFamily = useAppStore((s) => Boolean(s.family && s.currentUserId && s.family.memberIds.includes(s.currentUserId)));
  const themePref = useThemePreference();
  const setThemePreference = useAppStore((s) => s.setThemePreference);
  const alertPrefs = useEventAlertPrefs();
  /** Turning slot alerts on is the first moment we may ask for the notification permission. */
  const toggleSlots = async () => {
    if (alertPrefs.slots) return alertPrefs.setPref({ slots: false });
    if (Platform.OS !== 'web' && !(await ensurePermission())) return toast('Turn on notifications for Merrily in your phone’s settings to get alerts.', 'warn');
    alertPrefs.setPref({ slots: true });
  };

  return (
    <Screen title="Settings" edges={[]}>
      {/* Hidden while the app is light-only (FORCE_LIGHT in src/theme, #80); comes back when dark mode does. */}
      {!FORCE_LIGHT && (
        <>
          <SectionHeader title="Appearance" />
          <Text style={[type.small, { marginBottom: spacing.sm }]}>Auto matches your phone. Just for you: everyone in the family picks their own.</Text>
          <Segmented options={APPEARANCE} value={themePref} onChange={(id) => me && setThemePreference(me.id, id)} />
        </>
      )}

      <SectionHeader title="Event alerts" />
      <Text style={[type.small, { marginBottom: spacing.sm }]}>Only on this phone, and nothing is sent to anyone. Pick “Remind me” on any event for a reminder before it.</Text>
      <ChipRow>
        <Chip label={(alertPrefs.slots ? '✓ ' : '') + 'Slots I’ve claimed, the evening before'} selected={alertPrefs.slots} onPress={toggleSlots} />
        <Chip label={(alertPrefs.quiet ? '✓ ' : '') + 'Quiet hours 10 PM – 7 AM'} selected={alertPrefs.quiet} onPress={() => alertPrefs.setPref({ quiet: !alertPrefs.quiet })} />
        <Chip label={(alertPrefs.details ? '✓ ' : '') + 'Show details on the lock screen'} selected={alertPrefs.details} onPress={() => alertPrefs.setPref({ details: !alertPrefs.details })} />
      </ChipRow>

      <SectionHeader title="Account" />
      <Glass variant="solid" rounded={24} style={{ paddingHorizontal: spacing.lg, paddingVertical: 2, marginBottom: spacing.md }}>
        <Row first icon={isCloud ? (isGuest ? 'key-outline' : 'mail-outline') : 'sparkles-outline'}
          title={isCloud ? 'Signed in' : 'Sample family'}
          sub={!isCloud ? 'Stays on this phone only' : isGuest ? 'With the family code on this phone' : `${me?.email ?? 'you'} · syncs with your family`} />
        {hasFamily && <Row icon="bag-handle-outline" title="Connected stores" sub="Import wishlists" onPress={() => router.push('/connected-accounts')} />}
      </Glass>
      {isGuest && <AddEmailCard />}
      <Button label="Sign out" variant="secondary" icon="log-out-outline" onPress={() => Alert.alert('Sign out?', isGuest
        ? 'You haven’t added an email yet, so you can’t sign back in to this account. You’d join again with the family code as a new person, and your gift ideas and claims would stay with the old one. Add your email first to keep them.'
        : isCloud
        ? 'Your family’s things stay saved. Sign back in with your email any time.'
        : 'The sample family stays on this phone. Sign back in any time.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: signOut },
      ])} />
      {isCloud && <Button label="Delete my account" variant="ghost" icon="trash-outline" onPress={() => router.push('/delete-account')} style={{ marginTop: spacing.xs }} />}
      {!isCloud && <Button label="Reload sample family" variant="ghost" onPress={() => Alert.alert('Reload sample family?', 'This replaces everything on this device with the Rivera family demo.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Reload', onPress: loadSampleFamily },
      ])} />}
      {!isCloud && <Button label="Erase all data on this device" variant="danger" onPress={() => Alert.alert('Erase everything?', 'This can’t be undone.', [
        { text: 'Keep my data', style: 'cancel' }, { text: 'Erase', style: 'destructive', onPress: resetAll },
      ])} />}

    </Screen>
  );
}
