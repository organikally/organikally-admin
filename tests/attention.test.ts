import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attentionTarget, backlogText, cutKinds, kindCountText, kindLabel, sortAttention } from '../src/lib/attention.ts';
import type { AttentionItem } from '../src/api/types.ts';

const item = (over: Partial<AttentionItem>): AttentionItem => ({
  kind: 'refund_failed',
  severity: 'high',
  title: 't',
  entity_type: 'store_order',
  entity_id: 'abc',
  ...over,
});

test('each kind of item opens the screen that handles it', () => {
  assert.equal(attentionTarget(item({ entity_type: 'store_order', entity_id: 'o1' }))?.to, '/store/orders/o1');
  assert.equal(attentionTarget(item({ entity_type: 'store_return', entity_id: 'r1' }))?.to, '/store/returns/r1');
  assert.equal(attentionTarget(item({ entity_type: 'support_ticket', entity_id: 't1' }))?.to, '/store/support/t1');
  assert.equal(attentionTarget(item({ entity_type: 'store_message', entity_id: 'm1' }))?.to, '/store/messages?message=m1');
  assert.equal(attentionTarget(item({ entity_type: 'order_feedback', entity_id: 'f1' }))?.to, '/store/feedback');
  assert.equal(attentionTarget(item({ entity_type: 'customer_membership', entity_id: 'mm1' }))?.to, '/store/members/mm1');
});

test('a dispute opens its order when it has one', () => {
  assert.equal(attentionTarget(item({ entity_type: 'store_dispute', entity_id: 'd1', store_order_id: 'o9' }))?.to, '/store/orders/o9');
  assert.equal(attentionTarget(item({ entity_type: 'store_dispute', entity_id: 'd1', store_order_id: null }))?.to, '/store/disputes');
});

test('items fixed in place, or unknown, have no link', () => {
  assert.equal(attentionTarget(item({ entity_type: 'payment_event' })), null);
  assert.equal(attentionTarget(item({ entity_type: 'courier_event' })), null);
  assert.equal(attentionTarget(item({ entity_type: 'something_new' })), null);
  assert.equal(attentionTarget(item({ entity_id: '' })), null);
});

test('ids with odd characters cannot break out of the path', () => {
  assert.equal(attentionTarget(item({ entity_id: 'a/b?c' }))?.to, '/store/orders/a%2Fb%3Fc');
});

test('high severity comes first, then the oldest', () => {
  const sorted = sortAttention([
    item({ severity: 'low', since: '2026-01-01T00:00:00Z', entity_id: 'a' }),
    item({ severity: 'high', since: '2026-03-01T00:00:00Z', entity_id: 'b' }),
    item({ severity: 'high', since: '2026-02-01T00:00:00Z', entity_id: 'c' }),
    item({ severity: 'medium', since: '2026-01-15T00:00:00Z', entity_id: 'd' }),
  ]);
  assert.deepEqual(sorted.map((i) => i.entity_id), ['c', 'b', 'd', 'a']);
});

test('a kind with more waiting than listed reads "25 of 140"', () => {
  const listed = [
    ...Array.from({ length: 25 }, (_, n) => item({ kind: 'refund_failed', entity_id: `r${n}` })),
    item({ kind: 'dispute', entity_id: 'd1' }),
  ];
  const cut = cutKinds({ refund_failed: 140, dispute: 1 }, listed);
  assert.deepEqual(cut, [{ kind: 'refund_failed', shown: 25, total: 140 }]);
  assert.equal(kindCountText('refund_failed', 140, listed), '25 of 140');
  assert.equal(kindCountText('dispute', 1, listed), '1');
  assert.deepEqual(cutKinds({}, []), []);
});

test('the backlog stops being exact at 1000', () => {
  assert.equal(backlogText(999), '999');
  assert.equal(backlogText(1000), '1000+');
});

test('kind names are readable, including ones added later', () => {
  assert.equal(kindLabel('webhook_stuck'), 'Payment event stuck');
  assert.equal(kindLabel('brand_new_kind'), 'Brand new kind');
});
