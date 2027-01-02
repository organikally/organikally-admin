// Notification presentation + deep-link resolution.
//
// WHY THIS FILE EXISTS
// --------------------
// The backend writes every notification with a `data.route` — but that route is
// authored for the FIELD app's route table (`/today`, `/outlets/<id>`, …), not
// this portal's. Two of the routes are outright wrong here:
//
//   inventory.low_stock -> data.route = "/today"          (no such admin route)
//   receivable.overdue  -> data.route = "/outlets/<id>"   (finance wants /receivables)
//
// So we NEVER navigate on `data.route`. We map by notification `type` to a route
// that actually exists in src/App.tsx, deriving the id from `data`, and we gate
// each destination on the SAME capabilities its <RequireCap> guard demands, so a
// user is never shown a link they would immediately bounce off.
//
// A type with no sensible admin destination resolves to `null` and renders as a
// plain, non-clickable row rather than dumping the user somewhere wrong.
import { Bell, Boxes, ClipboardList, IndianRupee, ShieldAlert, ShoppingBag, Store } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Notification, Role } from '@/api/types';
import { canAny, FIELD_SALES_CAPS } from '@/auth/rbac';
import type { Capability } from '@/auth/rbac';

// Mirrors the <Pill> tone union in @/components/ui/StatusPill.
type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand';

export type NotificationGroup =
  | 'inventory'
  | 'receivables'
  | 'orders'
  | 'outlets'
  | 'store'
  | 'other';

export interface GroupMeta {
  key: NotificationGroup;
  label: string;
  icon: LucideIcon;
  tone: Tone;
}

export const NOTIFICATION_GROUPS: GroupMeta[] = [
  { key: 'inventory', label: 'Inventory', icon: Boxes, tone: 'warning' },
  { key: 'receivables', label: 'Receivables', icon: IndianRupee, tone: 'danger' },
  { key: 'orders', label: 'Orders', icon: ClipboardList, tone: 'info' },
  { key: 'outlets', label: 'Outlets & Visits', icon: Store, tone: 'brand' },
  { key: 'store', label: 'Online store', icon: ShoppingBag, tone: 'warning' },
  { key: 'other', label: 'Other', icon: Bell, tone: 'neutral' },
];

const GROUP_BY_KEY: Record<NotificationGroup, GroupMeta> = NOTIFICATION_GROUPS.reduce(
  (acc, g) => {
    acc[g.key] = g;
    return acc;
  },
  {} as Record<NotificationGroup, GroupMeta>,
);

/** Bucket a notification by its dotted type prefix (see app/services/notify.py). */
export function notificationGroup(type: string): NotificationGroup {
  if (type.startsWith('inventory.')) return 'inventory';
  if (type.startsWith('receivable.')) return 'receivables';
  if (type.startsWith('order.')) return 'orders';
  if (type.startsWith('outlet.') || type.startsWith('visit.')) return 'outlets';
  if (type.startsWith('store.')) return 'store';
  return 'other';
}

export function groupMeta(group: NotificationGroup): GroupMeta {
  return GROUP_BY_KEY[group] ?? GROUP_BY_KEY.other;
}

// Every type the backend emits today. Anything unknown falls back to a
// prettified last segment, so a new backend event still renders sanely.
const TYPE_LABELS: Record<string, string> = {
  'inventory.low_stock': 'Low stock',
  'receivable.overdue': 'Overdue',
  'outlet.onboarded': 'New outlet',
  'visit.flagged_check_in': 'Flagged check-in',
  'order.credit_hold': 'Credit hold',
  'order.credit_override': 'Credit override',
  'order.dispatched.warehouse': 'Dispatched',
  'order.allocated': 'Allocated',
  'order.dispatched': 'Dispatched',
  'order.delivered': 'Delivered',
  'order.cancelled': 'Cancelled',
  'order.submitted': 'Submitted',
  'order.approved': 'Approved',
  'order.invoiced': 'Invoiced',
  // Online store alerts (COMMERCE_API section 6).
  'store.order_paid': 'New order',
  'store.order_cancelled': 'Order cancelled',
  'store.order_flagged': 'Order needs review',
  'store.refund_failed': 'Refund failed',
  'store.return_requested': 'Return request',
  'store.return_refund_failed': 'Return refund failed',
  'store.dispute': 'Payment dispute',
  'store.ticket_opened': 'New support ticket',
  'store.ticket_reply': 'Customer replied',
  'store.low_feedback': 'Low delivery rating',
  'store.low_stock': 'Store low stock',
  'store.out_of_stock': 'Out of stock',
  'store.invoice_blocked': 'Invoices waiting',
  'store.message_failed': 'Message failed',
  'store.privacy_request': 'Privacy request',
  'store.account_email_failed': 'Account email failed',
  'store.order_waiting': 'Waiting to be packed',
  'store.webhook_refused': 'Payment messages refused',
  'store.membership_new': 'Club member',
  'store.membership_flagged': 'Club payment',
};

export function typeLabel(type: string): string {
  const known = TYPE_LABELS[type];
  if (known) return known;
  const tail = type.split('.').slice(1).join(' ') || type;
  return tail.replace(/_/g, ' ').replace(/^\w/, (ch) => ch.toUpperCase());
}

/** Types that carry an urgency worth colouring the row (SLA-ish events). */
export function isUrgent(type: string): boolean {
  return (
    type === 'inventory.low_stock' ||
    type === 'receivable.overdue' ||
    type === 'order.credit_hold' ||
    type === 'visit.flagged_check_in' ||
    type === 'store.refund_failed' ||
    type === 'store.return_refund_failed' ||
    type === 'store.dispute' ||
    type === 'store.out_of_stock' ||
    type === 'store.webhook_refused' ||
    type === 'store.order_flagged' ||
    type === 'store.account_email_failed'
  );
}

export function urgentIcon(): LucideIcon {
  return ShieldAlert;
}

// ---------------------------------------------------------------------------
// Deep links
// ---------------------------------------------------------------------------

export interface NotificationTarget {
  /** A path that exists in src/App.tsx. */
  to: string;
  /** The caps that path's <RequireCap> requires — checked before we render a link. */
  caps: Capability[];
}

function idOf(data: Record<string, unknown> | undefined, key: string): string | null {
  const v = data?.[key];
  if (typeof v === 'string' && v.trim() !== '') return v.trim();
  return null;
}

/**
 * Ordered destination candidates for a notification, best first. Resolution
 * picks the first candidate the caller's role can actually open.
 *
 * Route table + guards (src/App.tsx), which these MUST agree with:
 *   /inventory       RequireCap ['inventory_view']
 *   /receivables     RequireCap ['receivables_view']
 *   /orders/:id      RequireCap FIELD_SALES_CAPS
 *   /outlets/:id     RequireCap FIELD_SALES_CAPS
 *   /store/orders/:id, /store/returns/:id, /store/support/:id, /store/disputes,
 *   /store/messages, /store/invoices   RequireCap ['store_orders_manage']
 *   /store/products/:id              RequireCap ['store_products_manage']
 */
const STORE_ORDERS: Capability[] = ['store_orders_manage'];
const STORE_PRODUCTS: Capability[] = ['store_products_manage'];
const STORE_PRIVACY: Capability[] = ['store_privacy_manage'];
const STORE_MEMBERS: Capability[] = ['store_customers_view'];
const STORE_SETTINGS: Capability[] = ['store_settings_manage'];

// A store alert carries ids at the top of `data` and a `target {kind, id}`; read
// either, and never trust a path the server wrote. Ids are looked up, then put
// into a route that exists here.
function storeTargetId(data: Record<string, unknown> | undefined, kind: string, key: string): string | null {
  const direct = idOf(data, key);
  if (direct) return direct;
  const t = data?.target;
  if (t && typeof t === 'object') {
    const o = t as { kind?: unknown; id?: unknown };
    if (o.kind === kind && typeof o.id === 'string' && o.id.trim()) return o.id.trim();
  }
  return null;
}

function seg(id: string): string {
  return encodeURIComponent(id);
}

function storeCandidates(n: Notification): NotificationTarget[] {
  const data = n.data;
  const orderId = storeTargetId(data, 'order', 'order_id');
  const returnId = storeTargetId(data, 'return', 'return_id');
  const ticketId = storeTargetId(data, 'ticket', 'ticket_id');
  const productId = storeTargetId(data, 'product', 'product_id');
  const messageId = storeTargetId(data, 'message', 'message_id');
  const order: NotificationTarget[] = orderId
    ? [{ to: `/store/orders/${seg(orderId)}`, caps: STORE_ORDERS }]
    : [];

  switch (n.type) {
    case 'store.return_requested':
    case 'store.return_refund_failed':
      return [
        ...(returnId ? [{ to: `/store/returns/${seg(returnId)}`, caps: STORE_ORDERS }] : []),
        ...order,
        { to: '/store/returns', caps: STORE_ORDERS },
      ];
    case 'store.ticket_opened':
    case 'store.ticket_reply':
      return [
        ...(ticketId ? [{ to: `/store/support/${seg(ticketId)}`, caps: STORE_ORDERS }] : []),
        { to: '/store/support', caps: STORE_ORDERS },
      ];
    case 'store.dispute':
      // A dispute on a payment that matches no order has no order to open.
      return [...order, { to: '/store/disputes', caps: STORE_ORDERS }];
    case 'store.low_stock':
    case 'store.out_of_stock':
      return [
        ...(productId ? [{ to: `/store/products/${seg(productId)}`, caps: STORE_PRODUCTS }] : []),
        { to: '/store/stock-alerts', caps: STORE_PRODUCTS },
      ];
    case 'store.webhook_refused':
      return [{ to: '/store/setup', caps: STORE_SETTINGS }];
    case 'store.invoice_blocked':
      return [{ to: '/store/invoices', caps: STORE_ORDERS }];
    case 'store.privacy_request': {
      // Only a store manager and a super admin may open the screen; anyone else gets a plain row.
      const rid = idOf(data, 'request_id');
      return [
        ...(rid ? [{ to: `/store/privacy-requests/${seg(rid)}`, caps: STORE_PRIVACY }] : []),
        { to: '/store/privacy-requests', caps: STORE_PRIVACY },
      ];
    }
    case 'store.account_email_failed':
      return [{ to: '/store/messages', caps: STORE_ORDERS }];
    case 'store.message_failed':
      return [
        {
          to: messageId ? `/store/messages?message=${seg(messageId)}` : '/store/messages?status=failed',
          caps: STORE_ORDERS,
        },
      ];
    case 'store.membership_new':
    case 'store.membership_flagged': {
      const mid = storeTargetId(data, 'membership', 'membership_id');
      return [
        ...(mid ? [{ to: `/store/members/${seg(mid)}`, caps: STORE_MEMBERS }] : []),
        { to: '/store/members', caps: STORE_MEMBERS },
      ];
    }
    case 'store.order_waiting':
    case 'store.order_paid':
    case 'store.order_cancelled':
    case 'store.order_flagged':
    case 'store.refund_failed':
    case 'store.low_feedback':
      return [...order, { to: '/store/orders', caps: STORE_ORDERS }];
    default:
      break;
  }
  // A store alert type added later: open what its target names, else the order.
  const t = (data?.target as { kind?: unknown } | undefined)?.kind;
  if (t === 'return' && returnId) return [{ to: `/store/returns/${seg(returnId)}`, caps: STORE_ORDERS }];
  if (t === 'ticket' && ticketId) return [{ to: `/store/support/${seg(ticketId)}`, caps: STORE_ORDERS }];
  if (t === 'product' && productId) return [{ to: `/store/products/${seg(productId)}`, caps: STORE_PRODUCTS }];
  if (t === 'message') return [{ to: '/store/messages', caps: STORE_ORDERS }];
  return order;
}

function candidates(n: Notification): NotificationTarget[] {
  if (n.type.startsWith('store.')) return storeCandidates(n);
  const data = n.data;
  const outletId = idOf(data, 'outlet_id');
  const orderId = idOf(data, 'order_id');
  const warehouseId = idOf(data, 'warehouse_id');
  const type = n.type;

  // Low stock -> the Inventory page, pre-filtered to the warehouse that ran low
  // and to low/out-of-stock rows (both filters are URL-driven on that page).
  if (type === 'inventory.low_stock') {
    const params = new URLSearchParams({ low: '1' });
    if (warehouseId) params.set('warehouse', warehouseId);
    return [{ to: `/inventory?${params.toString()}`, caps: ['inventory_view'] }];
  }

  // Overdue receivable -> Receivables for finance. The same event also goes to
  // the owning REP, who has no receivables_view: fall back to the outlet, whose
  // detail carries the outstanding balance.
  if (type === 'receivable.overdue') {
    const out: NotificationTarget[] = [{ to: '/receivables', caps: ['receivables_view'] }];
    if (outletId) out.push({ to: `/outlets/${outletId}`, caps: FIELD_SALES_CAPS });
    return out;
  }

  // Any order.* event (incl. order.dispatched.warehouse, order.credit_hold,
  // order.credit_override) -> the order detail. Without an order_id there is
  // nothing to open, so fall back to the outlet if one is named.
  if (type.startsWith('order.')) {
    if (orderId) return [{ to: `/orders/${orderId}`, caps: FIELD_SALES_CAPS }];
    if (outletId) return [{ to: `/outlets/${outletId}`, caps: FIELD_SALES_CAPS }];
    return [];
  }

  // Onboarding + flagged check-ins -> outlet detail (it carries visit history).
  if (type === 'outlet.onboarded' || type === 'visit.flagged_check_in') {
    if (outletId) return [{ to: `/outlets/${outletId}`, caps: FIELD_SALES_CAPS }];
    return [];
  }

  // Unknown type, or a known type missing its id: no admin destination.
  return [];
}

/**
 * The route this notification should open for THIS role, or `null` when there is
 * no correct destination (unknown type, missing id, or the role lacks the
 * capability the target route guards on). Callers must render `null` as a
 * non-clickable row.
 */
export function resolveNotificationTarget(
  role: Role | undefined,
  n: Notification,
): NotificationTarget | null {
  for (const c of candidates(n)) {
    if (canAny(role, c.caps)) return c;
  }
  return null;
}
