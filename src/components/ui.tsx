import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import React, { ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet,
  Text, TextInput, TextInputProps, useWindowDimensions, View, ViewStyle,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/services/haptics';
import { colors, fonts, glassTint, GlassTint, inkOf, pastelOf, radius, scheme, shadow, spacing, touch, type } from '@/theme';
import type { User } from '@/types/models';

type IconName = keyof typeof Ionicons.glyphMap;

// Styles are built at render time (not StyleSheet.create at load) so Light/Dark switches apply.
const st = () => ({
  screen: { flex: 1, backgroundColor: colors.bg } as ViewStyle,
  scroll: { padding: spacing.lg, paddingBottom: 140 } as ViewStyle,
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg, gap: spacing.sm } as ViewStyle,
  btn: { minHeight: touch, borderRadius: radius.pill, paddingHorizontal: spacing.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderWidth: 1.5 } as ViewStyle,
  input: { minHeight: touch, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, fontFamily: fonts.body, color: colors.text, backgroundColor: colors.surface },
  chip: { minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' } as ViewStyle,
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.sm } as ViewStyle,
});

// ---------- Soft pastel glows behind every screen (what the glass frosts over) ----------
export function GlowBackground() {
  const g = colors.glows;
  const blob = (c: string, pos: ViewStyle) => (
    <View style={[{ position: 'absolute', width: 340, height: 340, borderRadius: 170, backgroundColor: c, opacity: scheme === 'dark' ? 0.9 : 0.85 }, pos]} />
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {blob(g[0], { top: -120, right: -120 })}
      {blob(g[1], { top: 220, left: -170 })}
      {blob(g[2], { bottom: 60, right: -150 })}
      {blob(g[3], { bottom: -170, left: -60 })}
      <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={90} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
    </View>
  );
}

// ---------- Screen ----------
export function Screen({ title, subtitle, right, children, scroll = true, edges = ['top'] }: {
  title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const s = st();
  const keyboard = useKeyboardHeight(); // extra room so fields low on the page can scroll above the keyboard
  const header = title ? (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Text style={type.title} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={[type.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  ) : null;
  return (
    <SafeAreaView style={s.screen} edges={edges}>
      <GlowBackground />
      {scroll ? (
        <ScrollView contentContainerStyle={[s.scroll, keyboard > 0 && { paddingBottom: keyboard + spacing.xl }]}
          keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[s.scroll, { flex: 1 }]}>{header}{children}</View>
      )}
    </SafeAreaView>
  );
}

// ---------- Liquid Glass surface ----------
export function Glass({ children, style, tint = 'clear', rounded = radius.md }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; tint?: GlassTint; rounded?: number;
}) {
  return (
    <View style={[{ borderRadius: rounded, overflow: 'hidden', borderWidth: 1, borderColor: colors.glassEdge }, style]}>
      <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={40} experimentalBlurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: glassTint(tint) }]} />
      {/* top highlight: the "liquid" edge */}
      <View style={{ position: 'absolute', top: 0, left: 16, right: 16, height: 1, backgroundColor: scheme === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.95)' }} />
      {children}
    </View>
  );
}

// ---------- Card ----------
export function Card({ children, style, onPress, index = 0, tint = 'clear' }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; index?: number; tint?: GlassTint;
}) {
  // A card given its own backgroundColor (e.g. a coral banner) stays solid; otherwise it is glass.
  const flat = StyleSheet.flatten(style) ?? {};
  const solid = Boolean(flat.backgroundColor);
  const body = solid
    ? <View style={[{ borderRadius: radius.md, padding: spacing.lg, marginBottom: spacing.md, ...shadow }, style]}>{children}</View>
    : <Glass tint={tint} style={[{ padding: spacing.lg, marginBottom: spacing.md }, style]}>{children}</Glass>;
  return (
    <Animated.View entering={FadeIn.duration(160)}>{/* a quick, still fade: no sliding or springing when switching tabs */}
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
  const s = st();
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
      style={({ pressed }) => [s.btn, small && { minHeight: 40, paddingHorizontal: spacing.lg },
        { backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 16 : 20} color={v.fg} /> : null}
          <Text style={{ fontSize: small ? 14 : 16, fontFamily: fonts.bodyBold, color: v.fg }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color, bg }: {
  icon: IconName; onPress: () => void; label: string; color?: string; bg?: string;
}) {
  return (
    <Pressable onPress={() => { haptics.tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      hitSlop={6} style={({ pressed }) => [{ width: touch, height: touch, borderRadius: touch / 2, alignItems: 'center', justifyContent: 'center' }, { backgroundColor: bg ?? colors.surfaceAlt, opacity: pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={22} color={color ?? colors.text} />
    </Pressable>
  );
}

// ---------- Field ----------
export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const s = st();
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={[type.label, { marginBottom: 6 }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        keyboardAppearance={scheme}
        {...props}
        style={[s.input, props.multiline && { minHeight: 88, textAlignVertical: 'top' }, error && { borderColor: colors.danger }, props.style]}
      />
      {error ? <Text style={[type.small, { color: colors.danger, marginTop: 4 }]}>{error}</Text> : null}
    </View>
  );
}

// ---------- Chip ----------
export function Chip({ label, selected, onPress, color }: {
  label: string; selected?: boolean; onPress?: () => void; color?: string;
}) {
  const s = st();
  const c = color ?? colors.accent;
  const onC = color ? colors.white : colors.onAccent;
  return (
    <Pressable onPress={onPress ? () => { haptics.select(); onPress(); } : undefined} accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected }}
      style={({ pressed }) => [s.chip, selected && { backgroundColor: c, borderColor: c }, pressed && { opacity: 0.6 }]}>
      <Text style={{ color: selected ? onC : colors.text, fontFamily: fonts.bodyBold, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export const ChipRow = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>{children}</View>
);

// ---------- Avatar: photo, or a pastel initial circle until a photo is added ----------
export function Avatar({ user, size = 44, ring, onEditPhoto }: {
  user?: Pick<User, 'avatarColor' | 'name' | 'photoUri'>; size?: number; ring?: boolean; onEditPhoto?: () => void;
}) {
  const base = user?.avatarColor ?? '#9C89B8';
  const initial = (user?.name ?? '?').replace(/^(Grandma|Grandpa|Aunt|Uncle)\s+/i, '').charAt(0).toUpperCase();
  const circle = (
    <View accessibilityLabel={user?.photoUri ? user?.name : `${user?.name ?? 'Someone'}, no photo yet`} style={{
      width: size, height: size, borderRadius: size / 2, backgroundColor: pastelOf(base), overflow: 'hidden',
      alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 3 : 0, borderColor: colors.bg,
    }}>
      {user?.photoUri
        ? <Image source={{ uri: user.photoUri }} style={{ width: '100%', height: '100%' }} />
        : <Text style={{ fontFamily: fonts.display, fontSize: size * 0.42, color: inkOf(base) }}>{initial}</Text>}
    </View>
  );
  if (!onEditPhoto) return circle;
  const badge = Math.max(18, size * 0.38);
  return (
    <Pressable onPress={() => { haptics.tap(); onEditPhoto(); }} accessibilityRole="button"
      accessibilityLabel={user?.photoUri ? `Change ${user?.name}'s photo` : `Add a photo for ${user?.name}`} hitSlop={6}>
      {circle}
      <View style={{ position: 'absolute', right: -3, bottom: -3, width: badge, height: badge, borderRadius: badge / 2,
        backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="camera" size={badge * 0.55} color={colors.white} />
      </View>
    </Pressable>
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
  const s = st();
  return (
    <View style={s.section}>
      <Text style={type.h2} accessibilityRole="header">{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={{ minHeight: touch, justifyContent: 'center' }}>
          <Text style={{ color: colors.primaryDark, fontFamily: fonts.bodyBold }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({ emoji, title, body, actionLabel, onAction }: {
  emoji: string; title: string; body?: string; actionLabel?: string; onAction?: () => void;
}) {
  return (
    <Glass tint="lavender" rounded={radius.lg} style={{ alignItems: 'center', padding: spacing.xl, marginVertical: spacing.sm }}>
      <Text style={{ fontSize: 48 }}>{emoji}</Text>
      <Text style={[type.h2, { textAlign: 'center', marginTop: spacing.sm }]}>{title}</Text>
      {body ? <Text style={[type.body, { textAlign: 'center', color: colors.textMuted, marginTop: 4 }]}>{body}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={{ marginTop: spacing.lg }} /> : null}
    </Glass>
  );
}

// ---------- Bottom sheet (modal) ----------
/** How tall the on-screen keyboard is right now (0 when hidden). */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    // iOS announces the keyboard before it animates in; Android only after.
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e: { endCoordinates: { height: number } }) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height;
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const s = st();
  // Lift the sheet above the keyboard ourselves (KeyboardAvoidingView doesn't work inside Android modals),
  // and shrink the scroll area so the field being typed in always stays on screen.
  const bottomPad = keyboard > 0 ? keyboard + spacing.md : insets.bottom + spacing.lg;
  const maxScroll = Math.max(160, Math.min(560, screenH - insets.top - bottomPad - 140));
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,18,31,0.45)' }]} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, paddingBottom: bottomPad }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.sm }} />
          <View style={[s.section, { marginTop: 0 }]}>
            <Text style={type.h2}>{title}</Text>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: maxScroll }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}
