import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../src/api/httpError.ts';
import { createKeyHolder, failureOf, isValidRefundKey, shouldKeepKey } from '../src/lib/idempotency.ts';

test('a key is kept only when nobody knows what the server did', () => {
  assert.equal(shouldKeepKey({ status: 0 }), true); // offline, dropped, timed out
  assert.equal(shouldKeepKey({ status: 504 }), true);
  assert.equal(shouldKeepKey({ status: 502, message: 'Refund could not be confirmed with Razorpay; it is recorded as pending and retrying is safe' }), true);
  assert.equal(shouldKeepKey({ status: 429 }), true);
});

test('a clear refusal means a new key next time', () => {
  assert.equal(shouldKeepKey({ status: 409 }), false);
  assert.equal(shouldKeepKey({ status: 422 }), false);
  assert.equal(shouldKeepKey({ status: 403 }), false);
  assert.equal(shouldKeepKey({ status: 404 }), false);
  // Razorpay said no: the same key would just come back as "already failed"
  assert.equal(shouldKeepKey({ status: 502, message: 'Refund rejected by Razorpay: BAD_REQUEST' }), false);
});

test('the server\'s outcome decides the key, whatever the sentence says', () => {
  assert.equal(shouldKeepKey({ status: 502, outcome: 'rejected', message: 'something else entirely' }), false);
  assert.equal(shouldKeepKey({ status: 502, outcome: 'unknown', message: 'Refund rejected by Razorpay' }), true);
});

test('failureOf reads the status, the sentence and the outcome of an error', () => {
  const f = failureOf(new HttpError(502, 'Refund rejected by Razorpay: x', 'http', 'rejected'));
  assert.equal(f.status, 502);
  assert.equal(f.outcome, 'rejected');
  assert.match(f.message ?? '', /^Refund rejected by Razorpay/);
  assert.deepEqual({ ...failureOf(new Error('nothing sent')) }, { status: 0, message: 'nothing sent', outcome: null });
});

test('the key holder gives the same request the same key', () => {
  let n = 0;
  const holder = createKeyHolder(() => `key-number-${++n}`);
  const a = holder.keyFor('order-1|1000|damaged');
  assert.equal(holder.keyFor('order-1|1000|damaged'), a);
  // a different request is a different refund
  assert.notEqual(holder.keyFor('order-1|2000|damaged'), a);
});

test('after an unknown outcome the retry reuses the key; after success or refusal it does not', () => {
  let n = 0;
  const holder = createKeyHolder(() => `key-number-${++n}`);
  const first = holder.keyFor('r');
  holder.settle({ status: 0 }); // the network dropped: maybe it went through
  assert.equal(holder.keyFor('r'), first);
  holder.settle({ status: 409 }); // refused
  const second = holder.keyFor('r');
  assert.notEqual(second, first);
  holder.settle(); // success
  assert.equal(holder.held(), null);
  assert.notEqual(holder.keyFor('r'), second);
});

test('minted uuid-style keys satisfy the refund key rule', () => {
  assert.equal(isValidRefundKey('3f2b8c1e-4d5a-4b6c-9d7e-8f9a0b1c2d3e'), true);
  assert.equal(isValidRefundKey('short'), false);
  assert.equal(isValidRefundKey('has space in it 12345'), false);
  assert.equal(isValidRefundKey('abc_DEF-123456'), true);
});

test('a held key is forgotten after the hold time: a retry hours later is a new decision', () => {
  let n = 0;
  let clock = 1_000_000;
  const holder = createKeyHolder(() => `key-number-${++n}`, () => clock, 30 * 60_000);
  const first = holder.keyFor('r');
  holder.settle({ status: 0 });
  clock += 29 * 60_000;
  assert.equal(holder.keyFor('r'), first); // still inside the hold
  clock += 2 * 60_000; // 31 minutes since it was made
  assert.equal(holder.held(), null);
  assert.notEqual(holder.keyFor('r'), first);
});

test('the same order, amount and reason keep one key whatever else changes on the page', () => {
  let n = 0;
  const holder = createKeyHolder(() => `key-number-${++n}`);
  const fp = JSON.stringify(['order-1', 10000, 'damaged']);
  const first = holder.keyFor(fp);
  holder.settle({ status: 504 });
  // the page reloaded and now shows more refunds: the request is still the same request
  assert.equal(holder.keyFor(JSON.stringify(['order-1', 10000, 'damaged'])), first);
});
