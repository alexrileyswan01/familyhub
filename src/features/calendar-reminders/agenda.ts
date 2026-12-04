import type { FamilyEvent, User } from '@/types/models';
import { nextBirthday } from '@/utils/id';
import { usHolidays } from './holidays';

/** virtual = made by the app (birthdays from profiles, holidays); emoji = its own icon (holidays). */
export interface AgendaItem extends FamilyEvent { virtual?: boolean; emoji?: string }

/**
 * Stored events + automatic birthdays from member profiles (skipped if a birthday event
 * for that member already exists in the window) + US holidays (skipped if the family already
 * added a holiday event that day), sorted soonest first.
 */
export function buildAgenda(events: FamilyEvent[], members: User[], from = new Date(), days = 365): AgendaItem[] {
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

  return [...stored, ...birthdays, ...holidays].sort((a, b) => a.start.localeCompare(b.start));
}

export const kindStyle: Record<FamilyEvent['kind'], { emoji: string; color: string; label: string }> = {
  birthday: { emoji: '🎂', color: '#C2304A', label: 'Birthday' },
  holiday: { emoji: '🎉', color: '#2E8F69', label: 'Holiday' },
  'gift-deadline': { emoji: '🎁', color: '#A0610C', label: 'Gift deadline' },
  event: { emoji: '📌', color: '#4161A8', label: 'Event' },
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
