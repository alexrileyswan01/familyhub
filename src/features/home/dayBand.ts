/**
 * Which part of the day the Home hero shows. Device clock only (no location, so no permission):
 * morning 05:00-11:59, sunset 12:00-18:59, dusk 19:00-04:59.
 */
/** While Home is focused and the app is in the foreground, the band is re-checked this often (a slow timer). */
export const BAND_CHECK_MS = 60_000;

export type DayBand = 'morning' | 'sunset' | 'dusk';
export const DAY_BANDS: readonly DayBand[] = ['morning', 'sunset', 'dusk'];

export function getDayBand(date: Date): DayBand {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 19) return 'sunset';
  return 'dusk';
}
