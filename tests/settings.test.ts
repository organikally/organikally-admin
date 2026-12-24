import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffForm, isDirty, missingFields, toForm } from '../src/lib/businessSettings.ts';
import { buildSettingsPatch, riskyChanges, splitList, toSettingsForm } from '../src/lib/storeSettings.ts';
import type { BusinessSettings, StoreConfig } from '../src/api/types.ts';

const business = {
  legal_name: 'Acme Foods Pvt Ltd',
  trade_name: null,
  address_line1: '12 Lotus Road',
  address_line2: null,
  city: 'Delhi',
  pincode: '110001',
  state_code: '07',
  gstin: '07AAAAA0000A1Z5',
  fssai: null,
  grievance_name: null,
  grievance_designation: null,
  grievance_email: null,
  grievance_phone: null,
  invoice_prefix: 'ORG',
  support_phone: '+919990001111',
  support_email: 'help@example.com',
} as unknown as BusinessSettings;

test('the form starts from the saved values, with empty text for blanks', () => {
  const f = toForm(business);
  assert.equal(f.legal_name, 'Acme Foods Pvt Ltd');
  assert.equal(f.trade_name, '');
  assert.equal(f.fssai, '');
});

test('only changed boxes are sent, and an emptied box is sent as null to clear it', () => {
  const base = toForm(business);
  const now = { ...base, city: 'Gurugram', support_email: '', fssai: '12345678901234' };
  assert.deepEqual(diffForm(base, now), { city: 'Gurugram', support_email: null, fssai: '12345678901234' });
});

test('a stray space is not a change', () => {
  const base = toForm(business);
  assert.deepEqual(diffForm(base, { ...base, city: ' Delhi ' }), {});
  assert.equal(isDirty(base, { ...base, city: 'Delhi  ' }), false);
  assert.equal(isDirty(base, { ...base, city: 'Pune' }), true);
});

test('missing fields from both lists are merged without repeats', () => {
  const m = missingFields({
    invoice_missing: [{ kind: 'settings', field: 'gstin', label: 'GSTIN' }, { kind: 'settings', field: 'fssai', label: 'FSSAI' }],
    website_missing: [{ kind: 'settings', field: 'gstin', label: 'GSTIN' }, { kind: 'settings', field: 'grievance_name', label: 'Officer' }],
  });
  assert.deepEqual(m.sort(), ['fssai', 'grievance_name', 'gstin']);
});

const cfg = {
  id: 'c1',
  store_enabled: true,
  fulfillment_warehouse_id: 'w1',
  currency: 'INR',
  flat_fee_paise: 4900,
  free_shipping_threshold_paise: 49900,
  serviceability_mode: 'all',
  serviceable_pincodes: [],
  serviceable_pincode_prefixes: [],
  low_stock_threshold: 10,
  razorpay_key_id: 'rzp_live_abcdef123456',
  support_email: 'a@b.co',
  support_phone: null,
  order_prefix: 'STORE',
  payment_ttl_min: 30,
  return_window_hours: 48,
} as StoreConfig;

test('an untouched settings form sends nothing', () => {
  const { patch, errors } = buildSettingsPatch(cfg, toSettingsForm(cfg));
  assert.deepEqual(patch, {});
  assert.deepEqual(errors, {});
});

test('only the changed settings are sent, money as integer paise', () => {
  const form = { ...toSettingsForm(cfg), flat_fee: '59.50', low_stock_threshold: '5' };
  const { patch } = buildSettingsPatch(cfg, form);
  assert.deepEqual(patch, { flat_fee_paise: 5950, low_stock_threshold: 5 });
});

test('clearing a number box is an error, never a silent 0', () => {
  const { patch, errors } = buildSettingsPatch(cfg, { ...toSettingsForm(cfg), payment_ttl_min: '' });
  assert.equal('payment_ttl_min' in patch, false);
  assert.match(errors.payment_ttl_min ?? '', /cannot be empty/);
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), payment_ttl_min: '0' }).errors.payment_ttl_min ?? '', /between 1/);
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), payment_ttl_min: '3.5' }).errors.payment_ttl_min ?? '', /whole number/);
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), return_window_hours: '721' }).errors.return_window_hours ?? '', /between 1 and 720/);
});

test('a free threshold of zero is allowed and a bad one is refused', () => {
  assert.deepEqual(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), free_threshold: '0' }).patch, { free_shipping_threshold_paise: 0 });
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), flat_fee: '12.345' }).errors.flat_fee ?? '', /two decimal/);
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), flat_fee: '-5' }).errors.flat_fee ?? '', /negative/);
});

test('a fee or threshold over the server\'s limit is refused before sending', () => {
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), flat_fee: '100000.01' }).errors.flat_fee ?? '', /cannot be more than ₹1,00,000\.00/);
  assert.deepEqual(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), flat_fee: '100000' }).patch, { flat_fee_paise: 10_000_000 });
  assert.deepEqual(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), free_threshold: '10000000' }).patch, { free_shipping_threshold_paise: 1_000_000_000 });
});

test('the Razorpay key must look like a key; blank clears it', () => {
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), razorpay_key_id: 'live_key' }).errors.razorpay_key_id ?? '', /looks like rzp_live/);
  assert.deepEqual(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), razorpay_key_id: '' }).patch, { razorpay_key_id: null });
  assert.deepEqual(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), razorpay_key_id: ' rzp_live_zzzzzz999999 ' }).patch, { razorpay_key_id: 'rzp_live_zzzzzz999999' });
});

test('pincodes and prefixes are checked before sending', () => {
  const f = { ...toSettingsForm(cfg), serviceability_mode: 'list' as const, pincodes: '110001, 12345\n560001' };
  assert.match(buildSettingsPatch(cfg, f).errors.pincodes ?? '', /"12345" is not a 6-digit/);
  const ok = buildSettingsPatch(cfg, { ...f, pincodes: '110001\n560001' });
  assert.deepEqual(ok.patch.serviceable_pincodes, ['110001', '560001']);
  assert.match(buildSettingsPatch(cfg, { ...toSettingsForm(cfg), prefixes: '110, 2o1' }).errors.prefixes ?? '', /not a pincode prefix/);
  assert.deepEqual(splitList('a, b\nc  d'), ['a', 'b', 'c', 'd']);
});

test('changes that can stop customers ordering or paying need a confirmation', () => {
  const off = { ...toSettingsForm(cfg), store_enabled: false };
  assert.equal(riskyChanges(cfg, buildSettingsPatch(cfg, off).patch, off).length, 1);

  const key = { ...toSettingsForm(cfg), razorpay_key_id: 'rzp_test_abcdef123456' };
  const r = riskyChanges(cfg, buildSettingsPatch(cfg, key).patch, key);
  assert.equal(r.length, 1);
  assert.match(r[0].text, /TEST key/);

  const emptyList = { ...toSettingsForm(cfg), serviceability_mode: 'list' as const };
  assert.match(riskyChanges(cfg, buildSettingsPatch(cfg, emptyList).patch, emptyList)[0].title, /No serviceable pincodes/);

  const calm = { ...toSettingsForm(cfg), flat_fee: '60' };
  assert.equal(riskyChanges(cfg, buildSettingsPatch(cfg, calm).patch, calm).length, 0);
});

test('the packaging allowance is a whole number of grams from 0 to 5,000 and only sent when changed', () => {
  const withAllowance = { ...cfg, packaging_allowance_grams: 100 };
  assert.deepEqual(buildSettingsPatch(withAllowance, toSettingsForm(withAllowance)).patch, {});
  assert.deepEqual(
    buildSettingsPatch(withAllowance, { ...toSettingsForm(withAllowance), packaging_allowance_grams: '150' }).patch,
    { packaging_allowance_grams: 150 },
  );
  assert.deepEqual(
    buildSettingsPatch(withAllowance, { ...toSettingsForm(withAllowance), packaging_allowance_grams: '0' }).patch,
    { packaging_allowance_grams: 0 },
  );
  assert.match(
    buildSettingsPatch(withAllowance, { ...toSettingsForm(withAllowance), packaging_allowance_grams: '5001' }).errors.packaging_allowance_grams ?? '',
    /between 0 and 5,?000/,
  );
  assert.match(
    buildSettingsPatch(withAllowance, { ...toSettingsForm(withAllowance), packaging_allowance_grams: '' }).errors.packaging_allowance_grams ?? '',
    /cannot be empty/,
  );
  // An older server that does not send it: nothing is invented and nothing is sent.
  assert.deepEqual(buildSettingsPatch(cfg, toSettingsForm(cfg)).patch, {});
});
