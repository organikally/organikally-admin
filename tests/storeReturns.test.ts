import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  availableReturnActions,
  checkSelection,
  estimateRefund,
  exactReturnRefund,
  goodsRefundPaise,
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

// The server's rule (store_returns.goods_refund_paise): value - floor(discount * value / subtotal).
test('goodsRefundPaise matches the server to the paisa, and is not units times the one-unit figure', () => {
  // 333 x 3 on a 2000 order with 150 off: one unit 309, two 617, three 925 (not 3 x 309 = 927)
  assert.equal(goodsRefundPaise(333, 1, 2000, 150), 309);
  assert.equal(goodsRefundPaise(333, 2, 2000, 150), 617);
  assert.equal(goodsRefundPaise(333, 3, 2000, 150), 925);
  assert.equal(goodsRefundPaise(333, 3, 2000, 0), 999);
  assert.equal(goodsRefundPaise(333, 3, 0, 150), 999); // no subtotal: no share, never a divide by zero
  // numbers past what a double holds exactly: discount * value is about 1e18
  assert.equal(goodsRefundPaise(333_333_333, 3, 1_000_000_000, 500_000_000), 500_000_000);
});

const order = (over = {}) => ({
  subtotal_paise: 2000,
  coupon_discount_paise: 150,
  member_discount_paise: 0,
  coin_discount_paise: 0,
  shipping_fee_paise: 4900,
  return_shipping_refunded: false,
  returns: [] as { refunds?: { status: string; amount_paise: number; shipping_paise?: number }[] }[],
  ...over,
});

test('exactReturnRefund is the server figure for part of a line, with shipping once', () => {
  const lines = [line({ qty: 3, unit_price_paise: 333 })];
  const two = exactReturnRefund({ lines, selection: { sku1: 2 }, includeShipping: false, order: order(), refundableBalancePaise: 10000 });
  assert.equal(two?.total_paise, 617);
  assert.equal(two?.exact, true);
  const withShip = exactReturnRefund({ lines, selection: { sku1: 2 }, includeShipping: true, order: order(), refundableBalancePaise: 10000 });
  assert.equal(withShip?.total_paise, 617 + 4900);
  const done = exactReturnRefund({ lines, selection: { sku1: 2 }, includeShipping: true, order: order({ return_shipping_refunded: true }), refundableBalancePaise: 10000 });
  assert.equal(done?.shipping_paise, 0);
});

test('exactReturnRefund cuts the goods to what the order is worth, less refunds already made', () => {
  const lines = [line({ qty: 3, unit_price_paise: 333 })];
  // goods are worth 2000 - 150 = 1850; 1500 of goods (and 4900 shipping) already went out
  const prior = order({ returns: [{ refunds: [{ status: 'processed', amount_paise: 6400, shipping_paise: 4900 }, { status: 'failed', amount_paise: 999, shipping_paise: 0 }] }] });
  const r = exactReturnRefund({ lines, selection: { sku1: 3 }, includeShipping: false, order: prior, refundableBalancePaise: 10000 });
  assert.equal(r?.goods_paise, 350); // 1850 - 1500, the failed refund does not count
  assert.equal(r?.capped, true);
});

test('exactReturnRefund flags a figure above what is still refundable, and gives up without the order', () => {
  const lines = [line({ qty: 3, unit_price_paise: 333 })];
  const r = exactReturnRefund({ lines, selection: { sku1: 3 }, includeShipping: false, order: order(), refundableBalancePaise: 500 });
  assert.equal(r?.over_balance, true);
  assert.equal(exactReturnRefund({ lines, selection: { sku1: 3 }, includeShipping: false, order: undefined, refundableBalancePaise: 500 }), null);
  // an order from a list (no returns) cannot be priced exactly
  assert.equal(exactReturnRefund({ lines, selection: { sku1: 3 }, includeShipping: false, order: { ...order(), returns: undefined }, refundableBalancePaise: 500 }), null);
});
