// Round 2 store features: automatic offers, delivery areas, bulk update, email wording,
// newsletters, cart reminders and visitor tracking. Shapes follow the round 2 contract.

// ---------- automatic offers ----------
export type OfferType = 'percent' | 'amount' | 'buy_x_get_y';
export type OfferScope = 'all' | 'category' | 'product';

export interface Offer {
  id: string;
  name: string;
  type: OfferType;
  percent_off?: number | null;
  amount_off_paise?: number | null;
  amount_off?: number | null;
  max_discount_paise?: number | null;
  max_discount?: number | null;
  min_order_value_paise: number;
  min_order_value?: number;
  buy_qty?: number | null;
  get_qty?: number | null;
  applies_to: OfferScope;
  category?: string | null;
  product_ids: string[];
  starts_at?: string | null;
  ends_at?: string | null;
  active: boolean;
  members_only: boolean;
  combine_with_coupon: boolean;
  priority: number;
  orders_count?: number;
  created_at?: string;
  updated_at?: string;
}

/** Rupee inputs; the server converts to paise. */
export interface OfferInput {
  name: string;
  type: OfferType;
  percent_off: number | null;
  amount_off: number | null;
  max_discount: number | null;
  min_order_value: number;
  buy_qty: number | null;
  get_qty: number | null;
  applies_to: OfferScope;
  category: string | null;
  product_ids: string[];
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
  members_only: boolean;
  combine_with_coupon: boolean;
  priority: number;
}

// ---------- delivery areas ----------
export interface DeliveryArea {
  name: string;
  pincode_prefixes: string[];
  flat_fee_paise: number;
  flat_fee?: number;
  /** null = the store-wide threshold applies. */
  free_shipping_threshold_paise: number | null;
  free_shipping_threshold?: number | null;
  transit: string | null;
}

/** What a settings PATCH takes for one area: rupees. */
export interface DeliveryAreaInput {
  name: string;
  pincode_prefixes: string[];
  flat_fee: number;
  free_shipping_threshold: number | null;
  transit: string | null;
}

// ---------- bulk price and stock ----------
export interface BulkChange {
  field: string;
  from: string | number | null;
  to: string | number | null;
}

export interface BulkPreviewRow {
  line: number;
  sku_code: string;
  name?: string | null;
  changes: BulkChange[];
  error: string | null;
}

export interface BulkPreview {
  rows: BulkPreviewRow[];
  changed: number;
  errors: number;
}

export interface BulkApplyResult {
  applied: number;
  failed: { line: number; sku_code: string; error: string }[];
}

// ---------- email wording ----------
export interface EmailText {
  event: string;
  label: string;
  subject: string | null;
  note: string | null;
  default_subject: string;
}

export interface EmailPreview {
  subject: string;
  html: string;
}

// ---------- newsletters ----------
export type NewsletterStatus = 'draft' | 'sending' | 'sent' | 'cancelled';

export interface Newsletter {
  id: string;
  subject: string;
  body: string;
  button_label: string | null;
  button_href: string | null;
  status: NewsletterStatus;
  recipients: number;
  sent: number;
  failed: number;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface NewsletterInput {
  subject: string;
  body: string;
  button_label: string | null;
  button_href: string | null;
}

export interface NewsletterAudience {
  count: number;
  daily_limit: number;
  sent_today: number;
}

// ---------- marketing switches and tracking ----------
export interface MarketingSettings {
  cart_email: boolean;
  cart_email_after_hours: number;
  daily_limit: number;
}

export interface TrackingIds {
  ga_measurement_id: string | null;
  meta_pixel_id: string | null;
}
