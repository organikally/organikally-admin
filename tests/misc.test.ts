import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOrderTimeline } from '../src/lib/orderTimeline.ts';
import { checkGstRate, checkHsn, taxReady } from '../src/lib/tax.ts';
import { checkStateCode, clampLimit, fixLinkFor, needsStateCode, normaliseFy, summariseIssuePending } from '../src/lib/invoices.ts';
import { respondByState, isOpenDispute } from '../src/lib/disputes.ts';
import { membershipRefundState } from '../src/lib/membershipRefund.ts';
import { deliveryWarnings, onlyLogged } from '../src/lib/messages.ts';
import { statRows } from '../src/lib/reconciliation.ts';
import { checkReply, replyAlreadyLanded } from '../src/lib/tickets.ts';
import { assertSameAmount } from '../src/lib/confirmAmount.ts';
import { dateRangeError } from '../src/lib/dates.ts';
import { isSafeHttpUrl } from '../src/lib/openDocument.ts';
import { customerLabel } from '../src/lib/customerLabel.ts';
import type { StoreOrderAdmin } from '../src/api/types.ts';

test('the order timeline merges status, courier scans and refunds, newest first', () => {
  const o = {
    status_history: [
      { status: 'confirmed', at: '2026-12-23T09:00:00+00:00', by: 'system', note: null },
      { status: 'shipped', at: '2026-12-23T11:00:00+00:00', by: 'asha', note: 'AWB 1' },
    ],
    tracking_events: [{ status: 'IN TRANSIT', stage: 'in_transit', at: '2026-12-23T12:00:00+00:00', location: 'Delhi hub' }],
    refund_events: [
      { refund_id: 'r1', amount_paise: 10000, status: 'failed', at: '2026-12-23T13:00:00+00:00', error: 'bank said no', reason: 'damaged' },
    ],
  } as unknown as StoreOrderAdmin;
  const t = buildOrderTimeline(o);
  assert.deepEqual(t.map((x) => x.title), ['Refund of ₹100.00 failed', 'Courier: IN TRANSIT', 'Order shipped', 'Order confirmed']);
  assert.equal(t[0].tone, 'danger');
  assert.match(String(t[0].detail), /bank said no/);
  assert.match(String(t[2].detail), /by asha: AWB 1/);
});

test('the timeline survives missing lists and bad dates', () => {
  assert.deepEqual(buildOrderTimeline({} as StoreOrderAdmin), []);
  const t = buildOrderTimeline({ status_history: [{ status: 'paid', at: 'not a date', by: 'x' }] } as unknown as StoreOrderAdmin);
  assert.equal(t.length, 1);
});

test('HSN is 4, 6 or 8 digits; blank clears it', () => {
  assert.deepEqual(checkHsn(''), { ok: true, value: null });
  assert.deepEqual(checkHsn(' 1514 '), { ok: true, value: '1514' });
  assert.equal(checkHsn('15141100').ok, true);
  for (const bad of ['151', '15141', '1514110', '151411001', 'abcd', '15 14']) assert.equal(checkHsn(bad).ok, false, bad);
});

test('GST rate is 0 to 40 with two decimals; zero is a real rate; blank clears it', () => {
  assert.deepEqual(checkGstRate(''), { ok: true, value: null });
  assert.deepEqual(checkGstRate('0'), { ok: true, value: 0 });
  assert.deepEqual(checkGstRate('5'), { ok: true, value: 5 });
  assert.deepEqual(checkGstRate('18.5%'), { ok: true, value: 18.5 });
  assert.deepEqual(checkGstRate('40'), { ok: true, value: 40 });
  for (const bad of ['41', '-1', '5.123', 'five', '1e1', '100']) assert.equal(checkGstRate(bad).ok, false, bad);
  assert.equal(taxReady({ hsn: '1514', gst_rate_percent: 0 }), true);
  assert.equal(taxReady({ hsn: '1514', gst_rate_percent: null }), false);
  assert.equal(taxReady({ hsn: '', gst_rate_percent: 5 }), false);
});

test('invoice blockers point to the screen that fixes them', () => {
  assert.equal(fixLinkFor({ kind: 'settings', field: 'gstin', label: 'GSTIN' })?.to, '/store/business?field=gstin');
  assert.equal(fixLinkFor({ kind: 'product', field: 'hsn', label: 'HSN', product_id: 'p1' })?.to, '/store/products/p1');
  assert.equal(fixLinkFor({ kind: 'product', field: 'hsn', label: 'HSN' }), null);
  assert.equal(fixLinkFor({ kind: 'order', field: 'delivery_state', label: 'State' }), null);
  assert.equal(needsStateCode([{ kind: 'order', field: 'delivery_state', label: 's' }]), true);
  assert.equal(needsStateCode([{ kind: 'settings', field: 'gstin', label: 's' }]), false);
  assert.equal(needsStateCode(undefined), false);
});

test('the issue-pending result reads as a sentence', () => {
  assert.equal(summariseIssuePending({ issued: 3, blocked: 0, skipped: 0, busy: 0, errors: 0, examined: 3 }), 'Looked at 3 orders: 3 invoices issued.');
  const s = summariseIssuePending({ issued: 1, blocked: 2, skipped: 1, busy: 1, errors: 1, examined: 6 });
  assert.match(s, /2 still blocked/);
  assert.match(s, /1 failed with an error/);
  assert.equal(clampLimit(0), 1);
  assert.equal(clampLimit(9999), 500);
  assert.equal(clampLimit(NaN), 100);
});

test('dispute deadlines', () => {
  const now = Date.parse('2026-12-23T00:00:00Z');
  assert.equal(respondByState({ status: 'open', respond_by: '2026-12-22T00:00:00Z' }, now), 'overdue');
  assert.equal(respondByState({ status: 'open', respond_by: '2026-12-24T00:00:00Z' }, now), 'soon');
  assert.equal(respondByState({ status: 'action_required', respond_by: '2027-01-30T00:00:00Z' }, now), 'later');
  assert.equal(respondByState({ status: 'won', respond_by: '2026-12-22T00:00:00Z' }, now), 'none');
  assert.equal(respondByState({ status: 'open', respond_by: null }, now), 'none');
  assert.equal(isOpenDispute('under_review'), true);
  assert.equal(isOpenDispute('lost'), false);
});

test('membership refund: the amount is what is left, or the one already waiting', () => {
  const m = { payment_status: 'captured' as const, price_paise: 99900, refund_total_paise: 0, refund_pending_paise: 0, refund_requests: [] };
  assert.deepEqual(membershipRefundState(m), { canRefund: true, pending: undefined, amountPaise: 99900 });
  const waiting = membershipRefundState({ ...m, refund_pending_paise: 99900, refund_requests: [{ amount_paise: 99900, status: 'pending', at: null }] });
  assert.equal(waiting.canRefund, true);
  assert.equal(waiting.amountPaise, 99900);
  assert.equal(membershipRefundState({ ...m, refund_total_paise: 99900 }).canRefund, false);
  assert.equal(membershipRefundState({ ...m, payment_status: 'refunded' as const }).canRefund, false);
  assert.equal(membershipRefundState({ ...m, payment_status: undefined }).canRefund, false);
});

test('development message providers are flagged because they reach nobody', () => {
  assert.equal(onlyLogged('console'), true);
  assert.equal(onlyLogged('expo-dev'), true);
  assert.equal(onlyLogged('resend'), false);
  assert.equal(deliveryWarnings({ providers: { email: 'resend', push: 'expo' } }).length, 0);
  const w = deliveryWarnings({ providers: { email: 'console', push: 'expo-dev' } });
  assert.deepEqual(w.map((x) => x.channel), ['email', 'push']);
  assert.deepEqual(deliveryWarnings(undefined), []);
});

test('the server\'s own warnings are shown, once, instead of the provider guess', () => {
  const w = deliveryWarnings({
    providers: { email: 'console', push: 'expo' },
    warnings: ['Email is not set up (EMAIL_BACKEND is not resend): customers receive no email.'],
  });
  assert.deepEqual(w.map((x) => x.channel), ['server']);
  assert.match(w[0].text, /customers receive no email/);
  // an empty list from a healthy server shows nothing extra
  assert.deepEqual(deliveryWarnings({ providers: { email: 'resend', push: 'expo' }, warnings: [] }), []);
});

test('reconciliation results become labelled rows', () => {
  const rows = statRows({ orders_paid: 2, refunds_settled: 0, messages_tried: { due: 3, sent: 2, retry: 1, failed: 0, skipped: 0 } });
  assert.deepEqual(rows.map((r) => [r.label, r.changed]), [
    ['Orders marked paid', true],
    ['Order refunds settled', false],
    ['Customer messages tried', true],
  ]);
  assert.match(rows[2].value, /2 sent/);
  assert.deepEqual(statRows(undefined), []);
});

test('a ticket reply must have text and fit the limit', () => {
  assert.equal(checkReply('').ok, false);
  assert.equal(checkReply('   \n ').ok, false);
  assert.equal(checkReply('Thanks for waiting').ok, true);
  assert.equal(checkReply('x'.repeat(4000)).ok, true);
  assert.match(checkReply('x'.repeat(4005)).error ?? '', /5 characters over/);
});

test('an upside-down date range is caught', () => {
  assert.equal(dateRangeError('2026-12-10', '2026-12-01') !== null, true);
  assert.equal(dateRangeError('2026-12-01', '2026-12-10'), null);
  assert.equal(dateRangeError('', '2026-12-10'), null);
});

test('only web links are ever opened', () => {
  assert.equal(isSafeHttpUrl('https://api.organikaly.com/api/v1/store/documents/1?exp=1&sig=a'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,hi'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
});

test('the customer label names who a confirmation is about', () => {
  assert.equal(customerLabel({ customer_name: 'Asha Verma', customer_email: 'a@example.com' }), 'Asha Verma (a@example.com)');
  assert.equal(customerLabel({ customer_name: null, customer_email: null }), 'the customer');
  assert.equal(customerLabel({ customer_name: '  ', customer_email: 'x@y.z' }), 'the customer (x@y.z)');
});

test('a GST state code must be two digits, as the server insists', () => {
  assert.equal(checkStateCode('07'), '07');
  assert.equal(checkStateCode(' 27 '), '27');
  assert.equal(checkStateCode('7'), null); // the server answers 422 to a one-digit code
  assert.equal(checkStateCode(''), null);
  assert.equal(checkStateCode('abc'), null);
  assert.equal(checkStateCode('123'), null);
});

test('a financial year typed the usual ways becomes the 4-digit code the server filters on', () => {
  assert.equal(normaliseFy('2026-27'), '2627');
  assert.equal(normaliseFy('2026-2027'), '2627');
  assert.equal(normaliseFy('26-27'), '2627');
  assert.equal(normaliseFy('2627'), '2627');
  assert.equal(normaliseFy('  2526 '), '2526');
  assert.equal(normaliseFy(''), '');
});

test('a reply that already landed is spotted, one that did not is not', () => {
  const attempt = { body: 'We have refunded you.', internal: false, idsBefore: ['m1', 'm2'] };
  const thread = [
    { id: 'm1', author: 'customer', body: 'Where is my money?' },
    { id: 'm2', author: 'staff', body: 'We have refunded you.' }, // an OLD identical reply is not the attempt
  ];
  assert.equal(replyAlreadyLanded(thread, attempt), false);
  assert.equal(replyAlreadyLanded([...thread, { id: 'm3', author: 'staff', body: ' We have refunded you. ' }], attempt), true);
  // a note and a reply with the same words are different things
  assert.equal(replyAlreadyLanded([...thread, { id: 'm3', author: 'staff', body: 'We have refunded you.', internal: true }], attempt), false);
  // a customer saying the same words is not our reply
  assert.equal(replyAlreadyLanded([...thread, { id: 'm3', author: 'customer', body: 'We have refunded you.' }], attempt), false);
});

test('a confirmed amount that no longer holds stops the action before anything is sent', () => {
  assert.doesNotThrow(() => assertSameAmount(46900, 46900));
  assert.throws(
    () => assertSameAmount(46900, 40000),
    (e: Error & { status?: number }) => e.status === 409 && /Nothing was sent/.test(e.message),
  );
});
