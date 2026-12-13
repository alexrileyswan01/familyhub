/**
 * Key/value storage for the Supabase sign-in that splits long values into pieces.
 * iOS Keychain / Android Keystore (expo-secure-store) warn above ~2048 bytes per value and a session
 * (access + refresh token + user) is bigger than that. Pure, with no Expo imports, so the logic tests run it.
 */
export interface KeyValueBackend {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** Characters per piece. Kept well under 2048 bytes so multi-byte characters still fit. */
export const CHUNK_SIZE = 1500;

const countKey = (key: string) => `${key}.chunks`;
const pieceKey = (key: string, i: number) => `${key}.chunk${i}`;

export function createChunkedStorage(primary: KeyValueBackend, legacy?: KeyValueBackend, chunkSize = CHUNK_SIZE): KeyValueBackend {
  const readPrimary = async (key: string): Promise<string | null> => {
    const n = Number(await primary.getItem(countKey(key)));
    if (!Number.isInteger(n) || n <= 0) return null;
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const p = await primary.getItem(pieceKey(key, i));
      if (p === null) return null; // torn write: treat as signed out rather than hand back half a token
      parts.push(p);
    }
    return parts.join('');
  };

  const writePrimary = async (key: string, value: string) => {
    const oldCount = Number(await primary.getItem(countKey(key))) || 0;
    const pieces: string[] = [];
    for (let i = 0; i < value.length; i += chunkSize) pieces.push(value.slice(i, i + chunkSize));
    if (!pieces.length) pieces.push('');
    for (let i = 0; i < pieces.length; i++) await primary.setItem(pieceKey(key, i), pieces[i]);
    await primary.setItem(countKey(key), String(pieces.length)); // count last: a half-finished write is never read
    for (let i = pieces.length; i < oldCount; i++) await primary.removeItem(pieceKey(key, i));
  };

  const removePrimary = async (key: string) => {
    const oldCount = Number(await primary.getItem(countKey(key))) || 0;
    await primary.removeItem(countKey(key));
    for (let i = 0; i < oldCount; i++) await primary.removeItem(pieceKey(key, i));
  };

  return {
    async getItem(key) {
      const value = await readPrimary(key);
      if (value !== null || !legacy) return value;
      // Signed in before this change: move the old, unencrypted copy into secure storage once.
      const old = await legacy.getItem(key);
      if (old === null) return null;
      try { await writePrimary(key, old); await legacy.removeItem(key); } catch { /* keep using the old copy */ }
      return old;
    },
    async setItem(key, value) {
      await writePrimary(key, value);
      if (legacy) await legacy.removeItem(key).catch(() => undefined);
    },
    async removeItem(key) {
      await removePrimary(key);
      if (legacy) await legacy.removeItem(key).catch(() => undefined);
    },
  };
}
