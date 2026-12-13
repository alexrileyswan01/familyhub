// deno test supabase/functions/send-invite/sanitize_test.ts
import { plainName } from './sanitize.ts';

const eq = (a: unknown, b: unknown) => { if (a !== b) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };

Deno.test('normal names are left alone', () => {
  eq(plainName('The Rivera Family', 'x'), 'The Rivera Family');
  eq(plainName("Maria O'Neil-Garcia", 'x'), "Maria O'Neil-Garcia");
  eq(plainName('Grandma 🌻', 'x'), 'Grandma 🌻');
  eq(plainName('Dr. Smith', 'x'), 'Dr. Smith');
});
Deno.test('links, addresses and handles are removed', () => {
  eq(plainName('Click https://evil.example/login now', 'x'), 'Click now');
  eq(plainName('Win a prize at evil.example/claim', 'x'), 'Win a prize at');
  eq(plainName('Visit www.evil.com today', 'x'), 'Visit today');
  eq(plainName('bit.ly/abc123', 'fallback'), 'fallback');
  eq(plainName('Mail me bob@evil.example please', 'x'), 'Mail me please');
  eq(plainName('Follow @scammer now', 'x'), 'Follow now');
  eq(plainName('javascript:alert(1)', 'fallback'), 'fallback');
  eq(plainName('hxxp://evil.example', 'fallback'), 'fallback');
});
Deno.test('control and invisible characters go, length is capped, fallback applies', () => {
  eq(plainName('Line\none\u200b\u202ehidden', 'x'), 'Line one hidden');
  eq(plainName('<b>Bold</b>', 'x'), 'b Bold /b');
  eq(plainName('a'.repeat(200), 'x').length, 60);
  eq(plainName('', 'A family member'), 'A family member');
  eq(plainName(undefined, 'A family member'), 'A family member');
  eq(plainName('   ', 'A family member'), 'A family member');
});
