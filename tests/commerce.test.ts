import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAdjust,
  checkReceive,
  checkStockItem,
  checkWarehouse,
} from '../src/lib/stockForms.ts';
import {
  canApplyRecount,
  canEraseCustomer,
  checklistCounts,
  dailyRangeError,
  fileProblem,
  monthChoices,
  recountPlan,
  weightProblem,
  settlementTone,
  movementLabel,
  isMonth,
} from '../src/lib/commerce.ts';
import type { RecountReport, HealthItem, PrivacyRequestDetail } from '../src/api/commerceTypes.ts';

const item = (o: Partial<HealthItem>): HealthItem => ({ key: 'k', label: 'L', ok: true, status: 'green', critical: true, detail: '', ...o });

test('the checklist counts red rows that block selling apart from the ones that only warn', () => {
  const c = checklistCounts([
    item({}),
    item({ ok: false, status: 'red', critical: true }),
    item({ ok: false, status: 'red', critical: false }),
    item({ ok: false, status: 'red', critical: false }),
  ]);
  assert.deepEqual(c, { green: 1, redCritical: 1, redWarning: 2, total: 4 });
});

const stockRow = (o: Record<string, unknown>) => ({
  inventory_id: 'i1', warehouse_id: 'w', sku_id: 's', sku_name: 'Oil', qty_available: 10, qty_reserved: 5,
  expected_store: 1, expected_field_sales: 1, expected_reserved: 2, drift: 3, release_failures: 0,
  from_ended_orders: 0, recent: false, fixable: true, ...o,
});
const report = (o: Partial<RecountReport>): RecountReport => ({
  dry_run: true, warehouse_id: 'w', ended_orders_still_holding: [], stock: [], stock_fixable: 0, coupons: [],
  wallet_debits_without_order: [], digest: 'abc', note: '', ...o,
} as RecountReport);

test('a recount can be applied only when the preview shows something to fix', () => {
  assert.equal(canApplyRecount(report({})), false);
  assert.equal(canApplyRecount(report({ stock: [stockRow({ fixable: false, recent: true })] as never })), false);
  assert.equal(canApplyRecount(report({ stock: [stockRow({})] as never, stock_fixable: 1 })), true);
  assert.equal(
    canApplyRecount(report({ coupons: [{ coupon_code: 'A', used_count: 3, real_redemptions: 1, drift: 2 }] })),
    true,
  );
  // Coin debits are listed only, never fixed, so they alone never enable the button.
  assert.equal(
    canApplyRecount(report({ wallet_debits_without_order: [{ ledger_id: 'l', customer_id: 'c', coins: 5, store_order_id: null, problem: 'x', at: 'now' }] })),
    false,
  );
});

test('the recount plan names rows left alone and splits store holds from field-sales holds', () => {
  const p = recountPlan(report({
    stock: [stockRow({}), stockRow({ sku_id: 's2', recent: true, fixable: false }), stockRow({ sku_id: 's3', drift: -2, expected_reserved: 7, qty_reserved: 5 })] as never,
    stock_fixable: 2,
  }));
  assert.equal(p.fixable.length, 2);
  assert.equal(p.leftAlone.length, 1);
  assert.equal(p.held, 3); // 3 held for nobody on s, 0 on s3 (negative drift is under-held)
  assert.equal(p.underHeld, 2);
});

const req = (o: Partial<PrivacyRequestDetail>): PrivacyRequestDetail => ({
  id: 'r', kind: 'delete', status: 'pending', source: 'account', email: 'a@b.c', customer_id: 'c', customer_status: 'deletion_requested',
  identity_verified: true, created_at: '', due_at: '', overdue: false, handled_by: null, handled_at: null, note: null, result: null,
  erasure_preview: { already_erased: false, blockers: [], kept_for_tax: { orders: 2, invoices_and_credit_notes: 2, note: '' },
    will_be_removed: { saved_addresses: 1, profile_name_email_phone: true, reviews_made_anonymous: 0, support_tickets_made_anonymous: 0, phone_app_devices: 0 },
    coins_that_will_be_lost: 0, active_membership: false },
  ...o,
});

test('erasing needs a pending deletion, no open orders, and for a public-form request a ticked identity check', () => {
  assert.deepEqual(canEraseCustomer(req({}), false), { ok: true });
  assert.equal(canEraseCustomer(req({ status: 'done' }), true).ok, false);
  assert.equal(canEraseCustomer(req({ kind: 'export' }), true).ok, false);
  assert.equal(canEraseCustomer(req({ customer_id: null }), true).ok, false);
  const blocked = req({});
  blocked.erasure_preview!.blockers = ['1 paid order is still being prepared'];
  const r = canEraseCustomer(blocked, true);
  assert.equal(r.ok, false);
  assert.match(String(r.why), /still being prepared/);
  const pub = req({ source: 'public_form', identity_verified: false });
  assert.equal(canEraseCustomer(pub, false).ok, false);
  assert.match(String(canEraseCustomer(pub, false).why), /who is asking/i);
  assert.equal(canEraseCustomer(pub, true).ok, true);
  assert.equal(canEraseCustomer(req({ erasure_preview: { ...req({}).erasure_preview!, already_erased: true } }), true).ok, false);
});

test('a stock item needs a name and a price, and never gets a made-up HSN or GST rate', () => {
  const base = { name: '', pack_size: '', category: '', unit: '', mrp: '', hsn: '', gst_rate: '', code: '', warehouse_id: '', qty: '', reorder_level: '', bin_note: '' };
  const bad = checkStockItem(base);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.name && bad.errors.mrp);
  const ok = checkStockItem({ ...base, name: 'Mustard Oil', mrp: '199.50' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.body, { name: 'Mustard Oil', mrp: 199.5 });
  assert.equal('hsn' in ok.body!, false);
  assert.equal('gst_rate_percent' in ok.body!, false);
  assert.equal('qty' in ok.body!, false);
  const full = checkStockItem({ ...base, name: 'Oil', mrp: '10', hsn: '1514', gst_rate: '5', qty: '12', code: 'oil-1', warehouse_id: 'w1', reorder_level: '3', bin_note: 'A2' });
  assert.deepEqual(full.body, { name: 'Oil', mrp: 10, hsn: '1514', gst_rate_percent: 5, qty: 12, code: 'OIL-1', warehouse_id: 'w1', reorder_level: 3, bin_note: 'A2' });
  assert.equal(checkStockItem({ ...base, name: 'Oil', mrp: '10', hsn: '12' }).ok, false);
  assert.equal(checkStockItem({ ...base, name: 'Oil', mrp: '10', gst_rate: '55' }).ok, false);
  assert.equal(checkStockItem({ ...base, name: 'Oil', mrp: '10', qty: '1.5' }).ok, false);
  assert.equal(checkStockItem({ ...base, name: 'Oil', mrp: '10', qty: '2000000' }).ok, false);
  assert.equal(checkStockItem({ ...base, name: 'Oil', mrp: '-1' }).ok, false);
  assert.equal(checkStockItem({ ...base, name: 'Oil', mrp: '10', code: 'bad code!' }).ok, false);
});

test('a receipt needs an item and a whole quantity of at least 1, and a real expiry date', () => {
  const base = { sku_id: 's', warehouse_id: '', qty: '10', supplier: '', batch: '', expiry: '', note: '' };
  assert.deepEqual(checkReceive(base).body, { sku_id: 's', qty: 10 });
  assert.equal(checkReceive({ ...base, sku_id: '' }).ok, false);
  assert.equal(checkReceive({ ...base, qty: '0' }).ok, false);
  assert.equal(checkReceive({ ...base, qty: '-3' }).ok, false);
  assert.equal(checkReceive({ ...base, qty: '2.5' }).ok, false);
  assert.equal(checkReceive({ ...base, expiry: '2026-02-30' }).ok, false);
  assert.deepEqual(
    checkReceive({ ...base, supplier: ' Acme ', batch: 'B1', expiry: '2027-01-31', warehouse_id: 'w', note: 'ok' }).body,
    { sku_id: 's', qty: 10, supplier: 'Acme', batch: 'B1', expiry: '2027-01-31', warehouse_id: 'w', note: 'ok' },
  );
});

test('an adjustment always needs a reason and may not push stock below what orders hold', () => {
  const row = { qty_available: 10, qty_reserved: 4 };
  const base = { type: 'delta' as const, delta: '-3', counted: '', reason: 'broken jars', note: '' };
  assert.deepEqual(checkAdjust(base, row).body, { type: 'delta', delta: -3, reason: 'broken jars' });
  assert.equal(checkAdjust({ ...base, reason: 'ab' }, row).ok, false);
  assert.equal(checkAdjust({ ...base, delta: '0' }, row).ok, false);
  assert.equal(checkAdjust({ ...base, delta: '' }, row).ok, false);
  const low = checkAdjust({ ...base, delta: '-7' }, row);
  assert.equal(low.ok, false);
  assert.match(String(low.errors.delta), /4 .*reserved/i);
  assert.deepEqual(checkAdjust({ ...base, type: 'recount', counted: '8' }, row).body, { type: 'recount', counted_qty: 8, reason: 'broken jars' });
  assert.equal(checkAdjust({ ...base, type: 'recount', counted: '3' }, row).ok, false);
  assert.equal(checkAdjust({ ...base, type: 'recount', counted: '' }, row).ok, false);
});

test('a warehouse needs a name and a six-digit pincode when one is given', () => {
  assert.equal(checkWarehouse({ name: '', address: '', pincode: '', make_default: false }).ok, false);
  assert.equal(checkWarehouse({ name: 'Main', address: '', pincode: '1234', make_default: false }).ok, false);
  assert.deepEqual(checkWarehouse({ name: ' Main ', address: '', pincode: '110001', make_default: true }).body, { name: 'Main', pincode: '110001', make_default: true });
});

test('product and courier weights are whole grams inside the range the server accepts', () => {
  assert.equal(weightProblem('', 1, 50000, { allowBlank: true }), null);
  assert.match(String(weightProblem('', 1, 50000)), /enter/i);
  assert.equal(weightProblem('500', 1, 50000), null);
  assert.match(String(weightProblem('0', 1, 50000)), /1 and 50,000/);
  assert.match(String(weightProblem('50001', 1, 50000)), /50,000/);
  assert.match(String(weightProblem('12.5', 50, 30000)), /whole/i);
});

test('the daily numbers range is in order and at most 366 days', () => {
  assert.equal(dailyRangeError('2026-12-01', '2026-12-24'), null);
  assert.match(String(dailyRangeError('2026-12-24', '2026-12-01')), /after/i);
  assert.match(String(dailyRangeError('2025-01-01', '2026-12-31')), /366/);
  assert.equal(dailyRangeError('2024-01-01', '2024-12-31'), null); // a leap year is exactly 366 days
  assert.match(String(dailyRangeError('', '2026-12-01')), /both/i);
});

test('month choices count back from this month in India time and validate the format', () => {
  const m = monthChoices(new Date('2026-12-24T10:00:00Z'), 3);
  assert.deepEqual(m, ['2026-12', '2026-11', '2026-10']);
  // 31 Dec 20:00 UTC is already 1 Jan in India
  assert.deepEqual(monthChoices(new Date('2026-12-31T20:00:00Z'), 2), ['2027-01', '2026-12']);
  assert.equal(isMonth('2026-04'), true);
  assert.equal(isMonth('2026-13'), false);
  assert.equal(isMonth('2026-4'), false);
});

test('a settlement upload must be a small CSV file', () => {
  assert.equal(fileProblem({ name: 'settlement.csv', size: 1000 }), null);
  assert.match(String(fileProblem({ name: 'settlement.xlsx', size: 1000 })), /CSV/);
  assert.match(String(fileProblem({ name: 'x.csv', size: 6 * 1024 * 1024 })), /5 MB/);
  assert.match(String(fileProblem({ name: 'x.csv', size: 0 })), /empty/i);
});

test('settlement states and stock movement types have plain labels', () => {
  assert.equal(settlementTone('matched'), 'success');
  assert.equal(settlementTone('amount_mismatch'), 'danger');
  assert.equal(settlementTone('unmatched'), 'warning');
  assert.equal(movementLabel('receive'), 'Goods received');
  assert.equal(movementLabel('recount'), 'Counted');
  assert.equal(movementLabel('weird_new'), 'Weird new');
});
