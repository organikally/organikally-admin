import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ScreenBoundary } from '@/components/layout/ScreenBoundary';
import { RequireAuth, RequireCap } from '@/components/layout/Guards';
import { LoadingState } from '@/components/ui/primitives';
import { LoginPage } from '@/pages/Login';
import { useAuth } from '@/auth/AuthContext';
import { defaultWorkspacePath, FIELD_SALES_CAPS } from '@/auth/rbac';

// Lazy-load the authenticated screens so the login bundle stays small and
// chart-heavy pages (Recharts) are only fetched when visited.
const DashboardPage = lazy(() => import('@/pages/Dashboard').then((m) => ({ default: m.DashboardPage })));
const LiveOpsPage = lazy(() => import('@/pages/LiveOps').then((m) => ({ default: m.LiveOpsPage })));
const OutletsPage = lazy(() => import('@/pages/Outlets').then((m) => ({ default: m.OutletsPage })));
const OutletDetailPage = lazy(() => import('@/pages/OutletDetail').then((m) => ({ default: m.OutletDetailPage })));
const ApprovalsPage = lazy(() => import('@/pages/Approvals').then((m) => ({ default: m.ApprovalsPage })));
const CatalogPage = lazy(() => import('@/pages/Catalog').then((m) => ({ default: m.CatalogPage })));
const InventoryPage = lazy(() => import('@/pages/Inventory').then((m) => ({ default: m.InventoryPage })));
const WarehousesPage = lazy(() => import('@/pages/Warehouses').then((m) => ({ default: m.WarehousesPage })));
const RoutesPage = lazy(() => import('@/pages/Routes').then((m) => ({ default: m.RoutesPage })));
const OrdersPage = lazy(() => import('@/pages/Orders').then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => import('@/pages/OrderDetail').then((m) => ({ default: m.OrderDetailPage })));
const ReceivablesPage = lazy(() => import('@/pages/Receivables').then((m) => ({ default: m.ReceivablesPage })));
const UsersPage = lazy(() => import('@/pages/Users').then((m) => ({ default: m.UsersPage })));
const TerritoriesPage = lazy(() => import('@/pages/Territories').then((m) => ({ default: m.TerritoriesPage })));
const ConfigPage = lazy(() => import('@/pages/Config').then((m) => ({ default: m.ConfigPage })));
const AuditPage = lazy(() => import('@/pages/Audit').then((m) => ({ default: m.AuditPage })));

// Notifications — the only delivery surface for staff alerts. Deliberately NOT
// capability-gated: every authenticated role (incl. warehouse_manager & finance,
// who cannot log into the field app) receives its own feed.
const NotificationsPage = lazy(() =>
  import('@/pages/Notifications').then((m) => ({ default: m.NotificationsPage })),
);

// Guides — admin video learning (LEARN_CONTRACT §4).
const GuidesPage = lazy(() => import('@/pages/Guides').then((m) => ({ default: m.GuidesPage })));
const GuidePlayerPage = lazy(() => import('@/pages/GuidePlayer').then((m) => ({ default: m.GuidePlayerPage })));

// Store workspace screens (STORE_CONTRACT §7.4), under the /store/* prefix.
const StoreDashboardPage = lazy(() => import('@/pages/store/StoreDashboard').then((m) => ({ default: m.StoreDashboardPage })));
const StoreProductsPage = lazy(() => import('@/pages/store/StoreProducts').then((m) => ({ default: m.StoreProductsPage })));
const StoreProductEditorPage = lazy(() => import('@/pages/store/StoreProductEditor').then((m) => ({ default: m.StoreProductEditorPage })));
const StoreRecipesPage = lazy(() => import('@/pages/store/StoreRecipes').then((m) => ({ default: m.StoreRecipesPage })));
const StoreRecipeEditorPage = lazy(() => import('@/pages/store/StoreRecipeEditor').then((m) => ({ default: m.StoreRecipeEditorPage })));
const StoreReviewsPage = lazy(() => import('@/pages/store/StoreReviews').then((m) => ({ default: m.StoreReviewsPage })));
const StoreOrdersPage = lazy(() => import('@/pages/store/StoreOrders').then((m) => ({ default: m.StoreOrdersPage })));
const StoreOrderDetailPage = lazy(() => import('@/pages/store/StoreOrderDetail').then((m) => ({ default: m.StoreOrderDetailPage })));
const StoreCouponsPage = lazy(() => import('@/pages/store/StoreCoupons').then((m) => ({ default: m.StoreCouponsPage })));
const StoreCustomersPage = lazy(() => import('@/pages/store/StoreCustomers').then((m) => ({ default: m.StoreCustomersPage })));
const StoreCustomerDetailPage = lazy(() => import('@/pages/store/StoreCustomerDetail').then((m) => ({ default: m.StoreCustomerDetailPage })));
const StoreWebsitePage = lazy(() => import('@/pages/store/StoreWebsite').then((m) => ({ default: m.StoreWebsitePage })));
const StoreSettingsPage = lazy(() => import('@/pages/store/StoreSettings').then((m) => ({ default: m.StoreSettingsPage })));
const StoreStockAlertsPage = lazy(() => import('@/pages/store/StoreStockAlerts').then((m) => ({ default: m.StoreStockAlertsPage })));
const StoreMembersPage = lazy(() => import('@/pages/store/StoreMembers').then((m) => ({ default: m.StoreMembersPage })));
const StoreMemberDetailPage = lazy(() => import('@/pages/store/StoreMemberDetail').then((m) => ({ default: m.StoreMemberDetailPage })));
const StoreMembershipSettingsPage = lazy(() => import('@/pages/store/StoreMembershipSettings').then((m) => ({ default: m.StoreMembershipSettingsPage })));
const StoreAttentionPage = lazy(() => import('@/pages/store/StoreAttention').then((m) => ({ default: m.StoreAttentionPage })));
const StoreReturnsPage = lazy(() => import('@/pages/store/StoreReturns').then((m) => ({ default: m.StoreReturnsPage })));
const StoreReturnDetailPage = lazy(() => import('@/pages/store/StoreReturnDetail').then((m) => ({ default: m.StoreReturnDetailPage })));
const StoreTicketsPage = lazy(() => import('@/pages/store/StoreTickets').then((m) => ({ default: m.StoreTicketsPage })));
const StoreTicketDetailPage = lazy(() => import('@/pages/store/StoreTicketDetail').then((m) => ({ default: m.StoreTicketDetailPage })));
const StoreFeedbackPage = lazy(() => import('@/pages/store/StoreFeedback').then((m) => ({ default: m.StoreFeedbackPage })));
const StoreMessagesPage = lazy(() => import('@/pages/store/StoreMessages').then((m) => ({ default: m.StoreMessagesPage })));
const StoreInvoicesPage = lazy(() => import('@/pages/store/StoreInvoices').then((m) => ({ default: m.StoreInvoicesPage })));
const StoreDisputesPage = lazy(() => import('@/pages/store/StoreDisputes').then((m) => ({ default: m.StoreDisputesPage })));
const StoreReconciliationPage = lazy(() => import('@/pages/store/StoreReconciliation').then((m) => ({ default: m.StoreReconciliationPage })));
const StoreBusinessSettingsPage = lazy(() => import('@/pages/store/StoreBusinessSettings').then((m) => ({ default: m.StoreBusinessSettingsPage })));
const StoreStockPage = lazy(() => import('@/pages/store/StoreStock').then((m) => ({ default: m.StoreStockPage })));
const StoreSetupPage = lazy(() => import('@/pages/store/StoreSetup').then((m) => ({ default: m.StoreSetupPage })));
const StoreSettlementsPage = lazy(() => import('@/pages/store/StoreSettlements').then((m) => ({ default: m.StoreSettlementsPage })));
const StorePrivacyRequestsPage = lazy(() => import('@/pages/store/StorePrivacyRequests').then((m) => ({ default: m.StorePrivacyRequestsPage })));
const StorePrivacyDetailPage = lazy(() => import('@/pages/store/StorePrivacyDetail').then((m) => ({ default: m.StorePrivacyDetailPage })));
const StoreShipmentsPage = lazy(() => import('@/pages/store/StoreShipments').then((m) => ({ default: m.StoreShipmentsPage })));
const CourierSlipPage = lazy(() => import('@/pages/store/StorePrint').then((m) => ({ default: m.CourierSlipPage })));
const PackingSlipPage = lazy(() => import('@/pages/store/StorePrint').then((m) => ({ default: m.PackingSlipPage })));
const LabelPage = lazy(() => import('@/pages/store/StorePrint').then((m) => ({ default: m.LabelPage })));
const PickListPage = lazy(() => import('@/pages/store/StorePrint').then((m) => ({ default: m.PickListPage })));
const StoreOffersPage = lazy(() => import('@/pages/store/StoreOffers').then((m) => ({ default: m.StoreOffersPage })));
const StoreBulkPage = lazy(() => import('@/pages/store/StoreBulk').then((m) => ({ default: m.StoreBulkPage })));
const StoreMarketingPage = lazy(() => import('@/pages/store/StoreMarketing').then((m) => ({ default: m.StoreMarketingPage })));
const StorePushCampaignsPage = lazy(() => import('@/pages/store/StorePushCampaigns').then((m) => ({ default: m.StorePushCampaignsPage })));

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route
          path="*"
          element={
            <Screen />
          }
        />
      </Route>
    </Routes>
  );
}

function Screen() {
  const { pathname } = useLocation();
  return (
    <ScreenBoundary screen={pathname}>
      <Suspense fallback={<LoadingState />}>
        <AuthedRoutes />
      </Suspense>
    </ScreenBoundary>
  );
}

function AuthedRoutes() {
  const { user } = useAuth();
  // Workspace-aware landing so a store-only role never hits a field page (§7.4).
  const home = defaultWorkspacePath(user?.role);

  return (
    <Routes>
      <Route index element={<Navigate to={home} replace />} />

      {/* -------- Notifications (every role, no cap gate) -------- */}
      <Route path="notifications" element={<NotificationsPage />} />

      {/* -------- Field Sales workspace -------- */}
      <Route
        path="dashboard"
        element={
          <RequireCap caps={['analytics_view']}>
            <DashboardPage />
          </RequireCap>
        }
      />
      <Route
        path="live-ops"
        element={
          <RequireCap caps={['live_ops_view']}>
            <LiveOpsPage />
          </RequireCap>
        }
      />
      <Route
        path="outlets"
        element={
          <RequireCap caps={FIELD_SALES_CAPS}>
            <OutletsPage />
          </RequireCap>
        }
      />
      <Route
        path="outlets/:id"
        element={
          <RequireCap caps={FIELD_SALES_CAPS}>
            <OutletDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="approvals"
        element={
          <RequireCap caps={['approve_outlets']}>
            <ApprovalsPage />
          </RequireCap>
        }
      />
      <Route
        path="orders"
        element={
          <RequireCap caps={FIELD_SALES_CAPS}>
            <OrdersPage />
          </RequireCap>
        }
      />
      <Route
        path="orders/:id"
        element={
          <RequireCap caps={FIELD_SALES_CAPS}>
            <OrderDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="receivables"
        element={
          <RequireCap caps={['receivables_view']}>
            <ReceivablesPage />
          </RequireCap>
        }
      />
      <Route
        path="catalog"
        element={
          <RequireCap caps={['catalog_view']}>
            <CatalogPage />
          </RequireCap>
        }
      />
      <Route
        path="inventory"
        element={
          <RequireCap caps={['inventory_view']}>
            <InventoryPage />
          </RequireCap>
        }
      />
      <Route
        path="warehouses"
        element={
          <RequireCap caps={['inventory_view']}>
            <WarehousesPage />
          </RequireCap>
        }
      />
      <Route
        path="routes"
        element={
          <RequireCap caps={['manage_routes']}>
            <RoutesPage />
          </RequireCap>
        }
      />
      <Route
        path="users"
        element={
          <RequireCap caps={['users_roles_config_audit']}>
            <UsersPage />
          </RequireCap>
        }
      />
      <Route
        path="territories"
        element={
          <RequireCap caps={['manage_routes', 'users_roles_config_audit']}>
            <TerritoriesPage />
          </RequireCap>
        }
      />
      <Route
        path="config"
        element={
          <RequireCap caps={['users_roles_config_audit']}>
            <ConfigPage />
          </RequireCap>
        }
      />
      <Route
        path="audit"
        element={
          <RequireCap caps={['users_roles_config_audit']}>
            <AuditPage />
          </RequireCap>
        }
      />

      {/* -------- Guides (video learning, LEARN_CONTRACT §4) -------- */}
      <Route
        path="guides"
        element={
          <RequireCap caps={['learn_admin_view']}>
            <GuidesPage />
          </RequireCap>
        }
      />
      <Route
        path="guides/:slug"
        element={
          <RequireCap caps={['learn_admin_view']}>
            <GuidePlayerPage />
          </RequireCap>
        }
      />

      {/* -------- Store workspace (/store/*) -------- */}
      <Route
        path="store/dashboard"
        element={
          <RequireCap caps={['store_analytics_view']}>
            <StoreDashboardPage />
          </RequireCap>
        }
      />
      <Route
        path="store/products"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreProductsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/products/:id"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreProductEditorPage />
          </RequireCap>
        }
      />
      <Route
        path="store/recipes"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreRecipesPage />
          </RequireCap>
        }
      />
      <Route
        path="store/recipes/:id"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreRecipeEditorPage />
          </RequireCap>
        }
      />
      <Route
        path="store/reviews"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreReviewsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/orders"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreOrdersPage />
          </RequireCap>
        }
      />
      <Route
        path="store/shipments"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreShipmentsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/orders/:id"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreOrderDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="store/coupons"
        element={
          <RequireCap caps={['store_coupons_manage']}>
            <StoreCouponsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/offers"
        element={
          <RequireCap caps={['store_coupons_manage']}>
            <StoreOffersPage />
          </RequireCap>
        }
      />
      <Route
        path="store/bulk"
        element={
          <RequireCap caps={['store_bulk_manage']}>
            <StoreBulkPage />
          </RequireCap>
        }
      />
      <Route
        path="store/marketing"
        element={
          <RequireCap caps={['store_marketing_manage']}>
            <StoreMarketingPage />
          </RequireCap>
        }
      />
      <Route
        path="store/customers"
        element={
          <RequireCap caps={['store_customers_view']}>
            <StoreCustomersPage />
          </RequireCap>
        }
      />
      <Route
        path="store/customers/:id"
        element={
          <RequireCap caps={['store_customers_view']}>
            <StoreCustomerDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="store/website"
        element={
          <RequireCap caps={['store_settings_manage']}>
            <StoreWebsitePage />
          </RequireCap>
        }
      />
      <Route path="store/promotions" element={<Navigate to="/store/website" replace />} />
      <Route
        path="store/stock-alerts"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreStockAlertsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/settings"
        element={
          <RequireCap caps={['store_settings_manage']}>
            <StoreSettingsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/members"
        element={
          <RequireCap caps={['store_customers_view']}>
            <StoreMembersPage />
          </RequireCap>
        }
      />
      <Route
        path="store/members/:id"
        element={
          <RequireCap caps={['store_customers_view']}>
            <StoreMemberDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="store/membership-settings"
        element={
          <RequireCap caps={['store_settings_manage']}>
            <StoreMembershipSettingsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/push"
        element={
          <RequireCap caps={['store_customers_manage']}>
            <StorePushCampaignsPage />
          </RequireCap>
        }
      />

      <Route
        path="store/attention"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreAttentionPage />
          </RequireCap>
        }
      />
      <Route
        path="store/returns"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreReturnsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/returns/:id"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreReturnDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="store/support"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreTicketsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/support/:id"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreTicketDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="store/feedback"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreFeedbackPage />
          </RequireCap>
        }
      />
      <Route
        path="store/messages"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreMessagesPage />
          </RequireCap>
        }
      />
      <Route
        path="store/invoices"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreInvoicesPage />
          </RequireCap>
        }
      />
      <Route
        path="store/disputes"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreDisputesPage />
          </RequireCap>
        }
      />
      <Route
        path="store/reconciliation"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreReconciliationPage />
          </RequireCap>
        }
      />
      <Route
        path="store/business"
        element={
          <RequireCap caps={['store_settings_manage']}>
            <StoreBusinessSettingsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/stock"
        element={
          <RequireCap caps={['store_products_manage']}>
            <StoreStockPage />
          </RequireCap>
        }
      />
      <Route
        path="store/setup"
        element={
          <RequireCap caps={['store_settings_manage']}>
            <StoreSetupPage />
          </RequireCap>
        }
      />
      <Route
        path="store/settlements"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <StoreSettlementsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/privacy-requests"
        element={
          <RequireCap caps={['store_privacy_manage']}>
            <StorePrivacyRequestsPage />
          </RequireCap>
        }
      />
      <Route
        path="store/privacy-requests/:id"
        element={
          <RequireCap caps={['store_privacy_manage']}>
            <StorePrivacyDetailPage />
          </RequireCap>
        }
      />
      <Route
        path="store/orders/pick-list"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <PickListPage />
          </RequireCap>
        }
      />
      <Route
        path="store/orders/:id/packing-slip"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <PackingSlipPage />
          </RequireCap>
        }
      />
      <Route
        path="store/orders/:id/courier-label"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <CourierSlipPage />
          </RequireCap>
        }
      />
      <Route
        path="store/orders/:id/label"
        element={
          <RequireCap caps={['store_orders_manage']}>
            <LabelPage />
          </RequireCap>
        }
      />

      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  );
}
