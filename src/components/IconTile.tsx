import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, View } from 'react-native';
import { colors } from '@/theme';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Dark ink for icons on pastel tiles: stays readable on peach, lavender and mint. */
export const TILE_INK = '#2B2350';

/**
 * A pastel tile with an outline icon in dark ink (#75). Icons, not emoji, mark what a row is.
 * decoration = the item's own emoji (a holiday's 🎄, a gift swap's emoji), shown small in the corner.
 * The tile is decorative: screen readers skip it and the row's text says what it is.
 */
// ink: pass colors.text when the tint is see-through or dark (Home's rows in dark mode); pastel tints keep the dark ink.
export function IconTile({ icon, tint, size = 44, rounded = 12, decoration, ink = TILE_INK }: {
  icon: IconName; tint: string; size?: number; rounded?: number; decoration?: string; ink?: string;
}) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: rounded, borderCurve: 'continuous', backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={Math.round(size * 0.5)} color={ink} />
      {decoration ? (
        <View style={{ position: 'absolute', right: -4, bottom: -4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
          backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 11, lineHeight: 14 }}>{decoration}</Text>
        </View>
      ) : null}
    </View>
  );
}
