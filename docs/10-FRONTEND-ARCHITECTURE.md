> **Document:** `10-FRONTEND-ARCHITECTURE.md` | **Audience:** Both | **Scope:** `Next.js 16.5.0 App Router, React 19 UI hierarchy, edge proxy, client state, API services, forms, and responsive rules` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# 10 — Frontend Architecture

The frontend is a unified **Next.js `16.5.0`** App Router + **React `19.2.8`** + **TypeScript `5.9.3`** application serving three surfaces from a single build (`[CONFIRMED]`):
1. **Public B2B Storefront** (`/`, `/search`, `/products/[slug]`, `/cart`, `/rfq`, CMS/legal pages)
2. **Customer Account Portal** (`/dashboard/*` plus legacy `/profile/*` redirects)
3. **Administrative Portal** (`/efg27/*`, exposed internally via `scripts/admin-proxy.js` on port `3001` and externally behind Nginx `/efg27` header injection)

---

## 1. Framework Configuration, Build & Edge Routing

### 1.1 `next.config.ts` Build & Rewrite Behavior (`[CONFIRMED]`)
- **Build directory**: `distDir: process.env.NEXT_DIST_DIR || ".next"`.
- **Internal Proxy Origin Preservation**: `skipProxyUrlNormalize: true` (`next.config.ts:8`) preserves bound `127.0.0.1:<port>` origin across Proxy rewrites so `resolve-routes` treats internal rewrites locally rather than proxying `https://localhost:<port>`.
- **Strict TypeScript build gate (`SEC-11`):** `typescript: { ignoreBuildErrors: false }` ensures `next build` fails immediately on TypeScript errors, backed by explicit `npx tsc --noEmit` in CI.
- **Redirects (`permanent: false`)**: `/register -> /signup`, `/orders -> /dashboard/orders`, `/account -> /profile`, `/addresses -> /dashboard/addresses`, `/quotations -> /dashboard/quotes`, `/dashboard/reorder -> /dashboard/orders`.
- **Rewrites**: resolves API target via `NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1"` (trimmed to `/api`):
  - `/api/:path* -> ${apiBase}/:path*`
  - `/efg27/api/:path* -> ${apiBase}/:path*`
  - `/efg27/storage/:path* -> /storage/:path*`
- **Image Optimization (`images`) & CSP (`SEC-10`/`SEC-11`)**: `dangerouslyAllowLocalIP` removed; `remotePatterns` allows `ayaanclothing.com`, `www.ayaanclothing.com`, `images.unsplash.com`, `images.pexels.com`, `placehold.co`, `via.placeholder.com`, `127.0.0.1`, `localhost`, and `**.amazonaws.com`. `next.config.ts` sets `Content-Security-Policy` headers permitting required Google Tag Manager / Google Analytics / Google Ads hosts (`googletagmanager.com`, `google-analytics.com`, `googleadservices.com`, `doubleclick.net`, `google.com`).

### 1.2 Next.js 16 Edge Proxy (`src/proxy.ts`, 391 lines `[CONFIRMED]`)
Next.js 16 replaces legacy `src/middleware.ts` with `proxy(request: NextRequest)` (`createInternalRewriteUrl()` at lines `22-28` preserves `request.url` origin so `NextResponse.rewrite` resolves internally even behind `X-Forwarded-Proto: https`) matching `/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)`:
1. **Sitemap/Robots normalization**: rewrites `^/+sitemap\.xml/?$` -> `/sitemap.xml` and `^/+robots\.txt/?$` -> `/robots.txt` to avoid HTTP `308` redirects for search crawlers.
2. **Legacy `/ayc/*` & `/admin/*` isolation**: `/admin/set-password` and `/admin/setup-account` use internal `NextResponse.rewrite` to `/efg27/setup-account` preserving query params without leaking `/efg27` in HTTP `Location` headers; all `/ayc`, `/ayc/*`, and other `/admin`, `/admin/*` requests rewrite to `/_not-found` with HTTP `404` (avoiding admin URL enumeration).
3. **Admin host & portal rewrite**: requests on `:3001`, `admin.*` host, or trusted gateway headers rewrite root `/` -> `/efg27/dashboard`, `/login` -> `/efg27`, and non-`/efg27` paths -> `/efg27${pathname}`, injecting `x-is-admin-host: 1`, `x-admin-app: true`, `x-pathname`, and `X-Robots-Tag: noindex, nofollow, noarchive`. `/efg27*` requests skip storefront geo-blocking.
4. **Inbound header scrubbing**: customer routes delete any client-supplied `x-admin-app`, `x-is-admin-host`, `x-ayc-admin-mode`, `x-admin-preview-active`, and `x-admin-preview-user` headers.
5. **Fail-closed Bangladesh Geo-Gate**: forwards `x-internal-secret`, `x-internal-client-ip`, and `ayc_admin_preview` cookie to `GET ${INTERNAL_API_URL}/internal/storefront/access-check` (`2500ms` timeout, rewriting `https://ayaanclothing.com` to `http://127.0.0.1:8000/api/v1` for local loopback SSR). Returns HTTP `503` on backend failure/timeout, HTTP `403` when blocked, or refreshes `ayc_admin_preview` HttpOnly cookie (`1800s` maxAge) with `Cache-Control: private, no-store` when preview grant is active.

---

## 2. Complete Route & Page Map (`src/app/`: 106 Files, 79 `page.tsx`)

Note: Zero Next.js API Route Handlers (`route.ts`) or `loading.tsx` files exist in `src/app/`. Backend REST routes are proxied via Nginx and `next.config.ts`.

### 2.1 Root, Metadata & System Routes (8 files)
- `src/app/layout.tsx`: Server Component `generateMetadata()` (skips storefront tracking tags on `/efg27`; sets canonical `metadataBase`, `seo_robots_index` global `noindex` override, Org + WebSite JSON-LD, Meta Pixel + Google Tags); mounts global provider stack and `GlobalNumberInputWheelGuard`.
- `src/app/page.tsx`: Homepage (banner, ticker, featured brands, featured products, Hot Sale strip, FAQs).
- `src/app/error.tsx`, `src/app/globals.css`, `src/app/favicon.ico`, `src/app/manifest.ts`, `src/app/robots.ts` (disallows retired `/ayc` and `/admin`, `/profile`, `/dashboard`, `/order-access`, `/cart`, `/checkout`, `/login`, `/signup`, `/api/*`, and intentionally omits `/efg27` while `X-Robots-Tag` + layout `noindex` block indexing), `src/app/sitemap.ts` (`revalidate = 3600`, outputs `[]` when `seo_robots_index === false`).

### 2.2 Public Storefront, Transactional & Dynamic CMS Routes (21 files)

| Route Path | File (`src/app/...`) | Rendering / Guard / Notes |
| :--- | :--- | :--- |
| `/products` | `products/page.tsx` | Server `redirect("/search")` |
| `/products/[slug]` | `products/[slug]/page.tsx`, `ProductDetailView.tsx`, `error.tsx` | Wholesale PDP with full tier selector, variants, media gallery; `#add-to-rfq-button` permanently removed |
| `/search` | `search/page.tsx`, `search/layout.tsx` | Multi-filter, category chips, price/name/manual sorting, search history |
| `/cart` | `cart/page.tsx`, `cart/layout.tsx` (`noindex`), `cart/error.tsx` | In-place piece/package quantity editor (`CartQuantityInput`), bulk delete, triggers `CheckoutModal` |
| `/checkout` | `checkout/page.tsx`, `checkout/layout.tsx` (`noindex`) | Client redirect: requires customer auth or sends to `/login`; sets `sessionStorage.ayaan_open_checkout` and navigates to `/cart?openCheckout=true` |
| `/wishlist` | `wishlist/page.tsx` | Customer wishlist UI (redirects/prompts login as needed) |
| `/rfq` | `rfq/page.tsx`, `rfq/layout.tsx`, `rfq/RfqLayoutClient.tsx` | Renders inside `DashboardLayoutClient` when logged in as customer, open public RFQ builder for guests with IndexedDB draft persistence |
| `/order-access/[reference]` | `order-access/[reference]/page.tsx`, `order-access/layout.tsx` (`noindex`) | Guest/public order tracking lookup by reference |
| `/faq`, `/compliance`, `/privacy-policy`, `/terms-and-conditions` | `{faq,compliance,privacy-policy,terms-and-conditions}/page.tsx` | Static/CMS-backed informational & legal pages (`legal_pages` API) |
| `/{slug}` | `[slug]/page.tsx` (`force-dynamic`) | Dynamic CMS Page Builder renderer (`<CmsPageView />`), blocks `RESERVED_SLUGS`, follows `previous_slugs` 301 redirects |

### 2.3 Storefront Authentication Routes (9 files)

| Route Path | File (`src/app/...`) | Purpose & Key Guards |
| :--- | :--- | :--- |
| `/login` | `login/page.tsx`, `login/layout.tsx` (`noindex`) | Customer login + Google OAuth + `sanitizeRedirectUrl()`; preserves cart/RFQ draft context |
| `/signup`, `/register` | `signup/page.tsx`, `signup/layout.tsx`, `register/page.tsx` | Customer registration (no admin sign-in links); `/register` renders `SignUpPage` cleanly alongside Next redirect |
| `/forgot-password`, `/reset-password` | `forgot-password/page.tsx`, `reset-password/page.tsx` | Customer password recovery (`60s` cooldown, email/status validation feedback) |
| `/auth/callback`, `/auth/verify-email` | `auth/callback/page.tsx`, `auth/verify-email/page.tsx` | Exchanges Google OAuth `ticket` via `/auth/google/exchange`; email verification confirmation & resend UI |

### 2.4 Customer Portal `/dashboard/*` & Legacy `/profile/*` Aliases (23 files)
- **Layout & Guard**: `src/app/dashboard/layout.tsx` (`noindex,nofollow`) wraps `DashboardLayoutClient.tsx` + `error.tsx`, enforcing authenticated `role === 'customer'`.
- **12 Customer Pages**: `dashboard/page.tsx` (overview), `orders/page.tsx`, `orders/[id]/page.tsx` (`#section-payment-settlement` immediately after `#section-order-lifecycle`), `quotes/page.tsx`, `quotes/[id]/page.tsx`, `rfq/page.tsx`, `rfq/[id]/page.tsx`, `addresses/page.tsx`, `company/page.tsx`, `documents/page.tsx`, `wishlist/page.tsx`, `settings/page.tsx`.
- **7 Legacy Redirects (`/profile/*`)**: `profile/layout.tsx` (`noindex`) + `page.tsx`, `addresses/page.tsx`, `details/page.tsx`, `documents/page.tsx`, `orders/page.tsx`, `orders/[id]/page.tsx`, `wishlist/page.tsx` redirecting cleanly to `/dashboard/*`.

### 2.5 Admin Portal `/efg27/*` (42 files + `/admin/set-password`)
- **Shell & Auth (`9` `/efg27/*` + `1` `/admin/*`)**: `efg27/layout.tsx` (`noindex`), `efg27/AdminLayoutClient.tsx` (`AdminAuthProvider`, `GlobalToast`, `MandatoryPasswordChangeModal`, `AdminImpersonationBanner`, redirects `isSalesManagerOnly` -> `/efg27/coupon-sales`), `efg27/error.tsx`, `efg27/not-found.tsx`, `efg27/page.tsx` (`AdminLoginPage`), `efg27/login/page.tsx` (`redirect("/efg27")`), `efg27/forgot-password/page.tsx`, `efg27/reset-password/page.tsx`, `efg27/setup-account/page.tsx` (plus legacy `src/app/admin/set-password/page.tsx` re-exporting `SetupAccountPage`).
- **Admin Operational Modules (`33` `page.tsx` — UI-gated via `AdminPageGate` & `AdminSidebar` `can()` checks `[CONFIRMED]`)**:
  - `efg27/dashboard` (`analytics.dashboard.view`)
  - `efg27/products`, `efg27/products/new`, `efg27/products/[id]/edit` (`product.*`)
  - `efg27/products/stock`, `efg27/inventory` (`inventory.view` strict, zero `product.view` fallback)
  - `efg27/brands` (`brand.view`), `efg27/categories` (`category.view`)
  - `efg27/orders`, `efg27/orders/[id]` (`order.view`), `efg27/pos` (`pos.view`)
  - `efg27/customers`, `efg27/customers/[id]` (`customer.view`)
  - `efg27/rfq`, `efg27/rfq/[id]` (`rfq.view`), `efg27/rfq-quotes` (client `router.replace("/efg27/rfq")`), `efg27/quotations` (`quotation.view`)
  - `efg27/documents`, `efg27/documents/[type]/[id]`, `efg27/document-management` (`document.view` / `documents.manage`)
  - `efg27/coupons` (`coupon.view`), `efg27/coupon-sales` (`coupon.sales.view`)
  - `efg27/homepage` (`homepage.view`), `efg27/marketing` (5-tab SEO/GSC/Tags, `marketing.view`), `efg27/settings` (`settings.view`)
  - `efg27/administrators` (`admin.view`), `efg27/admins` (`redirect("/efg27/administrators")`), `efg27/roles` (`role.view`), `efg27/permissions` (`permission.view`)
  - **CMS Page Builder & Forms**: `efg27/pages` (`522L`), `efg27/pages/new` (`529L`), `efg27/pages/[id]` (`819L`), `efg27/form-submissions` (`page.*`, **implemented live despite `AGENTS.md` exclusion rule**).

---

## 3. State Management, Contexts & Client Storage

Instead of `src/context/`, state lives across 8 React Context providers inside [`src/lib/`](../src/lib):

| Context Provider | Storage / Persistence Keys | Responsibility & Isolation Guard |
| :--- | :--- | :--- |
| `AuthContext` (`src/lib/AuthContext.tsx`) | `localStorage.ayaan_auth_token`, `sessionStorage.ayaan_logged_out` | Customer-only (`role === 'customer'`); clears if non-customer token detected; listens to `ayaan:session_expired` |
| `AdminAuthContext` (`src/lib/AdminAuthContext.tsx`) | `localStorage.ayaan_admin_token`, HttpOnly `ayc_admin_preview` cookie | Resets `adminUser` & `rbacProfile` to `null` on each `fetchSession()`; exposes `can()`, `isSuperAdmin`, `isSalesManagerOnly`, impersonation & preview grant actions |
| `CartContext` (`src/lib/CartContext.tsx`) | API `/cart` + `sessionStorage.ayc_cart_deselected_keys` + guest cart storage | Synchronizes cart lines by `(productId, variantId, size)`, triggers server revalidation & Meta/GA `AddToCart` |
| `WishlistContext` (`src/lib/WishlistContext.tsx`) | API `/wishlist` + guest storage | Cleared on non-customer login; merges guest items upon customer auth |
| `RfqContext` (`src/lib/RfqContext.tsx`) & `draft-storage.ts` | `localStorage.ayaan_b2b_rfq_cart`, IndexedDB `AyaanRfqDraftDB` (7-day TTL), `sessionStorage.ayaan_has_rfq_draft` | Preserves up to 8 raw `File`/`Blob` uploads per item across OAuth/login redirects; clears only on HTTP `201` |
| `SiteSettingsContext` (`src/lib/SiteSettingsContext.tsx`) | `ayaan_site_settings_cache` | Hydrates branding, legal, social, SEO, and WhatsApp profile (filtering deprecated demo numbers) |
| `PreferencesContext` (`src/lib/PreferencesContext.tsx`) | `ayaan_user_preferences` | Enforces USD (`formatPrice`), clears legacy `ayaan_locale` key, shares bidirectional destination country state (`DELIVER TO` Header <-> `ProductShippingEstimator` <-> `checkout-draft.ts`) across tabs & same-tab events |
| `ProductModalContext` (`src/lib/ProductModalContext.tsx`) | React state | Controls global Quick View / Quick Add modal (`ProductQuickAddModal.tsx`) |

---

## 4. API Client Layer & Services (`33` + `11` Modules)

- **Core Client ([src/services/api-client.ts](../src/services/api-client.ts))**:
  - Isolates `ayaan_auth_token` (storefront/customer) from `ayaan_admin_token` (active when path starts with `/efg27`, host contains `admin.` or `:3001`, or endpoint starts with `/admin/` or `/auth/admin/`).
  - Attaches `X-Internal-Secret: process.env.INTERNAL_API_SECRET` strictly in Server Components (`typeof window === 'undefined'`).
  - Forces `https://ayaanclothing.com/api/v1` in production if `baseUrl` resolves to localhost unless `APP_ENV === 'testing'` or `NEXT_PUBLIC_APP_ENV === 'testing'`.
  - Rejects `mock_token_*` / `admin_token_usr_*` tokens outside `ayaan_frontend_only_mode`; dispatches `ayaan:session_expired` on unexpected `401`.
- **Service Modules**:
  - Public/Customer (`18` in `src/services/`): `auth`, `brand`, `category`, `cart`, `cms-page`, `coupon-validation`, `homepage`, `marketing`, `order`, `product` (`1,874L`: `normalizeToB2BProduct`, `toStorefrontProduct`, `generateProductSku`), `rfq`, `search-history`, `security`, `shipping`, `site-settings`, `wishlist`, `api-client`, `index`.
  - Admin (`15` in `src/services/admin/`): `admin-auth`, `admin-user`, `analytics`, `coupon`, `customer`, `dashboard`, `document-settings`, `inventory` *(contains stale `/admin/warehouses` call)*, `notification`, `order` (`1,164L`), `pos` *(contains stale `/admin/pos/warehouses` call)*, `rbac`, `rfq`, `supplier`, `index`.
  - Facades/Domain Helpers (`11` in `src/lib/services/`): `address.service.ts` (`/addresses`), `quotations.ts`, `storage.ts`, `product-draft.service.ts`, `shipping-package.ts`, `explorer-coordinator.ts`, plus re-exports (`brands`, `categories`, `orders`, `products`, `rfq`).

---

## 5. Components, Forms, Toasts, Design System & UI Constraints

Full UI design tokens, typography, grids, Apple `WKWebView`/iOS Safari lightbox rules, overlay focus contracts, and `/efg27` table/pagination specs live in [`23-UI-UX-DESIGN-SYSTEM.md`](./23-UI-UX-DESIGN-SYSTEM.md).

- **Component Distribution (`369` files)**: `admin/` (`267`), `common/` (`21` incl. `SearchableCountryCombobox.tsx`), `product/` (`20` incl. `ProductCountryCombobox.tsx`), `home/` (`14`), `account/` (`11`), `cms/` (`10`, 8 section renderers matching backend `CmsPage::SECTION_TYPES`), `dashboard/` (`8`), `layout/` (`7`), `cart/` (`4`), `analytics/` (`3`), `auth/` (`1`), `legal/` (`1`), `ui/` (`1`), `wishlist/` (`1`). Standard admin pagination/filtering reuses [`useAdminListing`](../src/hooks/useAdminListing.ts).
- **UI & Form Invariants**:
  - **Product Form (`ProductForm.tsx`)**: Left column (`Basic Info` incl. manual unique `Product ID` -> `Basic Specs` -> `Packaging` [cartons, dimensions, `net_weight <= gross_weight`] -> `Per-Piece Shipping Pricing` [Door-to-Door Courier, optional positive Sea Cargo, and FOB defaults + independent ISO-2 country overrides via `ProductShippingPricingSection.tsx` & `SearchableCountryCombobox`] -> collapsed `Package Assortment`); Right column (`Pricing [TIER | MOQ | UNIT PRICE]` -> `Media & Gallery` -> `SEO` -> `Publishing`). Create mode sends `initial_stock`/`stock` (requiring `inventory.adjust` when `> 0`); edit mode passes `undefined` so catalog updates never overwrite inventory.
  - **Checkout Modal (`CheckoutModal.tsx`)**: Calls public `POST /api/v1/checkout/validate`, reconciles multi-item cart `(shipping_method, shipping_country_code)` states cleanly (Case A/B/C), transitions sequentially with `CheckoutAuthGateModal` (1 modal backdrop at a time), persists tab-scoped `ayc_guest_checkout_draft_v1`, keeps promo `useEffect` hooks unconditionally above `if (!isOpen) return null` (preventing React Error #310), offers equal-height `DOOR TO DOOR`, optional positive `SEA CARGO`, and `FOB` selector cards (paid methods included in payable total; `FOB` `$0.00` buyer-arranged freight), and renders legacy UI copy stating email verification is optional while retaining HTTP 403 `EMAIL_VERIFICATION_REQUIRED` error handling (`[CONFLICTING]`). Zero Stripe checkout controls exist on storefront checkout (`paymentMethod: "proforma_invoice"`), although admin modals (`OrderRefundModal.tsx`, `OrderPaymentInventoryCard.tsx`) list `"credit_card"`/`"stripe"` options.
  - **POS Terminal (`src/app/efg27/pos/page.tsx` & `src/lib/pos-quantity.ts`)**: String-backed `#pos-custom-quantity-input` prevents `parseInt || 1` input jumping; deterministic React 19 pure line keys `${product.id}_${variant?.id || "base"}`; requires variant selection when product has active variants.
  - **Toast, Media & Modal Portals**: Global feedback uses [`notify`](../src/lib/flash-toast.ts) -> `GlobalToast.tsx` (`fixed top-4 right-4 z-[9999]`); `AdminLogoutConfirmModal` and PDP gallery lightbox portal to `document.body` (`100dvh` fixed iOS `WKWebView` / Safari hardening); `normalizeImageUrl()` / `getBrandLogoUrl()` strip legacy `/ayc/storage/` prefixes; `StorefrontShell` applies `pointer-events-none select-none inert aria-hidden` behind blocking auth overlays.
  - **Admin `403` vs Backend Auth**: `AdminPageGate` hides route views client-side (`isSuperAdmin` only sees permission slugs/email details); actual security is enforced server-side by Laravel `permission:*` and `super_admin` middleware.
  - **Design & Responsive Rules**: Tailwind v4 OKLCH/HEX theme tokens, responsive breakpoints `xs (320px)` / `sm (360px)` / `md (768px)` / `lg (1024px)` / `xl (1280px)`, fixed USD pricing, `4:5` (catalog grid/PDP) & `3:4` (related/search) aspect ratios, inline text-only mobile category chip bar (4-row limit), single-language `<html lang="en" dir="ltr">`. Details in [`23-UI-UX-DESIGN-SYSTEM.md`](./23-UI-UX-DESIGN-SYSTEM.md).

---

## Unverified items and open questions

1. **[UNVERIFIED: Dead frontend `/admin/warehouses` and `/admin/pos/warehouses` calls]:** [`src/services/admin/inventory.service.ts`](../src/services/admin/inventory.service.ts) and [`src/services/admin/pos.service.ts`](../src/services/admin/pos.service.ts) still define client methods targeting removed backend warehouse endpoints (`[CONFIRMED]`); whether any UI button still invokes them runtime-wide was not verified in a live browser click-through after `9b1d491`.
2. **[UNVERIFIED: `loading.tsx` / Streaming Suspense boundaries]:** Zero `loading.tsx` files exist in `src/app/`; client components handle skeleton loaders inline. Per-page Core Web Vitals/TTFB behavior under slow backend responses was not benchmarked.
