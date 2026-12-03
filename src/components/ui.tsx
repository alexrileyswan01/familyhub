import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet,
  Text, TextInput, TextInputProps, View, ViewStyle,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/services/haptics';
import { colors, radius, shadow, spacing, touch, type } from '@/theme';
import type { User } from '@/types/models';

type IconName = keyof typeof Ionicons.glyphMap;

// ---------- Screen ----------
export function Screen({ title, subtitle, right, children, scroll = true, edges = ['top'] }: {
  title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const header = title ? (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={type.title} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={[type.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  ) : null;
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { flex: 1 }]}>{header}{children}</View>
      )}
    </SafeAreaView>
  );
}

// ---------- Card ----------
export function Card({ children, style, onPress, index = 0 }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; index?: number;
}) {
  const body = <View style={[styles.card, style]}>{children}</View>;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).springify().damping(18)}>
      {onPress ? (
        <Pressable onPress={() => { haptics.tap(); onPress(); }} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] })} accessibilityRole="button">
          {body}
        </Pressable>
      ) : body}
    </Animated.View>
  );
}

// ---------- Button ----------
export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, small, style }: {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName; loading?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const v = {
    primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.border },
    ghost: { bg: 'transparent', fg: colors.primaryDark, border: 'transparent' },
    danger: { bg: colors.surface, fg: colors.danger, border: colors.border },
  }[variant];
  return (
    <Pressable
      onPress={() => { haptics.tap(); onPress(); }}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={({ pressed }) => [styles.btn, small && styles.btnSmall,
        { backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 16 : 20} color={v.fg} /> : null}
          <Text style={[styles.btnText, small && { fontSize: 14 }, { color: v.fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color = colors.text, bg = colors.surfaceAlt }: {
  icon: IconName; onPress: () => void; label: string; color?: string; bg?: string;
}) {
  return (
    <Pressable onPress={() => { haptics.tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      hitSlop={6} style={({ pressed }) => [styles.iconBtn, { backgroundColor: bg, opacity: pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

// ---------- Field ----------
export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={[type.label, { marginBottom: 6 }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, props.multiline && { minHeight: 88, textAlignVertical: 'top' }, error && { borderColor: colors.danger }, props.style]}
      />
      {error ? <Text style={[type.small, { color: colors.danger, marginTop: 4 }]}>{error}</Text> : null}
    </View>
  );
}

// ---------- Chip ----------
export function Chip({ label, selected, onPress, color = colors.primary }: {
  label: string; selected?: boolean; onPress?: () => void; color?: string;
}) {
  return (
    <Pressable onPress={onPress ? () => { haptics.select(); onPress(); } : undefined} accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected }}
      style={[styles.chip, selected && { backgroundColor: color, borderColor: color }]}>
      <Text style={{ color: selected ? colors.white : colors.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export const ChipRow = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>{children}</View>
);

// ---------- Avatar ----------
export function Avatar({ user, size = 44, ring }: { user?: Pick<User, 'avatarEmoji' | 'avatarColor' | 'name'>; size?: number; ring?: boolean }) {
  return (
    <View accessibilityLabel={user?.name} style={{
      width: size, height: size, borderRadius: size / 2, backgroundColor: user?.avatarColor ?? colors.border,
      alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 3 : 0, borderColor: colors.white,
    }}>
      <Text style={{ fontSize: size * 0.5 }}>{user?.avatarEmoji ?? '🙂'}</Text>
    </View>
  );
}

export function AvatarStack({ users, size = 32 }: { users: User[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {users.slice(0, 5).map((u, i) => (
        <View key={u.id} style={{ marginLeft: i === 0 ? 0 : -size / 3 }}><Avatar user={u} size={size} ring /></View>
      ))}
    </View>
  );
}

// ---------- Section header & empty state ----------
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.section}>
      <Text style={type.h2} accessibilityRole="header">{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={{ minHeight: touch, justifyContent: 'center' }}>
          <Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({ emoji, title, body, actionLabel, onAction }: {
  emoji: string; title: string; body?: string; actionLabel?: string; onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <Text style={{ fontSize: 48 }}>{emoji}</Text>
      <Text style={[type.h2, { textAlign: 'center', marginTop: spacing.sm }]}>{title}</Text>
      {body ? <Text style={[type.body, { textAlign: 'center', color: colors.textMuted, marginTop: 4 }]}>{body}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={{ marginTop: spacing.lg }} /> : null}
    </View>
  );
}

// ---------- Bottom sheet (modal) ----------
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.grabber} />
          <View style={[styles.section, { marginTop: 0 }]}>
            <Text style={type.h2}>{title}</Text>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 560 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg, gap: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.lg, marginBottom: spacing.md, ...shadow },
  btn: { minHeight: touch, borderRadius: radius.pill, paddingHorizontal: spacing.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderWidth: 1.5 },
  btnSmall: { minHeight: 40, paddingHorizontal: spacing.lg },
  btnText: { fontSize: 16, fontWeight: '700' },
  iconBtn: { width: touch, height: touch, borderRadius: touch / 2, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: touch, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, color: colors.text, backgroundColor: colors.surface },
  chip: { minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.sm },
  empty: { alignItems: 'center', padding: spacing.xl, backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, marginVertical: spacing.sm },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(61,64,91,0.35)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.sm },
});
