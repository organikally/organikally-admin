import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as audit from '../src/lib/audit.ts';

const { auditActionLabel, computeDiff, formatAuditValue, humanizeKey } = audit;

test('fields of outlets, items, routes, territories, visits and warehouses have plain names', () => {
  const names = {
    mrp: 'MRP', ptr: 'Price to retailer', ptd: 'Price to distributor', moq: 'Minimum order quantity', gst_rate: 'GST rate',
    hsn: 'HSN code', gstin: 'GSTIN', rep_id: 'Sales rep ID', assigned_rep_id: 'Sales rep ID', asm_id: 'Area manager ID',
    parent_id: 'Parent territory ID', assigned_user_ids: 'Staff IDs', outlet_ids: 'Outlet IDs, in visiting order',
    day_of_week: 'Visit day', geofence_radius_m: 'Check-in distance allowed (metres)', distance_m: 'Distance from the shop (metres)',
    duration_min: 'Time spent (minutes)', in_fence: 'At the shop', is_mock: 'Fake phone location',
  };
  for (const [key, name] of Object.entries(names)) assert.equal(humanizeKey(key), name);
  assert.equal(humanizeKey('credit_limit'), 'Credit Limit'); // anything else is still spelled out
});

test('values read as words, not as codes', () => {
  assert.equal(formatAuditValue('day_of_week', 0), 'Monday');
  assert.equal(formatAuditValue('day_of_week', 6), 'Sunday');
  assert.equal(formatAuditValue('status', 'pending_approval'), 'pending approval');
  assert.equal(formatAuditValue('reason_code', 'no_shelf_space'), 'no shelf space');
  assert.equal(formatAuditValue('image_url', 'https://x.in/a_b.jpg'), 'https://x.in/a_b.jpg');
  assert.equal(formatAuditValue('code', 'mustard_oil'), 'mustard_oil'); // a real code stays as it is
  assert.equal(formatAuditValue('rep_id', 'user_demo_1'), 'user_demo_1');
  assert.match(formatAuditValue('ptr', 120), /₹120/);
});

test('a nested record is spelled out instead of shown as raw data', () => {
  assert.equal(formatAuditValue('location', { type: 'Point', coordinates: [77.209, 28.6139] }), '28.6139, 77.209 (latitude, longitude)');
  assert.equal(
    formatAuditValue('profile', { shop_type: 'kirana', owner_name: 'Ravi', pan: null, custom: {}, competitor_brands: ['A', 'B'] }),
    'Shop Type: kirana, Owner Name: Ravi, Competitor Brands: A, B',
  );
  const visit = formatAuditValue('check_in', { timestamp: '2026-12-29T04:30:00Z', in_fence: false, location: { type: 'Point', coordinates: [77, 28] } });
  assert.match(visit, /29 Dec 2026/);
  assert.match(visit, /At the shop: No/);
  assert.doesNotMatch(visit, /[{}"]/);
});

test('an entry with before and after lists only what changed', () => {
  const { changed } = computeDiff({ name: 'North', day_of_week: 0 }, { name: 'North', day_of_week: 2 });
  assert.deepEqual(changed.map((c) => `${humanizeKey(c.key)}: ${formatAuditValue(c.key, c.before)} to ${formatAuditValue(c.key, c.after)}`), [
    'Visit day: Monday to Wednesday',
  ]);
});

test('a number keeps its unit when its field has a short name', () => {
  assert.equal(formatAuditValue('return_window_hours', 48), '48 hours');
  assert.equal(formatAuditValue('payment_ttl_min', 30), '30 minutes');
  assert.equal(formatAuditValue('weight_grams', 1200), '1,200 g');
  assert.equal(formatAuditValue('gst_rate', 5), '5%');
  assert.equal(formatAuditValue('gst_rate_percent', 0), '0%');
});

test('the same moment written with and without a zone is not a change', () => {
  // A saved record is read back without a zone; the edit that arrives has one.
  const { changed } = computeDiff(
    { starts_at: '2026-12-29T18:30:00', check_in: { timestamp: '2026-12-29T04:30:00' }, ends_at: '2026-12-31T18:29:00' },
    { starts_at: '2026-12-29T18:30:00Z', check_in: { timestamp: '2026-12-29T04:30:00Z' }, ends_at: '2026-12-31T19:29:00Z' },
  );
  assert.deepEqual(changed.map((c) => c.key), ['ends_at']);
});

test('records, actions and roles are named in words', () => {
  const { auditEntityLabel, auditEventLabel, auditRoleLabel } = audit;
  assert.equal(auditEntityLabel('sku'), 'Catalog item');
  assert.equal(auditEntityLabel('warehouse'), 'Warehouse');
  assert.equal(auditEntityLabel('store_order'), 'Store order');
  assert.equal(auditEntityLabel(null), 'Request');
  assert.equal(auditEventLabel('sku.update'), 'Catalog item: update');
  assert.equal(auditEventLabel('visit.check_out'), 'Visit: check out');
  assert.equal(auditEventLabel('auth.login'), 'Login');
  assert.equal(auditActionLabel('outlet.dedupe_merge'), 'matched to one already saved');
  assert.equal(auditRoleLabel('fsr'), 'Field Sales Rep');
  assert.equal(auditRoleLabel('customer'), 'Customer');
});
