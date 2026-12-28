import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError } from '../src/api/httpError.ts';
import { historyLine } from '../src/lib/audit.ts';
import { bulkProblems } from '../src/lib/bulk.ts';
import { isRefused } from '../src/lib/errors.ts';
import { serverTime } from '../src/lib/format.ts';
import { isLive } from '../src/lib/live.ts';
import { worthAnotherTry } from '../src/lib/queryClient.ts';
import { orderFinished } from '../src/lib/storeOrderLifecycle.ts';

const http = (status: number) => new HttpError(status, 'x');

test('an alert refreshes lists and open records, never a form being filled in', () => {
  assert.ok(isLive(['store', 'orders', { page: 1 }]));
  assert.ok(isLive(['store', 'order', 'abc']));
  assert.ok(isLive(['orders', {}]));
  assert.ok(!isLive(['store', 'product', 'abc']));
  assert.ok(!isLive(['store', 'settings']));
  assert.ok(!isLive(['config']));
});

test('a refusal is not asked again, a dropped line is asked once more', () => {
  assert.equal(worthAnotherTry(0, http(404)), false);
  assert.equal(worthAnotherTry(0, http(0)), true);
  assert.equal(worthAnotherTry(0, http(502)), true);
  assert.equal(worthAnotherTry(1, http(502)), false);
});

test('only a clear no ends the login; a restarting server does not', () => {
  assert.ok(isRefused(http(401)));
  for (const s of [0, 429, 500, 502, 503]) assert.ok(!isRefused(http(s)), String(s));
});

test('an order still waiting for a refund keeps being checked', () => {
  assert.ok(orderFinished({ status: 'delivered' }));
  assert.ok(!orderFinished({ status: 'shipped' }));
  assert.ok(!orderFinished({ status: 'cancelled', refund_pending_paise: 500 }));
  assert.ok(!orderFinished(undefined));
});

test('what a bulk action could not do is named', () => {
  const lines = bulkProblems(
    { done: 1, failed: 1, results: [{ id: 'a', ok: true, error: null }, { id: 'b', ok: false, error: 'Not paid yet' }] },
    (id) => `ORD-${id}`,
  );
  assert.deepEqual(lines, ['ORD-b: Not paid yet']);
});

test('history names the person, the customer or the system', () => {
  assert.equal(historyLine({ action: 'store_product.price_change', actor_name: 'Meena', actor_role: 'admin' }).who, 'Meena');
  assert.equal(historyLine({ action: 'store_product.price_change', actor_name: 'Meena', actor_role: 'admin' }).what, 'price change');
  assert.equal(historyLine({ action: 'store_order.create', actor_name: 'Asha', actor_role: 'customer' }).who, 'Asha (customer)');
  assert.equal(historyLine({ action: 'store_order.paid', actor_role: 'system' }).who, 'The system');
});

test('a server time without a zone is read as UTC', () => {
  const want = Date.UTC(2026, 11, 28, 23, 23, 5);
  assert.equal(serverTime('2026-12-28T23:23:05').getTime(), want);
  assert.equal(serverTime('2026-12-28T23:23:05.000000').getTime(), want);
  assert.equal(serverTime('2026-12-28T23:23:05Z').getTime(), want);
  assert.equal(serverTime('2026-12-29T04:53:05+05:30').getTime(), want);
  assert.equal(serverTime('2026-12-29').getHours(), 0); // a plain date stays that date
});
