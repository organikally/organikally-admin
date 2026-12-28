import type { PaymentStatus, RefundEvent, ShipmentStatus, StoreOrderStatus } from '@/api/types';
import { refundableBalance } from '@/lib/money';

// Store fulfillment lifecycle (COMMERCE_API 4.1). The happy path; the
// off-path states (payment_failed / cancelled / refunded) are shown separately.
export const STORE_ORDER_FLOW: StoreOrderStatus[] = [
  'created',
  'pending_payment',
  'paid',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
];

/** Nothing more is expected to happen by itself: no parcel moving, no money moving. */
export function orderFinished(o?: { status: StoreOrderStatus; refund_pending_paise?: number; dispute_open?: boolean }): boolean {
  return !!o && ['delivered', 'cancelled', 'refunded'].includes(o.status) && !o.refund_pending_paise && !o.dispute_open;
}

export const STORE_TERMINAL: StoreOrderStatus[] = [
  'delivered',
  'cancelled',
  'refunded',
  'payment_failed',
];

export function isStoreTerminal(status: StoreOrderStatus): boolean {
  return STORE_TERMINAL.includes(status);
}

/** The slice of an admin order the action rules read. */
export interface OrderFacts {
  /** The parcel steps the server allows now. */
  parcel_updates?: string[];
  status: StoreOrderStatus;
  payment_status: PaymentStatus;
  total_paise: number;
  refund_total_paise?: number | null;
  refund_pending_paise?: number | null;
  cancel_requested?: boolean;
  dispute_open?: boolean;
  /** Taken back by the bank in a lost dispute: nothing is left to refund of it. */
  dispute_lost_paise?: number | null;
  refund_events?: Pick<RefundEvent, 'status' | 'unconfirmed' | 'amount_paise'>[];
  shipment?: { status?: ShipmentStatus; awb?: string | null } | null;
  invoice?: { status?: string } | null;
  replacement_of_return_id?: string | null;
  /** The courier the parcel was booked with (never changes after booking). */
  courier_provider?: string | null;
  booking?: { state?: string | null } | null;
  can_resume_booking?: boolean;
  can_cancel_booking?: boolean;
}

export interface ActionState {
  allowed: boolean;
  /** Why it is off, in a sentence, for a tooltip or note. */
  why?: string;
}

export interface StoreOrderActions {
  pack: ActionState;
  ship: ActionState;
  bookCourier: ActionState;
  resumeBooking: ActionState;
  cancelBooking: ActionState;
  refreshTracking: ActionState;
  deliver: ActionState;
  cancel: ActionState;
  refund: ActionState;
  resumeRefund: ActionState;
  markReturned: ActionState;
  generateInvoice: ActionState;
}

const yes: ActionState = { allowed: true };
const no = (why: string): ActionState => ({ allowed: false, why });

const CANCELLABLE: StoreOrderStatus[] = [
  'created',
  'pending_payment',
  'payment_failed',
  'paid',
  'confirmed',
  'packed',
];
const INVOICEABLE: StoreOrderStatus[] = ['packed', 'shipped', 'delivered'];

/** A refund asked of Razorpay whose answer we never saw. Asking again resumes it. */
export function unconfirmedRefund<T extends Pick<RefundEvent, 'status' | 'unconfirmed'>>(
  events: T[] | undefined,
): T | undefined {
  return (events ?? []).find((r) => r.status === 'pending' && r.unconfirmed);
}

export function hasFailedRefund(events: Pick<RefundEvent, 'status'>[] | undefined): boolean {
  return (events ?? []).some((r) => r.status === 'failed');
}

/** Has the customer's money actually been taken (so cancelling means refunding)? */
export function isPaid(o: Pick<OrderFacts, 'payment_status'>): boolean {
  return (
    o.payment_status === 'captured' ||
    o.payment_status === 'partially_refunded' ||
    o.payment_status === 'refunded'
  );
}

/**
 * What an admin may do right now, with the reason when not. These mirror what the
 * server enforces; the server still has the last word (409), this only keeps the
 * buttons honest.
 */
export function availableStoreActions(
  o: OrderFacts,
  ctx: { courierManual: boolean } = { courierManual: true },
): StoreOrderActions {
  const cancelling = !!o.cancel_requested;
  const refundable = refundableBalance(o);
  const pending = unconfirmedRefund(o.refund_events);
  const shipment = o.shipment?.status ?? 'pending';
  const cancelBlock = cancelling ? 'This order is being cancelled: waiting for the refund to finish.' : null;
  // Goods never leave while the whole payment is (being) given back or was taken back by the bank.
  const moneyGone =
    o.total_paise > 0 &&
    (o.refund_total_paise ?? 0) + (o.refund_pending_paise ?? 0) + (o.dispute_lost_paise ?? 0) >= o.total_paise;
  const moneyBlock = moneyGone
    ? 'The whole payment is refunded, being refunded or taken back by the bank: do not pack or ship this order.'
    : null;

  const pack: ActionState =
    o.status !== 'confirmed'
      ? no('Only a confirmed order can be packed.')
      : cancelBlock
        ? no(cancelBlock)
        : moneyBlock
          ? no(moneyBlock)
          : yes;

  const ship: ActionState =
    o.status !== 'packed'
      ? no('Only a packed order can be shipped.')
      : cancelBlock
        ? no(cancelBlock)
        : moneyBlock
          ? no(moneyBlock)
          : yes;

  const bookCourier: ActionState =
    o.status !== 'packed'
      ? no('Pack the order first.')
      : o.booking
        ? no(
            o.can_resume_booking
              ? 'A courier booking was started for this order. Resume it or cancel it.'
              : 'A courier booking is already running or waiting for this order.',
          )
      : o.shipment?.awb
        ? no('This order already has an AWB.')
        : ctx.courierManual
          ? no('No courier is connected. Type the AWB in "Ship" instead.')
          : cancelBlock
            ? no(cancelBlock)
            : moneyBlock
              ? no(moneyBlock)
              : yes;

  // The courier that started a booking finishes it, even when another courier is chosen today.
  const resumeBooking: ActionState = o.can_resume_booking
    ? cancelBlock && o.status === 'packed'
      ? no(cancelBlock)
      : moneyBlock && o.status === 'packed'
        ? no(moneyBlock)
        : yes
    : no('No unfinished courier booking.');

  const cancelBooking: ActionState = o.can_cancel_booking
    ? yes
    : o.booking
      ? no('A booking can only be cancelled before the courier picks the parcel up, and not while it is running.')
      : no('No courier booking to cancel.');

  const refreshTracking: ActionState =
    o.status !== 'shipped'
      ? no('Only a shipped parcel has tracking.')
      : !o.shipment?.awb
        ? no('This order has no AWB yet.')
        : !o.courier_provider || o.courier_provider === 'manual'
          ? no('This parcel was shipped by hand: there is no courier here to ask.')
          : yes;

  const deliver: ActionState =
    o.status !== 'shipped'
      ? no('Only a shipped order can be delivered.')
      : o.parcel_updates && !o.parcel_updates.includes('delivered')
        ? no('This parcel is coming back or already back.')
        : yes;

  let cancel: ActionState;
  if (!CANCELLABLE.includes(o.status)) {
    cancel = no(
      o.status === 'shipped' || o.status === 'delivered'
        ? 'It has already shipped. Use a refund, or a return request.'
        : 'This order is already closed.',
    );
  } else if (cancelling) {
    cancel = no('A cancellation is already in progress.');
  } else if (o.dispute_open && isPaid(o)) {
    cancel = no('A payment dispute is open: refunds and cancels are blocked.');
  } else if ((o.dispute_lost_paise ?? 0) > 0 && isPaid(o) && o.status !== 'created' && o.status !== 'pending_payment' && o.status !== 'payment_failed') {
    cancel = no('The bank took this payment back in a lost dispute: there is nothing left to refund.');
  } else {
    cancel = yes;
  }

  let refund: ActionState;
  if (o.total_paise <= 0) refund = no('This was a free order: there is no payment to refund.');
  else if (o.payment_status !== 'captured' && o.payment_status !== 'partially_refunded')
    refund = no('There is no captured payment to refund.');
  else if (o.dispute_open) refund = no('A payment dispute is open: refunds are blocked.');
  else if (pending) refund = no('A refund is waiting for Razorpay to confirm. Resume it first.');
  else if (refundable <= 0) refund = no('Everything that can be refunded is already refunded or in progress.');
  else refund = yes;

  const resumeRefund: ActionState = pending && !o.dispute_open ? yes : no('No refund is waiting for confirmation.');

  const markReturned: ActionState =
    shipment === 'returned'
      ? no('The parcel is already marked as returned.')
      : shipment === 'shipped' || shipment === 'delivered'
        ? yes
        : no('Only a parcel that has gone out can come back.');

  let generateInvoice: ActionState;
  if (o.replacement_of_return_id) generateInvoice = no('A replacement order is covered by the original invoice.');
  else if (o.invoice?.status === 'issued') generateInvoice = no('The invoice is already issued.');
  else if (!INVOICEABLE.includes(o.status)) generateInvoice = no('An invoice is issued once the order is packed.');
  else if (cancelling) generateInvoice = no('This order is being cancelled.');
  else generateInvoice = yes;

  return { pack, ship, bookCourier, resumeBooking, cancelBooking, refreshTracking, deliver, cancel, refund, resumeRefund, markReturned, generateInvoice };
}

/**
 * What cancelling will do to the customer's money, for the confirmation.
 * `refund_paise` is 0 for an unpaid order.
 */
export function cancelImpact(o: OrderFacts): { refund_paise: number; paid: boolean } {
  if (!isPaid(o) || o.total_paise <= 0) return { refund_paise: 0, paid: false };
  return { refund_paise: refundableBalance(o), paid: true };
}

/** A shipped or delivered order with no invoice is being invoiced late. */
export function invoiceIsLate(status: StoreOrderStatus): boolean {
  return status === 'shipped' || status === 'delivered';
}

// Short operator-facing copy for the irreversible / money-moving actions.
export const STORE_ACTION_NOTE: Record<string, string> = {
  ship: 'Sends the shipment message to the customer with the courier, AWB and tracking link.',
  'mark-returned':
    'Use this when the courier brings the parcel back undelivered. A customer who asks to send goods back needs a return request instead: it keeps the photos, the 48-hour window and the refund maths.',
};
