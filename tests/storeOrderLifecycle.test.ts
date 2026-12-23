import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  availableStoreActions,
  cancelImpact,
  hasFailedRefund,
  invoiceIsLate,
  unconfirmedRefund,
} from '../src/lib/storeOrderLifecycle.ts';
import type { OrderFacts } from '../src/lib/storeOrderLifecycle.ts';

const paid: OrderFacts = {
  status: 'confirmed',
  payment_status: 'captured',
  total_paise: 46900,
  refund_total_paise: 0,
  refund_pending_paise: 0,
  shipment: { status: 'pending', awb: null },
};

test('a confirmed paid order can be packed, refunded and cancelled, but not shipped', () => {
  const a = availableStoreActions(paid);
  assert.equal(a.pack.allowed, true);
  assert.equal(a.ship.allowed, false);
  assert.equal(a.refund.allowed, true);
  assert.equal(a.cancel.allowed, true);
  assert.equal(a.markReturned.allowed, false);
});

test('while a cancellation waits for its refund, nothing can move the order on', () => {
  const a = availableStoreActions({ ...paid, cancel_requested: true });
  assert.equal(a.pack.allowed, false);
  assert.equal(a.cancel.allowed, false);
  assert.match(a.pack.why ?? '', /being cancelled/);
  const packed = availableStoreActions({ ...paid, status: 'packed', cancel_requested: true });
  assert.equal(packed.ship.allowed, false);
});

test('an open dispute blocks refund and cancel of a paid order', () => {
  const a = availableStoreActions({ ...paid, dispute_open: true });
  assert.equal(a.refund.allowed, false);
  assert.equal(a.cancel.allowed, false);
});

test('refund is off once nothing is left to refund, counting refunds still pending', () => {
  const half = availableStoreActions({ ...paid, payment_status: 'partially_refunded', refund_total_paise: 20000 });
  assert.equal(half.refund.allowed, true);
  const none = availableStoreActions({ ...paid, payment_status: 'partially_refunded', refund_total_paise: 30000, refund_pending_paise: 16900 });
  assert.equal(none.refund.allowed, false);
  const unpaid = availableStoreActions({ ...paid, status: 'pending_payment', payment_status: 'created' });
  assert.equal(unpaid.refund.allowed, false);
  assert.equal(unpaid.cancel.allowed, true);
});

test('a free order has no payment to refund', () => {
  const a = availableStoreActions({ ...paid, total_paise: 0 });
  assert.equal(a.refund.allowed, false);
});

test('a refund whose answer was lost blocks a new refund and offers to resume the old one', () => {
  const events = [{ status: 'pending', unconfirmed: true, amount_paise: 10000 }];
  const a = availableStoreActions({ ...paid, refund_pending_paise: 10000, refund_events: events });
  assert.equal(a.refund.allowed, false);
  assert.equal(a.resumeRefund.allowed, true);
  assert.deepEqual(unconfirmedRefund(events), events[0]);
  // a confirmed pending refund is not "lost"
  const ok = availableStoreActions({ ...paid, refund_events: [{ status: 'pending', unconfirmed: false, amount_paise: 100 }] });
  assert.equal(ok.resumeRefund.allowed, false);
});

test('failed refunds are noticed', () => {
  assert.equal(hasFailedRefund([{ status: 'processed' }, { status: 'failed' }]), true);
  assert.equal(hasFailedRefund([{ status: 'processed' }]), false);
  assert.equal(hasFailedRefund(undefined), false);
});

test('book courier needs a packed order with no AWB and a connected courier', () => {
  const packed: OrderFacts = { ...paid, status: 'packed' };
  assert.equal(availableStoreActions(packed, { courierManual: false }).bookCourier.allowed, true);
  assert.equal(availableStoreActions(packed, { courierManual: true }).bookCourier.allowed, false);
  assert.equal(availableStoreActions({ ...packed, shipment: { status: 'packed', awb: 'AWB1' } }, { courierManual: false }).bookCourier.allowed, false);
  assert.equal(availableStoreActions({ ...paid, status: 'confirmed' }, { courierManual: false }).bookCourier.allowed, false);
});

test('"parcel came back" only applies to goods that went out, once', () => {
  const shipped: OrderFacts = { ...paid, status: 'shipped', shipment: { status: 'shipped' } };
  assert.equal(availableStoreActions(shipped).markReturned.allowed, true);
  assert.equal(availableStoreActions({ ...shipped, shipment: { status: 'returned' } }).markReturned.allowed, false);
  assert.equal(availableStoreActions(paid).markReturned.allowed, false);
});

test('a shipped order cannot be cancelled', () => {
  const a = availableStoreActions({ ...paid, status: 'shipped' });
  assert.equal(a.cancel.allowed, false);
  assert.match(a.cancel.why ?? '', /already shipped/);
});

test('invoice can be generated once packed, not twice, never for a replacement', () => {
  assert.equal(availableStoreActions(paid).generateInvoice.allowed, false); // not packed yet
  const packed: OrderFacts = { ...paid, status: 'packed' };
  assert.equal(availableStoreActions(packed).generateInvoice.allowed, true);
  assert.equal(availableStoreActions({ ...packed, invoice: { status: 'issued' } }).generateInvoice.allowed, false);
  assert.equal(availableStoreActions({ ...packed, replacement_of_return_id: 'r1' }).generateInvoice.allowed, false);
});

test('cancelling a paid order refunds what is left; an unpaid one refunds nothing', () => {
  assert.deepEqual(cancelImpact(paid), { refund_paise: 46900, paid: true });
  assert.deepEqual(cancelImpact({ ...paid, payment_status: 'partially_refunded', refund_total_paise: 10000 }), { refund_paise: 36900, paid: true });
  assert.deepEqual(cancelImpact({ ...paid, status: 'pending_payment', payment_status: 'created' }), { refund_paise: 0, paid: false });
  assert.deepEqual(cancelImpact({ ...paid, total_paise: 0 }), { refund_paise: 0, paid: false });
});

test('invoicing a shipped or delivered order is late', () => {
  assert.equal(invoiceIsLate('shipped'), true);
  assert.equal(invoiceIsLate('delivered'), true);
  assert.equal(invoiceIsLate('packed'), false);
});

test('a payment the bank took back cannot be refunded or cancelled-and-refunded again', () => {
  const base = { status: 'confirmed' as const, payment_status: 'captured' as const, total_paise: 46900, dispute_lost_paise: 46900 };
  const a = availableStoreActions(base);
  assert.equal(a.refund.allowed, false);
  assert.equal(a.cancel.allowed, false);
  // part of it lost: only the rest is refundable
  const part = availableStoreActions({ ...base, dispute_lost_paise: 6900 });
  assert.equal(part.refund.allowed, true);
  assert.equal(cancelImpact({ ...base, dispute_lost_paise: 6900 }).refund_paise, 40000);
});

test('goods are not packed or shipped once the whole payment is refunded or on its way back', () => {
  const full = { ...paid, refund_pending_paise: 46900 };
  assert.equal(availableStoreActions(full).pack.allowed, false);
  assert.equal(availableStoreActions({ ...full, status: 'packed' }).ship.allowed, false);
  assert.equal(availableStoreActions({ ...full, status: 'packed', shipment: { status: 'packed', awb: null } }, { courierManual: false }).bookCourier.allowed, false);
  // part of it refunded: still goes out
  assert.equal(availableStoreActions({ ...paid, refund_total_paise: 10000 }).pack.allowed, true);
  // a free order has no payment to lose
  assert.equal(availableStoreActions({ ...paid, total_paise: 0 }).pack.allowed, true);
});
