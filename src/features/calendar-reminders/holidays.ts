/**
 * US holidays, worked out for any year, so they show on the calendar and Home without anyone typing them in.
 * Fixed dates (Christmas) and floating ones (Thanksgiving = 4th Thursday of November, Easter by the church calendar).
 */
export interface Holiday { key: string; title: string; emoji: string; date: Date }

/** The nth weekday of a month (weekday: 0 = Sunday … 6 = Saturday). n = -1 means the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  if (n > 0) {
    const first = new Date(year, month, 1);
    const offset = (weekday - first.getDay() + 7) % 7;
    return new Date(year, month, 1 + offset + (n - 1) * 7);
  }
  const last = new Date(year, month + 1, 0);
  const back = (last.getDay() - weekday + 7) % 7;
  return new Date(year, month, last.getDate() - back);
}

/** Easter Sunday (Western), using the Anonymous Gregorian method. */
function easter(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

export function usHolidays(year: number): Holiday[] {
  const d = (m: number, day: number) => new Date(year, m, day);
  return [
    { key: 'new-year', title: 'New Year’s Day', emoji: '🎉', date: d(0, 1) },
    { key: 'mlk', title: 'Martin Luther King Jr. Day', emoji: '🕊️', date: nthWeekday(year, 0, 1, 3) },
    { key: 'valentines', title: 'Valentine’s Day', emoji: '💝', date: d(1, 14) },
    { key: 'presidents', title: 'Presidents’ Day', emoji: '🏛️', date: nthWeekday(year, 1, 1, 3) },
    { key: 'st-patricks', title: 'St. Patrick’s Day', emoji: '☘️', date: d(2, 17) },
    { key: 'easter', title: 'Easter', emoji: '🐣', date: easter(year) },
    { key: 'mothers', title: 'Mother’s Day', emoji: '💐', date: nthWeekday(year, 4, 0, 2) },
    { key: 'memorial', title: 'Memorial Day', emoji: '🇺🇸', date: nthWeekday(year, 4, 1, -1) },
    { key: 'fathers', title: 'Father’s Day', emoji: '👔', date: nthWeekday(year, 5, 0, 3) },
    { key: 'juneteenth', title: 'Juneteenth', emoji: '✊🏾', date: d(5, 19) },
    { key: 'july4', title: 'Independence Day', emoji: '🎆', date: d(6, 4) },
    { key: 'labor', title: 'Labor Day', emoji: '🛠️', date: nthWeekday(year, 8, 1, 1) },
    { key: 'halloween', title: 'Halloween', emoji: '🎃', date: d(9, 31) },
    { key: 'veterans', title: 'Veterans Day', emoji: '🎖️', date: d(10, 11) },
    { key: 'thanksgiving', title: 'Thanksgiving', emoji: '🦃', date: nthWeekday(year, 10, 4, 4) },
    { key: 'xmas-eve', title: 'Christmas Eve', emoji: '🎁', date: d(11, 24) },
    { key: 'xmas', title: 'Christmas', emoji: '🎄', date: d(11, 25) },
    { key: 'nye', title: 'New Year’s Eve', emoji: '🥂', date: d(11, 31) },
  ];
}
