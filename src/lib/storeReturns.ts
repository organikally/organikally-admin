// Pure rules for return and replacement requests (COMMERCE_API 2.2, 4.3).
import type { ReturnLine, ReturnRefundPreviewLine, ReturnStatus } from '@/api/types';
import type { ActionState } from '@/lib/storeOrderLifecycle';

export const RETURN_REASON_LABEL: Record<string, string> = {
  damaged: 'Damaged',
  leaking: 'Leaking',
  wrong_item: 'Wrong item sent',
  expired: 'Expired',
  defective: 'Defective',
};

export function reasonLabel(reason: string): string {
  return RETURN_REASON_LABEL[reason] ?? reason.replace(/_/g, ' ');
}

export const RETURN_STATUSES: ReturnStatus[] = [
  'requested',
  'approved',
  'received',
  'refunded',
  'replaced',
  'rejected',
  'cancelled',
];

/** Units of a line not yet refunded (or being refunded) and not replaced. */
export function remainingQty(line: Pick<ReturnLine, 'qty' | 'refunded_qty' | 'replaced_qty'>): number {
  return Math.max(0, line.qty - (line.refunded_qty ?? 0) - (line.replaced_qty ?? 0));
}

export function totalRemaining(lines: ReturnLine[]): number {
  return lines.reduce((n, l) => n + remainingQty(l), 0);
}

export interface ReturnFacts {
  status: ReturnStatus;
  lines: ReturnLine[];
  refund_pending_paise?: number;
  refunded_paise?: number;
  order?: { dispute_open?: boolean; payment_status?: string } | null;
}

export interface ReturnActions {
  approve: ActionState;
  reject: ActionState;
  received: ActionState;
  refund: ActionState;
  replace: ActionState;
}

const yes: ActionState = { allowed: true };
const no = (why: string): ActionState => ({ allowed: false, why });

export function availableReturnActions(r: ReturnFacts): ReturnActions {
  const open = r.status === 'requested' || r.status === 'approved';
  const live = r.status === 'approved' || r.status === 'received';
  const moneyOrGoodsMoving =
    (r.refund_pending_paise ?? 0) > 0 ||
    (r.refunded_paise ?? 0) > 0 ||
    r.lines.some((l) => (l.refunded_qty ?? 0) > 0 || (l.replaced_qty ?? 0) > 0);
  const left = totalRemaining(r.lines);
  const dispute = !!r.order?.dispute_open;
  const captured =
    !r.order?.payment_status ||
    r.order.payment_status === 'captured' ||
    r.order.payment_status === 'partially_refunded';

  const approve: ActionState = r.status === 'requested' ? yes : no('Only a new request can be approved.');
  const reject: ActionState = !open
    ? no('This request is already closed.')
    : moneyOrGoodsMoving
      ? no('Money or goods are already on the way, so it can no longer be rejected.')
      : yes;
  const received: ActionState =
    r.status === 'approved' ? yes : no('Approve the request first. Goods are marked received after approval.');
  const refund: ActionState = !live
    ? no('Approve the request first.')
    : dispute
      ? no('A payment dispute is open on the order: refunds are blocked.')
      : !captured
        ? no('The order has no captured payment to refund.')
        : left <= 0
          ? no('Every unit is already refunded, being refunded or replaced.')
          : yes;
  const replace: ActionState = !live
    ? no('Approve the request first.')
    : left <= 0
      ? no('Every unit is already refunded, being refunded or replaced.')
      : yes;
  return { approve, reject, received, refund, replace };
}

export interface RefundEstimate {
  goods_paise: number;
  shipping_paise: number;
  /** After the order's refundable balance is applied. */
  total_paise: number;
  /** True when the figure is exactly what the server will compute. */
  exact: boolean;
  /** The order's refundable balance cut the figure down. */
  capped: boolean;
}

export type Selection = Record<string, number>; // sku_id -> qty to refund

/**
 * What a partial refund will come to, for the confirmation. The server works
 * out each line's refund after its share of the discounts, rounded down; for the
 * whole of what is left that figure is given (exact). For part of a line it is
 * `qty * per-unit`, which can be up to a few paise above the server's figure.
 */
export function estimateRefund(args: {
  lines: ReturnLine[];
  preview: ReturnRefundPreviewLine[];
  selection: Selection;
  includeShipping: boolean;
  shippingPaise: number;
  refundableBalancePaise: number;
}): RefundEstimate {
  let goods = 0;
  let exact = true;
  for (const line of args.lines) {
    const qty = args.selection[line.sku_id] ?? 0;
    if (qty <= 0) continue;
    const p = args.preview.find((x) => x.sku_id === line.sku_id);
    if (!p) {
      exact = false;
      goods += qty * line.unit_price_paise;
      continue;
    }
    if (qty === p.remaining_qty) goods += p.refund_if_all_remaining_paise;
    else {
      goods += qty * p.refund_per_unit_paise;
      exact = false;
    }
  }
  const shipping = args.includeShipping ? Math.max(0, args.shippingPaise) : 0;
  const raw = goods + shipping;
  const balance = Math.max(0, args.refundableBalancePaise);
  const capped = raw > balance;
  return {
    goods_paise: goods,
    shipping_paise: shipping,
    total_paise: capped ? balance : raw,
    exact: exact && !capped,
    capped,
  };
}

export interface SelectionCheck {
  ok: boolean;
  error?: string;
  lines: { sku_id: string; qty: number }[];
  /** True when every remaining unit is selected: the request can go without a line list. */
  all: boolean;
}

/** Checks a person's quantities against what is left to refund. */
export function checkSelection(lines: ReturnLine[], selection: Selection): SelectionCheck {
  const out: { sku_id: string; qty: number }[] = [];
  let all = true;
  for (const l of lines) {
    const left = remainingQty(l);
    const qty = selection[l.sku_id] ?? 0;
    if (!Number.isInteger(qty) || qty < 0) {
      return { ok: false, error: `${l.name}: enter a whole number of units.`, lines: [], all: false };
    }
    if (qty > left) {
      return {
        ok: false,
        error: `${l.name}: only ${left} unit${left === 1 ? '' : 's'} can still be refunded.`,
        lines: [],
        all: false,
      };
    }
    if (qty > 0) out.push({ sku_id: l.sku_id, qty });
    if (qty !== left) all = false;
  }
  if (out.length === 0) {
    return { ok: false, error: 'Choose at least one unit to refund.', lines: [], all: false };
  }
  return { ok: true, lines: out, all };
}
