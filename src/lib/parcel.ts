// Words for the steps staff record on a parcel. Which steps are open comes from the server.

import type { Address, ParcelEvent } from '@/api/types';

export const PARCEL_STEPS: Record<ParcelEvent, { button: string; effect: string; problem?: boolean }> = {
  picked_up: { button: 'Picked up', effect: 'The parcel has left our place.' },
  in_transit: { button: 'In transit', effect: 'The parcel is on the way.' },
  out_for_delivery: { button: 'Out for delivery', effect: 'The customer is told the parcel arrives today.' },
  delivered: { button: 'Delivered', effect: 'The order is closed as delivered. The customer is told and can rate it or ask for a return.' },
  delivery_failed: { button: 'Delivery failed', effect: 'The customer is told we will try again. The order is flagged so someone calls them.', problem: true },
  returning: { button: 'Coming back to us', effect: 'The customer is told. When it arrives, mark it received, then refund or send again.', problem: true },
  returned: { button: 'Received back', effect: 'The parcel is with us again. Then refund the customer or send it again.' },
  lost: { button: 'Lost', effect: 'The customer is told. Claim from the courier, then refund or send again.', problem: true },
  damaged: { button: 'Damaged', effect: 'The customer is told. Claim from the courier, then refund or send again.', problem: true },
};

export const PARCEL_REASONS = [
  { value: 'customer_unavailable', label: 'Nobody was there' },
  { value: 'phone_unreachable', label: 'Phone did not connect' },
  { value: 'wrong_address', label: 'Address not found' },
  { value: 'refused', label: 'Customer refused it' },
  { value: 'asked_later', label: 'Customer asked for another day' },
  { value: 'other', label: 'Something else' },
];

/** A warning when a parcel is marked delivered so soon after it left that it is likely a slip. */
export function deliveredEarly(shippedAt: string | null | undefined, now = Date.now()): string | null {
  if (!shippedAt) return null;
  const minutes = Math.floor((now - new Date(shippedAt).getTime()) / 60_000);
  if (!(minutes < 120)) return null;
  const ago = minutes < 1 ? 'less than a minute' : minutes === 1 ? '1 minute' : `${minutes} minutes`;
  return `This order was marked shipped only ${ago} ago. Check that the customer really has it.`;
}

export function needsReason(event: ParcelEvent): boolean {
  return event === 'delivery_failed' || event === 'returning';
}

/** Why an address cannot be saved yet, or null. */
export function addressProblem(a: Address): string | null {
  if (!a.name?.trim() || !a.line1?.trim() || !a.city?.trim() || !a.state?.trim()) return 'Fill in name, address, city and state.';
  if (!/^\d{10}$/.test((a.phone ?? '').replace(/\D/g, '').slice(-10))) return 'Enter a 10 digit phone number.';
  if (!/^[1-9]\d{5}$/.test((a.pincode ?? '').trim())) return 'Enter a 6 digit pincode.';
  return null;
}

/** "due in 5 h", "overdue" style flag for a complaint's two clocks. */
export function complaintFlag(t: { reply_overdue?: boolean; resolve_overdue?: boolean }): string | null {
  if (t.resolve_overdue) return 'Over a month old';
  if (t.reply_overdue) return 'No reply for 24 hours';
  return null;
}
