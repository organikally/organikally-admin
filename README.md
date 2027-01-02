# Organikally Admin Portal

Desktop-first web console for Organikally's door-to-door field-sales platform. Managers, finance,
warehouse and admin staff use it to run coverage, sales, receivables, inventory and the pre-sales
order lifecycle. Role- and territory-scoped (RBAC).

Built against the cross-repo `CONTRACT.md` — field names, enums, endpoints, RBAC matrix and brand
tokens all come from there. This repo is independent (no shared package with the field app); the
design tokens are reproduced locally in `tailwind.config.js`.

## Stack

- Vite + React 18 + TypeScript
- Tailwind CSS (Organikally brand tokens)
- TanStack Query (server state) + React Router
- Recharts (analytics)
- Leaflet + supercluster (real tiled map: Outlets, Live Ops, Outlet detail)

## Getting started

```bash
npm install
cp .env.example .env       # point VITE_API_BASE at your backend
npm run dev                # http://localhost:5174
```

`VITE_API_BASE` defaults to `http://localhost:8000/api/v1` (contract §10).
`VITE_STORE_ENABLED` (optional, default `true`) hides the Store workspace when set to `false`.
`VITE_STORE_URL` (optional, default `https://organikaly.com`) is the public website's address, used to preview pictures stored as paths like `/media/a.jpg`.

## Map (OUTLET_MAP_CONTRACT §2)

The outlets map is a real Leaflet map — tiled, zoomable, pannable, clustered.

- **Tiles.** `VITE_MAP_TILE_URL` (optional) sets the raster `{z}/{x}/{y}` basemap. Default is
  **CARTO Positron** — OpenStreetMap data in a light, muted style that sits under the brand palette
  instead of fighting the status pins.
- **Attribution is mandatory.** OpenStreetMap's ODbL and the tile provider's terms both require
  credit. `src/components/map/tiles.ts` re-appends the OSM credit if a custom
  `VITE_MAP_TILE_ATTRIBUTION` omits it, and no code path renders tiles without it. Do not remove it.
- **Data.** `GET /outlets/geo` (contract §1) — one non-paginated, territory-scoped feed of every
  outlet with coordinates. The map plots **all** of them; only the list view is paginated.
- **Clustering** is required, not cosmetic: the feed is capped at 5,000 outlets server-side and raw
  pins at that count are unusable. supercluster indexes the set and only the markers actually on
  screen become DOM.
- **Lazily loaded.** Leaflet + supercluster + leaflet.css sit in their own chunk behind
  `MapPanel`'s `React.lazy` boundary, so they never enter the entry bundle — and a manager who
  stays on the Outlets list view never downloads them at all.
- **Honest states.** A truncated feed, outlets with no coordinates, and an empty result each get a
  visible, specific message rather than a silently short map or a grey void.

## Workspaces

The portal hosts two RBAC-separated workspaces in one app, switched from a pill at the top of the
sidebar:

- **Field Sales** — the SFA console (dashboard, live ops, outlets, orders, receivables, catalog,
  inventory, admin). Gated by the §5 field-sales capabilities.
- **Store** — the D2C store admin (STORE_CONTRACT §6/§7) under the `/store/*` route prefix. Gated by
  the seven store capabilities (`store_products_manage`, `store_orders_manage`, `store_coupons_manage`,
  `store_customers_view`, `store_customers_manage`, `store_settings_manage`, `store_analytics_view`)
  carried by the `store_manager` role (plus `admin`/`super_admin`).

A role only sees the workspaces it has caps in: `store_manager` sees only Store, field roles see only
Field Sales, `admin`/`super_admin` see both. The landing route is workspace-aware (a store-only user
lands on `/store/dashboard`, never a field analytics page), and the previously-ungated field routes
(`/dashboard`, `/outlets`, `/orders`) are now cap-guarded so a store-only role gets the access screen
instead of firing field APIs. Money in the Store workspace is integer paise on the wire (STORE
§0.1) — displayed as INR via `formatPaise`, product price entered in INR and sent in INR (backend
converts), all other amounts converted to paise via `inrToPaise` before send.

### Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check (`tsc -b`) then production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests for the logic in `src/lib`, and a few screens drawn from ready-made data (`node --test`; needs Node 22.18 or newer, no extra packages) |

## Demo accounts (from the seed plan, §9)

Password for all: `Organikaly@123`

| Email | Role | Sees |
|---|---|---|
| `admin@organikaly.in` | Admin | Everything |
| `asm.delhi@organikaly.in` | ASM | Approvals, routes, team performance, territory-scoped |
| `head@organikaly.in` | Regional Head | Multi-territory performance, catalog (view) |
| `wh@organikaly.in` | Warehouse Manager | Inventory, order transitions/dispatch |
| `finance@organikaly.in` | Finance | Receivables, reconciliation, credit override |

The login screen lists these and one-click fills them.

## RBAC

The §5 capability matrix lives in `src/auth/rbac.ts`. The UI hides/disables actions a role can't
perform (defense-in-depth) and route guards (`RequireCap`) block direct navigation. The backend is
the authoritative enforcer; territory scoping is server-side — the portal surfaces the caller's
scope but never widens it.

## Screens

- **Login** — credentialed sign-in, demo account shortcuts.
- **Dashboard** — coverage %, strike rate, sales MTD, outstanding (with prior-period growth);
  sales by SKU/rep/region/category vs. prior period; receivables aging; coverage trend + by-rep.
- **Live Ops** — per-rep visits today, route progress %, last-known location (auto-refreshing).
- **Outlets** — list/map/search, detail with profile, commercials, location, dedupe and visit
  history.
- **Approval Queue** — approve (sets geofence + credit limit + class) / reject field-onboarded outlets.
- **SKUs / Catalog** — CRUD with MRP/PTR/PTD pricing, GST, HSN, MOQ.
- **Inventory** — per-warehouse available/reserved/reorder with low-stock filter and adjustments.
- **Orders** — list + detail with the pre-sales state machine (draft → … → invoiced, + cancelled),
  stock/credit semantics, status history, credit override.
- **Payments & Receivables** — aging buckets (0–30 / 31–60 / 60+), reconciliation (record collections).
- **Users & Roles** — staff accounts, roles, territory scope. A super admin can reset a password from the row; it is shown once.
- **Territories & Beats** — Region → Area → Beat hierarchy.
- **Config** — geofence radius, GPS accuracy, credit policy, reason codes, custom outlet fields.
- **Audit Log** — who-changed-what with before/after diff. Field names come from `FIELD_LABELS` in
  `src/lib/errors.ts`, record and action names from `src/lib/audit.ts`; a new field, record or action
  still reads sensibly without a label, so add one only when its own name is jargon.
- **Guides** (`/guides`, `/guides/:slug`) — video learning (LEARN_CONTRACT §4). Admin-only training
  for this portal (presigned playback URLs, TTL 6h, re-minted on expiry) plus a read-only "Field
  guides" tab that previews the public catalog a rep sees. Search covers title / summary /
  description / transcript; chapter list seeks the player; prev/next walk the track in sequence;
  watch progress is kept in localStorage.

### Store workspace (`/store/*`)

- **Store Dashboard** — revenue / paid orders / AOV / pending-fulfilment KPIs, top products, low
  stock, recent orders (analytics summary §6.8).
- **Products** — list + create/edit with SEO (slug / seo_title / seo_description / og_image /
  canonical), INR pricing, image upload via `/media`, merchandising flags (featured / hero / badges /
  sort order) and publish/unpublish/archive (triggers storefront revalidation).
- **Needs attention** (`/store/attention`, the landing page, with a live count in the sidebar) — every
  failed refund, stuck payment event, waiting return, unanswered ticket, open dispute and failed customer
  message, most urgent first (COMMERCE_API 2.4). Stuck Razorpay events can be replayed from it.
- **Orders** — list + filters (status / payment / date / needs-review, also from the address) and detail
  with the fulfillment state machine: pack, ship or book a courier, deliver, cancel (refund-gated),
  refund (checked against what is left, keyed so a retry cannot double refund; a refund whose answer was
  lost is resumed), parcel-came-back. Timeline of status, courier scans and refunds, GST invoice state
  with blockers and "generate", customer messages, returns for the order.
- **Returns** — queue + detail: customer photos, approve, reject, goods received (restock is off by
  default), partial refund with a preview, replace.
- **Support tickets**, **Delivery feedback**, **Message log** (stats, delivery-provider warnings, resend),
  **Invoices** (readiness, issue pending with a back-dating warning), **Disputes**, **Reconciliation**.
- **Business details** — the seller's legal details; per-field server errors; only changed fields are sent.
- **Coupons** — CRUD with type (percent / fixed / free-shipping), value, min spend, scope, validity
  window and usage caps. Dates are shown on this device's clock; the server keeps them in UTC. Every
  date-and-time box goes through `toLocalInput` / `fromLocalInput` in `src/lib/format.ts`, never by hand.
- **Customers** — list + detail (profile, addresses, lifetime value, orders) with block/unblock
  (manage cap only).
- **Website** — banners, top strip, home page parts and "Start with these" products, category menu, FAQs, contact links and delivery wording. `/store/promotions` redirects here.
- **Stock Alerts** — back-in-stock subscriber list.
- **Store Settings** — shipping flat fee + free-shipping threshold, pincode serviceability,
  fulfillment warehouse, payment and return windows, Razorpay key, kill switch. Only changed fields are
  sent; risky changes ask first.

## API client

`src/api/` holds the typed client:

- `types.ts` — domain types mirroring both contracts (CONTRACT §2/§3 + STORE_CONTRACT §3 enums,
  §4 model, §6.9 admin DTOs).
- `http.ts` — fetch core: base URL, bearer auth, error envelope, idempotency keys, 401 handling.
- `client.ts` — one typed method per Field-Sales endpoint (§4), grouped by module.
- `storeClient.ts` — `storeApi.{products,orders,coupons,customers,content,settings,stockAlerts,
  analytics,media}` mirroring STORE_CONTRACT §6, reusing the same `request()`/`newIdempotencyKey()`
  helpers and `Paginated<T>` envelope.

## Project layout

```
src/
  api/         typed client + types + http core
  auth/        AuthContext + RBAC matrix
  components/
    ui/        primitives, table, modal, pills, toast, map, filters, logo
    charts/    KPI card + Recharts wrappers
    layout/    AppShell (side nav), PageHeader, route guards, nav config
  lib/         formatters, order lifecycle, money parsing, idempotency keys, error helper, action runner
  pages/       one file per screen
tests/         node:test unit tests for src/lib and a few screens (`npm test`)
```
