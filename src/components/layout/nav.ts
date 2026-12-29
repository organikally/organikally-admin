import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  Radio,
  Store,
  CheckSquare,
  ClipboardList,
  IndianRupee,
  PackageSearch,
  Boxes,
  Warehouse,
  Route as RouteIcon,
  Users,
  Map as MapIcon,
  Settings,
  ScrollText,
  ShoppingBag,
  TicketPercent,
  Globe,
  BellRing,
  CookingPot,
  Star,
  BadgeCheck,
  Award,
  Send,
  GraduationCap,
  Siren,
  Undo2,
  LifeBuoy,
  MessageSquareHeart,
  Mails,
  FileText,
  Gavel,
  Scale,
  Building2,
  ClipboardCheck,
  ShieldCheck,
  Landmark,
  Truck,
  Tags,
  FileSpreadsheet,
  Megaphone,
} from 'lucide-react';
import type { Capability } from '@/auth/rbac';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  caps?: Capability[]; // visible if the role has ANY of these (undefined = always)
  /** Shows a live count next to the label (see AppShell). */
  badge?: 'attention';
}

export interface NavGroup {
  heading: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    heading: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, caps: ['analytics_view'] },
      { to: '/live-ops', label: 'Live Ops', icon: Radio, caps: ['live_ops_view'] },
    ],
  },
  {
    heading: 'Sales',
    items: [
      { to: '/outlets', label: 'Outlets', icon: Store },
      {
        to: '/approvals',
        label: 'Outlet Review',
        icon: CheckSquare,
        caps: ['approve_outlets'],
      },
      { to: '/routes', label: 'Routes / PJP', icon: RouteIcon, caps: ['manage_routes'] },
      { to: '/orders', label: 'Orders', icon: ClipboardList },
      {
        to: '/receivables',
        label: 'Payments & Receivables',
        icon: IndianRupee,
        caps: ['receivables_view'],
      },
    ],
  },
  {
    heading: 'Supply',
    items: [
      { to: '/catalog', label: 'SKUs / Catalog', icon: PackageSearch, caps: ['catalog_view'] },
      { to: '/inventory', label: 'Inventory', icon: Boxes, caps: ['inventory_view'] },
      { to: '/warehouses', label: 'Warehouses', icon: Warehouse, caps: ['inventory_view'] },
    ],
  },
  {
    heading: 'Administration',
    items: [
      {
        to: '/users',
        label: 'Users & Roles',
        icon: Users,
        caps: ['users_roles_config_audit'],
      },
      {
        to: '/territories',
        label: 'Territories & Beats',
        icon: MapIcon,
        caps: ['manage_routes', 'users_roles_config_audit'],
      },
      { to: '/config', label: 'Config', icon: Settings, caps: ['users_roles_config_audit'] },
      { to: '/audit', label: 'Audit Log', icon: ScrollText, caps: ['users_roles_config_audit'] },
    ],
  },
  {
    heading: 'Learning',
    items: [
      // LEARN_CONTRACT §4 — admin-only video training, plus a read-only preview
      // of the public/field catalog a rep sees.
      { to: '/guides', label: 'Guides', icon: GraduationCap, caps: ['learn_admin_view'] },
    ],
  },
];

// Store workspace nav (STORE_CONTRACT §7.4). Rendered when the Store workspace
// is active; gated by the seven store caps so a field-only role never sees it.
export const STORE_NAV: NavGroup[] = [
  {
    heading: 'Store',
    items: [
      // First, on purpose: it is the first thing staff see in the store area.
      {
        to: '/store/attention',
        label: 'Needs attention',
        icon: Siren,
        caps: ['store_orders_manage'],
        badge: 'attention',
      },
      {
        to: '/store/dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        caps: ['store_analytics_view'],
      },
      { to: '/store/orders', label: 'Orders', icon: ClipboardList, caps: ['store_orders_manage'] },
      { to: '/store/shipments', label: 'Shipments', icon: Truck, caps: ['store_orders_manage'] },
      { to: '/store/returns', label: 'Returns', icon: Undo2, caps: ['store_orders_manage'] },
      { to: '/store/products', label: 'Products', icon: ShoppingBag, caps: ['store_products_manage'] },
      { to: '/store/stock', label: 'Stock', icon: Warehouse, caps: ['store_products_manage'] },
      { to: '/store/bulk', label: 'Bulk update', icon: FileSpreadsheet, caps: ['store_bulk_manage'] },
    ],
  },
  {
    heading: 'Customer care',
    items: [
      { to: '/store/support', label: 'Support tickets', icon: LifeBuoy, caps: ['store_orders_manage'] },
      { to: '/store/feedback', label: 'Delivery feedback', icon: MessageSquareHeart, caps: ['store_orders_manage'] },
      { to: '/store/messages', label: 'Message log', icon: Mails, caps: ['store_orders_manage'] },
    ],
  },
  {
    heading: 'Money & tax',
    items: [
      { to: '/store/invoices', label: 'Invoices', icon: FileText, caps: ['store_orders_manage'] },
      { to: '/store/disputes', label: 'Disputes', icon: Gavel, caps: ['store_orders_manage'] },
      { to: '/store/reconciliation', label: 'Reconciliation', icon: Scale, caps: ['store_orders_manage'] },
      { to: '/store/settlements', label: 'Razorpay settlements', icon: Landmark, caps: ['store_orders_manage'] },
    ],
  },
  {
    heading: 'Merchandising',
    items: [
      { to: '/store/website', label: 'Website', icon: Globe, caps: ['store_settings_manage'] },
      { to: '/store/recipes', label: 'Recipes', icon: CookingPot, caps: ['store_products_manage'] },
      { to: '/store/reviews', label: 'Reviews', icon: Star, caps: ['store_products_manage'] },
      { to: '/store/coupons', label: 'Coupons', icon: TicketPercent, caps: ['store_coupons_manage'] },
      { to: '/store/offers', label: 'Offers', icon: Tags, caps: ['store_coupons_manage'] },
      { to: '/store/marketing', label: 'Marketing', icon: Megaphone, caps: ['store_marketing_manage'] },
      {
        to: '/store/stock-alerts',
        label: 'Stock Alerts',
        icon: BellRing,
        caps: ['store_products_manage'],
      },
    ],
  },
  {
    heading: 'Customers',
    items: [
      { to: '/store/customers', label: 'Customers', icon: Users, caps: ['store_customers_view'] },
      { to: '/store/members', label: 'Members', icon: BadgeCheck, caps: ['store_customers_view'] },
      { to: '/store/push', label: 'Push', icon: Send, caps: ['store_customers_manage'] },
      { to: '/store/privacy-requests', label: 'Privacy requests', icon: ShieldCheck, caps: ['store_privacy_manage'] },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { to: '/store/setup', label: 'Setup checklist', icon: ClipboardCheck, caps: ['store_settings_manage'] },
      { to: '/store/settings', label: 'Settings', icon: Settings, caps: ['store_settings_manage'] },
      { to: '/store/business', label: 'Business details', icon: Building2, caps: ['store_settings_manage'] },
      { to: '/store/membership-settings', label: 'Membership', icon: Award, caps: ['store_settings_manage'] },
    ],
  },
];
