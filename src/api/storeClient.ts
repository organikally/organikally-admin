// Typed STORE-admin API client (STORE_CONTRACT.md §6 + §6.9 DTOs).
// Mounted under /admin/store/**; reuses the same request()/newIdempotencyKey()
// helpers + Paginated<T> envelope as the Field-Sales client (§7.4).
import { request, newIdempotencyKey } from './http';
import type {
  AttentionItem,
  AttentionResponse,
  AttentionSeverity,
  BusinessSettings,
  CourierStatus,
  DisputeAdmin,
  FeedbackAdmin,
  FeedbackStats,
  InvoiceIssued,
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
  markReturned: (id: string, restock: boolean) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/mark-returned`, {
      method: 'POST',
      body: { restock },
    }),
  bookCourier: (id: string, weight_grams: number) =>
    request<StoreOrderAdmin>(`${P}/orders/${id}/book-courier`, {
      method: 'POST',
      body: { weight_grams },
      timeoutMs: 60_000,
    }),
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
};

// ---------- Promotions (store_products_manage, §6.5) ----------
export const storePromotions = {
  setHero: (store_product_id: string) =>
    request<StoreProductAdmin>(`${P}/promotions/hero`, {
      method: 'POST',
      body: { store_product_id },
    }),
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
// Organikaly Club — Membership, Coins Wallet & Push (MEMBERSHIP_CONTRACT §8)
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

export const storeApi = {
  products: storeProducts,
  recipes: storeRecipes,
  reviews: storeReviews,
  orders: storeOrders,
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
  promotions: storePromotions,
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
};

export type StoreApi = typeof storeApi;
