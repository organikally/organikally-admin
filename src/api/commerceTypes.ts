// Shapes of the staff endpoints added for the commerce lifecycle build
// (COMMERCE_API sections 6.2, 6.3, 7.1, 11.4, 11.6 and 12). They mirror what the server
// returns today, field for field. Money is integer paise (`*_paise`).

// ---------- Setup checklist (6.2) ----------
export interface HealthItem {
  key: string;
  label: string;
  ok: boolean;
  /** Amber: working, but worth fixing. It comes with `ok: false` and `critical: false`. */
  status: 'green' | 'amber' | 'red';
  /** A red critical row means the store cannot safely take real orders. */
  critical: boolean;
  detail: string;
  mode?: 'live' | 'test' | 'none';
  pincodes?: number;
  prefixes?: number;
  missing?: string[];
}

export interface HealthChecks {
  ready: boolean;
  all_green: boolean;
  production: boolean;
  items: HealthItem[];
}

// ---------- Reserved-stock recount (6.3) ----------
export interface RecountStockRow {
  inventory_id: string;
  warehouse_id: string;
  sku_id: string;
  sku_name: string | null;
  qty_available: number;
  qty_reserved: number;
  expected_store: number;
  expected_field_sales: number;
  expected_reserved: number;
  /** Positive: held for nobody. Negative: orders hold more than the row says. */
  drift: number;
  release_failures: number;
  from_ended_orders: number;
  /** Touched in the last 5 minutes: left alone. */
  recent: boolean;
  fixable: boolean;
}

export interface RecountCoupon {
  coupon_code: string;
  used_count: number;
  real_redemptions: number;
  drift: number;
}

export interface RecountEndedOrder {
  order_id: string;
  code: string;
  status: string;
  units: number;
}

export interface RecountWalletDebit {
  ledger_id: string;
  customer_id: string;
  coins: number;
  store_order_id: string | null;
  problem: string;
  at: string;
}

export interface RecountReport {
  dry_run: true;
  warehouse_id: string | null;
  ended_orders_still_holding: RecountEndedOrder[];
  stock: RecountStockRow[];
  stock_fixable: number;
  coupons: RecountCoupon[];
  wallet_debits_without_order: RecountWalletDebit[];
  /** Identifies exactly this picture. Sent back to confirm it. */
  digest: string;
  note: string;
}

export interface RecountResult {
  dry_run: false;
  stock_fixed: { sku_id: string; from: number; to: number }[];
  coupons_fixed: RecountCoupon[];
  skipped: { sku_id?: string; coupon_code?: string; why: string }[];
  wallet_debits_without_order: RecountWalletDebit[];
}

// ---------- Privacy requests (11.4) ----------
export type PrivacyKind = 'delete' | 'export';
export type PrivacyStatus = 'pending' | 'done' | 'rejected' | 'withdrawn';
export type PrivacySource = 'account' | 'public_form';

export interface PrivacyRequestRow {
  id: string;
  kind: PrivacyKind;
  status: PrivacyStatus;
  source: PrivacySource;
  email: string;
  customer_id: string | null;
  customer_status: string | null;
  identity_verified: boolean;
  created_at: string;
  due_at: string;
  overdue: boolean;
  handled_by: string | null;
  handled_at: string | null;
  note: string | null;
  result: Record<string, unknown> | null;
}

export interface ErasurePreview {
  already_erased: boolean;
  /** Plain-words reasons the account cannot be closed yet. Empty means it can. */
  blockers: string[];
  kept_for_tax: { orders: number; invoices_and_credit_notes: number; note: string };
  will_be_removed: {
    saved_addresses: number;
    profile_name_email_phone: boolean;
    reviews_made_anonymous: number;
    support_tickets_made_anonymous: number;
    phone_app_devices: number;
  };
  coins_that_will_be_lost: number;
  active_membership: boolean;
}

export interface PrivacyRequestDetail extends PrivacyRequestRow {
  /** Only for a deletion that has an account. */
  erasure_preview?: ErasurePreview;
}

export interface PrivacyList {
  items: PrivacyRequestRow[];
  total: number;
  page: number;
  page_size: number;
  pending_count: number;
}

// ---------- Stock book (12.1) ----------
export interface StockRow {
  id: string;
  sku_id: string;
  sku_code: string | null;
  sku_name: string | null;
  pack_size: string | null;
  warehouse_id: string;
  warehouse_name: string | null;
  qty_available: number;
  qty_reserved: number;
  sellable: number;
  reorder_level: number;
  low_stock: boolean;
  bin_note: string | null;
  updated_at: string | null;
}

export type MovementType =
  | 'reserve'
  | 'release'
  | 'sale'
  | 'ship'
  | 'cancel'
  | 'return'
  | 'receive'
  | 'adjust'
  | 'recount'
  | 'opening';

export interface StockMovement {
  id: string;
  at: string;
  type: MovementType | string;
  sku_id: string;
  sku_code: string | null;
  sku_name: string | null;
  warehouse_id: string;
  warehouse_name: string | null;
  qty_available_delta: number;
  qty_reserved_delta: number;
  available_after: number;
  reserved_after: number;
  reference_type: string | null;
  reference_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  reason: string | null;
  supplier: string | null;
  batch: string | null;
  expiry: string | null;
  note: string | null;
}

export interface StockItemBody {
  name: string;
  mrp: number; // rupees
  pack_size?: string;
  category?: string;
  unit?: string;
  hsn?: string;
  gst_rate_percent?: number;
  code?: string;
  warehouse_id?: string;
  qty?: number;
  reorder_level?: number;
  bin_note?: string;
}

export interface StockItemCreated {
  sku: {
    id: string;
    code: string;
    name: string;
    category: string | null;
    pack_size: string | null;
    unit: string | null;
    mrp: number;
    hsn: string | null;
    gst_rate_percent: number | null;
    active: boolean;
  };
  stock: StockRow | null;
}

export interface WarehouseBody {
  name: string;
  address?: string;
  pincode?: string;
  make_default?: boolean;
}

export interface WarehouseCreated {
  id: string;
  name: string;
  code: string;
  address: string | null;
  pincode: string | null;
  is_default: boolean;
  warning: string | null;
}

export interface ReceiveBody {
  sku_id: string;
  /** One per delivery. Sending the same id again changes nothing, so a retry cannot count twice. */
  request_id?: string;
  qty: number;
  warehouse_id?: string;
  supplier?: string;
  batch?: string;
  expiry?: string; // YYYY-MM-DD
  note?: string;
  bin_note?: string;
}

export type AdjustBody =
  | { type: 'delta'; delta: number; reason: string; sku_id?: string; warehouse_id?: string; note?: string }
  | { type: 'recount'; counted_qty: number; reason: string; sku_id?: string; warehouse_id?: string; note?: string };

// ---------- GST register (12.2) ----------
export interface GstBucket {
  count: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
}

export interface GstRateRow {
  rate_bps: number;
  taxable_paise: number;
  tax_paise: number;
  total_paise: number;
}

export interface BlockedOrder {
  order_code: string;
  missing?: string[];
  [k: string]: unknown;
}

export interface GstSummary {
  period: string;
  invoices: GstBucket;
  credit_notes: GstBucket;
  /** Credit notes already counted as minus. */
  net: GstBucket;
  by_rate: GstRateRow[];
  orders_blocked_from_invoicing: BlockedOrder[];
  orders_waiting_for_invoice: number;
  warnings: string[];
}

// ---------- Razorpay settlements (12.3) ----------
export type SettlementState = 'matched' | 'amount_mismatch' | 'unmatched' | 'other';

export interface SettlementImportResult {
  source: string;
  rows: number;
  inserted: number;
  updated: number;
  unchanged: number;
  matched: number;
  amount_mismatch: number;
  unmatched: number;
  other: number;
  settlements: { settlement_id: string; net_paise: number; row_count: number }[];
  lines_in_file: number;
  amount_unit: 'rupees' | 'paise';
  columns: string[];
  skipped_not_yet_settled: number;
  skipped_unreadable: number;
  errors: string[];
}

export interface SettlementRow {
  settlement_id: string;
  utr: string | null;
  settled_at: string | null;
  row_count: number;
  payments_paise: number;
  refunds_paise: number;
  fee_paise: number;
  tax_paise: number;
  net_paise: number;
  unmatched_rows: number;
  mismatch_rows: number;
}

export interface SettlementLine {
  settlement_id: string;
  type: string;
  entity_id: string;
  payment_id: string | null;
  utr: string | null;
  settled_at: string | null;
  amount_paise: number;
  fee_paise: number;
  tax_paise: number;
  net_paise: number;
  match_state: SettlementState;
  match_note: string | null;
  store_order_id: string | null;
  store_order_code: string | null;
}

export interface SettlementDetail {
  settlement_id: string;
  utr: string | null;
  settled_at: string | null;
  payments_paise: number;
  refunds_paise: number;
  fee_paise: number;
  tax_paise: number;
  net_paise: number;
  rows: SettlementLine[];
}

export interface SettlementPayments {
  counts: Record<string, number>;
  in_razorpay_not_matched: SettlementLine[];
  captured_not_in_any_settlement: {
    order_id: string;
    order_code: string | null;
    payment_id: string;
    paid_on: string;
    total_paise: number;
    payment_status: string | null;
  }[];
  captured_not_in_any_settlement_total: number;
  grace_days: number;
  note: string;
}

export interface OrderSettlement {
  settlement_id: string;
  utr: string | null;
  settled_at: string | null;
  fee_paise: number;
  tax_paise: number;
  match_state: SettlementState;
  refunds: SettlementLine[];
}

// ---------- Order data (12.4) ----------
export interface ShippingWeight {
  suggested_weight_grams: number;
  items_weight_grams: number;
  packaging_allowance_grams: number;
  complete: boolean;
  basis: 'items' | 'partial' | 'fallback';
  products_without_weight: string[];
  lines: { name: string; qty: number; weight_grams_each: number | null }[];
}

export interface DeliveryAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
}

export interface PackingSlip {
  order_code: string;
  order_id: string;
  placed_at: string;
  status: string;
  items: { name: string; qty: number; pack_size: string | null; sku_code: string | null; bin_note: string | null }[];
  address: DeliveryAddress;
  customer_note: string | null;
  /** The automatic offer on this order, so a packer knows to add free units. */
  offer_name?: string | null;
  courier: string | null;
  awb: string | null;
  courier_label_url: string | null;
  invoice_number: string | null;
}

export interface ParcelLabel {
  order_code: string;
  order_id: string;
  address: DeliveryAddress;
  courier: string | null;
  awb: string | null;
  courier_label_url: string | null;
  barcode_value: string;
  paper: string;
}

export interface PickListGroup {
  sku_id: string;
  name: string;
  pack_size: string | null;
  sku_code: string | null;
  bin_note: string | null;
  total_qty: number;
  orders: { order_code: string; qty: number }[];
}

export interface PickList {
  order_count: number;
  items: PickListGroup[];
  total_units: number;
  skipped: { order_code: string; status: string }[];
}

export interface DailyDay {
  date: string;
  orders: number;
  revenue_paise: number;
  refunds_paise: number;
  net_paise: number;
  aov_paise: number;
  by_category: Record<string, { units: number; sales_paise: number }>;
  by_state: Record<string, { orders: number; revenue_paise: number }>;
}

export interface DailyReport {
  from: string;
  to: string;
  timezone: string;
  days: DailyDay[];
  totals: { orders: number; revenue_paise: number; refunds_paise: number; net_paise: number; aov_paise: number };
}

export type DailyBreakdown = 'none' | 'category' | 'state';

export interface InvoiceEmailResult {
  queued: boolean;
  messages: { channel: string; status: string }[];
}

export interface StoreCategory {
  name: string;
  count: number;
}
