// The needs-attention queue (COMMERCE_API 2.4): what each kind is called, and
// which screen opens it.
import type { AttentionItem } from '@/api/types';

export const ATTENTION_KIND_LABEL: Record<string, string> = {
  refund_failed: 'Refund failed',
  order_flagged: 'Order needs review',
  invoice_blocked: 'Invoice blocked',
  refund_stuck: 'Refund stuck',
  dispute: 'Payment dispute',
  message_failed: 'Message failed',
  message_stuck: 'Message stuck',
  webhook_stuck: 'Payment event stuck',
  return_waiting: 'Return waiting',
  return_open_long: 'Return open long',
  replacement_stuck: 'Replacement stuck',
  ticket_waiting: 'Customer waiting',
  low_feedback: 'Low rating',
  shipment_delayed: 'Shipment delayed',
  membership_flagged: 'Membership payment',
  booking_incomplete: 'Courier booking not finished',
  courier_unmatched: 'Unknown courier scan',
};

export function kindLabel(kind: string): string {
  return ATTENTION_KIND_LABEL[kind] ?? kind.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function seg(id: string): string {
  return encodeURIComponent(id);
}

export interface AttentionTarget {
  to: string;
  label: string;
}

/** The screen that handles this item, or null when the item is fixed in place (or nowhere). */
export function attentionTarget(item: Pick<AttentionItem, 'entity_type' | 'entity_id' | 'store_order_id'>): AttentionTarget | null {
  const id = item.entity_id;
  if (!id) return null;
  switch (item.entity_type) {
    case 'store_order':
      return { to: `/store/orders/${seg(id)}`, label: 'Open order' };
    case 'store_return':
      return { to: `/store/returns/${seg(id)}`, label: 'Open return' };
    case 'support_ticket':
      return { to: `/store/support/${seg(id)}`, label: 'Open ticket' };
    case 'store_dispute':
      return item.store_order_id
        ? { to: `/store/orders/${seg(item.store_order_id)}`, label: 'Open order' }
        : { to: '/store/disputes', label: 'Open disputes' };
    case 'store_message':
      return { to: `/store/messages?message=${seg(id)}`, label: 'Open message' };
    case 'order_feedback':
      return { to: '/store/feedback', label: 'Open feedback' };
    case 'customer_membership':
      return { to: `/store/members/${seg(id)}`, label: 'Open member' };
    default:
      return null;
  }
}

/** Orders by how soon a person must act: high first, then oldest first. */
export function sortAttention(items: AttentionItem[]): AttentionItem[] {
  const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };
  return [...items].sort((a, b) => {
    const r = (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3);
    if (r !== 0) return r;
    return (a.since ?? '').localeCompare(b.since ?? '');
  });
}

/** The server lists at most this many items of one kind (10 for unknown courier scans). */
export const ATTENTION_PER_KIND_CAP = 25;
/** `counts` and `total` are the real backlog, exact up to this many per kind. */
export const ATTENTION_COUNT_LIMIT = 1000;

/** A backlog figure as a person reads it: "140", or "1000+" once the server stops counting. */
export function backlogText(n: number): string {
  return n >= ATTENTION_COUNT_LIMIT ? `${ATTENTION_COUNT_LIMIT}+` : String(n);
}

export interface CutKind {
  kind: string;
  /** Items of this kind in the list. */
  shown: number;
  /** The real backlog of this kind. */
  total: number;
}

/**
 * Kinds whose backlog is bigger than the list the server sent ("25 of 140"). The counts are the real
 * backlog; the items are cut per kind.
 */
export function cutKinds(counts: Record<string, number>, items: Pick<AttentionItem, 'kind'>[]): CutKind[] {
  const shown: Record<string, number> = {};
  for (const i of items) shown[i.kind] = (shown[i.kind] ?? 0) + 1;
  return Object.entries(counts)
    .filter(([k, n]) => n > (shown[k] ?? 0))
    .map(([kind, total]) => ({ kind, shown: shown[kind] ?? 0, total }))
    .sort((a, b) => b.total - a.total);
}

/** "25 of 140" for a cut kind, plain "3" otherwise. */
export function kindCountText(kind: string, total: number, items: Pick<AttentionItem, 'kind'>[]): string {
  const shown = items.filter((i) => i.kind === kind).length;
  return total > shown ? `${shown} of ${backlogText(total)}` : backlogText(total);
}
