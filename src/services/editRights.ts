/**
 * Who may change an event or reminder (mirrors migration 0018).
 * Kids (Kid-friendly role) and guests (family-code accounts without an email) can only edit or
 * delete items they created themselves. Adults and admins can change any shared item.
 * The database enforces this; the app uses it to hide controls that would be refused.
 */
export function isLimitedEditor(me: { role?: string } | undefined, isGuest: boolean, mode: string | null): boolean {
  if (!me || me.role === 'admin') return false;
  if (me.role === 'kid') return true;
  return mode === 'cloud' && isGuest;
}

export function canChangeItem(limited: boolean, meId: string | undefined, item: { createdBy?: string | null }): boolean {
  if (!limited) return true;
  return Boolean(meId && item.createdBy && item.createdBy === meId);
}

/**
 * Ticking a reminder off (and back on) is also allowed for a kid or guest when it is assigned to them,
 * even if an adult made it. Nothing else about it can change (database rule, migration 0018).
 */
export function canToggleReminder(limited: boolean, meId: string | undefined, r: { createdBy?: string | null; assignedMemberId?: string | null }): boolean {
  if (canChangeItem(limited, meId, r)) return true;
  return Boolean(meId && r.assignedMemberId && r.assignedMemberId === meId);
}

/** A change that only touches `completed` (and this phone's own alert id, which is never sent to the server). */
export function isToggleOnlyPatch(patch: object): boolean {
  return Object.keys(patch).every((k) => k === 'completed' || k === 'notificationId');
}

export const NOT_YOURS_MESSAGE = 'Only the person who added this (or an adult in your family) can change it.';
