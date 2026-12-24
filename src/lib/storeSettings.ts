// The operational store settings form (COMMERCE_API 2.8, STORE_CONTRACT 6.6): reading
// what a person typed without sending NaN, 0 or a whole record back to the server.
import type { CourierName, ServiceabilityMode, StoreConfig, StoreConfigInput } from '@/api/types';
import { formatPaise } from '@/lib/format';
import { paiseToInput, parseRupees } from '@/lib/money';

export interface SettingsForm {
  store_enabled: boolean;
  payment_ttl_min: string;
  low_stock_threshold: string;
  return_window_hours: string;
  packaging_allowance_grams: string;
  flat_fee: string; // rupees
  free_threshold: string; // rupees
  fulfillment_warehouse_id: string;
  serviceability_mode: ServiceabilityMode;
  pincodes: string;
  prefixes: string;
  razorpay_key_id: string;
  /** The courier for new bookings: manual, shiprocket or delhivery. */
  courier_provider: string;
  box_length_cm: string;
  box_breadth_cm: string;
  box_height_cm: string;
}

export const BOX_FIELDS = ['box_length_cm', 'box_breadth_cm', 'box_height_cm'] as const;
export type BoxField = (typeof BOX_FIELDS)[number];

export function splitList(raw: string): string[] {
  return raw
    .split(/[\n,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function toSettingsForm(c: StoreConfig): SettingsForm {
  return {
    store_enabled: c.store_enabled,
    payment_ttl_min: String(c.payment_ttl_min),
    low_stock_threshold: String(c.low_stock_threshold),
    return_window_hours: c.return_window_hours === undefined ? '' : String(c.return_window_hours),
    packaging_allowance_grams: c.packaging_allowance_grams === undefined ? '' : String(c.packaging_allowance_grams),
    flat_fee: paiseToInput(c.flat_fee_paise),
    free_threshold: paiseToInput(c.free_shipping_threshold_paise),
    fulfillment_warehouse_id: c.fulfillment_warehouse_id ?? '',
    serviceability_mode: c.serviceability_mode,
    pincodes: (c.serviceable_pincodes ?? []).join('\n'),
    prefixes: (c.serviceable_pincode_prefixes ?? []).join('\n'),
    razorpay_key_id: c.razorpay_key_id ?? '',
    courier_provider: c.courier_provider ?? '',
    box_length_cm: c.box_length_cm === undefined ? '' : String(c.box_length_cm),
    box_breadth_cm: c.box_breadth_cm === undefined ? '' : String(c.box_breadth_cm),
    box_height_cm: c.box_height_cm === undefined ? '' : String(c.box_height_cm),
  };
}

export type SettingsErrors = Partial<Record<keyof SettingsForm, string>>;

function wholeNumber(raw: string, min: number, max: number, what: string): { value?: number; error?: string } {
  const t = raw.trim();
  if (t === '') return { error: `${what} cannot be empty.` };
  if (!/^\d+$/.test(t)) return { error: `${what} must be a whole number.` };
  const n = Number(t);
  if (n < min || n > max) return { error: `${what} must be between ${min} and ${max}.` };
  return { value: n };
}

// The server refuses a flat fee over ₹1,00,000 and a free-shipping threshold over ₹1,00,00,000 (422).
export const MAX_FLAT_FEE_PAISE = 10_000_000;
export const MAX_FREE_THRESHOLD_PAISE = 1_000_000_000;

function rupeesAllowZero(raw: string, what: string, maxPaise: number): { value?: number; error?: string } {
  if (raw.trim() === '' || /^0+(\.0{0,2})?$/.test(raw.trim())) return { value: 0 };
  const p = parseRupees(raw);
  if (!p.ok) return { error: `${what}: ${p.error}` };
  if (p.paise > maxPaise) return { error: `${what} cannot be more than ${formatPaise(maxPaise)}.` };
  return { value: p.paise };
}

/** Razorpay key ids look like rzp_live_xxx or rzp_test_xxx. Blank clears it. */
export function razorpayKeyProblem(key: string): string | null {
  const k = key.trim();
  if (k === '') return null;
  if (!/^rzp_(live|test)_[A-Za-z0-9]{6,40}$/.test(k)) {
    return 'A Razorpay key id looks like rzp_live_xxxxxxxx (or rzp_test_xxxxxxxx while testing).';
  }
  return null;
}

export function isTestKey(key: string): boolean {
  return key.trim().startsWith('rzp_test_');
}

/**
 * Checks the form and returns only what changed, in the shape the server reads.
 * `errors` is non-empty when anything cannot be sent.
 */
export function buildSettingsPatch(
  base: StoreConfig,
  form: SettingsForm,
): { patch: StoreConfigInput; errors: SettingsErrors } {
  const errors: SettingsErrors = {};
  const patch: StoreConfigInput = {};

  if (form.store_enabled !== base.store_enabled) patch.store_enabled = form.store_enabled;

  const ttl = wholeNumber(form.payment_ttl_min, 1, 10080, 'The payment window');
  if (ttl.error) errors.payment_ttl_min = ttl.error;
  else if (ttl.value !== base.payment_ttl_min) patch.payment_ttl_min = ttl.value;

  const low = wholeNumber(form.low_stock_threshold, 0, 100000, 'The low-stock threshold');
  if (low.error) errors.low_stock_threshold = low.error;
  else if (low.value !== base.low_stock_threshold) patch.low_stock_threshold = low.value;

  if (form.return_window_hours.trim() !== '' || base.return_window_hours !== undefined) {
    const rw = wholeNumber(form.return_window_hours, 1, 720, 'The return window');
    if (rw.error) errors.return_window_hours = rw.error;
    else if (rw.value !== base.return_window_hours) patch.return_window_hours = rw.value;
  }

  if (form.packaging_allowance_grams.trim() !== '' || base.packaging_allowance_grams !== undefined) {
    const pk = wholeNumber(form.packaging_allowance_grams, 0, 5000, 'The packaging allowance');
    if (pk.error) errors.packaging_allowance_grams = pk.error;
    else if (pk.value !== base.packaging_allowance_grams) patch.packaging_allowance_grams = pk.value;
  }

  const fee = rupeesAllowZero(form.flat_fee, 'Shipping fee', MAX_FLAT_FEE_PAISE);
  if (fee.error) errors.flat_fee = fee.error;
  else if (fee.value !== base.flat_fee_paise) patch.flat_fee_paise = fee.value;

  const free = rupeesAllowZero(form.free_threshold, 'Free-shipping threshold', MAX_FREE_THRESHOLD_PAISE);
  if (free.error) errors.free_threshold = free.error;
  else if (free.value !== base.free_shipping_threshold_paise) patch.free_shipping_threshold_paise = free.value;

  if (form.fulfillment_warehouse_id !== (base.fulfillment_warehouse_id ?? '')) {
    if (!form.fulfillment_warehouse_id) errors.fulfillment_warehouse_id = 'Choose a warehouse.';
    else patch.fulfillment_warehouse_id = form.fulfillment_warehouse_id;
  }

  if (form.serviceability_mode !== base.serviceability_mode) patch.serviceability_mode = form.serviceability_mode;

  const pins = splitList(form.pincodes);
  const badPin = pins.find((p) => !/^\d{6}$/.test(p));
  if (badPin) errors.pincodes = `"${badPin}" is not a 6-digit pincode.`;
  else if (pins.join(',') !== (base.serviceable_pincodes ?? []).join(',')) patch.serviceable_pincodes = pins;

  const pre = splitList(form.prefixes);
  const badPre = pre.find((p) => !/^\d{1,5}$/.test(p));
  if (badPre) errors.prefixes = `"${badPre}" is not a pincode prefix (1 to 5 digits).`;
  else if (pre.join(',') !== (base.serviceable_pincode_prefixes ?? []).join(',')) patch.serviceable_pincode_prefixes = pre;

  const key = form.razorpay_key_id.trim();
  const keyProblem = razorpayKeyProblem(key);
  if (keyProblem) errors.razorpay_key_id = keyProblem;
  else if (key !== (base.razorpay_key_id ?? '')) patch.razorpay_key_id = key === '' ? null : key;

  // The courier. The form starts on the courier in use; the server does not pin it when it is sent back unchanged.
  const wanted = form.courier_provider as CourierName | '';
  if (wanted !== (base.courier_provider ?? '')) {
    if (wanted === '' || wanted === 'manual' || wanted === 'shiprocket' || wanted === 'delhivery') patch.courier_provider = wanted;
    else errors.courier_provider = 'Choose one of the couriers in the list.';
  }

  for (const [field, what] of [
    ['box_length_cm', 'The box length'],
    ['box_breadth_cm', 'The box width'],
    ['box_height_cm', 'The box height'],
  ] as const) {
    if (form[field].trim() === '' && base[field] === undefined) continue;
    const r = wholeNumber(form[field], 1, 150, what);
    if (r.error) errors[field] = r.error;
    else if (r.value !== base[field]) patch[field] = r.value;
  }

  return { patch, errors };
}

export interface RiskyChange {
  title: string;
  text: string;
}

/** Changes that can stop customers ordering or paying: they get a confirmation. */
export function riskyChanges(base: StoreConfig, patch: StoreConfigInput, form: SettingsForm): RiskyChange[] {
  const out: RiskyChange[] = [];
  if (patch.store_enabled === false) {
    out.push({
      title: 'Turning the store off',
      text: 'Checkout and the cart stop working for every customer until it is turned back on.',
    });
  }
  if (patch.razorpay_key_id !== undefined) {
    const next = patch.razorpay_key_id;
    out.push({
      title: 'Changing the Razorpay key',
      text: `Checkout will hand ${next ? `"${next}"` : 'no key'} to Razorpay instead of "${base.razorpay_key_id ?? 'none'}". A wrong key means no customer can pay.${next && isTestKey(next) ? ' This is a TEST key: real payments will fail.' : ''}`,
    });
  }
  const mode = patch.serviceability_mode ?? base.serviceability_mode;
  const pins = splitList(form.pincodes).length;
  const pre = splitList(form.prefixes).length;
  if (mode === 'list' && pins === 0 && (patch.serviceability_mode || patch.serviceable_pincodes)) {
    out.push({ title: 'No serviceable pincodes', text: 'The mode is "exact pincode list" but the list is empty: no customer will be able to order.' });
  }
  if (mode === 'prefix' && pre === 0 && (patch.serviceability_mode || patch.serviceable_pincode_prefixes)) {
    out.push({ title: 'No serviceable prefixes', text: 'The mode is "pincode prefixes" but the list is empty: no customer will be able to order.' });
  }
  if (patch.courier_provider !== undefined) {
    const next = patch.courier_provider || 'the server default';
    const how = next === 'manual' ? 'by hand' : next === 'shiprocket' ? 'with Shiprocket' : next === 'delhivery' ? 'with Delhivery' : `with ${next}`;
    out.push({
      title: 'Changing the courier',
      text: `From now on new parcels are booked ${how}. Parcels already booked stay with the courier that took them: their tracking, label and cancel keep going to that courier.`,
    });
  }
  return out;
}
