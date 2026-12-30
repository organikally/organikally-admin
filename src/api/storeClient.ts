// Typed STORE-admin API client (STORE_CONTRACT.md §6 + §6.9 DTOs).
// Mounted under /admin/store/**; reuses the same request()/newIdempotencyKey()
// helpers + Paginated<T> envelope as the Field-Sales client (§7.4).
import type { BulkResult } from '@/lib/bulk';
import { request, requestBlob, newIdempotencyKey } from './http';
import type {
  AdjustBody,
  DailyBreakdown,
  DailyReport,
  GstSummary,
  HealthChecks,
  InvoiceEmailResult,
  MovementType,
  OrderSettlement,
  PackingSlip,
  ParcelLabel,
  PickList,
  PrivacyList,
  PrivacyRequestDetail,
  PrivacyRequestRow,
  ReceiveBody,
  RecountReport,
  RecountResult,
  SettlementDetail,
  SettlementImportResult,
  SettlementPayments,
  SettlementRow,
  ShippingWeight,
  StockItemBody,
  StockItemCreated,
  StockMovement,
  StockRow,
  StoreCategory,
  WarehouseBody,
  WarehouseCreated,
} from './commerceTypes';
import type { WebsiteContent, WebsiteContentPatch } from './websiteTypes';
import type {
  BulkApplyResult,
  BulkPreview,
  EmailPreview,
  EmailText,
  MarketingSettings,
  Newsletter,
  NewsletterAudience,
  NewsletterInput,
  Offer,
  OfferInput,
} from './marketingTypes';
import type {
  HistoryEntry,
  AttentionItem,
  AttentionResponse,
  AttentionSeverity,
  BusinessSettings,
  CourierLabel,
  CourierStatus,
  DisputeAdmin,
  FeedbackAdmin,
  FeedbackStats,
  InvoiceIssued,
  ShipmentList,
  ShipmentQuery,
  InvoiceListQuery,
  InvoiceReadiness,
  IssuePendingResult,
  MessageListQuery,
  MessageStats,
  OrderDocuments,
  ReconciliationRun,
  ReconciliationSummary,
  ReplayResult,
  ReturnListQuery,
  StoreDocument,
  StoreMessageFull,
  StoreMessageRow,
  StoreReturnAdmin,
  TicketAdmin,
  TicketListQuery,
  TicketStatus,
  Coupon,
  CouponInput,
  CustomerAdmin,
  CustomerStatus,
  MembershipAdmin,
  MembershipAnalytics,
  MembershipPlanAdmin,
  MembershipPlanInput,
  MembershipStatus,
  Paginated,
  PaymentStatus,
  PushCampaignAdmin,
  PushCampaignInput,
  PushDeviceAdmin,
  RecipeAdmin,
  RecipeInput,
  RecipeStatus,
  ReviewStatus,
  StockAlertAdmin,
  StockAlertStatus,
  StoreAnalyticsSummary,
  StoreConfig,
  StoreConfigInput,
  StoreOrderAdmin,
  StoreOrderStatus,
  StoreProductAdmin,
  StoreProductFlagsInput,
  StoreProductInput,
  StoreProductStatus,
  StoreReviewAdmin,
  WalletAdmin,
  Address,
  ParcelEvent,
} from './types';

const P = '/admin/store';

// ---------- Products (store_products_manage, §6.1) ----------
export interface StoreProductListQuery {
  status?: StoreProductStatus;
  q?: string;
  category?: string;
  featured?: boolean;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storeProducts = {
  list: (q?: StoreProductListQuery) =>
    request<Paginated<StoreProductAdmin>>(`${P}/products`, { query: q }),
  get: (id: string) => request<StoreProductAdmin>(`${P}/products/${id}`),
  create: (body: StoreProductInput) =>
    request<StoreProductAdmin>(`${P}/products`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
    }),
  update: (id: string, body: Partial<StoreProductInput>) =>
    request<StoreProductAdmin>(`${P}/products/${id}`, { method: 'PATCH', body }),
  publish: (id: string) =>
    request<StoreProductAdmin>(`${P}/products/${id}/publish`, { method: 'POST' }),
  unpublish: (id: string) =>
    request<StoreProductAdmin>(`${P}/products/${id}/unpublish`, { method: 'POST' }),
  archive: (id: string) =>
    request<StoreProductAdmin>(`${P}/products/${id}`, { method: 'DELETE' }),
  bulk: (action: 'publish' | 'unpublish', ids: string[]) =>
    request<BulkResult>(`${P}/products/bulk`, { method: 'POST', body: { action, ids }, timeoutMs: 120_000 }),
  flags: (id: string, body: StoreProductFlagsInput) =>
    request<StoreProductAdmin>(`${P}/products/${id}/flags`, { method: 'POST', body }),
};

// ---------- Recipes (store_products_manage, RECIPES_CONTRACT §3) ----------
export interface StoreRecipeListQuery {
  status?: RecipeStatus;
  type?: string;
  q?: string;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storeRecipes = {
  list: (q?: StoreRecipeListQuery) =>
    request<Paginated<RecipeAdmin>>(`${P}/recipes`, { query: q }),
  get: (id: string) => request<RecipeAdmin>(`${P}/recipes/${id}`),
  create: (body: RecipeInput) =>
    request<RecipeAdmin>(`${P}/recipes`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
    }),
  update: (id: string, body: Partial<RecipeInput>) =>
    request<RecipeAdmin>(`${P}/recipes/${id}`, { method: 'PATCH', body }),
  publish: (id: string) =>
    request<RecipeAdmin>(`${P}/recipes/${id}/publish`, { method: 'POST' }),
  unpublish: (id: string) =>
    request<RecipeAdmin>(`${P}/recipes/${id}/unpublish`, { method: 'POST' }),
  remove: (id: string) => request<RecipeAdmin>(`${P}/recipes/${id}`, { method: 'DELETE' }),
};

// ---------- Reviews (store_products_manage, REVIEWS_CONTRACT §4) ----------
export interface StoreReviewListQuery {
  status?: ReviewStatus;
  q?: string;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storeReviews = {
  list: (q?: StoreReviewListQuery) =>
    request<Paginated<StoreReviewAdmin>>(`${P}/reviews`, { query: q }),
  approve: (id: string) =>
    request<StoreReviewAdmin>(`${P}/reviews/${id}/approve`, {
      method: 'POST',
      idempotencyKey: newIdempotencyKey(),
    }),
  approveMany: (ids: string[]) =>
    request<BulkResult>(`${P}/reviews/bulk`, {
      method: 'POST',
      body: { action: 'approve', ids },
      timeoutMs: 120_000,
    }),
  reject: (id: string, note?: string) =>
    request<StoreReviewAdmin>(`${P}/reviews/${id}/reject`, {
      method: 'POST',
      body: { note },
      idempotencyKey: newIdempotencyKey(),
    }),
  remove: (id: string) => request<StoreReviewAdmin>(`${P}/reviews/${id}`, { method: 'DELETE' }),
};

// ---------- Orders & fulfillment (store_orders_manage, §6.2) ----------
/** The order-list group for every order still waiting for the customer's money. */
export const AWAITING_PAYMENT = 'awaiting_payment' as const;

export interface StoreOrderListQuery {
  /** An exact status, or `awaiting_payment` (pending_payment, created and payment_failed together). */
  status?: StoreOrderStatus | typeof AWAITING_PAYMENT;
  payment_status?: PaymentStatus;
  q?: string;
  customer_id?: string;
  from?: string;
  to?: string;
  needs_reconciliation?: boolean;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export interface ShipInput {
  courier: string;
  awb: string;
  tracking_url?: string;
}

export const storeOrders = {
  list: (q?: StoreOrderListQuery) =>
    request<Paginated<StoreOrderAdmin>>(`${P}/orders`, { query: q }),
  get: (id: string) => request<StoreOrderAdmin>(`${P}/orders/${id}`),
  bulk: (action: 'pack' | 'deliver', ids: string[]) =>
    request<BulkResult>(`${P}/orders/bulk`, { method: 'POST', body: { action, ids }, timeoutMs: 180_000 }),
  // Packing also issues the GST invoice, so it can outlast the 30-second default. A request the
  // browser gave up on may still finish on the server; the screens treat that as "check first".
  pack: (id: string) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/pack`, {
      method: 'POST',
      idempotencyKey: newIdempotencyKey(),
      timeoutMs: 60_000,
    }),
  ship: (id: string, body: ShipInput) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/ship`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
      timeoutMs: 60_000,
    }),
  deliver: (id: string) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/deliver`, {
      method: 'POST',
      idempotencyKey: newIdempotencyKey(),
      timeoutMs: 60_000,
    }),
  // A paid order is cancelled by refunding it: the server looks the payment up at Razorpay and then
  // asks for the refund (20 s each), so the default 30 s would give up on a cancel that is still working.
  cancel: (id: string, reason: string) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/cancel`, {
      method: 'POST',
      body: { reason },
      idempotencyKey: newIdempotencyKey(),
      timeoutMs: 60_000,
    }),
  // `refundKey` goes out as X-Refund-Idempotency (COMMERCE_API 0). A repeat with
  // the same key returns the first refund instead of making a second one. Leave
  // it out to resume a refund whose answer was lost: the server finds it itself.
  refund: (
    id: string,
    body: { amount_paise?: number; reason?: string; expected_amount_paise?: number },
    refundKey?: string,
  ) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/refund`, {
      method: 'POST',
      body,
      headers: refundKey ? { 'X-Refund-Idempotency': refundKey } : undefined,
      timeoutMs: 60_000,
    }),
  parcelUpdate: (
    id: string,
    body: { event: ParcelEvent; reason?: string; location?: string; note?: string; restock?: boolean },
  ) => request<StoreOrderAdmin>(`${P}/orders/${id}/parcel-update`, { method: 'POST', body, timeoutMs: 60_000 }),
  sendAgain: (id: string) => request<StoreOrderAdmin>(`${P}/orders/${id}/send-again`, { method: 'POST', timeoutMs: 60_000 }),
  changeAddress: (id: string, body: Address) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/address`, { method: 'PATCH', body }),
  complaint: (id: string, body: { channel: string; category: string; subject: string; body: string }) =>
    request<{ id: string; code: string }>(`${P}/orders/${id}/complaint`, { method: 'POST', body }),
  markReturned: (id: string, restock: boolean) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/mark-returned`, {
      method: 'POST',
      body: { restock },
    }),
  // Without a weight the server works one out (items plus the packaging allowance).
  bookCourier: (id: string, weight_grams?: number) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/book-courier`, {
      method: 'POST',
      body: weight_grams === undefined ? {} : { weight_grams },
      timeoutMs: 60_000,
    }),
  // Cancels the booking with the courier. Only before pickup. The order goes back to packed.
  cancelBooking: (id: string, reason?: string) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/cancel-booking`, {
      method: 'POST',
      body: reason ? { reason } : {},
      timeoutMs: 60_000,
    }),
  // Asks the parcel's own courier for its latest scans now.
  refreshTracking: (id: string) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/refresh-tracking`, { method: 'POST', timeoutMs: 60_000 }),
  courierLabel: (id: string) => request<CourierLabel>(`${P}/orders/${id}/courier-label`, { timeoutMs: 60_000 }),
  shippingWeight: (id: string) => request<ShippingWeight>(`${P}/orders/${id}/shipping-weight`),
  packingSlip: (id: string) => request<PackingSlip>(`${P}/orders/${id}/packing-slip`),
  label: (id: string) => request<ParcelLabel>(`${P}/orders/${id}/label`),
  pickList: (q: { ids?: string[]; status?: string }) =>
    request<PickList>(`${P}/orders/pick-list`, {
      query: { ids: q.ids?.length ? q.ids.join(',') : undefined, status: q.status },
    }),
  // The orders as a spreadsheet file. Dates are India dates. Written to the audit log.
  exportCsv: (q: { from?: string; to?: string; status?: string; payment_status?: string }) =>
    requestBlob(`${P}/orders/export.csv`, { query: q, timeoutMs: 120_000 }),
  // Emails the customer a fresh invoice link. 409 without an invoice, 429 after 5 an hour.
  emailInvoice: (id: string) =>
    request<InvoiceEmailResult>(`${P}/orders/${id}/invoice/email`, { method: 'POST' }),
  resolveReconciliation: (id: string, note?: string) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/resolve-reconciliation`, {
      method: 'POST',
      body: { note: note || undefined },
    }),
  documents: (id: string) => request<OrderDocuments>(`${P}/orders/${id}/documents`),
  issueInvoice: (id: string, place_of_supply_state_code?: string) =>
    request<InvoiceIssued>(`${P}/orders/${id}/invoice`, {
      method: 'POST',
      body: place_of_supply_state_code ? { place_of_supply_state_code } : {},
      timeoutMs: 60_000,
    }),
};

// ---------- Shipments: every parcel at a glance ----------
export const storeShipments = {
  list: (q?: ShipmentQuery) => request<ShipmentList>(`${P}/shipments`, { query: { ...q } }),
};

// ---------- Returns and replacements (store_orders_manage, COMMERCE_API 2.2) ----------
export interface ReturnRefundBody {
  lines?: { sku_id: string; qty: number }[];
  include_shipping?: boolean;
  reason?: string;
  /** The amount the person confirmed on screen. A different amount is a 409 and nothing is refunded. */
  expected_amount_paise?: number;
}

export const storeReturns = {
  list: (q?: ReturnListQuery) =>
    request<Paginated<StoreReturnAdmin>>(`${P}/returns`, { query: q }),
  get: (id: string) => request<StoreReturnAdmin>(`${P}/returns/${id}`),
  approve: (
    id: string,
    body: { note?: string; pickup_courier?: string; pickup_awb?: string },
  ) => request<StoreReturnAdmin>(`${P}/returns/${id}/approve`, { method: 'POST', body }),
  reject: (id: string, reason: string) =>
    request<StoreReturnAdmin>(`${P}/returns/${id}/reject`, { method: 'POST', body: { reason } }),
  received: (id: string, body: { restock: boolean; note?: string }) =>
    request<StoreReturnAdmin>(`${P}/returns/${id}/received`, { method: 'POST', body }),
  refund: (id: string, body: ReturnRefundBody, refundKey?: string) =>
    request<StoreReturnAdmin>(`${P}/returns/${id}/refund`, {
      method: 'POST',
      body,
      headers: refundKey ? { 'X-Refund-Idempotency': refundKey } : undefined,
      timeoutMs: 60_000,
    }),
  replace: (id: string, note?: string) =>
    request<StoreReturnAdmin>(`${P}/returns/${id}/replace`, {
      method: 'POST',
      body: { note: note || undefined },
      timeoutMs: 60_000,
    }),
};

// ---------- Support tickets and delivery feedback (COMMERCE_API 2.3) ----------
export const storeTickets = {
  list: (q?: TicketListQuery) => request<Paginated<TicketAdmin>>(`${P}/tickets`, { query: q }),
  get: (id: string) => request<TicketAdmin>(`${P}/tickets/${id}`),
  reply: (id: string, body: { body: string; internal?: boolean; status?: TicketStatus }) =>
    request<TicketAdmin>(`${P}/tickets/${id}/reply`, { method: 'POST', body }),
  setStatus: (id: string, status: TicketStatus) =>
    request<TicketAdmin>(`${P}/tickets/${id}/status`, { method: 'POST', body: { status } }),
  assign: (id: string, user_id: string | null) =>
    request<TicketAdmin>(`${P}/tickets/${id}/assign`, { method: 'POST', body: { user_id } }),
};

export const storeFeedback = {
  list: (q?: {
    rating?: number;
    max_rating?: number;
    reviewed?: boolean;
    page?: number;
    page_size?: number;
  }) => request<Paginated<FeedbackAdmin>>(`${P}/feedback`, { query: q }),
  stats: () => request<FeedbackStats>(`${P}/feedback/stats`),
  review: (id: string) =>
    request<FeedbackAdmin>(`${P}/feedback/${id}/review`, { method: 'POST' }),
};

// ---------- Needs-attention queue, courier (COMMERCE_API 2.4) ----------
export const storeAttention = {
  list: (q?: { severity?: AttentionSeverity; kind?: string }) =>
    request<AttentionResponse>(`${P}/attention`, { query: q }),
  replay: (eventId: string, force = false) =>
    request<ReplayResult>(`${P}/attention/events/${encodeURIComponent(eventId)}/replay`, {
      method: 'POST',
      query: { force: force ? true : undefined },
      timeoutMs: 60_000,
    }),
  courier: () => request<CourierStatus>(`${P}/courier`),
};
export type { AttentionItem };

// ---------- Disputes and reconciliation (COMMERCE_API 2.5) ----------
export const storeDisputes = {
  list: (q?: { status?: string; page?: number; page_size?: number }) =>
    request<Paginated<DisputeAdmin>>(`${P}/disputes`, { query: q }),
};

export const storeReconciliation = {
  summary: () => request<ReconciliationSummary>(`${P}/reconciliation/summary`),
  // Dry run: lists what a recount would change and changes nothing.
  recountPreview: () => request<RecountReport>(`${P}/reconciliation/recount-stock`, { timeoutMs: 60_000 }),
  // Applies exactly the previewed picture. 422 without a digest, 409 if the picture changed since.
  recountApply: (digest: string) =>
    request<RecountResult>(`${P}/reconciliation/recount-stock`, {
      method: 'POST',
      body: { confirm: true, digest },
      timeoutMs: 120_000,
    }),
  // Asks Razorpay about every stuck order, refund and event: can take a while.
  run: () =>
    request<ReconciliationRun>(`${P}/reconciliation/run`, { method: 'POST', timeoutMs: 180_000 }),
};

// ---------- GST invoices and credit notes (COMMERCE_API 2.8) ----------
export const storeInvoices = {
  list: (q?: InvoiceListQuery) => request<Paginated<StoreDocument>>(`${P}/invoices`, { query: q }),
  readiness: () => request<InvoiceReadiness>(`${P}/invoices/readiness`),
  // Uses today's date and the next number: late for goods that already left.
  issuePending: (limit: number) =>
    request<IssuePendingResult>(`${P}/invoices/issue-pending`, {
      method: 'POST',
      query: { limit },
      timeoutMs: 180_000,
    }),
  link: (docId: string) => request<StoreDocument>(`${P}/invoices/${docId}/link`),
  // GST register for one India month (YYYY-MM): totals with credit notes as minus, plus paid orders left out.
  summary: (month: string) => request<GstSummary>(`${P}/invoices/summary`, { query: { month } }),
  exportRegister: (month: string) =>
    requestBlob(`${P}/invoices/export.csv`, { query: { month }, timeoutMs: 120_000 }),
  exportHsn: (month: string, uqc?: string) =>
    requestBlob(`${P}/invoices/hsn-summary.csv`, { query: { month, uqc }, timeoutMs: 120_000 }),
};

// ---------- Customer message log (COMMERCE_API 2.7) ----------
export const storeMessages = {
  list: (q?: MessageListQuery) =>
    request<Paginated<StoreMessageRow>>(`${P}/messages`, { query: q }),
  get: (id: string) => request<StoreMessageFull>(`${P}/messages/${id}`),
  stats: () => request<MessageStats>(`${P}/messages/stats`),
  // Tries once straight away, so it can take a few seconds.
  resend: (id: string) =>
    request<StoreMessageFull>(`${P}/messages/${id}/resend`, { method: 'POST', timeoutMs: 60_000 }),
};

// ---------- Business (seller) details (store_settings_manage, COMMERCE_API 2.8) ----------
export const storeBusiness = {
  get: () => request<BusinessSettings>(`${P}/settings/business`),
  // Only the changed fields. "" or null clears one. An invalid field answers
  // 422 {detail: {message, errors: {field: sentence}}} and nothing is saved.
  update: (body: Record<string, string | null>) =>
    request<BusinessSettings>(`${P}/settings/business`, { method: 'PATCH', body }),
};

// ---------- Coupons (store_coupons_manage, §6.3) ----------
export const storeCoupons = {
  list: (q?: { active?: boolean; q?: string; page?: number; page_size?: number }) =>
    request<Paginated<Coupon>>(`${P}/coupons`, { query: q }),
  get: (id: string) => request<Coupon>(`${P}/coupons/${id}`),
  create: (body: CouponInput) =>
    request<Coupon>(`${P}/coupons`, { method: 'POST', body, idempotencyKey: newIdempotencyKey() }),
  update: (id: string, body: Partial<CouponInput>) =>
    request<Coupon>(`${P}/coupons/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => request<Coupon>(`${P}/coupons/${id}`, { method: 'DELETE' }),
};

// ---------- Customers (view to read, manage to mutate, §6.4) ----------
export const storeCustomers = {
  list: (q?: { q?: string; status?: CustomerStatus; page?: number; page_size?: number }) =>
    request<Paginated<CustomerAdmin>>(`${P}/customers`, { query: q }),
  get: (id: string) => request<CustomerAdmin>(`${P}/customers/${id}`),
  setStatus: (id: string, status: CustomerStatus) =>
    request<CustomerAdmin>(`${P}/customers/${id}`, { method: 'PATCH', body: { status } }),
  temporaryPassword: (id: string) =>
    request<{ password: string }>(`${P}/customers/${id}/temporary-password`, { method: 'POST' }),
  setTestBuyer: (id: string, enabled: boolean) =>
    request<CustomerAdmin>(`${P}/customers/${id}/test-buyer`, { method: 'POST', body: { enabled } }),
};

// ---------- Settings (store_settings_manage, §6.6) ----------
export const storeSettings = {
  get: () => request<StoreConfig>(`${P}/settings`),
  update: (body: StoreConfigInput) =>
    request<StoreConfig>(`${P}/settings`, { method: 'PATCH', body }),
};

// ---------- Stock-alert subscribers (store_products_manage, §6.7) ----------
export const storeStockAlerts = {
  list: (q?: { sku_id?: string; status?: StockAlertStatus; page?: number; page_size?: number }) =>
    request<Paginated<StockAlertAdmin>>(`${P}/stock-alerts`, { query: q }),
};

// ---------- Analytics summary (store_analytics_view, §6.8) ----------
export const storeAnalytics = {
  summary: (q?: { from?: string; to?: string }) =>
    request<StoreAnalyticsSummary>(`${P}/analytics/summary`, { query: q }),
  // Day by day in India time (at most 366 days).
  daily: (q: { from: string; to: string }) => request<DailyReport>(`${P}/analytics/daily`, { query: q }),
  dailyCsv: (q: { from: string; to: string; breakdown: DailyBreakdown }) =>
    requestBlob(`${P}/analytics/daily.csv`, { query: q, timeoutMs: 120_000 }),
};

// ---------- Store-scoped lookups (store-cap gated, so a pure store_manager
//            can pick a SKU / warehouse by name without field-sales caps) ----------
export interface StoreSkuOption {
  id: string;
  name: string;
  code: string;
  category: string;
  pack_size: string;
  unit: string;
  mrp: number;
  active: boolean;
}

export interface StoreWarehouseOption {
  id: string;
  name: string;
  code: string;
}

export const storeSkus = (q?: {
  q?: string;
  active?: boolean;
  page?: number;
  page_size?: number;
}) => request<Paginated<StoreSkuOption>>(`${P}/skus`, { query: q });

export const storeWarehouses = () =>
  request<{ items: StoreWarehouseOption[] }>(`${P}/warehouses`);

/** Active staff who can work on store orders and tickets (id, name, role only). For the assignee picker. */
export interface StoreStaffOption {
  id: string;
  name: string;
  role: string;
}

export const storeStaff = (q?: { q?: string }) =>
  request<{ items: StoreStaffOption[] }>(`${P}/staff`, { query: q });

// ============================================================================
// Organikally Club — Membership, Coins Wallet & Push (MEMBERSHIP_CONTRACT §8)
// Mounted under /admin/store/**; each op reuses an existing store cap (no new
// capability). Mutations carry an Idempotency-Key exactly like the other store
// clients; list envelopes use the shared Paginated<T> shape.
// ============================================================================

// ---------- Memberships (view to read, manage to mutate, §8) ----------
export interface MembershipListQuery {
  status?: MembershipStatus;
  q?: string;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storeMemberships = {
  list: (q?: MembershipListQuery) =>
    request<Paginated<MembershipAdmin>>(`${P}/memberships`, { query: q }),
  get: (id: string) => request<MembershipAdmin>(`${P}/memberships/${id}`),
  grant: (body: { customer_id: string; plan_id?: string; duration_days?: number }) =>
    request<MembershipAdmin>(`${P}/memberships/grant`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
    }),
  revoke: (id: string) =>
    request<MembershipAdmin>(`${P}/memberships/${id}/revoke`, {
      method: 'POST',
      idempotencyKey: newIdempotencyKey(),
    }),
  // Refunds the whole membership payment through Razorpay. The server resumes a
  // pending refund when asked again, so a repeat can never refund twice.
  refund: (id: string, reason?: string) =>
    request<MembershipAdmin>(`${P}/memberships/${id}/refund`, {
      method: 'POST',
      body: { reason: reason || undefined },
      timeoutMs: 60_000,
    }),
  extend: (id: string, days: number) =>
    request<MembershipAdmin>(`${P}/memberships/${id}/extend`, {
      method: 'POST',
      body: { days },
      idempotencyKey: newIdempotencyKey(),
    }),
  analytics: (q?: { from?: string; to?: string }) =>
    request<MembershipAnalytics>(`${P}/memberships/analytics`, { query: q }),
};

// ---------- Membership plan / club product config (store_settings_manage, §8) ----------
export const storeMembershipPlans = {
  list: () => request<{ items: MembershipPlanAdmin[] }>(`${P}/membership-plans`),
  create: (body: MembershipPlanInput) =>
    request<MembershipPlanAdmin>(`${P}/membership-plans`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
    }),
  update: (id: string, body: Partial<MembershipPlanInput>) =>
    request<MembershipPlanAdmin>(`${P}/membership-plans/${id}`, { method: 'PATCH', body }),
};

// ---------- Coin wallets (view to read, manage to adjust, §8) ----------
export const storeWallets = {
  get: (customerId: string) => request<WalletAdmin>(`${P}/wallets/${customerId}`),
  adjust: (customerId: string, body: { delta_coins: number; note: string }) =>
    request<WalletAdmin>(`${P}/wallets/${customerId}/adjust`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
    }),
};

// ---------- Push campaigns + device registry (store_customers_manage/view, §8) ----------
export interface PushCampaignListQuery {
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export interface PushDeviceListQuery {
  customer_id?: string;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storePush = {
  campaigns: (q?: PushCampaignListQuery) =>
    request<Paginated<PushCampaignAdmin>>(`${P}/push/campaigns`, { query: q }),
  sendCampaign: (body: PushCampaignInput) =>
    request<PushCampaignAdmin>(`${P}/push/campaigns`, {
      method: 'POST',
      body,
      idempotencyKey: newIdempotencyKey(),
    }),
  devices: (q?: PushDeviceListQuery) =>
    request<Paginated<PushDeviceAdmin>>(`${P}/push/devices`, { query: q }),
};

// ---------- Media upload (reuses existing media endpoints, §6.1) ----------
export const storeMedia = {
  upload: (file: File, kind = 'store_product') => {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return request<{ url: string }>('/media/upload', { method: 'POST', form });
  },
};


// ---------- Setup checklist (COMMERCE_API 6.2) ----------
export const storeHealth = {
  checks: () => request<HealthChecks>(`${P}/health-checks`),
};

// ---------- Privacy requests (store manager and super admin only, COMMERCE_API 11.4) ----------
export interface PrivacyListQuery {
  status?: string;
  kind?: string;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storePrivacy = {
  list: (q?: PrivacyListQuery) => request<PrivacyList>(`${P}/privacy-requests`, { query: q }),
  get: (id: string) => request<PrivacyRequestDetail>(`${P}/privacy-requests/${id}`),
  // The customer's data copy as a file. Audited. Send it only after checking who is asking.
  exportData: (id: string) => requestBlob(`${P}/privacy-requests/${id}/export`),
  erase: (id: string, identity_checked: boolean) =>
    request<PrivacyRequestRow>(`${P}/privacy-requests/${id}/erase`, {
      method: 'POST',
      body: { confirm: true, identity_checked },
      timeoutMs: 120_000,
    }),
  complete: (id: string, body: { note?: string; identity_checked?: boolean }) =>
    request<PrivacyRequestRow>(`${P}/privacy-requests/${id}/complete`, { method: 'POST', body }),
  reject: (id: string, note: string) =>
    request<PrivacyRequestRow>(`${P}/privacy-requests/${id}/reject`, { method: 'POST', body: { note } }),
};

// ---------- Stock book (COMMERCE_API 12.1) ----------
export interface StockListQuery {
  warehouse_id?: string;
  q?: string;
  low_stock?: boolean;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export interface MovementQuery {
  sku_id?: string;
  warehouse_id?: string;
  type?: MovementType | string;
  from?: string;
  to?: string;
  page?: number;
  page_size?: number;
  [k: string]: string | number | boolean | undefined;
}

export const storeStock = {
  list: (q?: StockListQuery) => request<Paginated<StockRow>>(`${P}/stock`, { query: q }),
  movements: (q?: MovementQuery) => request<Paginated<StockMovement>>(`${P}/stock/movements`, { query: q }),
  createItem: (body: StockItemBody) =>
    request<StockItemCreated>(`${P}/stock-items`, { method: 'POST', body, idempotencyKey: newIdempotencyKey() }),
  createWarehouse: (body: WarehouseBody) =>
    request<WarehouseCreated>(`${P}/warehouses`, { method: 'POST', body, idempotencyKey: newIdempotencyKey() }),
  // Receiving ADDS to what is on hand. Never send one twice by hand: it counts twice.
  receive: (body: ReceiveBody) => request<StockRow>(`${P}/stock/receive`, { method: 'POST', body }),
  adjust: (sku_id: string, warehouse_id: string, body: AdjustBody) =>
    request<StockRow>(`${P}/stock/adjust`, { method: 'POST', body: { ...body, sku_id, warehouse_id } }),
  patchRow: (id: string, body: { reorder_level?: number; bin_note?: string }) =>
    request<StockRow>(`${P}/stock/${id}`, { method: 'PATCH', body }),
};

// ---------- Razorpay settlements from an uploaded report (COMMERCE_API 12.3) ----------
export const storeSettlements = {
  // Uploading the same file again changes nothing. `amount_unit` auto asks the server to decide.
  import: (file: File, amount_unit: 'auto' | 'rupees' | 'paise') => {
    const form = new FormData();
    form.append('file', file);
    form.append('amount_unit', amount_unit);
    return request<SettlementImportResult>(`${P}/reconciliation/settlements/import`, {
      method: 'POST',
      form,
      timeoutMs: 180_000,
    });
  },
  list: (q?: { page?: number; page_size?: number }) =>
    request<Paginated<SettlementRow>>(`${P}/reconciliation/settlements`, { query: q }),
  get: (settlementId: string) =>
    request<SettlementDetail>(`${P}/reconciliation/settlements/${encodeURIComponent(settlementId)}`),
  payments: (graceDays?: number) =>
    request<SettlementPayments>(`${P}/reconciliation/settlements/payments`, { query: { grace_days: graceDays } }),
  dailyCsv: (q: { from?: string; to?: string }) =>
    requestBlob(`${P}/reconciliation/settlements/daily.csv`, { query: q, timeoutMs: 120_000 }),
};
export type { OrderSettlement };

// ---------- Product categories in use (store_products_manage, COMMERCE_API 11.7) ----------
export const storeCategories = () => request<{ items: StoreCategory[] }>(`${P}/categories`);

// ---------- Website content (store_settings_manage) ----------
export const storeContent = {
  get: () => request<WebsiteContent>(`${P}/content`),
  update: (body: WebsiteContentPatch) => request<WebsiteContent>(`${P}/content`, { method: 'PATCH', body }),
};

/** A list the server may send as a page, as {items}, or as a bare array. */
export function listItems<T>(r: { items?: T[] } | T[] | undefined | null): T[] {
  if (!r) return [];
  return Array.isArray(r) ? r : (r.items ?? []);
}

// ---------- Automatic offers (store_coupons_manage) ----------
export const storeOffers = {
  list: (q?: { active?: boolean; page?: number; page_size?: number }) =>
    request<Paginated<Offer> | { items: Offer[] }>(`${P}/offers`, { query: q }),
  create: (body: OfferInput) =>
    request<Offer>(`${P}/offers`, { method: 'POST', body, idempotencyKey: newIdempotencyKey() }),
  update: (id: string, body: Partial<OfferInput>) =>
    request<Offer>(`${P}/offers/${id}`, { method: 'PATCH', body }),
  /** Switches the offer off; orders that used it keep their record. */
  remove: (id: string) => request<Offer>(`${P}/offers/${id}`, { method: 'DELETE' }),
};

// ---------- Bulk price and stock (store_bulk_manage) ----------
export const storeBulk = {
  download: () => requestBlob(`${P}/bulk/products.csv`),
  preview: (csv: string) => request<BulkPreview>(`${P}/bulk/preview`, { method: 'POST', body: { csv } }),
  apply: (csv: string, expected_changed: number) =>
    request<BulkApplyResult>(`${P}/bulk/apply`, {
      method: 'POST',
      body: { csv, expected_changed },
      idempotencyKey: newIdempotencyKey(),
    }),
};

// ---------- Email wording, newsletters, cart reminder (store_marketing_manage) ----------
export const storeEmails = {
  list: () => request<{ items: EmailText[] }>(`${P}/emails`),
  update: (body: { event: string; subject: string | null; note: string | null }) =>
    request<EmailText>(`${P}/emails`, { method: 'PATCH', body }),
  preview: (event: string) => request<EmailPreview>(`${P}/emails/${encodeURIComponent(event)}/preview`),
};

export const storeNewsletters = {
  list: (q?: { status?: string; page?: number; page_size?: number }) =>
    request<Paginated<Newsletter> | { items: Newsletter[] }>(`${P}/newsletters`, { query: q }),
  audience: () => request<NewsletterAudience>(`${P}/newsletters/audience`),
  create: (body: NewsletterInput) =>
    request<Newsletter>(`${P}/newsletters`, { method: 'POST', body, idempotencyKey: newIdempotencyKey() }),
  update: (id: string, body: Partial<NewsletterInput>) =>
    request<Newsletter>(`${P}/newsletters/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => request<unknown>(`${P}/newsletters/${id}`, { method: 'DELETE' }),
  /** Goes only to the signed-in staff member's own address. */
  test: (id: string) => request<{ detail?: string; to?: string }>(`${P}/newsletters/${id}/test`, { method: 'POST' }),
  send: (id: string, expected_recipients: number) =>
    request<Newsletter>(`${P}/newsletters/${id}/send`, {
      method: 'POST',
      body: { expected_recipients },
      idempotencyKey: newIdempotencyKey(),
    }),
  cancel: (id: string) => request<Newsletter>(`${P}/newsletters/${id}/cancel`, { method: 'POST' }),
};

export const storeMarketing = {
  get: () => request<MarketingSettings>(`${P}/marketing`),
  update: (body: Partial<MarketingSettings>) =>
    request<MarketingSettings>(`${P}/marketing`, { method: 'PATCH', body }),
};

export const storeApi = {
  offers: storeOffers,
  bulk: storeBulk,
  emails: storeEmails,
  newsletters: storeNewsletters,
  marketing: storeMarketing,
  content: storeContent,
  /** Who did what to one shop record, newest first. */
  history: (id: string) => request<{ items: HistoryEntry[] }>(`/audit-logs/record/${id}`),
  products: storeProducts,
  recipes: storeRecipes,
  reviews: storeReviews,
  orders: storeOrders,
  shipments: storeShipments,
  returns: storeReturns,
  tickets: storeTickets,
  feedback: storeFeedback,
  attention: storeAttention,
  disputes: storeDisputes,
  reconciliation: storeReconciliation,
  invoices: storeInvoices,
  messages: storeMessages,
  business: storeBusiness,
  coupons: storeCoupons,
  customers: storeCustomers,
  settings: storeSettings,
  stockAlerts: storeStockAlerts,
  analytics: storeAnalytics,
  media: storeMedia,
  skus: storeSkus,
  warehouses: storeWarehouses,
  staff: storeStaff,
  memberships: storeMemberships,
  membershipPlans: storeMembershipPlans,
  wallets: storeWallets,
  push: storePush,
  health: storeHealth,
  privacy: storePrivacy,
  stock: storeStock,
  settlements: storeSettlements,
  categories: storeCategories,
};

export type StoreApi = typeof storeApi;
