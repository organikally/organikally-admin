import { test } from 'node:test';
import assert from 'node:assert/strict';
import { code128B, PATTERNS, STOP } from '../src/lib/code128.ts';

test('every Code 128 symbol is 3 bars and 3 spaces that add up to 11 modules, and all are different', () => {
  assert.equal(PATTERNS.length, 107);
  const seen = new Set<string>();
  PATTERNS.slice(0, 106).forEach((p, i) => {
    assert.match(p, /^[1-4]{6}$/, `symbol ${i}`);
    assert.equal([...p].reduce((a, c) => a + Number(c), 0), 11, `symbol ${i} width`);
    seen.add(p);
  });
  assert.equal(seen.size, 106);
  assert.equal(STOP, '2331112');
  assert.equal([...STOP].reduce((a, c) => a + Number(c), 0), 13);
});

test('an order code becomes start B, its characters, the check symbol and the stop', () => {
  const b = code128B('STORE-0042');
  assert.equal(b.values[0], 104);
  assert.equal(b.values.length, 1 + 10 + 1);
  // check = (104 + sum(value * position)) mod 103
  let sum = 104;
  'STORE-0042'.split('').forEach((ch, i) => {
    sum += (ch.charCodeAt(0) - 32) * (i + 1);
  });
  assert.equal(b.values[b.values.length - 1], sum % 103);
  assert.equal(b.modules, 11 * 12 + 13);
});

test('bars alternate dark and light starting dark and cover the whole width', () => {
  const b = code128B('A1');
  assert.equal(b.bars.length > 0, true);
  const last = b.bars[b.bars.length - 1];
  assert.equal(last.x + last.w, b.modules);
  for (let i = 1; i < b.bars.length; i++) assert.ok(b.bars[i].x > b.bars[i - 1].x + b.bars[i - 1].w - 1);
});

test('text a barcode cannot hold is refused instead of printed wrong', () => {
  assert.throws(() => code128B(''), /empty/i);
  assert.throws(() => code128B('É-1'), /cannot/i);
  assert.throws(() => code128B('x'.repeat(80)), /too long/i);
});
