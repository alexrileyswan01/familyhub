/**
 * Pure helpers behind the simplified layout (Home, Plan and the old-route redirects).
 * No React or React Native here, so scripts/test-logic.ts can run them straight in Node.
 */

/** The Plan tab shows one of two views. */
export type PlanView = 'calendar' | 'free' | 'todos';
/** What Plan should open on arrival: a new event, a new to-do, or nothing. */
export type PlanOpen = 'event' | 'todo' | null;
export type TodoFilter = 'open' | 'mine' | 'done';

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Reads Plan's link parameters. New links say ?view=todos and ?new=event|todo; older links
 * (the + drawer, Home, the assistant) said ?new=1 on the calendar, which means a new event.
 */
export function planIntent(params: Params): { view: PlanView; open: PlanOpen } {
  const n = one(params.new);
  const v = one(params.view);
  const open: PlanOpen = n === 'todo' ? 'todo' : n === 'event' || n === '1' || n === 'true' ? 'event' : null;
  const view: PlanView = open === 'todo' ? 'todos' : open === 'event' ? 'calendar' : v === 'todos' ? 'todos' : v === 'free' ? 'free' : 'calendar';
  return { view, open };
}

/** Old routes that now live on the Plan tab, and how their parameters carry over. */
export type LegacyRoute = 'reminders' | 'calendar' | 'today';
export function legacyPlanParams(from: LegacyRoute, params: Params): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) { const s = one(v); if (s !== undefined && s !== '') out[k] = s; }
  if (from === 'reminders') {
    out.view = 'todos';
    if (out.new) out.new = 'todo'; // /reminders?new=1 used to open a new reminder
  } else {
    if (out.new && out.new !== 'todo') out.new = 'event';
    if (!out.view) out.view = 'calendar';
  }
  return out;
}

/** Anything Home can list: an event, a birthday, a holiday, a gift-exchange day or an open to-do. */
export interface FeedItem { id: string; start: string; kind: string; createdBy?: string }

/**
 * A calendar holiday the app fills in (Christmas, July 4th...), as opposed to a holiday gathering the
 * family added themselves ("Holiday dinner at Grandma's"). Only the generic ones are capped, so a real
 * family plan is never hidden behind them.
 */
export const isGenericHoliday = (e: FeedItem) => e.kind === 'holiday' && (!e.createdBy || e.createdBy === 'system');

/**
 * Home's calm summary: the very next thing ("Up next"), then up to three more in the next 7 days
 * ("This week"). Holidays only fill in: at most two of them, so they never crowd out family plans.
 */
export function homeFeed<T extends FeedItem>(items: T[], now = new Date(), rows = 3): { next?: T; thisWeek: T[]; weekCount: number } {
  let holidays = 0;
  const sorted = [...items]
    .sort((a, b) => a.start.localeCompare(b.start) || (isGenericHoliday(a) ? 1 : 0) - (isGenericHoliday(b) ? 1 : 0))
    .filter((e) => !isGenericHoliday(e) || ++holidays <= 2);
  const weekEnd = now.getTime() + 7 * 864e5;
  const inWeek = sorted.filter((e) => new Date(e.start).getTime() <= weekEnd);
  return { next: sorted[0], thisWeek: inWeek.slice(1, 1 + rows), weekCount: inWeek.length };
}

export interface TodoLike { id: string; createdBy: string; shared: boolean; completed: boolean; assignedMemberId?: string; dueAt?: string }

/** Who can see a to-do: shared ones, plus your own personal ones. */
export const canSeeTodo = (r: TodoLike, meId?: string) => r.shared || r.createdBy === meId;

/** The To-dos view: Open (everything not done), Mine (assigned to me, or my personal ones) and Done. Soonest first. */
export function filterTodos<T extends TodoLike>(reminders: T[], meId: string | undefined, filter: TodoFilter): T[] {
  return reminders
    .filter((r) => canSeeTodo(r, meId))
    .filter((r) => (filter === 'done' ? r.completed : !r.completed))
    .filter((r) => filter !== 'mine' || r.assignedMemberId === meId || (!r.shared && r.createdBy === meId))
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'));
}

/** The gift exchange steps before names are drawn. */
export const SWAP_STEPS = ['Who’s playing', 'Rules', 'Draw names'] as const;
export const clampStep = (n: number) => Math.max(0, Math.min(SWAP_STEPS.length - 1, n));
