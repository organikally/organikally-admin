// RBAC matrix from CONTRACT.md §5. Defense-in-depth: hide/disable what a role
// cannot do (backend also enforces). Territory scoping is server-side; the UI
// surfaces the caller's scope but never widens it.
import type { Role } from '@/api/types';

// Capabilities mirror the §5 capability rows, split into view vs. act where the
// matrix distinguishes "view" from full access.
export type Capability =
  // ---- Field-Sales workspace (CONTRACT.md §5) ----
  | 'visit_order_collect'
  | 'approve_outlets'
  | 'manage_routes'
  | 'catalog_view'
  | 'catalog_edit'
  | 'inventory_view'
  | 'inventory_edit'
  | 'receivables_view'
  | 'receivables_edit'
  | 'users_roles_config_audit'
  // super_admin only: create / edit / promote-to / disable the admin tier
  // (admin & super_admin accounts). A normal admin manages lower roles only.
  | 'manage_admins'
  | 'analytics_view'
  | 'live_ops_view'
  // ---- Guides / video learning (LEARN_CONTRACT.md §4) ----
  // The admin learn API is guarded by require_roles(admin, super_admin); the UI
  // mirrors that exactly — no other role sees the Guides section.
  | 'learn_admin_view'
  // ---- Store workspace (STORE_CONTRACT.md §7.1) ----
  | 'store_products_manage'
  | 'store_orders_manage'
  | 'store_coupons_manage'
  | 'store_customers_view'
  | 'store_customers_manage'
  | 'store_settings_manage'
  | 'store_analytics_view'
  // Bulk price and stock upload, and everything that talks to shoppers outside an order
  // (newsletters, cart reminders, email wording, visitor tracking).
  | 'store_bulk_manage'
  | 'store_marketing_manage'
  // Account deletions and data copies (COMMERCE_API 11.4). The server lets only a store
  // manager and a super admin in: a plain admin gets a 403, so the screen is hidden from it.
  | 'store_privacy_manage';

// The two workspaces' capability buckets (STORE_CONTRACT §7.4). Used by the
// sidebar switcher, the workspace-aware default route, and the field-route
// guards so a store-only role never lands on a field page (and vice-versa).
export const FIELD_SALES_CAPS: Capability[] = [
  'visit_order_collect',
  'approve_outlets',
  'manage_routes',
  'catalog_view',
  'catalog_edit',
  'inventory_view',
  'inventory_edit',
  'receivables_view',
  'receivables_edit',
  'users_roles_config_audit',
  'analytics_view',
  'live_ops_view',
];

export const STORE_CAPS: Capability[] = [
  'store_products_manage',
  'store_orders_manage',
  'store_coupons_manage',
  'store_customers_view',
  'store_customers_manage',
  'store_settings_manage',
  'store_analytics_view',
  'store_bulk_manage',
  'store_marketing_manage',
];

const MATRIX: Record<Role, Capability[]> = {
  fsr: ['visit_order_collect', 'analytics_view', 'live_ops_view'],
  asm: [
    'visit_order_collect',
    'approve_outlets',
    'manage_routes',
    'receivables_view',
    'analytics_view',
    'live_ops_view',
  ],
  regional_head: [
    'approve_outlets',
    'manage_routes',
    'catalog_view',
    'inventory_view',
    'receivables_view',
    'analytics_view',
    'live_ops_view',
  ],
  warehouse_manager: ['inventory_view', 'inventory_edit', 'analytics_view'],
  finance: [
    'approve_outlets', // credit override (§5: approve outlets / credit override = finance)
    'receivables_view',
    'receivables_edit',
    'analytics_view',
  ],
  // STORE_CONTRACT §7.2/§7.3: store_manager gets the seven store caps and NO
  // field-sales caps (mirrors the backend default-deny in app/core/store_deps.py).
  store_manager: [
    'store_products_manage',
    'store_orders_manage',
    'store_coupons_manage',
    'store_customers_view',
    'store_customers_manage',
    'store_settings_manage',
    'store_analytics_view',
    'store_bulk_manage',
    'store_marketing_manage',
    'store_privacy_manage',
  ],
  // admin / super_admin span both worlds (§7.3).
  admin: [
    'visit_order_collect',
    'approve_outlets',
    'manage_routes',
    'catalog_view',
    'catalog_edit',
    'inventory_view',
    'inventory_edit',
    'receivables_view',
    'receivables_edit',
    'users_roles_config_audit',
    'analytics_view',
    'live_ops_view',
    'learn_admin_view',
    'store_products_manage',
    'store_orders_manage',
    'store_coupons_manage',
    'store_customers_view',
    'store_customers_manage',
    'store_settings_manage',
    'store_analytics_view',
    'store_bulk_manage',
    'store_marketing_manage',
  ],
  super_admin: [
    // Exclusive to super_admin: manage the admin tier (create / edit / promote
    // / disable other admins & super_admins). Normal admin does NOT get this.
    'manage_admins',
    'visit_order_collect',
    'approve_outlets',
    'manage_routes',
    'catalog_view',
    'catalog_edit',
    'inventory_view',
    'inventory_edit',
    'receivables_view',
    'receivables_edit',
    'users_roles_config_audit',
    'analytics_view',
    'live_ops_view',
    'learn_admin_view',
    'store_products_manage',
    'store_orders_manage',
    'store_coupons_manage',
    'store_customers_view',
    'store_customers_manage',
    'store_settings_manage',
    'store_analytics_view',
    'store_bulk_manage',
    'store_marketing_manage',
    'store_privacy_manage',
  ],
};

/**
 * The store permissions an owner can switch on or off for a store manager, with the words the
 * screen shows. Privacy requests are not in this list: they follow the role only.
 */
export const STORE_PERMISSION_LABELS: { cap: Capability; label: string; hint: string }[] = [
  { cap: 'store_orders_manage', label: 'Orders and support', hint: 'Orders, shipments, returns, refunds, invoices, support tickets' },
  { cap: 'store_products_manage', label: 'Products and stock', hint: 'Products, recipes, reviews, stock levels' },
  { cap: 'store_coupons_manage', label: 'Coupons and offers', hint: 'Discount codes and automatic offers' },
  { cap: 'store_customers_view', label: 'See customers', hint: 'Customer and member lists' },
  { cap: 'store_customers_manage', label: 'Change customers', hint: 'Block customers, send app alerts' },
  { cap: 'store_settings_manage', label: 'Settings and website', hint: 'Store settings, delivery areas, website pages' },
  { cap: 'store_analytics_view', label: 'Sales reports', hint: 'Store dashboard and reports' },
  { cap: 'store_bulk_manage', label: 'Bulk price and stock', hint: 'Change many prices and stock counts from one file' },
  { cap: 'store_marketing_manage', label: 'Emails and tracking', hint: 'Newsletters, cart reminders, email wording, visitor tracking' },
];

/** The names the server uses for the permissions above, in the same order. */
export const STORE_PERMISSION_CAPS: Capability[] = STORE_PERMISSION_LABELS.map((p) => p.cap);

/**
 * Who is asking. `storeCaps` narrows a store manager only: null or missing means everything
 * their role gives (today's behaviour). Admins and super admins ignore it.
 */
export function can(
  role: Role | undefined,
  cap: Capability,
  storeCaps?: readonly string[] | null,
): boolean {
  if (!role) return false;
  if (!(MATRIX[role]?.includes(cap) ?? false)) return false;
  if (role === 'store_manager' && Array.isArray(storeCaps) && STORE_PERMISSION_CAPS.includes(cap)) {
    return storeCaps.includes(cap);
  }
  return true;
}

export function canAny(
  role: Role | undefined,
  caps: Capability[],
  storeCaps?: readonly string[] | null,
): boolean {
  return caps.some((c) => can(role, c, storeCaps));
}

/** What the Users screen shows as ticked for a store manager: null means "Everything". */
export function permissionsSummary(storeCaps: readonly string[] | null | undefined): string {
  if (!Array.isArray(storeCaps)) return 'Everything';
  const names = STORE_PERMISSION_LABELS.filter((p) => storeCaps.includes(p.cap)).map((p) => p.label);
  return names.length ? names.join(', ') : 'Nothing';
}

/**
 * The list to send to the server from the boxes on screen. Every box ticked means "Everything"
 * (null), so a new permission added later still reaches this person.
 */
export function storeCapsToSend(ticked: readonly string[]): string[] | null {
  const all = STORE_PERMISSION_CAPS.every((c) => ticked.includes(c));
  return all ? null : STORE_PERMISSION_CAPS.filter((c) => ticked.includes(c));
}

export const ROLE_LABELS: Record<Role, string> = {
  fsr: 'Field Sales Rep',
  asm: 'Area Sales Manager',
  regional_head: 'Regional / Sales Head',
  warehouse_manager: 'Warehouse Manager',
  finance: 'Finance / Collections',
  store_manager: 'Store Manager',
  admin: 'Admin',
  super_admin: 'Super Admin',
};

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}

// ---------- Workspace helpers (STORE_CONTRACT §7.4) ----------
export type Workspace = 'field' | 'store';

export function hasFieldAccess(role: Role | undefined): boolean {
  return canAny(role, FIELD_SALES_CAPS);
}

export function hasStoreAccess(role: Role | undefined): boolean {
  return canAny(role, STORE_CAPS);
}

/**
 * Workspace-aware landing path. Field roles and admin/super_admin default to the
 * Field-Sales dashboard; a store-only role (store_manager) lands on the store
 * dashboard so it never hits a field analytics 403 storm.
 */
export function defaultWorkspacePath(role: Role | undefined): string {
  if (hasFieldAccess(role)) return '/dashboard';
  if (hasStoreAccess(role)) return storeHomePath(role);
  return '/dashboard';
}

/**
 * The first screen of the Store workspace: the needs-attention queue for anyone
 * who can act on it (orders capability), else the store dashboard.
 */
export function storeHomePath(role: Role | undefined): string {
  if (can(role, 'store_orders_manage')) return '/store/attention';
  if (can(role, 'store_analytics_view')) return '/store/dashboard';
  return '/store/dashboard';
}
