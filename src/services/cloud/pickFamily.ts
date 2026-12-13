/**
 * A person can belong to more than one family in the database (unique per family, not per person),
 * while the app shows one family at a time. This picks which membership to show, the same way every time:
 *  1. the family already showing on this phone (or one just joined or created), if they're still in it;
 *  2. otherwise their oldest membership (earliest created_at, then lowest id as a tie-break).
 * Pure, with no Expo imports, so the logic tests run it.
 */
export interface MembershipRow { id: string; family_id: string; created_at?: string | null }

export function pickMembership<T extends MembershipRow>(rows: T[], preferFamilyId?: string | null): T | null {
  if (!rows.length) return null;
  const preferred = preferFamilyId ? rows.find((r) => r.family_id === preferFamilyId) : undefined;
  if (preferred) return preferred;
  return [...rows].sort((a, b) =>
    (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id))[0];
}
