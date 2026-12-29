// The automatic offer form: what it shows for a saved offer, what it checks, and what it sends.
import { fromLocalInput, toLocalInput, formatPaise, serverTime } from '@/lib/format';
import { parseRupees } from '@/lib/money';
import type { Offer, OfferInput, OfferScope, OfferType } from '@/api/marketingTypes';

export interface OfferForm {
  name: string;
  type: OfferType;
  percent_off: string;
  amount_off: string; // rupees
  max_discount: string; // rupees
  min_order_value: string; // rupees
  buy_qty: string;
  get_qty: string;
  applies_to: OfferScope;
  category: string;
  product_ids: string[];
  starts_at: string; // datetime-local, this device's time
  ends_at: string;
  /** New offers start switched off: nothing changes for shoppers until staff turn one on. */
  active: boolean;
  members_only: boolean;
  combine_with_coupon: boolean;
  priority: string;
}

export const EMPTY_OFFER: OfferForm = {
  name: '',
  type: 'percent',
  percent_off: '10',
  amount_off: '',
  max_discount: '',
  min_order_value: '',
  buy_qty: '2',
  get_qty: '1',
  applies_to: 'all',
  category: '',
  product_ids: [],
  starts_at: '',
  ends_at: '',
  active: false,
  members_only: false,
  combine_with_coupon: false,
  priority: '0',
};

const rupees = (paise: number | null | undefined, inr: number | null | undefined): string => {
  const v = inr ?? (paise != null ? paise / 100 : null);
  return v == null || v === 0 ? '' : String(v);
};

export function offerToForm(o: Offer): OfferForm {
  return {
    name: o.name,
    type: o.type,
    percent_off: o.percent_off != null ? String(o.percent_off) : '',
    amount_off: rupees(o.amount_off_paise, o.amount_off),
    max_discount: rupees(o.max_discount_paise, o.max_discount),
    min_order_value: rupees(o.min_order_value_paise, o.min_order_value),
    buy_qty: o.buy_qty != null ? String(o.buy_qty) : '',
    get_qty: o.get_qty != null ? String(o.get_qty) : '',
    applies_to: o.applies_to,
    category: o.category ?? '',
    product_ids: o.product_ids ?? [],
    starts_at: toLocalInput(o.starts_at),
    ends_at: toLocalInput(o.ends_at),
    active: o.active,
    members_only: !!o.members_only,
    combine_with_coupon: !!o.combine_with_coupon,
    priority: String(o.priority ?? 0),
  };
}

function whole(raw: string): number | null {
  const t = raw.trim();
  return /^\d+$/.test(t) ? Number(t) : null;
}

function rupeeProblem(raw: string, what: string, required: boolean): string | null {
  if (raw.trim() === '') return required ? `Enter ${what}.` : null;
  const p = parseRupees(raw);
  return p.ok ? null : `${what}: ${p.error}`;
}

/** Plain sentences for everything the server would refuse. Empty means the form can be sent. */
export function offerProblems(f: OfferForm): string[] {
  const out: string[] = [];
  const name = f.name.trim();
  if (!name) out.push('Give the offer a name. Shoppers see it at checkout.');
  else if (name.length > 60) out.push('The name can be at most 60 characters.');

  if (f.type === 'percent') {
    const n = whole(f.percent_off);
    if (n === null || n < 1 || n > 100) out.push('Percent off must be a whole number from 1 to 100.');
    const m = rupeeProblem(f.max_discount, 'The most it can take off', false);
    if (m) out.push(m);
  }
  if (f.type === 'amount') {
    const a = rupeeProblem(f.amount_off, 'The amount off', true);
    if (a) out.push(a);
  }
  if (f.type === 'buy_x_get_y') {
    const b = whole(f.buy_qty);
    const g = whole(f.get_qty);
    if (b === null || b < 1) out.push('Buy quantity must be a whole number, 1 or more.');
    if (g === null || g < 1) out.push('Free quantity must be a whole number, 1 or more.');
  }
  const min = rupeeProblem(f.min_order_value, 'The minimum order', false);
  if (min) out.push(min);

  if (f.applies_to === 'category' && !f.category.trim()) out.push('Choose the category this offer is for.');
  if (f.applies_to === 'product' && f.product_ids.length === 0) out.push('Pick at least one product.');

  if (f.starts_at && f.ends_at && new Date(f.ends_at).getTime() <= new Date(f.starts_at).getTime()) {
    out.push('The end must be after the start.');
  }
  const pr = f.priority.trim() === '' ? 0 : Number(f.priority);
  if (!Number.isInteger(pr) || pr < -1000 || pr > 1000) out.push('Priority must be a whole number from -1000 to 1000.');
  return out;
}

const toRupees = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw.trim().replace(/,/g, '')));

/** What the server is sent. `saved` is the offer being edited, if any. */
export function offerToInput(f: OfferForm, saved?: Offer | null): OfferInput {
  return {
    name: f.name.trim(),
    type: f.type,
    percent_off: f.type === 'percent' ? Number(f.percent_off) : null,
    amount_off: f.type === 'amount' ? toRupees(f.amount_off) : null,
    max_discount: f.type === 'percent' ? toRupees(f.max_discount) : null,
    min_order_value: toRupees(f.min_order_value) ?? 0,
    buy_qty: f.type === 'buy_x_get_y' ? Number(f.buy_qty) : null,
    get_qty: f.type === 'buy_x_get_y' ? Number(f.get_qty) : null,
    applies_to: f.applies_to,
    category: f.applies_to === 'category' ? f.category.trim() : null,
    product_ids: f.applies_to === 'product' ? f.product_ids : [],
    starts_at: fromLocalInput(f.starts_at, saved?.starts_at),
    ends_at: fromLocalInput(f.ends_at, saved?.ends_at),
    active: f.active,
    members_only: f.members_only,
    combine_with_coupon: f.combine_with_coupon,
    priority: f.priority.trim() === '' ? 0 : Number(f.priority),
  };
}

/** "10% off", "₹50 off", "Buy 2, get 1 free". */
export function offerReward(o: Pick<Offer, 'type' | 'percent_off' | 'amount_off_paise' | 'max_discount_paise' | 'buy_qty' | 'get_qty'>): string {
  if (o.type === 'percent') {
    const cap = o.max_discount_paise ? ` (up to ${formatPaise(o.max_discount_paise)})` : '';
    return `${o.percent_off ?? 0}% off${cap}`;
  }
  if (o.type === 'amount') return `${formatPaise(o.amount_off_paise ?? 0)} off`;
  return `Buy ${o.buy_qty ?? 0}, get ${o.get_qty ?? 0} free`;
}

export type OfferState = 'live' | 'scheduled' | 'ended' | 'off';

/** Whether shoppers can get this offer right now. */
export function offerState(o: Pick<Offer, 'active' | 'starts_at' | 'ends_at'>, now: Date = new Date()): OfferState {
  if (!o.active) return 'off';
  if (o.starts_at && serverTime(o.starts_at).getTime() > now.getTime()) return 'scheduled';
  if (o.ends_at && serverTime(o.ends_at).getTime() <= now.getTime()) return 'ended';
  return 'live';
}

export const OFFER_STATE_LABEL: Record<OfferState, string> = {
  live: 'Live now',
  scheduled: 'Starts later',
  ended: 'Ended',
  off: 'Switched off',
};
