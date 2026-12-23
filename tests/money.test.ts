import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paiseToInput, parseRupees, refundableBalance } from '../src/lib/money.ts';

function paise(input: string): number {
  const r = parseRupees(input);
  assert.equal(r.ok, true, `expected "${input}" to parse`);
  return r.ok ? r.paise : -1;
}

test('parseRupees turns typed rupees into exact integer paise', () => {
  assert.equal(paise('250'), 25000);
  assert.equal(paise('250.5'), 25050);
  assert.equal(paise('19.99'), 1999); // 19.99 * 100 is 1998.9999999999998 as a float
  assert.equal(paise('0.29'), 29);
  assert.equal(paise('1,250.75'), 125075);
  assert.equal(paise('₹ 99'), 9900);
  assert.equal(paise('.5'), 50);
  assert.equal(paise('5.'), 500);
  assert.equal(paise('  12  '), 1200);
});

test('parseRupees refuses what is not a usable amount', () => {
  for (const bad of ['', '   ', '0', '0.00', '-5', '1e3', 'abc', '1.234', '1.005', '12 34', '.', '--1', '1..2']) {
    assert.equal(parseRupees(bad).ok, false, `"${bad}" should be refused`);
  }
});

test('parseRupees refuses an amount that is clearly a typo', () => {
  assert.equal(parseRupees('99999999999').ok, false);
  assert.equal(parseRupees('10000001').ok, false);
  assert.equal(parseRupees('10000000').ok, true);
});

test('paiseToInput writes paise back as a plain rupee string', () => {
  assert.equal(paiseToInput(12345), '123.45');
  assert.equal(paiseToInput(12300), '123');
  assert.equal(paiseToInput(5), '0.05');
  assert.equal(paiseToInput(0), '0');
  assert.equal(paiseToInput(NaN), '');
  // what is shown in a box parses back to the same paise
  for (const p of [1, 99, 100, 101, 46900, 1999, 1234567]) assert.equal(paise(paiseToInput(p)), p);
});

test('refundableBalance subtracts refunded and pending money, never below zero', () => {
  assert.equal(refundableBalance({ total_paise: 46900 }), 46900);
  assert.equal(refundableBalance({ total_paise: 46900, refund_total_paise: 10000, refund_pending_paise: 6900 }), 30000);
  assert.equal(refundableBalance({ total_paise: 46900, refund_total_paise: 46900 }), 0);
  assert.equal(refundableBalance({ total_paise: 100, refund_total_paise: 500 }), 0);
  assert.equal(refundableBalance({ total_paise: 100, refund_total_paise: null, refund_pending_paise: null }), 100);
});

test('commas must be real thousands separators: "1,25" is a slip, not 125 rupees', () => {
  for (const bad of ['1,25', '1,2', '12,34', '1,2500', ',250', '1,,250', '250,', '1,250,5', '1,25.50']) {
    assert.equal(parseRupees(bad).ok, false, `"${bad}" should be refused`);
  }
  assert.equal(paise('1,250'), 125000);
  assert.equal(paise('12,50,000'), 125000000); // Indian grouping
  assert.equal(paise('1,250,000'), 125000000); // Western grouping
  assert.equal(paise('₹ 1,25,000.50'), 12500050);
});

test('money lost to the bank in a dispute is not refundable', () => {
  assert.equal(refundableBalance({ total_paise: 46900, dispute_lost_paise: 46900 }), 0);
  assert.equal(refundableBalance({ total_paise: 46900, refund_total_paise: 10000, dispute_lost_paise: 6900 }), 30000);
  assert.equal(refundableBalance({ total_paise: 46900, dispute_lost_paise: null }), 46900);
});
