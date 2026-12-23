import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notificationGroup, resolveNotificationTarget, typeLabel } from '../src/lib/notifications.ts';
import type { Notification } from '../src/api/types.ts';

function n(type: string, data: Record<string, unknown> = {}): Notification {
  return { id: 'n1', tenant_id: 't', created_at: '', updated_at: '', user_id: 'u', type, title: 'x', read: false, data };
}

const target = (role: Parameters<typeof resolveNotificationTarget>[0], note: Notification) =>
  resolveNotificationTarget(role, note)?.to ?? null;

test('every order alert opens that order', () => {
  for (const type of ['store.order_paid', 'store.order_cancelled', 'store.order_flagged', 'store.refund_failed', 'store.low_feedback']) {
    assert.equal(target('store_manager', n(type, { order_id: 'o1' })), '/store/orders/o1', type);
  }
});

test('an order alert without an id falls back to the order list, not a broken link', () => {
  assert.equal(target('store_manager', n('store.order_paid')), '/store/orders');
});

test('return alerts open the return', () => {
  assert.equal(target('store_manager', n('store.return_requested', { return_id: 'r1', order_id: 'o1' })), '/store/returns/r1');
  assert.equal(target('store_manager', n('store.return_refund_failed', { return_id: 'r2' })), '/store/returns/r2');
  assert.equal(target('store_manager', n('store.return_requested', { order_id: 'o1' })), '/store/orders/o1');
});

test('ticket alerts open the ticket', () => {
  assert.equal(target('store_manager', n('store.ticket_opened', { ticket_id: 't1' })), '/store/support/t1');
  assert.equal(target('store_manager', n('store.ticket_reply', { ticket_id: 't9' })), '/store/support/t9');
});

test('a dispute opens its order, or the disputes page when it matches no order', () => {
  assert.equal(target('admin', n('store.dispute', { order_id: 'o1', dispute_id: 'd1' })), '/store/orders/o1');
  assert.equal(target('admin', n('store.dispute', { dispute_id: 'd1' })), '/store/disputes');
});

test('message and invoice alerts open the message log and the invoices page', () => {
  assert.equal(target('admin', n('store.message_failed', { message_id: 'm1' })), '/store/messages?message=m1');
  assert.equal(target('admin', n('store.message_failed')), '/store/messages?status=failed');
  assert.equal(target('admin', n('store.invoice_blocked', { order_id: 'o1' })), '/store/invoices');
});

test('low stock opens the product, for a role that manages products', () => {
  assert.equal(target('store_manager', n('store.low_stock', { product_id: 'p1' })), '/store/products/p1');
});

test('the id may come from the target block instead of the top of data', () => {
  assert.equal(target('store_manager', n('store.refund_failed', { target: { kind: 'order', id: 'o7' } })), '/store/orders/o7');
});

test('ids are escaped so a strange value cannot change the path', () => {
  assert.equal(target('store_manager', n('store.order_paid', { order_id: '../../login?x=1' })), '/store/orders/..%2F..%2Flogin%3Fx%3D1');
});

test('a role without the store capability gets no link', () => {
  assert.equal(target('fsr', n('store.order_paid', { order_id: 'o1' })), null);
  assert.equal(target('finance', n('store.refund_failed', { order_id: 'o1' })), null);
  assert.equal(target('warehouse_manager', n('store.return_requested', { return_id: 'r1' })), null);
});

test('a store alert type added later still opens what its target names', () => {
  assert.equal(target('store_manager', n('store.something_new', { return_id: 'r5', target: { kind: 'return', id: 'r5' } })), '/store/returns/r5');
  assert.equal(target('store_manager', n('store.something_new', { order_id: 'o2' })), '/store/orders/o2');
  assert.equal(target('store_manager', n('store.something_new')), null);
});

test('field-sales alerts still resolve as before', () => {
  assert.equal(target('admin', n('order.dispatched', { order_id: 'f1' })), '/orders/f1');
  assert.equal(target('finance', n('receivable.overdue', { outlet_id: 'x' })), '/receivables');
});

test('store alerts get their own group and a readable label', () => {
  assert.equal(notificationGroup('store.refund_failed'), 'store');
  assert.equal(notificationGroup('order.dispatched'), 'orders');
  assert.equal(typeLabel('store.return_requested'), 'Return request');
  assert.equal(typeLabel('store.brand_new_thing'), 'Brand new thing');
});
