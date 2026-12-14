import React, { useState } from 'react';
import { Text } from 'react-native';
import { Chip, ChipRow, Field } from '@/components/ui';
import { spacing, type } from '@/theme';
import { cleanOccasionLabel, OCCASION_LABEL_MAX, OCCASION_SUGGESTIONS } from './occasion';

/**
 * Optional "Occasion" for a gift exchange: suggestion chips (Holiday, New Year’s, Secret Santa, Birthday, Baby shower, Office party)
 * plus "Other" to type your own. Tapping the chosen chip again clears it, back to plain "Gift Exchange".
 */
export function OccasionPicker({ value, onChange, onCommit }: {
  value?: string;
  onChange: (label: string | undefined) => void;
  /**
   * Called when a choice is settled: right after a chip is tapped, and when typing in "Other" ends.
   * Screens that save straight away use this so they don't save every keystroke.
   */
  onCommit?: (label: string | undefined) => void;
}) {
  const isSuggestion = Boolean(value) && (OCCASION_SUGGESTIONS as readonly string[]).includes(value!);
  const [other, setOther] = useState(Boolean(value) && !isSuggestion);
  const [draft, setDraft] = useState(isSuggestion ? '' : value ?? '');

  const pick = (label: string) => {
    setOther(false);
    const next = value === label ? undefined : label;
    onChange(next);
    onCommit?.(next);
  };
  const pickOther = () => {
    if (other) { setOther(false); setDraft(''); onChange(undefined); onCommit?.(undefined); return; }
    setOther(true);
    onChange(cleanOccasionLabel(draft));
  };

  return (
    <>
      <Text style={[type.label, { marginBottom: 6 }]}>Occasion (optional)</Text>
      <ChipRow>
        {OCCASION_SUGGESTIONS.map((s) => (
          <Chip key={s} label={s} selected={!other && value === s} onPress={() => pick(s)} />
        ))}
        <Chip label="Other" selected={other} onPress={pickOther} />
      </ChipRow>
      {other && (
        <Field label="Your occasion" value={draft} maxLength={OCCASION_LABEL_MAX} placeholder="Retirement party, graduation…"
          onChangeText={(t) => { setDraft(t); onChange(cleanOccasionLabel(t)); }}
          onEndEditing={() => onCommit?.(cleanOccasionLabel(draft))} />
      )}
      <Text style={[type.small, { marginTop: spacing.xs, marginBottom: spacing.md }]}>Leave it empty to just call it a Gift Exchange.</Text>
    </>
  );
}
