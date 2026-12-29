import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, canAny, permissionsSummary, storeCapsToSend, STORE_PERMISSION_CAPS } from '../src/auth/rbac.ts';
import { STORE_NAV } from '../src/components/layout/nav.ts';
import { EMPTY_OFFER, offerProblems, offerReward, offerState, offerToInput, offerToForm } from '../src/lib/offerForm.ts';
import { areasChanged, areaSentence, buildAreas } from '../src/lib/deliveryAreas.ts';
import { applyOutcome, canApply, changeText, countCsvRows, fileProblem, previewSummary } from '../src/lib/bulkUpdate.ts';
import {
  newsletterProblems,
  newsletterToInput,
  sendPlanText,
  trackingProblems,
  trackingToSend,
  unknownPlaceholders,
  cartReminderProblem,
  dailyLimitProblem,
} from '../src/lib/marketing.ts';
import { exactReturnRefund } from '../src/lib/storeReturns.ts';
import type { Offer } from '../src/api/marketingTypes.ts';

// ---------- staff permissions ----------
test('a store manager with no list keeps everything, as before', () => {
  assert.equal(can('store_manager', 'store_bulk_manage'), true);
  assert.equal(can('store_manager', 'store_orders_manage', null), true);
});

test('a store manager with a list only gets what is ticked', () => {
  const caps = ['store_orders_manage'];
  assert.equal(can('store_manager', 'store_orders_manage', caps), true);
  assert.equal(can('store_manager', 'store_coupons_manage', caps), false);
  assert.equal(can('store_manager', 'store_marketing_manage', caps), false);
});

test('the list never narrows an admin or a super admin', () => {
  assert.equal(can('admin', 'store_coupons_manage', []), true);
  assert.equal(can('super_admin', 'store_marketing_manage', []), true);
});

test('the list never gives a role what its role lacks', () => {
  assert.equal(can('finance', 'store_bulk_manage', STORE_PERMISSION_CAPS), false);
  assert.equal(can('fsr', 'store_marketing_manage', STORE_PERMISSION_CAPS), false);
});

test('privacy requests follow the role, not the ticked boxes', () => {
  assert.equal(can('store_manager', 'store_privacy_manage', []), true);
});

test('all boxes ticked is sent as everything; some ticked is sent as a list', () => {
  assert.equal(storeCapsToSend(STORE_PERMISSION_CAPS), null);
  assert.deepEqual(storeCapsToSend(['store_orders_manage', 'store_bulk_manage']), ['store_orders_manage', 'store_bulk_manage']);
  assert.deepEqual(storeCapsToSend([]), []);
  assert.equal(permissionsSummary(null), 'Everything');
  assert.equal(permissionsSummary([]), 'Nothing');
  assert.equal(permissionsSummary(['store_bulk_manage']), 'Bulk price and stock');
});

test('the new menu entries follow their own permission', () => {
  const items = STORE_NAV.flatMap((g) => g.items);
  const by = (to: string) => items.find((i) => i.to === to)?.caps ?? [];
  assert.deepEqual(by('/store/offers'), ['store_coupons_manage']);
  assert.deepEqual(by('/store/bulk'), ['store_bulk_manage']);
  assert.deepEqual(by('/store/marketing'), ['store_marketing_manage']);
  const onlyOrders = ['store_orders_manage'];
  assert.equal(canAny('store_manager', by('/store/marketing'), onlyOrders), false);
  assert.equal(canAny('store_manager', by('/store/marketing'), ['store_marketing_manage']), true);
});

// ---------- offers ----------
const offer = (o: Partial<Offer> = {}): Offer => ({
  id: 'o1', name: 'Festival', type: 'percent', percent_off: 10, min_order_value_paise: 99900, applies_to: 'all',
  product_ids: [], active: true, members_only: false, combine_with_coupon: false, priority: 0, ...o,
});

test('a new offer starts switched off and does not combine with coupons', () => {
  assert.equal(EMPTY_OFFER.active, false);
  assert.equal(EMPTY_OFFER.combine_with_coupon, false);
});

test('offer form: asks for what each type needs', () => {
  assert.ok(offerProblems({ ...EMPTY_OFFER }).some((p) => /name/i.test(p)));
  const ok = { ...EMPTY_OFFER, name: 'Ten off' };
  assert.deepEqual(offerProblems(ok), []);
  assert.ok(offerProblems({ ...ok, percent_off: '150' }).length > 0);
  assert.ok(offerProblems({ ...ok, type: 'amount', amount_off: '' }).length > 0);
  assert.deepEqual(offerProblems({ ...ok, type: 'amount', amount_off: '50' }), []);
  assert.ok(offerProblems({ ...ok, type: 'buy_x_get_y', buy_qty: '0' }).length > 0);
  assert.ok(offerProblems({ ...ok, applies_to: 'product' }).length > 0);
  assert.ok(offerProblems({ ...ok, applies_to: 'category' }).length > 0);
  assert.ok(offerProblems({ ...ok, name: 'x'.repeat(61) }).length > 0);
  assert.ok(offerProblems({ ...ok, min_order_value: '1,25' }).length > 0);
  assert.ok(offerProblems({ ...ok, starts_at: '2026-12-30T10:00', ends_at: '2026-12-29T10:00' }).length > 0);
});

test('offer form sends rupees and only what the type uses', () => {
  const input = offerToInput({ ...EMPTY_OFFER, name: ' Ten off ', max_discount: '200', min_order_value: '999.50', amount_off: '5', buy_qty: '9' });
  assert.equal(input.name, 'Ten off');
  assert.equal(input.percent_off, 10);
  assert.equal(input.max_discount, 200);
  assert.equal(input.min_order_value, 999.5);
  assert.equal(input.amount_off, null);
  assert.equal(input.buy_qty, null);
  assert.deepEqual(input.product_ids, []);
  const bxgy = offerToInput({ ...EMPTY_OFFER, name: 'B2G1', type: 'buy_x_get_y', buy_qty: '2', get_qty: '1' });
  assert.equal(bxgy.percent_off, null);
  assert.equal(bxgy.buy_qty, 2);
  assert.equal(bxgy.get_qty, 1);
});

test('offer form round trips a saved offer', () => {
  const f = offerToForm(offer({ type: 'amount', amount_off_paise: 5000, min_order_value_paise: 99900 }));
  assert.equal(f.amount_off, '50');
  assert.equal(f.min_order_value, '999');
});

test('offer words and state', () => {
  assert.equal(offerReward(offer()), '10% off');
  assert.equal(offerReward(offer({ type: 'buy_x_get_y', buy_qty: 2, get_qty: 1 })), 'Buy 2, get 1 free');
  const now = new Date('2026-12-29T12:00:00Z');
  assert.equal(offerState(offer({ active: false }), now), 'off');
  assert.equal(offerState(offer({ starts_at: '2026-12-30T00:00:00Z' }), now), 'scheduled');
  assert.equal(offerState(offer({ ends_at: '2026-12-28T00:00:00Z' }), now), 'ended');
  assert.equal(offerState(offer(), now), 'live');
});

test('a return refund counts the offer as a discount', () => {
  const order = {
    subtotal_paise: 10000, shipping_fee_paise: 0, offer_discount_paise: 1000, coupon_discount_paise: 0,
    returns: [],
  };
  const r = exactReturnRefund({
    lines: [{ sku_id: 'a', unit_price_paise: 10000 } as never],
    selection: { a: 1 },
    includeShipping: false,
    order,
    refundableBalancePaise: 100000,
  });
  assert.equal(r?.goods_paise, 9000);
});

// ---------- delivery areas ----------
const row = (o = {}) => ({ name: 'Delhi NCR', prefixes: '110, 201', flat_fee: '40', free_threshold: '', transit: '2 days', ...o });

test('delivery areas: a good row becomes rupees for the server', () => {
  const r = buildAreas([row()]);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.areas[0], { name: 'Delhi NCR', pincode_prefixes: ['110', '201'], flat_fee: 40, free_shipping_threshold: null, transit: '2 days' });
});

test('delivery areas: says what is wrong in plain words', () => {
  assert.ok(buildAreas([row({ name: '' })]).problems.length > 0);
  assert.ok(buildAreas([row({ name: 'x'.repeat(41) })]).problems.length > 0);
  assert.ok(buildAreas([row({ prefixes: '' })]).problems.length > 0);
  assert.ok(buildAreas([row({ prefixes: '12a' })]).problems.length > 0);
  assert.ok(buildAreas([row({ prefixes: '1234567' })]).problems.length > 0);
  assert.ok(buildAreas([row({ flat_fee: '4,0' })]).problems.length > 0);
  assert.ok(buildAreas([row({ transit: 'y'.repeat(61) })]).problems.length > 0);
  assert.ok(buildAreas([row({ flat_fee: '100001' })]).problems.length > 0);
  assert.ok(buildAreas([row(), row({ prefixes: '300' })]).problems.some((p) => /same name/.test(p)));
  assert.ok(buildAreas([row(), row({ name: 'Other' })]).problems.some((p) => /already used/.test(p)));
});

test('delivery areas: a blank fee or amount means free or store-wide', () => {
  const r = buildAreas([row({ flat_fee: '', free_threshold: '500' })]);
  assert.equal(r.areas[0].flat_fee, 0);
  assert.equal(r.areas[0].free_shipping_threshold, 500);
});

test('delivery areas: change detection', () => {
  const saved = [{ name: 'Delhi NCR', pincode_prefixes: ['110', '201'], flat_fee_paise: 4000, free_shipping_threshold_paise: null, transit: '2 days' }];
  assert.equal(areasChanged(saved, [row()]), false);
  assert.equal(areasChanged(saved, [row({ flat_fee: '50' })]), true);
  assert.equal(areasChanged(undefined, []), false);
});

test('delivery areas: the sentence shoppers will see', () => {
  const a = buildAreas([row({ free_threshold: '500' })]).areas[0];
  assert.match(areaSentence(a, 99900), /free above/);
  assert.match(areaSentence(buildAreas([row()]).areas[0], 0), /always free/);
  assert.match(areaSentence(buildAreas([row({ free_threshold: '0' })]).areas[0], 99900), /always free/);
});

// ---------- bulk update ----------
test('bulk: counts rows and checks the file before preview', () => {
  const csv = 'sku_code,name,price,mrp,stock\nA1,Oil,100,120,5\nA2,Dal,50,,\n';
  assert.equal(countCsvRows(csv), 2);
  assert.equal(fileProblem({ name: 'p.csv', size: csv.length }, csv), null);
  assert.ok(fileProblem({ name: 'p.xlsx', size: 10 }));
  assert.ok(fileProblem({ name: 'p.csv', size: 0 }));
  assert.ok(fileProblem({ name: 'p.csv', size: 20 }, 'name,price\nOil,1'));
  assert.ok(fileProblem({ name: 'p.csv', size: 20 }, 'sku_code,price\n'));
  const big = 'sku_code,price\n' + Array.from({ length: 501 }, (_, i) => `S${i},1`).join('\n');
  assert.match(fileProblem({ name: 'p.csv', size: big.length }, big) ?? '', /at most 500/);
});

test('bulk: preview and result wording', () => {
  const p = { rows: [{ line: 2, sku_code: 'A1', changes: [{ field: 'price', from: 100, to: 110 }], error: null }, { line: 3, sku_code: 'A2', changes: [], error: 'Unknown SKU' }], changed: 1, errors: 1 };
  assert.equal(previewSummary(p), '2 rows read, 1 will change, 1 has a problem.');
  assert.equal(canApply(p), true);
  assert.equal(canApply({ ...p, changed: 0 }), false);
  assert.equal(canApply(null), false);
  assert.equal(changeText(p.rows[0].changes[0]), '₹100 to ₹110');
  assert.equal(changeText({ field: 'stock', from: 4, to: 9 }), '4 to 9');
  assert.equal(applyOutcome({ applied: 1, failed: [] }), '1 product updated.');
  assert.equal(applyOutcome({ applied: 3, failed: [{ line: 2, sku_code: 'A', error: 'x' }] }), '3 products updated. 1 could not be updated.');
});

// ---------- marketing ----------
test('newsletter: needs subject and message, and a button needs both parts', () => {
  const ok = { subject: 'Diwali', body: 'Hello', button_label: '', button_href: '' };
  assert.deepEqual(newsletterProblems(ok), []);
  assert.ok(newsletterProblems({ ...ok, subject: ' ' }).length > 0);
  assert.ok(newsletterProblems({ ...ok, body: '' }).length > 0);
  assert.ok(newsletterProblems({ ...ok, button_label: 'Shop' }).length > 0);
  assert.ok(newsletterProblems({ ...ok, button_label: 'Shop', button_href: 'http://x.com' }).length > 0);
  assert.ok(newsletterProblems({ ...ok, button_label: 'Shop', button_href: '//evil.com' }).length > 0);
  assert.deepEqual(newsletterProblems({ ...ok, button_label: 'Shop', button_href: '/store/' }), []);
  assert.deepEqual(newsletterProblems({ ...ok, button_label: 'Shop', button_href: 'https://organikaly.com/x' }), []);
  assert.ok(newsletterProblems({ ...ok, button_label: 'x'.repeat(31), button_href: '/a' }).length > 0);
  assert.ok(newsletterProblems({ ...ok, body: 'x'.repeat(5001) }).length > 0);
  assert.deepEqual(newsletterToInput(ok), { subject: 'Diwali', body: 'Hello', button_label: null, button_href: null });
});

test('newsletter: the send plan says who and how long', () => {
  assert.match(sendPlanText({ count: 0, daily_limit: 60, sent_today: 0 }), /nobody/);
  assert.match(sendPlanText({ count: 50, daily_limit: 60, sent_today: 0 }), /today/);
  assert.match(sendPlanText({ count: 130, daily_limit: 60, sent_today: 0 }), /3 days/);
});

test('tracking ids: checked and cleaned', () => {
  assert.deepEqual(trackingProblems({ ga: '', pixel: '' }), {});
  assert.deepEqual(trackingProblems({ ga: 'G-ABC123XYZ', pixel: '123456789012345' }), {});
  assert.ok(trackingProblems({ ga: 'UA-123', pixel: '' }).ga);
  assert.ok(trackingProblems({ ga: 'G-ABC', pixel: '' }).ga);
  assert.ok(trackingProblems({ ga: '', pixel: 'abc' }).pixel);
  assert.deepEqual(trackingToSend({ ga: ' g-abc123xyz ', pixel: '' }), { ga_measurement_id: 'G-ABC123XYZ', meta_pixel_id: null });
});

test('email wording: only {name} and {order} are filled in', () => {
  assert.deepEqual(unknownPlaceholders('Hi {name}, order {order}'), []);
  assert.deepEqual(unknownPlaceholders('Hi {first_name} {first_name}'), ['{first_name}']);
});

test('cart reminder wait is 1 to 72 whole hours', () => {
  assert.equal(cartReminderProblem('4'), null);
  assert.ok(cartReminderProblem('0'));
  assert.ok(cartReminderProblem('73'));
  assert.ok(cartReminderProblem('2.5'));
});

test('daily marketing limit allows 0 to pause and stops at 2000', () => {
  assert.equal(dailyLimitProblem('0'), null);
  assert.equal(dailyLimitProblem('60'), null);
  assert.ok(dailyLimitProblem('2001'));
  assert.ok(dailyLimitProblem('-1'));
});
