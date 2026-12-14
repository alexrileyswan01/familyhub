/**
 * Pure helpers for Home's family strip and week ribbon (no React Native imports, so the logic tests can use them).
 */
type Dated = { id: string; start: string; kind: string; assignedMemberIds: string[] };
type Member = { id: string };

const DAY = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Days until each member's next birthday in the agenda, if it's within 14 days (0 = today). */
export function birthdaysSoon(items: Dated[], now = new Date(), within = 14): Record<string, number> {
  const today = startOfDay(now).getTime();
  const out: Record<string, number> = {};
  for (const i of items) {
    if (i.kind !== 'birthday') continue;
    const days = Math.round((startOfDay(new Date(i.start)).getTime() - today) / DAY);
    if (days < 0 || days > within) continue;
    for (const id of i.assignedMemberIds) if (out[id] == null || days < out[id]) out[id] = days;
  }
  return out;
}

/**
 * Who shows in the strip: birthdays soon first (soonest first), then you, then everyone else in family order.
 * At most "cap" circles: with more people, the last circle becomes "+N" (so cap - 1 faces).
 * Birthdays sort first, so a birthday ring is never hidden behind "+N".
 */
export function stripMembers<M extends Member>(members: M[], soon: Record<string, number>, meId: string | undefined, cap = 6): { shown: M[]; extra: number } {
  const rank = (m: M) => (soon[m.id] != null ? soon[m.id] : m.id === meId ? 100 : 200);
  const sorted = members.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m);
  if (sorted.length <= cap) return { shown: sorted, extra: 0 };
  return { shown: sorted.slice(0, cap - 1), extra: sorted.length - (cap - 1) };
}

/** "Today", "Tomorrow" or "in 5d" under a birthday face. */
export const birthdayLabel = (days: number) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'in ' + days + 'd');

/** The next 7 days starting today (the same window as the "This week" rows), each with its items, grouped by local date. */
export function nextSevenDays<T extends Dated>(items: T[], now = new Date()): { date: Date; items: T[] }[] {
  const today = startOfDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    return { date, items: items.filter((it) => startOfDay(new Date(it.start)).getTime() === date.getTime()) };
  });
}
