import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bookingAdvice,
  parcelStateLabel,
  parcelStateTone,
  plainCourierError,
  trackingProblem,
  providerReadiness,
  shipmentNeedsLook,
  shipmentWhy,
  slipPackages,
  SHIPMENT_TABS,
} from '../src/lib/courier.ts';
import { buildScanList } from '../src/lib/orderTimeline.ts';
import { availableStoreActions } from '../src/lib/storeOrderLifecycle.ts';
import type { OrderFacts } from '../src/lib/storeOrderLifecycle.ts';
import { buildSettingsPatch, riskyChanges, toSettingsForm } from '../src/lib/storeSettings.ts';
import { kindLabel } from '../src/lib/attention.ts';
import type { StoreConfig } from '../src/api/types.ts';

const packed: OrderFacts = {
  status: 'packed',
  payment_status: 'captured',
  total_paise: 46900,
  shipment: { status: 'packed', awb: null },
};

test('parcel states read in plain words and unknown ones still render', () => {
  assert.equal(parcelStateLabel('pickup_pending'), 'Waiting for pickup');
  assert.equal(parcelStateLabel('rto'), 'Coming back to us');
  assert.equal(parcelStateLabel('some_new_state'), 'some new state');
  assert.equal(parcelStateLabel(null), '—');
  assert.equal(parcelStateTone('delivered'), 'success');
  assert.equal(parcelStateTone('lost'), 'danger');
  assert.equal(parcelStateTone('whatever'), 'neutral');
});

test('a failed booking on a packed order can be resumed or cancelled, not booked afresh', () => {
  const failed: OrderFacts = { ...packed, booking: { state: 'failed' }, can_resume_booking: true, can_cancel_booking: true };
  const a = availableStoreActions(failed, { courierManual: false });
  assert.equal(a.bookCourier.allowed, false);
  assert.match(a.bookCourier.why ?? '', /Resume it or cancel it/);
  assert.equal(a.resumeBooking.allowed, true);
  assert.equal(a.cancelBooking.allowed, true);
  // Resuming does not depend on which courier is chosen today: the courier that started it finishes it.
  assert.equal(availableStoreActions(failed, { courierManual: true }).resumeBooking.allowed, true);
});

test('a run that is working right now can be neither resumed nor cancelled', () => {
  const running: OrderFacts = { ...packed, booking: { state: 'in_progress' }, can_resume_booking: false, can_cancel_booking: false };
  const a = availableStoreActions(running, { courierManual: false });
  assert.equal(a.bookCourier.allowed, false);
  assert.equal(a.resumeBooking.allowed, false);
  assert.equal(a.cancelBooking.allowed, false);
});

test('a refunded-in-full order cannot resume a booking while it is still packed', () => {
  const gone: OrderFacts = { ...packed, refund_total_paise: 46900, booking: { state: 'failed' }, can_resume_booking: true };
  assert.equal(availableStoreActions(gone).resumeBooking.allowed, false);
});

test('refresh tracking needs a shipped parcel with an AWB from a real courier', () => {
  const shipped: OrderFacts = { ...packed, status: 'shipped', shipment: { status: 'shipped', awb: 'AWB1' }, courier_provider: 'delhivery' };
  assert.equal(availableStoreActions(shipped).refreshTracking.allowed, true);
  assert.equal(availableStoreActions({ ...shipped, courier_provider: 'manual' }).refreshTracking.allowed, false);
  assert.equal(availableStoreActions({ ...shipped, courier_provider: null }).refreshTracking.allowed, false);
  assert.equal(availableStoreActions({ ...shipped, shipment: { status: 'shipped', awb: null } }).refreshTracking.allowed, false);
  assert.equal(availableStoreActions({ ...shipped, status: 'delivered' }).refreshTracking.allowed, false);
});

test('booking advice tells the person what to press', () => {
  assert.match(bookingAdvice({ state: 'partial' }, 'shipped') ?? '', /Resume booking/);
  assert.match(bookingAdvice({ state: 'failed' }, 'packed') ?? '', /customer was not told/);
  assert.match(bookingAdvice({ state: 'in_progress', stuck: true }, 'packed') ?? '', /stopped moving/);
  assert.match(bookingAdvice({ state: 'in_progress', stuck: false }, 'packed') ?? '', /running/);
  assert.equal(bookingAdvice({ state: 'booked' }, 'shipped'), null);
  assert.equal(bookingAdvice(null, 'packed'), null);
});

test('courier errors keep the courier wording and add the usual cause', () => {
  assert.match(plainCourierError('Shiprocket said: low wallet balance (350)') ?? '', /recharge/);
  const said = 'The Shiprocket wallet is below the minimum balance. Recharge the wallet, then resume the booking.';
  assert.equal(plainCourierError(said), said); // no second copy of the same advice
  assert.equal(plainCourierError('Courier is busy'), 'Courier is busy');
  assert.equal(plainCourierError(null), null);
});

test('a courier with missing server settings says which ones', () => {
  const p = { name: 'delhivery', label: 'Delhivery', configured: false, missing: ['DELHIVERY_API_TOKEN'], selectable: false, active: false, webhook_token_set: false, webhook_path: null, webhook_header: null };
  const r = providerReadiness(p);
  assert.equal(r.ok, false);
  assert.match(r.text, /DELHIVERY_API_TOKEN/);
  assert.equal(providerReadiness({ ...p, name: 'manual', configured: true, missing: [] }).ok, true);
});

test('problem parcels and stale parcels are picked out of the shipments list', () => {
  const calm = { stale: false, parcel_state: 'in_transit', booking: null, needs_reconciliation: false };
  assert.equal(shipmentNeedsLook(calm), false);
  assert.equal(shipmentNeedsLook({ ...calm, stale: true }), true);
  assert.equal(shipmentNeedsLook({ ...calm, parcel_state: 'undelivered' }), true);
  assert.equal(shipmentNeedsLook({ ...calm, parcel_state: 'rto' }), true);
  assert.equal(shipmentNeedsLook({ ...calm, booking: { provider: 'shiprocket', state: 'partial', pending: ['label'] } }), true);
  assert.equal(shipmentWhy({ ...calm, stale: true }, 48), 'No scan for 48 hours');
  assert.equal(shipmentWhy(calm, 48), null);
  assert.equal(SHIPMENT_TABS.map((t) => t.value).includes('booking_incomplete'), true);
});

test('courier scans list place and time, newest first', () => {
  const list = buildScanList({
    tracking_events: [
      { status: 'Picked up', stage: 'picked_up', at: '2026-12-26T04:30:00Z', location: 'Okhla Hub' },
      { status: 'Delivered', stage: 'delivered', at: '2026-12-27T08:00:00Z', location: 'Dwarka' },
    ],
  });
  assert.equal(list[0].title, 'Delivered');
  assert.equal(list[0].detail, 'Delivered · Dwarka');
  assert.equal(list[1].detail, 'Picked up · Okhla Hub');
  assert.deepEqual(buildScanList({}), []);
});

test('the Delhivery slip is read as plain lines, skipping nested data', () => {
  const pk = slipPackages({ packages: [{ wbn: '123', name: 'Asha', pin: 110001, cod: '', nested: { a: 1 } }] });
  assert.equal(pk.length, 1);
  assert.equal(pk[0].awb, '123');
  assert.deepEqual(pk[0].lines.map((l) => l.label), ['Wbn', 'Name', 'Pin']);
  assert.deepEqual(slipPackages({}), []);
  assert.deepEqual(slipPackages(null), []);
});

const cfg = {
  id: 'c1', store_enabled: true, fulfillment_warehouse_id: 'w1', currency: 'INR', flat_fee_paise: 4900,
  free_shipping_threshold_paise: 49900, serviceability_mode: 'all', serviceable_pincodes: [], serviceable_pincode_prefixes: [],
  low_stock_threshold: 10, razorpay_key_id: null, support_email: 'a@b.co', support_phone: null, order_prefix: 'STORE',
  payment_ttl_min: 30, return_window_hours: 48,
  courier_provider: 'manual', courier_provider_setting: null, box_length_cm: 35, box_breadth_cm: 25, box_height_cm: 25,
} as StoreConfig;

test('the courier form starts on the courier in use and sends nothing untouched', () => {
  const f = toSettingsForm(cfg);
  assert.equal(f.courier_provider, 'manual');
  assert.equal(f.box_length_cm, '35');
  assert.deepEqual(buildSettingsPatch(cfg, f).patch, {});
});

test('choosing a courier and a box size sends only what changed, with a warning for the courier', () => {
  const form = { ...toSettingsForm(cfg), courier_provider: 'shiprocket', box_height_cm: '30' };
  const { patch, errors } = buildSettingsPatch(cfg, form);
  assert.deepEqual(patch, { courier_provider: 'shiprocket', box_height_cm: 30 });
  assert.deepEqual(errors, {});
  const risky = riskyChanges(cfg, patch, form);
  assert.equal(risky.length, 1);
  assert.match(risky[0].text, /with Shiprocket/);
  assert.match(risky[0].text, /already booked stay with the courier/);
});

test('a box side must be a whole number from 1 to 150', () => {
  const f = toSettingsForm(cfg);
  assert.match(buildSettingsPatch(cfg, { ...f, box_length_cm: '0' }).errors.box_length_cm ?? '', /between 1 and 150/);
  assert.match(buildSettingsPatch(cfg, { ...f, box_breadth_cm: '151' }).errors.box_breadth_cm ?? '', /between 1 and 150/);
  assert.match(buildSettingsPatch(cfg, { ...f, box_height_cm: '' }).errors.box_height_cm ?? '', /cannot be empty/);
  assert.match(buildSettingsPatch(cfg, { ...f, box_height_cm: '2.5' }).errors.box_height_cm ?? '', /whole number/);
});

test('an older server without courier fields never breaks the form', () => {
  const old = { ...cfg } as Partial<StoreConfig>;
  delete old.courier_provider;
  delete old.box_length_cm;
  delete old.box_breadth_cm;
  delete old.box_height_cm;
  const f = toSettingsForm(old as StoreConfig);
  assert.deepEqual(buildSettingsPatch(old as StoreConfig, f), { patch: {}, errors: {} });
});

test('the unfinished-booking attention kind has a name', () => {
  assert.equal(kindLabel('booking_incomplete'), 'Courier booking not finished');
});

test('a parcel that is back with us is told apart from one still coming back', () => {
  const calm = { stale: false, parcel_state: 'returned', booking: null, needs_reconciliation: false };
  assert.equal(parcelStateLabel('returned'), 'Back with us');
  assert.equal(parcelStateLabel('rto'), 'Coming back to us');
  assert.equal(shipmentNeedsLook(calm), true);
  assert.equal(shipmentWhy(calm, 48), 'Back with us: restock or refund');
});

test('a tracking number nobody could use is caught before the customer gets it', () => {
  assert.match(trackingProblem('DTDC', '221') ?? '', /too short/);
  assert.match(trackingProblem('DTDC', '') ?? '', /DTDC/);
  assert.equal(trackingProblem('DTDC', 'D12345678'), null);
  assert.equal(trackingProblem('Our own delivery', ''), null);
  assert.equal(trackingProblem('Other', ''), null);
});
