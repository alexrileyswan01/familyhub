/**
 * Occasion names for a gift exchange. The feature works for any occasion, so the wording falls back
 * to "Gift Exchange" when the organizer hasn't picked one.
 */
export const DEFAULT_EXCHANGE_LABEL = 'Gift Exchange';
export const OCCASION_LABEL_MAX = 40;

/** Suggestions offered when creating or editing a gift exchange. "Other" lets the organizer type their own. */
export const OCCASION_SUGGESTIONS = ['Holiday', 'New Year’s', 'Secret Santa', 'Birthday', 'Baby shower', 'Office party'] as const;

/** Trim and cap an occasion the organizer typed; empty becomes undefined (= plain Gift Exchange). */
export function cleanOccasionLabel(text: string | null | undefined): string | undefined {
  const t = (text ?? '').replace(/\s+/g, ' ').trim().slice(0, OCCASION_LABEL_MAX);
  return t || undefined;
}

/**
 * Occasions that already name the exchange on their own, so "Gift Exchange" isn't added after them
 * (the default name is just "Secret Santa", not "Secret Santa Gift Exchange").
 */
const STANDALONE_EXCHANGE_NAMES = ['Secret Santa'];

/**
 * What to call this exchange: the occasion plus "Gift Exchange", e.g. "Birthday Gift Exchange" or
 * "New Year’s Gift Exchange". Occasions that already name the exchange (Secret Santa) stand alone.
 */
export function exchangeLabel(occasionLabel?: string | null): string {
  const t = cleanOccasionLabel(occasionLabel);
  if (!t) return DEFAULT_EXCHANGE_LABEL;
  // Don't repeat the words if the organizer typed "Birthday Gift Exchange" themselves.
  if (/gift (exchange|swap)/i.test(t)) return t;
  if (STANDALONE_EXCHANGE_NAMES.some((n) => n.toLowerCase() === t.toLowerCase())) return t;
  return `${t} ${DEFAULT_EXCHANGE_LABEL}`;
}
