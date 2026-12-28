// Couriers in plain words: names, parcel states, booking steps and what to do next.
// Pure, so it can be tested.
import type {
  CourierBooking,
  CourierName,
  CourierProviderStatus,
  ParcelState,
  ShipmentRow,
} from '@/api/types';

export const COURIER_NAMES: CourierName[] = ['manual', 'shiprocket', 'delhivery'];

export const OWN_DELIVERY = 'Our own delivery';
export const OTHER_COURIER = 'Other';
/** Who can carry a parcel shipped by hand. The name is shown to the customer as it is here. */
export const HAND_COURIERS = [
  OWN_DELIVERY,
  'Delhivery',
  'Blue Dart',
  'DTDC',
  'Xpressbees',
  'Ekart',
  'Shadowfax',
  'India Post',
  OTHER_COURIER,
];

/** Why a tracking number cannot be sent to the customer, or null. The server has the same rule. */
export function trackingProblem(courier: string, awb: string): string | null {
  const value = awb.trim();
  if (courier === OWN_DELIVERY) return null;
  if (!value) return courier === OTHER_COURIER ? null : `Enter the tracking number from ${courier}.`;
  if (value.length < 5 || !/\d/.test(value)) return "That looks too short. Copy it from the courier's receipt.";
  return null;
}

const PROVIDER_LABEL: Record<string, string> = {
  manual: 'By hand (type the courier and AWB)',
  shiprocket: 'Shiprocket',
  delhivery: 'Delhivery',
};

const PROVIDER_SHORT: Record<string, string> = {
  manual: 'By hand',
  shiprocket: 'Shiprocket',
  delhivery: 'Delhivery',
};

export function providerLabel(name: string | null | undefined): string {
  if (!name) return '—';
  return PROVIDER_LABEL[name] ?? name;
}

export function providerShort(name: string | null | undefined): string {
  if (!name) return '—';
  return PROVIDER_SHORT[name] ?? name;
}

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const PARCEL: Record<string, { label: string; tone: Tone }> = {
  pickup_pending: { label: 'Waiting for pickup', tone: 'warning' },
  pickup_exception: { label: 'Pickup problem', tone: 'danger' },
  picked_up: { label: 'Picked up', tone: 'info' },
  in_transit: { label: 'In transit', tone: 'info' },
  exception: { label: 'Courier reports a problem', tone: 'danger' },
  out_for_delivery: { label: 'Out for delivery', tone: 'info' },
  delivered: { label: 'Delivered', tone: 'success' },
  undelivered: { label: 'Could not deliver', tone: 'danger' },
  rto: { label: 'Coming back to us', tone: 'warning' },
  returned: { label: 'Back with us', tone: 'warning' },
  lost: { label: 'Lost', tone: 'danger' },
  damaged: { label: 'Damaged', tone: 'danger' },
  cancelled: { label: 'Cancelled by courier', tone: 'warning' },
};

export function parcelStateLabel(state: ParcelState | string | null | undefined): string {
  if (!state) return '—';
  return PARCEL[state]?.label ?? state.replace(/_/g, ' ');
}

export function parcelStateTone(state: ParcelState | string | null | undefined): Tone {
  return (state && PARCEL[state]?.tone) || 'neutral';
}

/** The parcel states where a person must look at the parcel. */
export function isProblemState(state: string | null | undefined): boolean {
  return !!state && ['pickup_exception', 'exception', 'undelivered', 'lost', 'damaged', 'cancelled'].includes(state);
}

const STEP_LABEL: Record<string, string> = {
  create: 'Order created at the courier',
  awb: 'AWB number given',
  pickup: 'Pickup requested',
  label: 'Label made',
};

export function bookingStepLabel(step: string): string {
  return STEP_LABEL[step] ?? step.replace(/_/g, ' ');
}

const BOOKING_STATE: Record<string, { label: string; tone: Tone }> = {
  in_progress: { label: 'Booking now', tone: 'info' },
  booked: { label: 'Booked', tone: 'success' },
  partial: { label: 'Booked, not finished', tone: 'warning' },
  failed: { label: 'Booking failed', tone: 'danger' },
  cancelling: { label: 'Cancelling', tone: 'warning' },
};

export function bookingStateLabel(state: string | null | undefined): string {
  if (!state) return '—';
  return BOOKING_STATE[state]?.label ?? state.replace(/_/g, ' ');
}

export function bookingStateTone(state: string | null | undefined): Tone {
  return (state && BOOKING_STATE[state]?.tone) || 'neutral';
}

/** What a person should do about a booking, in one sentence. null when nothing is wrong. */
export function bookingAdvice(
  b: Pick<CourierBooking, 'state' | 'stuck' | 'failed_step'> | null | undefined,
  orderStatus: string,
): string | null {
  if (!b) return null;
  if (b.state === 'in_progress') {
    return b.stuck
      ? 'This booking stopped moving. Press Resume booking: it carries on without making a second parcel.'
      : 'The booking is running. Reload in a minute.';
  }
  if (b.state === 'cancelling') {
    return b.stuck ? 'The cancel stopped halfway. Press Cancel booking again to finish it.' : 'The cancel is running. Reload in a minute.';
  }
  if (b.state === 'failed') {
    return orderStatus === 'packed'
      ? 'Nothing was shipped and the customer was not told. Press Resume booking to try again, or cancel it and ship by hand.'
      : null;
  }
  if (b.state === 'partial') {
    return 'The parcel has its AWB and the customer was told. The last steps did not finish. Press Resume booking to finish them.';
  }
  return null;
}

/** A booking error from the courier, with the usual reasons spelled out. */
export function plainCourierError(message: string | null | undefined): string | null {
  if (!message) return null;
  const m = message.trim();
  if (/wallet|balance|recharge/i.test(m)) {
    if (/recharge/i.test(m) && /resume/i.test(m)) return m; // the server already said it
    return `${m} The Shiprocket wallet may be low: recharge it in the Shiprocket panel, then press Resume booking.`;
  }
  if (/pickup location|warehouse/i.test(m) && /not|invalid|unknown|missing/i.test(m)) {
    return `${m} Check that the pickup location name saved on the server matches the one registered with the courier.`;
  }
  if (/pincode|serviceab/i.test(m)) {
    return `${m} The courier may not deliver to this pincode.`;
  }
  return m;
}

/** The text on the courier chosen in settings, with what is missing. */
export function providerReadiness(p: CourierProviderStatus): { ok: boolean; text: string } {
  if (p.name === 'manual') return { ok: true, text: 'Always available. Staff type the courier and AWB.' };
  if (p.configured) return { ok: true, text: 'Set up on the server.' };
  return {
    ok: false,
    text: `Not set up on the server. Missing: ${p.missing.join(', ') || 'its credentials'}.`,
  };
}

export type ShipmentTab = '' | 'waiting_pickup' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'delivery_failed' | 'returning' | 'lost_or_damaged' | 'booking_incomplete';

export const SHIPMENT_TABS: { value: ShipmentTab; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'waiting_pickup', label: 'Waiting for pickup' },
  { value: 'in_transit', label: 'In transit' },
  { value: 'out_for_delivery', label: 'Out for delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'delivery_failed', label: 'Could not deliver' },
  { value: 'returning', label: 'Coming back' },
  { value: 'lost_or_damaged', label: 'Lost or damaged' },
  { value: 'booking_incomplete', label: 'Booking not finished' },
];

/** A parcel row a person should look at first. */
export function shipmentNeedsLook(r: Pick<ShipmentRow, 'stale' | 'parcel_state' | 'booking' | 'needs_reconciliation'>): boolean {
  return (
    r.stale ||
    isProblemState(r.parcel_state) ||
    r.parcel_state === 'rto' ||
    r.parcel_state === 'returned' ||
    r.needs_reconciliation ||
    r.booking?.state === 'failed' ||
    r.booking?.state === 'partial'
  );
}

export function shipmentWhy(r: Pick<ShipmentRow, 'stale' | 'parcel_state' | 'booking' | 'needs_reconciliation'>, staleHours: number): string | null {
  if (r.booking?.state === 'failed' || r.booking?.state === 'partial') return 'Booking not finished';
  if (r.parcel_state === 'lost') return 'Lost';
  if (r.parcel_state === 'damaged') return 'Damaged';
  if (r.parcel_state === 'undelivered') return 'Could not deliver';
  if (r.parcel_state === 'pickup_exception') return 'Pickup problem';
  if (r.parcel_state === 'exception') return 'Courier reports a problem';
  if (r.parcel_state === 'rto') return 'Coming back to us';
  if (r.parcel_state === 'returned') return 'Back with us: restock or refund';
  if (r.parcel_state === 'cancelled') return 'Cancelled by courier';
  if (r.stale) return `No scan for ${staleHours} hours`;
  if (r.needs_reconciliation) return 'Needs review';
  return null;
}

/** The packages inside a Delhivery packing-slip answer, each as label/value lines (text and numbers only). */
export function slipPackages(data: unknown): { title: string; awb: string | null; lines: { label: string; value: string }[] }[] {
  const root = data && typeof data === 'object' ? (data as { packages?: unknown }).packages : null;
  if (!Array.isArray(root)) return [];
  return root
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
    .map((p, i) => {
      const lines = Object.entries(p)
        .filter(([, v]) => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number')
        .map(([k, v]) => ({ label: k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), value: String(v) }));
      const awb = typeof p.wbn === 'string' ? p.wbn : typeof p.waybill === 'string' ? p.waybill : null;
      return { title: awb ? `AWB ${awb}` : `Parcel ${i + 1}`, awb, lines };
    });
}
