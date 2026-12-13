/**
 * Names that go into an invite email (the family's name and the inviter's name) are typed by users, so
 * they could carry a link or an address ("Win a prize at evil.example/x") that the email then delivers
 * from Merrily's sender. This turns them into plain words: links, web addresses, email addresses and
 * @handles are removed, and control or invisible characters are dropped.
 */
const URLISH = [
  /\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, // https://… and other schemes
  /\b(?:mailto|tel|sms|javascript|data):\S*/gi,
  /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gi, // email addresses
  /(?:^|\s)@[\w.]+/g, // @handles
  /\bwww\.\S*/gi,
  // bare web addresses such as evil.example/x or bit.ly/abc (a dot followed by a letters-only ending)
  /\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}\b(?:[/:?#]\S*)?/gi,
];

export function plainName(raw: unknown, fallback: string, max = 60): string {
  let s = typeof raw === 'string' ? raw : '';
  s = s.normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, ' ') // control, zero-width and direction marks
    .replace(/[<>]/g, ' ');
  for (const re of URLISH) s = s.replace(re, ' ');
  s = s.replace(/\s+/g, ' ').trim().slice(0, max).trim();
  return s || fallback;
}
