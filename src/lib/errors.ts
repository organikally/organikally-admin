import { HttpError } from '@/api/httpError';
import { formatPaise } from '@/lib/format';

// Server messages that are only an HTTP reason phrase, not a sentence a person
// can act on. They are replaced by the status-based wording below.
const GENERIC_DETAILS = new Set([
  'not found',
  'forbidden',
  'unauthorized',
  'not authenticated',
  'internal server error',
  'bad gateway',
  'service unavailable',
  'gateway timeout',
  'method not allowed',
  'bad request',
  'request failed',
  'conflict',
  'unprocessable entity',
  'too many requests',
  'payload too large',
  'unsupported media type',
]);

/** Plain names of record fields, shared by error messages and the audit trail. */
export const FIELD_LABELS: Record<string, string> = {
  amount_paise: 'Amount',
  expected_amount_paise: 'Confirmed amount',
  reason: 'Reason',
  note: 'Note',
  body: 'Message',
  courier: 'Courier',
  awb: 'AWB',
  tracking_url: 'Tracking link',
  weight_grams: 'Weight',
  restock: 'Restock',
  lines: 'Items',
  qty: 'Quantity',
  sku_id: 'Item',
  hsn: 'HSN code',
  gst_rate_percent: 'GST rate',
  status: 'Status',
  user_id: 'Assignee',
  limit: 'Limit',
  pickup_courier: 'Pickup courier',
  pickup_awb: 'Pickup AWB',
  return_window_hours: 'Return window',
  razorpay_key_id: 'Razorpay key',
  support_email: 'Support email',
  support_phone: 'Support phone',
  payment_ttl_min: 'Payment window',
  flat_fee_paise: 'Flat shipping fee',
  free_shipping_threshold_paise: 'Free-shipping threshold',
  low_stock_threshold: 'Low-stock threshold',
  serviceability_mode: 'Delivery area',
  place_of_supply_state_code: 'State code',
  // seller details (PATCH /settings/business)
  legal_name: 'Legal name',
  trade_name: 'Trade name',
  address_line1: 'Address line 1',
  address_line2: 'Address line 2',
  city: 'City',
  pincode: 'Pincode',
  state_code: 'State code',
  gstin: 'GSTIN',
  fssai: 'FSSAI licence',
  invoice_prefix: 'Invoice prefix',
  grievance_name: 'Grievance officer name',
  grievance_designation: 'Grievance officer designation',
  grievance_email: 'Grievance officer email',
  grievance_phone: 'Grievance officer phone',
  // field sales: catalog items, outlets, territories, routes, visits
  mrp: 'MRP',
  ptr: 'Price to retailer',
  ptd: 'Price to distributor',
  moq: 'Minimum order quantity',
  gst_rate: 'GST rate',
  rep_id: 'Sales rep ID',
  assigned_rep_id: 'Sales rep ID',
  asm_id: 'Area manager ID',
  parent_id: 'Parent territory ID',
  assigned_user_ids: 'Staff IDs',
  outlet_ids: 'Outlet IDs, in visiting order',
  day_of_week: 'Visit day',
  cycle: 'How often',
  geofence_radius_m: 'Check-in distance allowed (metres)',
  distance_m: 'Distance from the shop (metres)',
  duration_min: 'Time spent (minutes)',
  in_fence: 'At the shop',
  is_mock: 'Fake phone location',
  accuracy: 'Location accuracy (metres)',
  demoed_sku_ids: 'IDs of items shown',
  // website content and product facts
  text: 'Text',
  href: 'Link',
  title: 'Title',
  cta_label: 'Button text',
  cta_href: 'Button link',
  image_url: 'Picture',
  phone_image_url: 'Phone picture',
  film_url: 'Film',
  phone_film_url: 'Phone film',
  alt: 'Picture description',
  ground: 'Background colour',
  starts_at: 'Start date',
  ends_at: 'End date',
  q: 'Question',
  a: 'Answer',
  intro: 'Intro',
  whatsapp_number: 'WhatsApp number',
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  dispatch: 'Sending time',
  transit: 'Courier time',
  refund: 'Refund time',
  closed_message: 'Message while the shop is off',
  short_name: 'Card name',
  ingredients: 'Ingredients',
  allergen: 'Allergen information',
  shelf_life: 'Shelf life',
  storage: 'How to store',
  nutrition_per: 'Nutrition figures per',
  nutrition_rows: 'Nutrition table',
  pack_size: 'Pack size',
  unit: 'Unit',
  video_url: 'Product video',
};

export function fieldLabel(field: string): string {
  const known = FIELD_LABELS[field];
  if (known) return known;
  const spaced = field.replace(/[_-]+/g, ' ').trim();
  return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : '';
}

/** A plain sentence for an HTTP status that came with no usable message. */
export function statusMessage(status: number): string {
  switch (status) {
    case 0:
      return 'We could not reach the server. Check your internet connection and try again.';
    case 400:
      return 'The server did not accept that request.';
    case 401:
      return 'Your session has expired. Please sign in again.';
    case 403:
      return 'Your role is not allowed to do this.';
    case 404:
      return 'That item no longer exists, or you cannot see it.';
    case 409:
      return 'That is not possible in the current state. The item may have changed.';
    case 413:
      return 'That file is too large.';
    case 415:
      return 'That file type is not accepted.';
    case 422:
      return 'Some of the details are not valid.';
    case 429:
      return 'Too many requests. Wait a moment and try again.';
    default:
      if (status >= 500) return 'The server had a problem. Try again in a moment.';
      return 'The request failed. Try again.';
  }
}

function isGeneric(detail: string): boolean {
  return GENERIC_DETAILS.has(detail.trim().toLowerCase());
}

interface ValidationItem {
  loc?: (string | number)[];
  msg?: string;
}

/** Fields whose numbers the server counts in paise but a person reads in rupees. */
const PAISE_FIELDS = new Set(['flat_fee_paise', 'free_shipping_threshold_paise', 'amount_paise', 'expected_amount_paise']);

/**
 * Staff read rupees, the server sentences sometimes count paise ("Refund of 50000 paise exceeds ... 46900 paise").
 * Every "<digits> paise" in a sentence becomes its rupee figure.
 */
export function rupeesInSentence(text: string): string {
  return text.replace(/\b(\d+)\s+paise\b/gi, (_m, n: string) => formatPaise(Number(n)));
}

function validationLine(d: ValidationItem): string {
  const last = d.loc?.length ? String(d.loc[d.loc.length - 1]) : '';
  const label = last && last !== 'body' ? fieldLabel(last) : '';
  // The server's own checks say "Value error, must be between 0 and 10000000".
  let msg = (d.msg ?? 'is not valid').replace(/^Value error,\s*/i, '');
  if (PAISE_FIELDS.has(last)) {
    msg = msg.replace(/between (\d+) and (\d+)/i, (_m, a: string, b: string) => `between ${formatPaise(Number(a))} and ${formatPaise(Number(b))}`);
  }
  return label ? `${label}: ${msg}` : msg;
}

/** Per-field messages from the one structured 422 (`PATCH /settings/business`). */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof HttpError)) return {};
  const d = e.detail;
  if (d && typeof d === 'object' && !Array.isArray(d)) {
    const errs = (d as { errors?: unknown }).errors;
    if (errs && typeof errs === 'object') {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(errs as Record<string, unknown>)) {
        if (typeof v === 'string') out[k] = v;
      }
      return out;
    }
  }
  return {};
}

/** The sentence to show a person. Never a bare status code or reason phrase. */
export function errorMessage(e: unknown): string {
  if (e instanceof HttpError) {
    if (e.kind === 'timeout') return 'The server took too long to answer. Try again in a moment.';
    if (e.status === 0) return statusMessage(0);
    const d = e.detail;
    if (typeof d === 'string') {
      const sentence = d.trim() && !isGeneric(d) ? rupeesInSentence(d) : statusMessage(e.status);
      if (!e.outcome) return sentence;
      return `${/[.!?]$/.test(sentence.trim()) ? sentence.trim() : `${sentence.trim()}.`} ${REFUND_NEXT_STEP[e.outcome]}`;
    }
    if (Array.isArray(d)) {
      const lines = (d as ValidationItem[]).map(validationLine).filter(Boolean);
      return lines.length ? lines.join('; ') : statusMessage(e.status);
    }
    if (d && typeof d === 'object') {
      const obj = d as { message?: unknown; errors?: unknown };
      const fields = fieldErrors(e);
      const list = Object.entries(fields).map(([k, v]) => `${fieldLabel(k)}: ${v}`);
      const head = typeof obj.message === 'string' ? obj.message : statusMessage(e.status);
      return list.length ? `${head}. ${list.join('; ')}` : head;
    }
    return statusMessage(e.status);
  }
  if (e instanceof Error) {
    // A thrown validation message from our own code is already a sentence.
    return e.message || 'Something unexpected went wrong.';
  }
  return 'Something unexpected went wrong.';
}

/** What to do next after a refund `502`, told apart by the server's `outcome` (COMMERCE_API 2.1). */
const REFUND_NEXT_STEP = {
  rejected: 'Nothing was refunded. Fix what Razorpay objected to, then try again.',
  unknown:
    'The refund may still have gone through. Do not start another one: check the refunds on this page, and resume the one that is waiting.',
} as const;

/** The server refused a refund because the amount confirmed on screen is no longer the amount it would refund. */
export function isAmountChanged(e: unknown): boolean {
  return e instanceof HttpError && e.status === 409 && typeof e.detail === 'string' && /amount changed since you confirmed/i.test(e.detail);
}

/** The server refused because the record changed since the page loaded. */
export function isConflict(e: unknown): boolean {
  return e instanceof HttpError && e.status === 409;
}

/** No answer arrived (offline, dropped, too slow), or the server itself failed:
 *  an action may or may not have happened. */
export function isUnknownOutcome(e: unknown): boolean {
  return e instanceof HttpError && (e.status === 0 || e.status >= 500);
}

/** The server understood and said no. A timeout or a crash is not a no. */
export function isRefused(e: unknown): boolean {
  return e instanceof HttpError && [400, 401, 403, 404].includes(e.status);
}

export function isUnauthorized(e: unknown): boolean {
  return e instanceof HttpError && e.status === 401;
}
