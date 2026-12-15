import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Modal, Platform, Pressable, Text, View, type View as RNView } from 'react-native';
import { Glass } from '@/components/ui';
import { colors, fonts, radius, scheme, spacing } from '@/theme';

type Item = { id: string; label: string; icon: keyof typeof Ionicons.glyphMap; badge?: number; selected?: boolean; onPress: () => void };

/**
 * Plan's "⋯" button and its small menu (To-dos, Find a time). Calendar and Who's free are the two main views;
 * the extras live here. While an extra view is open the button shows its name, so you always know where you are.
 * A count badge shows when a poll needs your vote. The menu fades in (no bounce), closes on tap outside or Back,
 * is a modal for screen readers, and puts focus on its first item.
 */
export function PlanMoreMenu({ items, current, badge = 0 }: { items: Item[]; current?: string; badge?: number }) {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const btn = useRef<RNView>(null);
  const first = useRef<RNView>(null);
  const show = () => {
    btn.current?.measureInWindow((_x, y, _w, h) => { setTop(y + h + 6); setOpen(true); });
  };
  useEffect(() => {
    if (!open) return;
    if (Platform.OS === 'web') return; // findNodeHandle isn't supported on web; the browser keeps its own focus order
    const t = setTimeout(() => {
      try { const n = first.current && findNodeHandle(first.current); if (n) AccessibilityInfo.setAccessibilityFocus(n); } catch { /* focus is a nicety */ }
    }, 250);
    return () => clearTimeout(t);
  }, [open]);
  const label = (current ? current + '. ' : '') + 'More Plan options' + (badge ? ', ' + badge + (badge === 1 ? ' poll needs' : ' polls need') + ' your vote' : '');
  const on = !!current;
  return (
    <>
      <Pressable ref={btn} onPress={show} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} hitSlop={4}
        style={({ pressed }) => ({ minWidth: 44, height: 44, borderRadius: 22, paddingHorizontal: on ? 14 : 0, flexDirection: 'row', gap: 4,
          alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.accent : colors.surfaceAlt, opacity: pressed ? 0.8 : 1 })}>
        {on && <Text numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onAccent }}>{current}</Text>}
        <Ionicons name={on ? 'chevron-down' : 'ellipsis-horizontal'} size={on ? 16 : 20} color={on ? colors.onAccent : colors.text} />
        {badge > 0 && (
          <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.primary,
            alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 10, color: colors.onPrimary }}>{badge > 9 ? '9+' : badge}</Text>
          </View>
        )}
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        {/* The backdrop is a sibling of the menu, not its parent, so screen readers can reach every item. */}
        <View style={{ flex: 1 }} accessibilityViewIsModal>
          <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: scheme === 'dark' ? 'rgba(8,6,16,0.35)' : 'rgba(43,35,80,0.12)' }}
            onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close menu" />
          <View style={{ position: 'absolute', top, right: spacing.lg, width: 230 }} accessibilityRole="menu">
            <Glass rounded={radius.md} style={{ paddingVertical: 6 }}>
              {items.map((it, i) => (
                <Pressable key={it.id} ref={i === 0 ? first : undefined} onPress={() => { setOpen(false); it.onPress(); }}
                  accessibilityRole="menuitem" accessibilityState={{ selected: !!it.selected }}
                  accessibilityLabel={it.label + (it.badge ? ', ' + it.badge + (it.badge === 1 ? ' poll needs' : ' polls need') + ' your vote' : '')}
                  style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, opacity: pressed ? 0.7 : 1 })}>
                  <Ionicons name={it.icon} size={20} color={colors.primaryDark} />
                  <Text style={{ flex: 1, fontFamily: it.selected ? fonts.bodyBold : fonts.semibold, fontSize: 15, color: colors.text }}>{it.label}</Text>
                  {!!it.badge && (
                    <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontFamily: fonts.bodyBold, fontSize: 12, color: colors.onPrimary }}>{it.badge > 9 ? '9+' : it.badge}</Text>
                    </View>
                  )}
                  {it.selected && <Ionicons name="checkmark" size={18} color={colors.primaryDark} />}
                </Pressable>
              ))}
            </Glass>
          </View>
        </View>
      </Modal>
    </>
  );
}
