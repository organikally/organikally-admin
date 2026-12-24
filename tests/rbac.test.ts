import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, canAny } from '../src/auth/rbac.ts';
import { NAV, STORE_NAV } from '../src/components/layout/nav.ts';
import type { Role } from '../src/api/types.ts';

const ROLES: Role[] = ['fsr', 'asm', 'regional_head', 'warehouse_manager', 'finance', 'store_manager', 'admin', 'super_admin'];

test('only a store manager and a super admin can handle privacy requests', () => {
  const allowed = ROLES.filter((r) => can(r, 'store_privacy_manage'));
  assert.deepEqual(allowed.sort(), ['store_manager', 'super_admin']);
});

test('a plain admin is refused the privacy screen even though it has every other store capability', () => {
  assert.equal(can('admin', 'store_orders_manage'), true);
  assert.equal(can('admin', 'store_privacy_manage'), false);
});

test('every new store menu entry is hidden from field-sales roles and finance', () => {
  const wanted = ['/store/stock', '/store/setup', '/store/settlements', '/store/privacy-requests'];
  const items = STORE_NAV.flatMap((g) => g.items);
  for (const to of wanted) {
    const item = items.find((i) => i.to === to);
    assert.ok(item, `${to} is in the store menu`);
    assert.ok(item.caps && item.caps.length > 0, `${to} is gated`);
    for (const role of ['fsr', 'asm', 'regional_head', 'warehouse_manager', 'finance'] as Role[]) {
      assert.equal(canAny(role, item.caps), false, `${role} must not see ${to}`);
    }
    assert.equal(canAny('store_manager', item.caps), true, `store manager sees ${to}`);
  }
});

test('the privacy menu entry follows the privacy capability, not the general store ones', () => {
  const item = STORE_NAV.flatMap((g) => g.items).find((i) => i.to === '/store/privacy-requests');
  assert.deepEqual(item?.caps, ['store_privacy_manage']);
  assert.equal(canAny('admin', item!.caps!), false);
});

test('the field workspace menu did not gain store entries', () => {
  assert.equal(NAV.flatMap((g) => g.items).some((i) => i.to.startsWith('/store')), false);
});
