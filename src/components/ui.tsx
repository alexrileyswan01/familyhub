import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Dimensions, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet,
  NativeScrollEvent, NativeSyntheticEvent, Text, TextInput, TextInputProps, TextStyle, useWindowDimensions, View, ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, FadeIn, runOnJS, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, fonts, glassTint, GlassTint, solidEdge, solidFill, inkOf, pastelOf, radius, scheme, shadow, spacing, touch, type } from '@/theme';
import type { User } from '@/types/models';

type IconName = keyof typeof Ionicons.glyphMap;

/** Without blur behind it, see-through glass looks washed out: raise the tint to at least 88% opacity. */
const solidTint = (rgba: string) => rgba.replace(/rgba\(([^)]+),\s*([\d.]+)\)/, (_, rgb, a) => `rgba(${rgb},${Math.max(Number(a), 0.88)})`);

/** Headings wrap evenly on iPhone, so a title never ends with one lonely word on its own line.
 *  Android uses the 'simple' line breaker: Samsung phones mis-measure text with the fancier ones
 *  and silently drop the last word ("Email me a" instead of "Email me a code"). */
export const balanced = { textBreakStrategy: 'simple', lineBreakStrategyIOS: 'push-out' } as const;
/** For short labels (buttons, chips): never lose the last word on Samsung phones. */
const safeLabel = { textBreakStrategy: 'simple' } as const;

// Styles are built at render time (not StyleSheet.create at load) so Light/Dark switches apply.
const st = () => ({
  screen: { flex: 1, backgroundColor: colors.bg } as ViewStyle,
  scroll: { padding: spacing.lg, paddingBottom: 140 } as ViewStyle,
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg, gap: spacing.sm } as ViewStyle,
  btn: { minHeight: touch, borderRadius: radius.pill, borderCurve: 'continuous', paddingHorizontal: spacing.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderWidth: 1.5 } as ViewStyle,
  input: { minHeight: touch, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.sm, borderCurve: 'continuous', paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: 16, fontFamily: fonts.body, color: colors.text, backgroundColor: colors.surface } as TextStyle,
  chip: { minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderCurve: 'continuous', borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' } as ViewStyle,
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.sm } as ViewStyle,
});

// ---------- Soft pastel glows behind every screen (what the glass frosts over) ----------
// Drawn once as soft radial gradients. (A live full-screen blur did the same job but made
// scrolling stutter on Android, where it re-blurs on every frame.)
export function GlowBackground() {
  const g = colors.glows;
  const o = scheme === 'dark' ? 0.9 : 0.85;
  const glow = (id: string, c: string, cx: string, cy: string) => (
    <RadialGradient id={id} cx={cx} cy={cy} r="0.55" gradientUnits="objectBoundingBox">
      <Stop offset="0" stopColor={c} stopOpacity={o} /><Stop offset="1" stopColor={c} stopOpacity={0} />
    </RadialGradient>
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
        <Defs>
          {glow('g0', g[0], '0.95', '0.05')}
          {glow('g1', g[1], '0', '0.42')}
          {glow('g2', g[2], '1', '0.8')}
          {glow('g3', g[3], '0.25', '1')}
        </Defs>
        <Rect x="-60" y="-260" width="560" height="560" fill="url(#g0)" />
        <Rect x="-330" y="90" width="560" height="560" fill="url(#g1)" />
        <Rect x="110" y="390" width="560" height="560" fill="url(#g2)" />
        <Rect x="-180" y="560" width="560" height="560" fill="url(#g3)" />
      </Svg>
    </View>
  );
}

/** Real blur is smooth on iPhone; on Android it costs too much while scrolling, so the tint carries the look there. */
export const useBlur = Platform.OS === 'ios';

/**
 * iOS "Reduce Transparency" (Settings > Accessibility > Display & Text Size). When it's on, glass drops its blur
 * and uses the opaque tint, the same look Android already gets. Read once, then kept in sync with the setting.
 */
let reduceTransparencyNow = false;
const reduceTransparencyListeners = new Set<(on: boolean) => void>();
if (Platform.OS === 'ios') {
  AccessibilityInfo.isReduceTransparencyEnabled().then((on) => { reduceTransparencyNow = on; reduceTransparencyListeners.forEach((f) => f(on)); }).catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceTransparencyChanged', (on) => { reduceTransparencyNow = on; reduceTransparencyListeners.forEach((f) => f(on)); });
}
export function useReduceTransparency() {
  const [on, setOn] = useState(reduceTransparencyNow);
  useEffect(() => {
    reduceTransparencyListeners.add(setOn);
    setOn(reduceTransparencyNow);
    return () => { reduceTransparencyListeners.delete(setOn); };
  }, []);
  return on;
}
/** True when glass should really blur: iPhone, with Reduce Transparency off. */
export function useGlassBlur() {
  const reduce = useReduceTransparency();
  return useBlur && !reduce;
}

// ---------- Screen ----------
export function Screen({ title, subtitle, right, children, scroll = true, edges = ['top'] }: {
  title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const s = st();
  const keyboard = useKeyboardHeight(); // extra room so fields low on the page can scroll above the keyboard
  const keepVisible = useKeepFieldVisible();
  const header = title ? (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Text style={type.title} accessibilityRole="header" {...balanced}>{title}</Text>
        {subtitle ? <Text style={[type.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  ) : null;
  return (
    <SafeAreaView style={s.screen} edges={edges}>
      <GlowBackground />
      {scroll ? (
        <ScrollView {...keepVisible} contentContainerStyle={[s.scroll, keyboard > 0 && { paddingBottom: keyboard + spacing.xl }]}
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
/**
 * variant="glass" (default): blur + tint + liquid top edge, for things that float above content.
 * variant="solid": a calm opaque warm card for content (no blur, no highlight line), same tint family and soft edge.
 * Content cards everywhere use solid (Card defaults to it); only things that float above content stay glass:
 * the tab bar, + sheet, hero pill, floating buttons, popovers and the Helper's input bar.
 */
export type SurfaceVariant = 'glass' | 'solid';
export function Glass({ children, style, tint = 'clear', rounded = radius.md, variant = 'glass' }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; tint?: GlassTint; rounded?: number; variant?: SurfaceVariant;
}) {
  const blur = useGlassBlur();
  if (variant === 'solid') {
    return (
      <View style={[{ borderRadius: rounded, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: solidEdge(), backgroundColor: solidFill(tint) }, style]}>
        {children}
      </View>
    );
  }
  return (
    <View style={[{ borderRadius: rounded, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: colors.glassEdge }, style]}>
      {blur && <BlurView tint={scheme === 'dark' ? 'dark' : 'light'} intensity={40} style={StyleSheet.absoluteFill} />}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: blur ? glassTint(tint) : solidTint(glassTint(tint)) }]} />
      {/* top highlight: the "liquid" edge */}
      <View style={{ position: 'absolute', top: 0, left: 16, right: 16, height: 1, backgroundColor: scheme === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.95)' }} />
      {children}
    </View>
  );
}

// ---------- Card ----------
export function Card({ children, style, onPress, index = 0, tint = 'clear', variant = 'solid' }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; index?: number; tint?: GlassTint; variant?: SurfaceVariant;
}) {
  // A card given its own backgroundColor (e.g. a coral banner) stays solid; otherwise it is glass.
  const flat = StyleSheet.flatten(style) ?? {};
  const solid = Boolean(flat.backgroundColor);
  const body = solid
    ? <View style={[{ borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.lg, marginBottom: spacing.md, ...shadow }, style]}>{children}</View>
    : <Glass tint={tint} variant={variant} style={[{ padding: spacing.lg, marginBottom: spacing.md }, style]}>{children}</Glass>;
  return (
    <Animated.View entering={FadeIn.duration(160)}>{/* a quick, still fade: no sliding or springing when switching tabs */}
      {onPress ? (
        <Pressable onPress={() => { onPress(); }} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] })} accessibilityRole="button">
          {body}
        </Pressable>
      ) : body}
    </Animated.View>
  );
}

// ---------- Button ----------
export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, small, style }: {
  label: string; onPress: () => void | Promise<unknown>; variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName; loading?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const s = st();
  const v = {
    primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.border },
    ghost: { bg: 'transparent', fg: colors.primaryDark, border: 'transparent' },
    // destructive actions stay quiet (red text, no box) so they never compete with the main button
    danger: { bg: 'transparent', fg: colors.danger, border: 'transparent' },
  }[variant];
  // A quick double tap must never do the thing twice (two reminders, two invites…):
  // ignore taps for a moment after one lands, and for as long as an async save is still running.
  const lastTap = useRef(0);
  const running = useRef(false);
  const press = () => {
    const now = Date.now();
    if (running.current || now - lastTap.current < 700) return;
    lastTap.current = now;
    const result = onPress();
    if (result && typeof (result as Promise<unknown>).finally === 'function') {
      running.current = true;
      (result as Promise<unknown>).finally(() => { running.current = false; });
    }
  };
  return (
    <Pressable
      onPress={press}
      hitSlop={small ? 6 : 0}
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
          <Text {...safeLabel} style={{ flexShrink: 1, textAlign: 'center', fontSize: small ? 14 : 16, fontFamily: fonts.bodyBold, color: v.fg }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color, bg }: {
  icon: IconName; onPress: () => void; label: string; color?: string; bg?: string;
}) {
  return (
    <Pressable onPress={() => { onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      hitSlop={10} style={({ pressed }) => [{ width: touch, height: touch, borderRadius: touch / 2, alignItems: 'center', justifyContent: 'center' }, { backgroundColor: bg ?? colors.surfaceAlt, opacity: pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={22} color={color ?? colors.text} />
    </Pressable>
  );
}

// ---------- Field ----------
export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const s = st();
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text {...safeLabel} style={[type.label, { marginBottom: 6 }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        keyboardAppearance={scheme}
        {...props}
        onFocus={(e) => { announceFieldFocus(); props.onFocus?.(e); }}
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
    <Pressable onPress={onPress ? () => { onPress(); } : undefined} accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected }} hitSlop={4}
      style={({ pressed }) => [s.chip, selected && { backgroundColor: c, borderColor: c }, pressed && { opacity: 0.6 }]}>
      <Text {...safeLabel} style={{ color: selected ? onC : colors.text, fontFamily: fonts.bodyBold, fontSize: 14 }}>{label}</Text>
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
      {/* the soft initial circle doubles as the placeholder while a photo loads, then the photo fades in over it */}
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.42, color: inkOf(base) }}>{initial}</Text>
      {user?.photoUri ? <FadeInPhoto uri={user.photoUri} /> : null}
    </View>
  );
  if (!onEditPhoto) return circle;
  const badge = Math.max(18, size * 0.38);
  return (
    <Pressable onPress={() => { onEditPhoto(); }} accessibilityRole="button"
      accessibilityLabel={user?.photoUri ? `Change ${user?.name}'s photo` : `Add a photo for ${user?.name}`} hitSlop={6}>
      {circle}
      <View style={{ position: 'absolute', right: -3, bottom: -3, width: badge, height: badge, borderRadius: badge / 2,
        backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="camera" size={badge * 0.55} color={colors.onPrimary} />
      </View>
    </Pressable>
  );
}

function FadeInPhoto({ uri }: { uri: string }) {
  const opacity = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} progressiveRenderingEnabled
        onLoad={() => { opacity.value = withTiming(1, { duration: 220 }); }} />
    </Animated.View>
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
      <Text style={type.h2} accessibilityRole="header" {...balanced}>{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={{ minHeight: touch, justifyContent: 'center' }}>
          <Text {...safeLabel} style={{ color: colors.primaryDark, fontFamily: fonts.bodyBold }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({ emoji, art, title, body, actionLabel, onAction }: {
  emoji: string; art?: ReactNode; title: string; body?: string; actionLabel?: string; onAction?: () => void;
}) {
  return (
    // Quiet on purpose: a plain solid card with the soft edge, so the button is the focus (#77). Keep tint "clear":
    // white in light mode and the surface color in dark mode, not a pastel.
    <Glass variant="solid" tint="clear" rounded={radius.lg} style={{ alignItems: 'center', padding: spacing.xl, marginVertical: spacing.sm }}>
      {art ?? <Text style={{ fontSize: 40 }}>{emoji}</Text>}
      <Text style={[type.h2, { textAlign: 'center', marginTop: spacing.sm }]} {...balanced}>{title}</Text>
      {body ? <Text style={[type.body, { textAlign: 'center', color: colors.textMuted, marginTop: 4 }]}>{body}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={{ marginTop: spacing.lg }} /> : null}
    </Glass>
  );
}

// ---------- Bottom sheet (modal) ----------
/** How tall the on-screen keyboard is right now (0 when hidden). */
export function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  // Edge-to-edge Android reports the keyboard minus the navigation bar under it, so the real
  // overlap is that number plus the bar (the bottom safe-area inset). iPhone reports it whole.
  const insets = useSafeAreaInsets();
  const navBar = Platform.OS === 'android' ? insets.bottom : 0;
  useEffect(() => {
    // iOS announces the keyboard before it animates in; Android only after.
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e: { endCoordinates: { height: number } }) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return height > 0 ? height + navBar : 0;
}

// Moving from one field to the next while the keyboard is already open fires no keyboard event,
// so Field tells any listening scroll view that focus moved.
const fieldFocusListeners = new Set<() => void>();
const announceFieldFocus = () => fieldFocusListeners.forEach((fn) => fn());

/**
 * Keeps the field you're typing in visible above the keyboard. Spread the result onto a ScrollView.
 * Android apps now draw edge to edge, so the phone no longer pushes the page up for the keyboard
 * (and the iPhone-only automaticallyAdjustKeyboardInsets does nothing there). This measures the focused
 * field and scrolls just enough to leave a gap above the keyboard, or brings it down from under the header.
 */
export function useKeepFieldVisible(gap = 32) {
  const ref = useRef<ScrollView>(null);
  const offset = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const insets = useSafeAreaInsets();

  const reveal = useCallback(() => {
    const top = keyboardTop.current;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const input = (TextInput as any).State?.currentlyFocusedInput?.();
    if (top == null || !input?.measureInWindow || !ref.current) return;
    input.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      const below = y + h + gap - top; // how far the field's bottom sits under the keyboard line
      const above = insets.top + 12 - y; // or hidden under the top of the screen
      if (below > 0) ref.current?.scrollTo({ y: offset.current + below, animated: true });
      else if (above > 0) ref.current?.scrollTo({ y: Math.max(0, offset.current - above), animated: true });
    });
  }, [gap, insets.top]);

  useEffect(() => {
    const ios = Platform.OS === 'ios';
    // Wait for the keyboard (iOS) or the extra bottom room (Android) to land before measuring.
    const later = () => setTimeout(reveal, ios ? 280 : 120);
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const { screenY, height } = e.endCoordinates;
      const top = screenY > 0 ? screenY : Dimensions.get('window').height - height;
      // Same Android quirk as useKeyboardHeight: the reported top sits a navigation bar too low.
      keyboardTop.current = ios ? top : top - insets.bottom;
      later();
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => { keyboardTop.current = null; });
    const onFocus = () => { if (keyboardTop.current != null) later(); };
    fieldFocusListeners.add(onFocus);
    return () => { show.remove(); hide.remove(); fieldFocusListeners.delete(onFocus); };
  }, [reveal, insets.bottom]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = e.nativeEvent.contentOffset.y; }, []);
  return { ref, onScroll, scrollEventThrottle: 16 };
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const keepVisible = useKeepFieldVisible(20);
  const s = st();
  // Lift the sheet above the keyboard ourselves (KeyboardAvoidingView doesn't work inside Android modals),
  // and shrink the scroll area so the field being typed in always stays on screen.
  const bottomPad = keyboard > 0 ? keyboard + spacing.md : insets.bottom + spacing.lg;
  const maxScroll = Math.max(160, Math.min(560, screenH - insets.top - bottomPad - 140));

  // Swipe down on the handle or title to dismiss. The drag follows your finger, can be caught
  // again mid-way, and settles with a short, calm glide (no spring, no bounce).
  const drag = useSharedValue(0);
  useEffect(() => { if (visible) drag.value = 0; }, [visible, drag]);
  const close = () => { Keyboard.dismiss(); onClose(); };
  const pan = Gesture.Pan()
    .activeOffsetY(6)
    .failOffsetX([-24, 24])
    .onBegin(() => { cancelAnimation(drag); })
    .onUpdate((e) => { drag.value = e.translationY > 0 ? e.translationY : e.translationY * 0.15; })
    .onEnd((e) => {
      if (e.translationY > 110 || e.velocityY > 900) {
        drag.value = withTiming(screenH, { duration: 180 }, (done) => { if (done) runOnJS(close)(); });
      } else {
        drag.value = withTiming(0, { duration: 180 });
      }
    });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} statusBarTranslucent>
      {/* gestures inside an Android modal need their own root */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12,20,40,0.45)' }]} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
          <Animated.View style={[{ backgroundColor: colors.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderCurve: 'continuous', padding: spacing.lg, paddingTop: 0, paddingBottom: bottomPad }, sheetStyle]}>
            <GestureDetector gesture={pan}>
              <View accessibilityHint="Swipe down to close">
                <View style={{ paddingVertical: spacing.sm }}>
                  <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
                </View>
                <View style={[s.section, { marginTop: 0 }]}>
                  <Text style={[type.h2, { flex: 1 }]} {...balanced}>{title}</Text>
                  <IconButton icon="close" label="Close" onPress={onClose} />
                </View>
              </View>
            </GestureDetector>
            <ScrollView {...keepVisible} keyboardShouldPersistTaps="handled" style={{ maxHeight: maxScroll }}>{children}</ScrollView>
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ---------- Small shared pieces (Golden hour fine-tuning) ----------
/** A tinted circle holding an emoji or an icon: the leading mark on cards and rows. */
export function IconBadge({ emoji, icon, color = colors.primary, size = 44 }: { emoji?: string; icon?: IconName; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: color + '24' }}>
      {icon ? <Ionicons name={icon} size={size * 0.5} color={color} /> : <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>}
    </View>
  );
}

/** Full-width segmented control for 2 to 5 short options. Always fits the screen: no sideways scrolling. */
export function Segmented<T extends string>({ options, value, onChange, style }: {
  options: { id: T; label: string }[]; value: T; onChange: (id: T) => void; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View accessibilityRole="tablist" style={[{ flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.surfaceAlt, marginBottom: spacing.md }, style]}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => { onChange(o.id); }} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.label}
            style={{ flex: 1, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, backgroundColor: on ? colors.accent : 'transparent' }}>
            <Text {...safeLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
              style={{ fontFamily: on ? fonts.bodyBold : fonts.semibold, fontSize: 13, color: on ? colors.onAccent : colors.textMuted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pick one family member: a sideways row of photos with first names (like stories), the chosen one ringed in gold. */
export function PersonPicker({ people, value, onChange, meId }: { people: User[]; value?: string; onChange: (id: string) => void; meId?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -spacing.lg, marginBottom: spacing.md }}
      contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }} accessibilityRole="tablist">
      {people.map((p) => {
        const on = p.id === value;
        return (
          <Pressable key={p.id} onPress={() => { onChange(p.id); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={p.id === meId ? 'My list' : p.name} style={{ alignItems: 'center', width: 64 }}>
            <View style={{ padding: 2, borderRadius: 32, borderWidth: 2, borderColor: on ? colors.primary : 'transparent' }}>
              <Avatar user={p} size={52} />
            </View>
            <Text {...safeLabel} numberOfLines={1} style={{ marginTop: 4, fontFamily: on ? fonts.bodyBold : fonts.body, fontSize: 12, color: on ? colors.text : colors.textMuted }}>
              {p.id === meId ? 'Me' : p.name.replace(/^(Grandma|Grandpa|Aunt|Uncle)\s+/, '').split(' ')[0]}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
