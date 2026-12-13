/**
 * A random UUID (version 4). The shared database requires this format, and making the id on the
 * phone lets a new item show up instantly before Supabase has confirmed it.
 * The prefix argument is kept so older call sites still read clearly; it isn't part of the id.
 */
export const makeId = (_prefix = 'id'): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

// No 0/O/1/I so codes are easy to read aloud to Grandma over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/**
 * Made-up codes for the sample (demo) family only, which lives on this phone and has no server.
 * In a shared family the database makes every family and invite code (migrations 0012 and 0015).
 */
export const makeInviteCode = (len = 6): string =>
  Array.from({ length: len }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

export const nowISO = () => new Date().toISOString();

export const daysFromNow = (days: number, hour = 9): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

/** Next occurrence of a "MM-DD" or "YYYY-MM-DD" birthday, from today. */
export const nextBirthday = (birthday: string, from = new Date()): Date => {
  const parts = birthday.split('-').map(Number);
  const [m, d] = parts.length === 3 ? [parts[1], parts[2]] : [parts[0], parts[1]];
  const next = new Date(from.getFullYear(), m - 1, d, 9);
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (next < today) next.setFullYear(next.getFullYear() + 1);
  return next;
};

/** Family and invite codes: letters and numbers only, shown in capitals. */
export const cleanCode = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
