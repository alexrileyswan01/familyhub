import React, { forwardRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius } from '@/theme';

/**
 * The emailed code as one box per digit. Underneath it's a single hidden text field, so paste and
 * the iOS / Android one-time-code autofill work as before; tapping any box focuses that field.
 * Screen readers hear one field ("6-digit code"), not six. No maxLength on the field: a pasted "123 456" is cut to digits by onChange.
 */
export const CodeBoxes = forwardRef<TextInput, { value: string; length: number; onChange: (v: string) => void; onSubmit?: () => void }>(
  function CodeBoxes({ value, length, onChange, onSubmit }, ref) {
    const focus = () => (ref && typeof ref !== 'function' ? ref.current?.focus() : undefined);
    const narrow = length > 6;
    return (
      <Pressable onPress={focus} accessible={false} style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: narrow ? 6 : 8 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {Array.from({ length }, (_, i) => {
            const active = i === Math.min(value.length, length - 1) && value.length < length;
            return (
              <View key={i} style={{ flex: 1, maxWidth: 52, height: 58, borderRadius: radius.sm, borderCurve: 'continuous', borderWidth: active ? 2 : 1,
                borderColor: active ? colors.accent : colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: fonts.displayMedium, fontSize: narrow ? 22 : 26, color: colors.text }}>{value[i] ?? ''}</Text>
              </View>
            );
          })}
        </View>
        <TextInput ref={ref} value={value} onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))} onSubmitEditing={onSubmit}
          keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus caretHidden
          accessibilityLabel={length + '-digit code'}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent', fontSize: 1 }} />
      </Pressable>
    );
  },
);
