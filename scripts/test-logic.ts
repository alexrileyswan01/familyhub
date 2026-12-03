// Run: npm run test:logic   (Node 22+, uses --experimental-strip-types)
import assert from 'node:assert/strict';
import { drawNames, isValidDraw } from '../src/features/shuffle-wheel/derangement.ts';
import { parseProductUrl } from '../src/services/retailers/parse.ts';
import { mockReply, parseWhen } from '../src/services/llmService.ts';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log(`✓ ${name}`); };

// ---- gift exchange draw ----
test('draw: valid for 2..12 people, 500 runs each', () => {
  for (let n = 2; n <= 12; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    for (let k = 0; k < 500; k++) {
      const r = drawNames({ participantIds: ids });
      assert.ok(r.ok && isValidDraw(r.pairs, { participantIds: ids }));
    }
  }
});

test('draw: respects exclusion pairs (spouses)', () => {
  const ids = ['maria', 'dan', 'rosa', 'joe', 'ava', 'leo'];
  const rules = { participantIds: ids, exclusionPairs: [['maria', 'dan'], ['rosa', 'joe']] as [string, string][] };
  for (let k = 0; k < 2000; k++) {
    const r = drawNames(rules);
    assert.ok(r.ok && isValidDraw(r.pairs, rules));
  }
});

test('draw: impossible rules report a friendly reason', () => {
  assert.equal(drawNames({ participantIds: ['a'] }).ok, false);
  assert.equal(drawNames({ participantIds: ['a', 'b'], exclusionPairs: [['a', 'b']] }).ok, false);
  // 'a' excluded from everyone else → impossible
  const r = drawNames({ participantIds: ['a', 'b', 'c'], exclusionPairs: [['a', 'b'], ['a', 'c']] });
  assert.equal(r.ok, false);
});

test('draw: 3 people + 1 exclusion is unsolvable, 4 people is fine', () => {
  const rules = { participantIds: ['a', 'b', 'c'], exclusionPairs: [['a', 'b']] as [string, string][] };
  // a and b can both only give to c → impossible; verify we detect it
  assert.equal(drawNames(rules).ok, false);
  const rules4 = { participantIds: ['a', 'b', 'c', 'd'], exclusionPairs: [['a', 'b']] as [string, string][] };
  const r = drawNames(rules4);
  assert.ok(r.ok && isValidDraw(r.pairs, rules4));
});

test('draw: every valid receiver eventually appears (randomness)', () => {
  const seen = new Set<string>();
  for (let k = 0; k < 300; k++) {
    const r = drawNames({ participantIds: ['a', 'b', 'c', 'd'] });
    if (r.ok) seen.add(r.pairs.find((p) => p.giverId === 'a')!.receiverId);
  }
  assert.deepEqual([...seen].sort(), ['b', 'c', 'd']);
});

// ---- retailer link parsing ----
test('parse: Amazon ASIN', () => {
  const p = parseProductUrl('https://www.amazon.com/Some-Product/dp/B08N5WRWNW/ref=sr_1_1?keywords=x');
  assert.equal(p?.retailer, 'amazon');
  assert.equal(p?.productId, 'B08N5WRWNW');
  assert.equal(parseProductUrl('amazon.co.uk/gp/product/B000000001')?.productId, 'B000000001');
});
test('parse: Target TCIN', () => {
  const p = parseProductUrl('https://www.target.com/p/lego-dino/-/A-87654321#lnk=sametab');
  assert.equal(p?.retailer, 'target');
  assert.equal(p?.productId, '87654321');
});
test('parse: other + junk', () => {
  assert.equal(parseProductUrl('https://etsy.com/listing/123')?.retailer, 'other');
  assert.equal(parseProductUrl('not a url'), null);
});

// ---- assistant mock ----
const ctx = {
  userName: 'Maria',
  members: [{ id: 'u_rosa', name: 'Grandma Rosa', relationship: 'Grandma', interests: ['baking', 'crosswords'] }],
  upcoming: [],
};
test('assistant: reminder intent keeps "birthday" in title', () => {
  const r = mockReply("Remind me to buy Grandma's birthday gift tomorrow at 5pm", ctx);
  const a = r.actions?.[0];
  assert.equal(a?.type, 'create_reminder');
  assert.ok(a?.type === 'create_reminder' && a.title.includes('birthday gift'));
  assert.equal(a?.type === 'create_reminder' && new Date(a.dueAt!).getHours(), 17);
});
test('assistant: how-to does not create anything', () => {
  const r = mockReply('How do I set a reminder for a birthday?', ctx);
  assert.equal(r.actions?.[0]?.type, 'navigate');
});
test('assistant: gift ideas use interests + budget', () => {
  const r = mockReply('Gift ideas for Grandma under $40', ctx);
  assert.ok(r.text.includes('under $40'));
  assert.ok(r.actions!.every((a) => a.type === 'add_gift_idea' && a.forMemberId === 'u_rosa' && a.priceMax === 40));
});
test('assistant: parseWhen weekday is in the future', () => {
  const d = parseWhen('friday at 8pm', new Date('2026-12-02T10:00:00'))!; // a Wednesday
  assert.equal(d.getDay(), 5);
  assert.equal(d.getHours(), 20);
});

console.log(`\n${passed} tests passed`);
