// Pure gift-exchange draw logic. No React imports, so it's unit-tested in Node (scripts/test-logic.ts).

export type Pair = { giverId: string; receiverId: string };

export interface DrawRules {
  participantIds: string[];
  exclusionPairs?: [string, string][]; // symmetric: neither draws the other
  random?: () => number; // injectable for tests
}

export type DrawResult = { ok: true; pairs: Pair[] } | { ok: false; reason: string };

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Builds a random assignment where nobody draws themselves or an excluded partner,
 * and every participant gives and receives exactly once.
 * Randomized backtracking: always finds a valid draw if one exists; handles families of any size.
 */
export function drawNames({ participantIds, exclusionPairs = [], random = Math.random }: DrawRules): DrawResult {
  const ids = [...new Set(participantIds)];
  if (ids.length < 2) return { ok: false, reason: 'Add at least 2 people to the gift exchange.' };
  if (ids.length === 2 && exclusionPairs.some(([a, b]) => ids.includes(a) && ids.includes(b)))
    return { ok: false, reason: 'With only these two people and an exclusion between them, nobody can draw anyone.' };

  const blocked = new Map<string, Set<string>>(ids.map((id) => [id, new Set([id])]));
  for (const [a, b] of exclusionPairs) {
    blocked.get(a)?.add(b);
    blocked.get(b)?.add(a);
  }

  // Givers with the fewest options go first: prunes the search tree dramatically.
  const givers = shuffle(ids, random).sort((a, b) => blocked.get(b)!.size - blocked.get(a)!.size);
  const taken = new Set<string>();
  const result = new Map<string, string>();

  const assign = (i: number): boolean => {
    if (i === givers.length) return true;
    const giver = givers[i];
    for (const receiver of shuffle(ids, random)) {
      if (taken.has(receiver) || blocked.get(giver)!.has(receiver)) continue;
      taken.add(receiver);
      result.set(giver, receiver);
      if (assign(i + 1)) return true;
      taken.delete(receiver);
      result.delete(giver);
    }
    return false;
  };

  if (!assign(0)) {
    return { ok: false, reason: 'These rules are too strict: there’s no way to match everyone. Try removing an exclusion pair.' };
  }
  return { ok: true, pairs: ids.map((giverId) => ({ giverId, receiverId: result.get(giverId)! })) };
}

export function isValidDraw(pairs: Pair[], rules: DrawRules): boolean {
  const ids = new Set(rules.participantIds);
  const givers = new Set(pairs.map((p) => p.giverId));
  const receivers = new Set(pairs.map((p) => p.receiverId));
  if (givers.size !== ids.size || receivers.size !== ids.size) return false;
  return pairs.every((p) =>
    p.giverId !== p.receiverId &&
    ids.has(p.receiverId) &&
    !(rules.exclusionPairs ?? []).some(([a, b]) => (a === p.giverId && b === p.receiverId) || (b === p.giverId && a === p.receiverId)));
}
