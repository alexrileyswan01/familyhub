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

export const NOT_YOURS_MESSAGE = 'Only the person who added this (or an adult in your family) can change it.';
