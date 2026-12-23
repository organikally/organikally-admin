import type { MembershipAdmin, MembershipRefundRequest } from '@/api/types';

export interface MembershipRefundState {
  /** The refund button should be shown (captured payment with money left, or one waiting). */
  canRefund: boolean;
  /** A refund asked of Razorpay and not confirmed yet. */
  pending?: MembershipRefundRequest;
  /** What the refund will be: the pending one, else what is left of the price. */
  amountPaise: number;
}

/** Refund rules for a membership payment (COMMERCE_API 2.6). The server refunds the whole remaining price. */
export function membershipRefundState(
  m: Pick<MembershipAdmin, 'payment_status' | 'price_paise' | 'refund_total_paise' | 'refund_pending_paise' | 'refund_requests'>,
): MembershipRefundState {
  const pending = (m.refund_requests ?? []).find((r) => r.status === 'pending');
  const left = Math.max(0, (m.price_paise ?? 0) - (m.refund_total_paise ?? 0) - (m.refund_pending_paise ?? 0));
  const captured = m.payment_status === 'captured' || m.payment_status === 'partially_refunded';
  const amountPaise = pending ? pending.amount_paise ?? 0 : left;
  return {
    canRefund: captured && (!!pending || left > 0),
    pending,
    amountPaise,
  };
}
