# 04 — Frontend Architecture (Next.js 16.3.2)

- **Document Purpose**: Authoritative frontend architecture manual for Next.js 16.3.2 (React 19, Turbopack, App Router), covering the 73-page route map, edge gateway proxy (`src/proxy.ts`), admin port 3001 injection, contexts, service clients, shared components, and styling conventions.
- **Audience**: Frontend Developers, Full-Stack Engineers, UI/UX Architects, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: Next.js 16 App Router, React 19 Server/Client Components, Tailwind CSS, SWR / React Query, and TypeScript.

---

## 1. Dual-Topology Routing & Runtime Boundaries

The frontend operates as a unified Next.js App Router codebase partitioned into two functional zones:

```
                            Client Browser Request
                                      |
                 +--------------------+--------------------+
                 |                                         |
       Public Storefront Request                  Admin Workspace
       Host: ayaanclothing.com                    Host: ayaanclothing.com/ayc
       Port: 3000 (Next.js PM2)                   Port: 3001 (Node admin-proxy.js)
                 |                                         |
                 |                                  Injects: x-admin-app: true
                 |                                  Injects: x-is-admin-host: 1
                 v                                         v
       +---------------------------------------------------------------+
       |             Next.js 16.3.2 Edge Proxy (src/proxy.ts)          |
       +---------------------------------------------------------------+
                 |                                         |
                 v                                         v
       Public Customer Root Layout                Admin Workspace Layout
       (src/app/layout.tsx)                       (src/app/ayc/layout.tsx)
```

---

## 2. Edge Gateway Proxy (`src/proxy.ts`)

Next.js 16 uses `src/proxy.ts` (formerly `middleware.ts`) to enforce edge security, metadata URL normalization, and Bangladesh geo-blocking before rendering page components.

### 2.1 Core Functional Modules
1. **Sitemap & Robots Normalization**: Strips leading multiple slashes (e.g., `//sitemap.xml`) to prevent Google Search Console crawler errors without issuing HTTP 308 redirects.
2. **Legacy Route Retirement**: Requests matching `/admin` or `/admin/*` are immediately rewritten to `/_not-found` with `HTTP 404 Not Found`. Legacy admin redirects are forbidden.
3. **Admin Gateway Pass-Through**: Requests arriving on port 3001 or matching path `/ayc/*` bypass customer geo-blocking entirely.
4. **Fail-Closed Bangladesh Geo-Blocking**:
   - For customer routes, extracts the client IP from `X-Forwarded-For` or `REMOTE_ADDR`.
   - Dispatches a fast-path internal probe to Laravel: `GET /internal/storefront/access-check` with header `x-internal-secret` (2.5s timeout).
   - If `allowed === true`: Proceeds to storefront rendering.
   - If `preview === true` (Admin Preview Grant): Injects `x-admin-preview-active: 1` and refreshes `ayc_admin_preview` HttpOnly cookie with 1800s (30m) sliding TTL.
   - If `allowed === false`: Emits `HTTP 403 Forbidden` (`GEO_BLOCKED_HTML`).
   - If probe times out or encounters network failure: **Fails closed safely** with `HTTP 503 Service Unavailable` (`SERVICE_UNAVAILABLE_HTML`).

---

## 3. Complete Route Map (All 73 App Router Pages)

### 3.1 Public Storefront & Customer Routes (36 Pages)

| Route Path | File Location | Render Mode | Auth Gate | Purpose & Connected Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | SSR + ISR | Public | Homepage: Hero carousel, categories, 12-item Hot Sale, and featured styles (`GET /api/v1/homepage`). |
| `/products` | `src/app/products/page.tsx` | Client SWR | Public | Catalog browser with filter rails and sort controls (`GET /api/v1/products`). |
| `/products/[slug]`| `src/app/products/[slug]/page.tsx`| SSR | Public | Product detail page: 4:5 image gallery, MOQ tiers, specs, and offer sheet download. |
| `/cart` | `src/app/cart/page.tsx` | Client | Public | Wholesale cart, case pack multipliers, and MOQ validation. |
| `/checkout` | `src/app/checkout/page.tsx` | Client | Verified Buyer | Checkout: address selection, bank wire coordinates, and dynamic tax calculation. |
| `/order-access/[reference]`| `src/app/order-access/[reference]/page.tsx`| SSR | Token Gate | Read-only order tracking view via signed token. |
| `/rfq` | `src/app/rfq/page.tsx` | Client | Public | Custom garment sourcing RFQ submission form. |
| `/search` | `src/app/search/page.tsx` | Client SWR | Public | Instant search results grid. |
| `/wishlist` | `src/app/wishlist/page.tsx` | Client | Customer | Saved wholesale styles. |
| `/login` | `src/app/login/page.tsx` | Client | Guest Only | Wholesale buyer login portal. |
| `/signup` | `src/app/signup/page.tsx` | Client | Guest Only | Wholesale buyer registration form. |
| `/auth/verify-email` | `src/app/auth/verify-email/page.tsx`| Client | Public | Validates email verification callback tokens. |
| `/auth/callback` | `src/app/auth/callback/page.tsx`| Client | Public | Google OAuth 2.0 redirect listener. |
| `/[slug]` | `src/app/[slug]/page.tsx` | SSR | Public | Dynamic CMS rich-text pages. |
| `/compliance` | `src/app/compliance/page.tsx` | Static | Public | ESG, BGMEA, and OEKO-TEX compliance credentials. |
| `/faq` | `src/app/faq/page.tsx` | Static | Public | Frequently Asked Questions. |
| `/terms-and-conditions`| `src/app/terms-and-conditions/page.tsx`| Static | Public | Commercial Terms of Sale. |
| `/privacy-policy` | `src/app/privacy-policy/page.tsx`| Static | Public | Privacy and cookie policy. |
| `/dashboard` | `src/app/dashboard/page.tsx` | Client SWR | Customer | Buyer account overview dashboard. |
| `/dashboard/orders` | `src/app/dashboard/orders/page.tsx`| Client SWR | Customer | Order history table and status tracking. |
| `/dashboard/orders/[id]`| `src/app/dashboard/orders/[id]/page.tsx`| Client SWR | Customer | Order details, wire receipt upload, and Proforma download. |
| `/dashboard/quotes` | `src/app/dashboard/quotes/page.tsx`| Client SWR | Customer | Received official sales quotations. |
| `/dashboard/quotes/[id]`| `src/app/dashboard/quotes/[id]/page.tsx`| Client SWR | Customer | Quotation details, pricing breakdown, and acceptance. |
| `/dashboard/rfq` | `src/app/dashboard/rfq/page.tsx` | Client SWR | Customer | Inbound RFQ tracking ledger. |
| `/dashboard/rfq/[id]` | `src/app/dashboard/rfq/[id]/page.tsx`| Client SWR | Customer | RFQ message thread with factory merchandiser. |
| `/dashboard/addresses`| `src/app/dashboard/addresses/page.tsx`| Client SWR | Customer | Corporate billing and shipping address editor. |
| `/dashboard/company` | `src/app/dashboard/company/page.tsx`| Client SWR | Customer | Company profile, Tax ID, and EORI registration. |
| `/dashboard/documents`| `src/app/dashboard/documents/page.tsx`| Client SWR | Customer | Commercial export document downloads repository. |
| `/dashboard/settings` | `src/app/dashboard/settings/page.tsx`| Client SWR | Customer | Password change and notifications. |
| `/dashboard/wishlist` | `src/app/dashboard/wishlist/page.tsx`| Client SWR | Customer | Synchronized style bookmarks. |
| `/profile/*` (7 aliases)| `src/app/profile/...` | Client SWR | Customer | Profile mirrors for addresses, details, documents, and orders. |

### 3.2 Administrative Workspace Routes (`src/app/ayc/...`) (37 Pages)

| Route Path | File Location | Render Mode | RBAC Permission Gate | Purpose & Connected Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| `/ayc` | `src/app/ayc/page.tsx` | Client SWR | Admin Token | Administrative dashboard redirect. |
| `/ayc/dashboard` | `src/app/ayc/dashboard/page.tsx` | Client SWR | Admin Token | Commercial KPIs, pending payments, active orders. |
| `/ayc/orders` | `src/app/ayc/orders/page.tsx` | Client SWR | `orders.view` | Order ledger with Serial Numbers and status filters. |
| `/ayc/orders/[id]` | `src/app/ayc/orders/[id]/page.tsx`| Client SWR | `orders.view` | Order command workspace: payment approval, delivery staging, cancellation. |
| `/ayc/products` | `src/app/ayc/products/page.tsx` | Client SWR | `products.view` | Catalog table, serial sorting, pinned toggles, `ProductSortModal`. |
| `/ayc/products/new` | `src/app/ayc/products/new/page.tsx`| Client | `products.create` | Product authoring wizard (packaging profile, tiers). |
| `/ayc/products/[id]/edit`| `src/app/ayc/products/[id]/edit/page.tsx`| Client SWR | `products.edit` | Style editor, variant matrix, image gallery uploader. |
| `/ayc/products/stock` | `src/app/ayc/products/stock/page.tsx`| Client SWR | `inventory.view` | Rapid inline variant stock quantity editor. |
| `/ayc/inventory` | `src/app/ayc/inventory/page.tsx` | Client SWR | `inventory.view` | Warehouse inventory matrix and stock adjustment audit log. |
| `/ayc/customers` | `src/app/ayc/customers/page.tsx` | Client SWR | `users.view` | Wholesale buyer CRM directory. |
| `/ayc/customers/[id]` | `src/app/ayc/customers/[id]/page.tsx`| Client SWR | `users.view` | Buyer spending history, lifetime orders, credit profile. |
| `/ayc/rfq` | `src/app/ayc/rfq/page.tsx` | Client SWR | `quotes.view` | Inbound RFQ management desk. |
| `/ayc/rfq/[id]` | `src/app/ayc/rfq/[id]/page.tsx` | Client SWR | `quotes.view` | RFQ message thread and quotation converter. |
| `/ayc/rfq-quotes` | `src/app/ayc/rfq-quotes/page.tsx`| Client SWR | `quotes.view` | Consolidated quotation overview. |
| `/ayc/quotations` | `src/app/ayc/quotations/page.tsx`| Client SWR | `quotes.view` | Official export quotation generator (Incoterms, validity). |
| `/ayc/coupons` | `src/app/ayc/coupons/page.tsx` | Client SWR | `coupons.view` | Coupon editor and sales manager commission binding. |
| `/ayc/coupon-sales` | `src/app/ayc/coupon-sales/page.tsx`| Client SWR | `coupons.view` | Sales manager commission ledger (per-piece and flat). |
| `/ayc/pos` | `src/app/ayc/pos/page.tsx` | Client SWR | `pos.access` | Factory Showroom POS: instant checkout and cash/card capture. |
| `/ayc/marketing` | `src/app/ayc/marketing/page.tsx` | Client SWR | `marketing.view` | Unified Marketing & SEO Workspace (Google tags, robots, canonicals). |
| `/ayc/document-management`| `src/app/ayc/document-management/page.tsx`| Client SWR | `settings.view` | Document settings: factory legal info, bank wire details, dynamic tax rate. |
| `/ayc/documents` | `src/app/ayc/documents/page.tsx` | Client SWR | `orders.view` | Commercial document repository. |
| `/ayc/documents/[type]/[id]`| `src/app/ayc/documents/[type]/[id]/page.tsx`| Client | `orders.view` | PDF viewer iframe for PI, CI, and Packing List review. |
| `/ayc/form-submissions`| `src/app/ayc/form-submissions/page.tsx`| Client SWR | `cms.view` | Inbound contact forms and sample request queue. |
| `/ayc/homepage` | `src/app/ayc/homepage/page.tsx` | Client SWR | `cms.edit` | Hero banners and announcement ticker manager. |
| `/ayc/brands` | `src/app/ayc/brands/page.tsx` | Client SWR | `products.edit` | Brand taxonomy manager. |
| `/ayc/categories` | `src/app/ayc/categories/page.tsx`| Client SWR | `products.edit` | Category taxonomy manager. |
| `/ayc/roles` | `src/app/ayc/roles/page.tsx` | Client SWR | `roles.view` | Granular RBAC role manager. |
| `/ayc/permissions` | `src/app/ayc/permissions/page.tsx`| Client SWR | `roles.view` | RBAC permission catalog and dependency graph. |
| `/ayc/admins` & `/administrators`| `src/app/ayc/admins/page.tsx`| Client SWR | `users.view` | Administrative staff account directory. |
| `/ayc/pages/*` (3 pages)| `src/app/ayc/pages/...` | Client SWR | `cms.view` | CMS static rich-text page creator and editor. |
| `/ayc/settings` | `src/app/ayc/settings/page.tsx` | Client SWR | `settings.view` | Global system settings (Aramex toggle, Bangladesh geo-block toggle). |
| `/ayc/setup-account` | `src/app/ayc/setup-account/page.tsx`| Client | Public Token | First-time administrative onboarding credential setup. |
| `/ayc/login` | `src/app/ayc/login/page.tsx` | Client | Public | Administrative authentication portal with native honeypot. |

---

## 4. Shared Component Families & Architecture

1. **Navigation & Headers**:
   - `src/components/layout/Navbar.tsx`: Global storefront navigation, category links, search trigger, cart badge, and auth dropdown.
   - `src/components/layout/Header.tsx`: Responsive header bar with Deliver-to selector and currency indicator.
   - `src/components/layout/AnnouncementTicker.tsx`: Marquee banner for live manufacturing announcements.
2. **Homepage Merchandising**:
   - `src/components/home/HeroBanner.tsx`: Hero carousel with title, subtitle, and CTA links.
   - `src/components/home/CategoriesSection.tsx`: Text-based category chips with 4-row mobile cutoff and show-more toggle.
   - `src/components/home/HotSaleSection.tsx`: Exactly 12 randomly selected eligible styles with stock indicators.
   - `src/components/home/FeaturedProductsSection.tsx`: Catalog sequence display adhering strictly to `sort_order ASC`.
3. **Product Catalog & PDP**:
   - `src/components/product/ProductCard.tsx`: Standard catalog card (4:5 aspect ratio image, MOQ, starting FOB price).
   - `src/components/product/ProductGallery.tsx`: High-resolution product image gallery with zoom inspection.
   - `src/components/product/TieredPricingTable.tsx`: Volume discount break table.
4. **Administrative Operations**:
   - `src/components/admin/AdminSidebar.tsx`: Administrative navigation tree grouped by operational domains.
   - `src/components/admin/orders/OrderFinancialSummary.tsx`: Canonical financial summary displaying Net Merchandise Value, Tax, Shipping, Commercial Invoice Total, Amount Paid, and conditional Balance Due.
   - `src/components/admin/products/ProductSortModal.tsx`: Visual drag-and-drop catalog reordering modal preserving pinned hierarchy.
   - `src/components/admin/orders/DeliveryStageModal.tsx`: Consignment delivery manager supporting partial SKU dispatch.

---

## Source files
- `/tmp/ayc-deployed/src/proxy.ts`
- `/tmp/ayc-deployed/scripts/admin-proxy.js`
- `/tmp/ayc-deployed/src/app/` (All 73 App Router page files)
- `/tmp/ayc-deployed/src/components/home/CategoriesSection.tsx`
- `/tmp/ayc-deployed/src/components/admin/orders/OrderFinancialSummary.tsx`

## Evidence
- AST scan confirmed 73 page routes under `src/app/`.
- Inspected `src/proxy.ts` verifying fail-closed geo-blocking and admin preview grant refresh.
- Verified Next.js standalone build configuration with Turbopack in `package.json`.
