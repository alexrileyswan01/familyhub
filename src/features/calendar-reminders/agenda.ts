import type { FamilyEvent, GiftingGroup, User } from '@/types/models';
import { nextBirthday } from '@/utils/id';
import { usHolidays } from './holidays';
import type { IconName } from '@/components/IconTile';

/**
 * virtual = made by the app (birthdays from profiles, holidays, gift swap days); emoji = its own icon;
 * href = where tapping it goes (gift swaps open the swap screen).
 */
export interface AgendaItem extends FamilyEvent { virtual?: boolean; emoji?: string; href?: string }

/**
 * Stored events + automatic birthdays from member profiles (skipped if a birthday event
 * for that member already exists in the window) + US holidays (skipped if the family already
 * added a holiday event that day) + gift swap days, sorted soonest first.
 */
export function buildAgenda(events: FamilyEvent[], members: User[], from = new Date(), days = 365, groups: GiftingGroup[] = []): AgendaItem[] {
  const startOfToday = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const until = startOfToday + days * 864e5;
  const inWindow = (iso: string) => { const t = new Date(iso).getTime(); return t >= startOfToday && t <= until; };

  const stored = events.filter((e) => inWindow(e.start));
  const birthdays: AgendaItem[] = members
    .filter((m) => m.birthday)
    .filter((m) => !stored.some((e) => e.kind === 'birthday' && e.assignedMemberIds.includes(m.id)))
    .map((m) => {
      const d = nextBirthday(m.birthday!, from);
      return {
        id: `bday_${m.id}_${d.getFullYear()}`, familyId: '', title: `${m.name}'s Birthday 🎂`, kind: 'birthday' as const,
        start: d.toISOString(), allDay: true, assignedMemberIds: [m.id], createdBy: 'system', virtual: true,
      };
    })
    .filter((e) => inWindow(e.start));

  const sameDay = (iso: string, d: Date) => { const x = new Date(iso); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate(); };
  const holidays: AgendaItem[] = [from.getFullYear(), from.getFullYear() + 1]
    .flatMap((y) => usHolidays(y).map((h) => ({ ...h, y })))
    .filter((h) => !stored.some((e) => e.kind === 'holiday' && sameDay(e.start, h.date)))
    .map((h) => ({
      id: `hol_${h.key}_${h.y}`, familyId: '', title: h.title, emoji: h.emoji, kind: 'holiday' as const,
      start: h.date.toISOString(), allDay: true, assignedMemberIds: [], createdBy: 'system', virtual: true,
    }))
    .filter((e) => inWindow(e.start));

  // Gift swap days. Dates are stored as noon UTC; show them as an all-day item on that calendar day.
  const swaps: AgendaItem[] = groups
    .filter((g) => g.exchange && g.date)
    .map((g) => {
      const [y, m, d] = g.date!.slice(0, 10).split('-').map(Number);
      return {
        id: `swap_${g.id}`, familyId: g.familyId, title: g.name, emoji: g.emoji || '🎁', kind: 'gift-deadline' as const,
        start: new Date(y, m - 1, d).toISOString(), allDay: true, assignedMemberIds: g.exchange!.participantIds,
        createdBy: g.createdBy, virtual: true, href: `/shuffle/${g.id}`,
      };
    })
    .filter((e) => inWindow(e.start));

  // Soonest first; on the same day the family's own plans come before a holiday.
  const rank = (e: AgendaItem) => (e.kind === 'holiday' ? 1 : 0);
  return [...stored, ...birthdays, ...holidays, ...swaps].sort((a, b) => a.start.localeCompare(b.start) || rank(a) - rank(b));
}

// icon = what list rows and tiles show (outline icons, #75); emoji stays for the kind chips in the event editor.
export const kindStyle: Record<FamilyEvent['kind'], { emoji: string; icon: IconName; color: string; label: string }> = {
  birthday: { emoji: '🎂', icon: 'balloon-outline', color: '#C2304A', label: 'Birthday' },
  holiday: { emoji: '🎉', icon: 'sparkles-outline', color: '#2E8F69', label: 'Holiday' },
  'gift-deadline': { emoji: '🎁', icon: 'time-outline', color: '#A0610C', label: 'Gift deadline' },
  event: { emoji: '📌', icon: 'calendar-outline', color: '#4161A8', label: 'Event' },
};

export const relativeDay = (iso: string, now = new Date()) => {
  const d = new Date(iso);
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((b - a) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff < 7) return d.toLocaleDateString([], { weekday: 'long' });
  if (diff < 0) return `${-diff} day${diff === -1 ? '' : 's'} ago`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};
