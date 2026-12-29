// The coupon form: what it shows for a saved coupon, and what it sends back.
import { fromLocalInput, toLocalInput } from '@/lib/format';
import type { Coupon, CouponInput, CouponScope, CouponType } from '@/api/types';

export interface CouponForm {
  code: string;
  type: CouponType;
  percent_off: string;
  amount_off: string; // INR
  max_discount: string; // INR
  min_order_value: string; // INR
  applies_to: CouponScope;
  category: string;
  product_ids: string; // comma-separated
  starts_at: string; // datetime-local, this device's time
  ends_at: string; // datetime-local, this device's time
  usage_limit: string;
  usage_limit_per_customer: string;
  active: boolean;
  members_only: boolean;
  description: string;
}

export const EMPTY_COUPON: CouponForm = {
  code: '',
  type: 'percent',
  percent_off: '10',
  amount_off: '',
  max_discount: '',
  min_order_value: '',
  applies_to: 'all',
  category: '',
  product_ids: '',
  starts_at: '',
  ends_at: '',
  usage_limit: '',
  usage_limit_per_customer: '',
  active: true,
  members_only: false,
  description: '',
};

export function couponToForm(c: Coupon): CouponForm {
  // Prefer the view's INR companions; fall back to deriving from paise.
  const amountOff = c.amount_off ?? (c.amount_off_paise != null ? c.amount_off_paise / 100 : null);
  const maxDiscount = c.max_discount ?? (c.max_discount_paise != null ? c.max_discount_paise / 100 : null);
  const minOrder = c.min_order_value ?? (c.min_order_value_paise ? c.min_order_value_paise / 100 : 0);
  return {
    code: c.code,
    type: c.type,
    percent_off: c.percent_off != null ? String(c.percent_off) : '',
    amount_off: amountOff != null ? String(amountOff) : '',
    max_discount: maxDiscount != null ? String(maxDiscount) : '',
    min_order_value: minOrder ? String(minOrder) : '',
    applies_to: c.applies_to,
    category: c.category ?? '',
    product_ids: (c.product_ids ?? []).join(', '),
    starts_at: toLocalInput(c.starts_at),
    ends_at: toLocalInput(c.ends_at),
    usage_limit: c.usage_limit != null ? String(c.usage_limit) : '',
    usage_limit_per_customer: c.usage_limit_per_customer != null ? String(c.usage_limit_per_customer) : '',
    active: c.active,
    members_only: !!c.members_only,
    description: c.description ?? '',
  };
}

/** What the server is sent. `saved` is the coupon being edited, if any. */
export function couponToInput(f: CouponForm, saved?: Coupon | null): CouponInput {
  // Coupon endpoints speak INR on input; the backend converts to paise.
  return {
    code: f.code.trim().toUpperCase(),
    type: f.type,
    percent_off: f.type === 'percent' ? Number(f.percent_off) || 0 : null,
    amount_off: f.type === 'fixed' ? Number(f.amount_off) : null,
    max_discount: f.type === 'percent' && f.max_discount !== '' ? Number(f.max_discount) : null,
    min_order_value: f.min_order_value === '' ? 0 : Number(f.min_order_value),
    applies_to: f.applies_to,
    category: f.applies_to === 'category' ? f.category.trim() || null : null,
    product_ids: f.applies_to === 'product' ? f.product_ids.split(',').map((s) => s.trim()).filter(Boolean) : [],
    starts_at: fromLocalInput(f.starts_at, saved?.starts_at),
    ends_at: fromLocalInput(f.ends_at, saved?.ends_at),
    usage_limit: f.usage_limit === '' ? null : Number(f.usage_limit),
    usage_limit_per_customer: f.usage_limit_per_customer === '' ? null : Number(f.usage_limit_per_customer),
    active: f.active,
    members_only: f.members_only,
    description: f.description.trim() || null,
  };
}
