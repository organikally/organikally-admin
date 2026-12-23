import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  availableReturnActions,
  checkSelection,
  estimateRefund,
  remainingQty,
  totalRemaining,
} from '../src/lib/storeReturns.ts';
import type { ReturnLine, ReturnRefundPreviewLine } from '../src/api/types.ts';

const line = (over: Partial<ReturnLine> = {}): ReturnLine => ({
  sku_id: 'sku1',
  name: 'Mustard Oil 1L',
  qty: 3,
  unit_price_paise: 21000,
  refunded_qty: 0,
  replaced_qty: 0,
  ...over,
});

test('remaining units are what was asked less refunded and replaced', () => {
  assert.equal(remainingQty(line()), 3);
  assert.equal(remainingQty(line({ refunded_qty: 1, replaced_qty: 1 })), 1);
  assert.equal(remainingQty(line({ refunded_qty: 5 })), 0);
  assert.equal(totalRemaining([line(), line({ sku_id: 'b', qty: 2, refunded_qty: 2 })]), 3);
});

test('a new request can be approved or rejected, not refunded', () => {
  const a = availableReturnActions({ status: 'requested', lines: [line()] });
  assert.equal(a.approve.allowed, true);
  assert.equal(a.reject.allowed, true);
  assert.equal(a.refund.allowed, false);
  assert.equal(a.replace.allowed, false);
  assert.equal(a.received.allowed, false);
});

test('an approved request can be received, refunded, replaced or rejected', () => {
  const a = availableReturnActions({ status: 'approved', lines: [line()] });
  assert.equal(a.approve.allowed, false);
  assert.equal(a.received.allowed, true);
  assert.equal(a.refund.allowed, true);
  assert.equal(a.replace.allowed, true);
  assert.equal(a.reject.allowed, true);
});

test('once money is moving, a request can no longer be rejected', () => {
  const a = availableReturnActions({ status: 'approved', lines: [line({ refunded_qty: 1 })], refund_pending_paise: 21000 });
  assert.equal(a.reject.allowed, false);
  assert.equal(a.refund.allowed, true); // two units are still left
});

test('nothing is offered when every unit is spoken for', () => {
  const a = availableReturnActions({ status: 'received', lines: [line({ refunded_qty: 2, replaced_qty: 1 })] });
  assert.equal(a.refund.allowed, false);
  assert.equal(a.replace.allowed, false);
});

test('an open dispute blocks the refund but not the replacement', () => {
  const a = availableReturnActions({ status: 'approved', lines: [line()], order: { dispute_open: true, payment_status: 'captured' } });
  assert.equal(a.refund.allowed, false);
  assert.equal(a.replace.allowed, true);
});

test('closed requests offer nothing', () => {
  for (const status of ['rejected', 'refunded', 'replaced', 'cancelled'] as const) {
    const a = availableReturnActions({ status, lines: [line()] });
    assert.equal(a.approve.allowed || a.reject.allowed || a.refund.allowed || a.replace.allowed || a.received.allowed, false, status);
  }
});

const preview: ReturnRefundPreviewLine[] = [
  { sku_id: 'sku1', name: 'Mustard Oil 1L', remaining_qty: 3, refund_if_all_remaining_paise: 61000, refund_per_unit_paise: 20333 },
];

test('refunding everything that is left uses the server figure, exactly', () => {
  const e = estimateRefund({
    lines: [line()],
    preview,
    selection: { sku1: 3 },
    includeShipping: false,
    shippingPaise: 4900,
    refundableBalancePaise: 100000,
  });
  assert.equal(e.total_paise, 61000);
  assert.equal(e.exact, true);
  assert.equal(e.capped, false);
});

test('a part refund is an estimate, and shipping is added once when asked', () => {
  const e = estimateRefund({
    lines: [line()],
    preview,
    selection: { sku1: 1 },
    includeShipping: true,
    shippingPaise: 4900,
    refundableBalancePaise: 100000,
  });
  assert.equal(e.goods_paise, 20333);
  assert.equal(e.shipping_paise, 4900);
  assert.equal(e.total_paise, 25233);
  assert.equal(e.exact, false);
});

test('the estimate never exceeds what is still refundable on the order', () => {
  const e = estimateRefund({
    lines: [line()],
    preview,
    selection: { sku1: 3 },
    includeShipping: true,
    shippingPaise: 4900,
    refundableBalancePaise: 50000,
  });
  assert.equal(e.total_paise, 50000);
  assert.equal(e.capped, true);
  assert.equal(e.exact, false);
});

test('quantities are checked against what is left', () => {
  const lines = [line({ refunded_qty: 1 })]; // 2 left
  assert.equal(checkSelection(lines, { sku1: 2 }).ok, true);
  assert.equal(checkSelection(lines, { sku1: 2 }).all, true);
  assert.equal(checkSelection(lines, { sku1: 1 }).all, false);
  assert.match(checkSelection(lines, { sku1: 3 }).error ?? '', /only 2 units/);
  assert.match(checkSelection(lines, { sku1: 0 }).error ?? '', /at least one/);
  assert.match(checkSelection(lines, { sku1: 1.5 }).error ?? '', /whole number/);
  assert.match(checkSelection(lines, { sku1: -1 }).error ?? '', /whole number/);
  assert.deepEqual(checkSelection(lines, { sku1: 1 }).lines, [{ sku_id: 'sku1', qty: 1 }]);
});
