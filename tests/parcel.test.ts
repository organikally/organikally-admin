import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARCEL_STEPS, addressProblem, complaintFlag, deliveredEarly, needsReason } from '../src/lib/parcel.ts';
import { availableStoreActions } from '../src/lib/storeOrderLifecycle.ts';

test('only a failed delivery or a return asks for a reason', () => {
  assert.equal(needsReason('delivery_failed'), true);
  assert.equal(needsReason('returning'), true);
  assert.equal(needsReason('delivered'), false);
  assert.equal(Object.keys(PARCEL_STEPS).length, 9);
});

test('an address needs a real phone and pincode', () => {
  const a = { name: 'A', phone: '+91 99900 01111', line1: 'x', city: 'Delhi', state: 'Delhi', pincode: '110001' };
  assert.equal(addressProblem(a), null);
  assert.match(addressProblem({ ...a, pincode: '11001' }) ?? '', /pincode/);
  assert.match(addressProblem({ ...a, phone: '123' }) ?? '', /phone/);
});

test('a parcel on its way back cannot be marked delivered', () => {
  const base = { status: 'shipped' as const, payment_status: 'captured' as const, total_paise: 100 };
  assert.equal(availableStoreActions({ ...base, parcel_updates: ['returned'] }).deliver.allowed, false);
  assert.equal(availableStoreActions({ ...base, parcel_updates: ['delivered'] }).deliver.allowed, true);
  assert.equal(availableStoreActions(base).deliver.allowed, true);
});

test('complaint clocks', () => {
  assert.equal(complaintFlag({}), null);
  assert.equal(complaintFlag({ reply_overdue: true }), 'No reply for 24 hours');
  assert.equal(complaintFlag({ reply_overdue: true, resolve_overdue: true }), 'Over a month old');
});

test('delivered seconds after shipping asks for a second look', () => {
  const now = Date.parse('2026-12-29T10:00:00Z');
  assert.match(deliveredEarly('2026-12-29T09:59:48Z', now) ?? '', /less than a minute/);
  assert.match(deliveredEarly('2026-12-29T09:30:00Z', now) ?? '', /30 minutes/);
  assert.equal(deliveredEarly('2026-12-28T10:00:00Z', now), null);
  assert.equal(deliveredEarly(null, now), null);
});
