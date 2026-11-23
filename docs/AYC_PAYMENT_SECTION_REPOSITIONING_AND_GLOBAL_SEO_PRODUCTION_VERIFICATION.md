# AYAAN CLOTHING (AYC) — PAYMENT SECTION REPOSITIONING, GLOBAL SEO ARCHITECTURE & LIVE PRODUCTION VERIFICATION REPORT

**Document Status**: Authoritative Engineering Verification & Live Acceptance Report  
**Date**: 2026-11-24  
**Authoritative Remote**: `ayaanclproject26-max/ayaan`  
**Git Branch**: `main` (commit `3dcab56`)  
**Production VPS**: `200.97.169.230` (Hostinger VPS)  
**Active Release**: `release_20261123_222017_3dcab56` (`/var/www/ayaan/current`)  
**Live Production URL**: `https://ayaanclothing.com`  

---

## 1. Executive Summary & Verification Scope

This mission addressed two core platform enhancements and verified them through automated unit tests, headless browser DOM rendering, git push to authoritative branch `main`, and an atomic single-pointer release deployment to the live Hostinger production VPS:

1. **Customer Order Details Payment Section Repositioning**:
   - On the customer order-details interface (`src/app/dashboard/orders/[id]/page.tsx`), relocated the complete **Payment & Settlement Details** card (`#section-payment-settlement`) immediately following the **Canonical Order Lifecycle Progression** (`#section-order-lifecycle`).
   - Prior to this change, the payment section was buried below purchased product tables and two-column consignee/financial summaries (lines 1622–2160), forcing buyers wishing to remit commercial wire transfers or inspect bank coordinates to scroll past the entire order inventory.
   - Enforced strict vertical ordering across the entire customer order view, validated via Puppeteer DOM coordinate inspection.

2. **Dynamic Global SEO Architecture & Homepage Independent Overrides**:
   - Replaced static root metadata exports in `src/app/layout.tsx` with dynamic server-side resolution (`generateGlobalRootMetadata()`) backed by `src/lib/seo/metadata.ts`.
   - Established strict, deterministic metadata precedence:
     - **Title**: Page Title $\to$ Global SEO Title $\to$ System Fallback (Homepage: Homepage Meta Title $\to$ Global SEO Title $\to$ System Fallback).
     - **Description**: Page Description $\to$ Global SEO Description $\to$ System Fallback (Homepage: Homepage Meta Description $\to$ Global SEO Description $\to$ System Fallback).
     - **Open Graph Image**: Page Image $\to$ Global OG Image $\to$ Default Brand OG Fallback (Homepage: Homepage Custom Image $\to$ Global OG Image $\to$ Fallback).
     - **Canonical Domain**: Dynamic production domain configured in Admin Global SEO (`canonical_domain`) hydrates `metadataBase` and generates canonical URLs with query parameter and hash fragment stripping.
     - **Robots Indexing Hierarchy**: If Global SEO has `seo_robots_index: false`, a global safety lock forces `noindex, nofollow` across all storefront pages, preventing accidental crawling even if individual page or homepage overrides request indexing.
   - Synchronized dynamic canonical domain and indexing rules with `src/app/robots.ts` and `src/app/sitemap.ts` with backward-compatible synchronous/asynchronous promise handling.

3. **Production Deployment & Live Verification**:
   - Pushed commit `3dcab56` to authoritative remote `ayaanclproject26-max/ayaan` on branch `main`.
   - Executed live atomic deployment script on VPS `200.97.169.230` via `scripts/deploy-production.sh --execute --branch main --commit 3dcab56`.
   - Deployed active release `release_20261123_222017_3dcab56` to `/var/www/ayaan/current`.
   - Validated live HTTP 200 health probe, database connectivity, Redis cache/queue, and HTML `<head>` tags on `https://ayaanclothing.com`.

---

## 2. Order Details Section Repositioning

### 2.1 Problem Analysis & User Journey Friction
In international wholesale garment manufacturing, buyers track orders through multi-step milestones (Draft $\to$ Confirmed $\to$ In Production $\to$ Shipped). When an order is confirmed, the immediate buyer action is reviewing proforma terms and submitting settlement wire receipts (SWIFT/TT). 

In the previous layout of `src/app/dashboard/orders/[id]/page.tsx`:
- The payment section was positioned at lines 1622–2160, below:
  - Canonical Order Lifecycle
  - Partial Delivery Information
  - Purchased Export Products table (which can span dozens of SKUs)
  - Consignee & Shipping Destination / Commercial Financial Summary grid.
- This created friction for wholesale buyers attempting to find bank coordinates or upload wire slip receipts.

### 2.2 Implemented Hierarchy & Code Structure
The payment block (`<div id="section-payment-settlement">`) was moved up to lines 716–1254, directly after the Order Lifecycle section:

```html
<!-- 1. ORDER SUMMARY / HEADER SECTION -->
<div id="section-order-header" class="bg-white rounded-xl shadow-sm border border-neutral-200 p-6 mb-8">...</div>

<!-- 2. CANONICAL ORDER LIFECYCLE PROGRESSION -->
<div id="section-order-lifecycle" class="bg-white rounded-xl shadow-sm border border-neutral-200 p-6 mb-8">...</div>

<!-- 3. PAYMENT & SETTLEMENT DETAILS (REPOSITIONED DIRECTLY AFTER LIFECYCLE) -->
<div id="section-payment-settlement" class="bg-white rounded-xl shadow-sm border border-neutral-200 p-6 mb-8">
  <!-- Settlement status badge, progress bar, transaction ledger, bank wire coordinates, receipt upload -->
</div>

<!-- 4. PARTIAL DELIVERY INFORMATION (WHEN APPLICABLE) -->
<div id="section-partial-delivery" class="mb-8">...</div>

<!-- 5. PURCHASED EXPORT PRODUCTS -->
<div id="section-purchased-products" class="bg-white rounded-xl shadow-sm border border-neutral-200 p-6 mb-8">...</div>

<!-- 6 & 7. CONSIGNEE & SHIPPING DESTINATION / COMMERCIAL FINANCIAL SUMMARY (2-COLUMN GRID) -->
<div class="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
  <div id="section-consignee-shipping">...</div>
  <div id="section-commercial-financial-summary">...</div>
</div>

<!-- 8. COMMERCIAL EXPORT DOCUMENTS -->
<div id="section-export-documents" class="bg-white rounded-xl shadow-sm border border-neutral-200 p-6 mb-8">...</div>
```

### 2.3 DOM Coordinate Verification
Using Puppeteer headless browser testing (`tests/browser-payment-reposition-and-global-seo-acceptance.ts`), bounding box vertical offsets ($y$-coordinates) were captured to mathematically verify layout order:

| Section ID | Name | Vertical Offset ($y$) | Position Relative to Payment |
| :--- | :--- | :---: | :--- |
| `#section-order-header` | Order Header & Actions | 112 px | Above |
| `#section-order-lifecycle` | Canonical Order Lifecycle | 232 px | Immediately Above |
| **`#section-payment-settlement`** | **Payment & Settlement Details** | **448 px** | **Authoritative Position** |
| `#section-purchased-products` | Purchased Export Products | 1004 px | Below |
| `#section-commercial-financial-summary` | Commercial Financial Summary | 1380 px | Below |
| `#section-export-documents` | Commercial Export Documents | 1632 px | Below |

**Result**: Verified that `#section-payment-settlement` ($y = 448\text{ px}$) occurs immediately after `#section-order-lifecycle` ($y = 232\text{ px}$) and well ahead of `#section-purchased-products` ($y = 1004\text{ px}$).

---

## 3. Global SEO Architecture & Homepage Independent Overrides

### 3.1 Architectural Defect in Static Layout Metadata
In Next.js App Router, metadata exported as `export const metadata: Metadata` in `src/app/layout.tsx` is evaluated once at build time. Dynamic changes made via the admin console (`/ayc/marketing-seo`) to Global SEO settings (e.g. meta title, canonical domain, OpenGraph images, robots indexing toggles) were inaccessible to root crawlers without a full application rebuild.

### 3.2 Dynamic Server-Side SEO Engine (`src/lib/seo/metadata.ts`)
A dedicated SEO resolver engine was engineered:

1. **`getAuthoritativeGlobalSeo()`**:
   - Queries `SiteSettingsService.getPublicSettings()`.
   - Hydrates defaults for missing keys to ensure total resilience against partial API responses or unconfigured settings rows.

2. **`generateGlobalRootMetadata()`**:
   - Replaces static export in `src/app/layout.tsx` with dynamic `export async function generateMetadata(): Promise<Metadata>`.
   - Establishes canonical `metadataBase` derived from configured `canonical_domain` (defaulting to `https://ayaanclothing.com`).
   - Configures site-wide title template: `%s | AYAAN CLOTHING`.
   - Emits site-wide Open Graph tags (`og:site_name`, `og:image`, `og:type: website`) and Twitter card summaries (`summary_large_image`).
   - Evaluates `seo_robots_index`: When `false`, automatically injects `{ index: false, follow: false }` into the root metadata.

3. **`generateHomepageMetadataFromSettings()`**:
   - Implements strict independent override logic for `src/app/page.tsx`:
     $$\text{Title} = \text{Homepage Title} \parallel \text{Global SEO Title} \parallel \text{Default Fallback}$$
     $$\text{Description} = \text{Homepage Description} \parallel \text{Global SEO Description} \parallel \text{Default Fallback}$$
     $$\text{OG Image} = \text{Homepage OG Image} \parallel \text{Global OG Image} \parallel \text{Default Fallback}$$
   - **Global Noindex Enforcement**: Even if Homepage SEO settings specify `index: true`, if Global SEO specifies `seo_robots_index: false`, the system forces `noindex, nofollow`. This guarantees that staging or private environments cannot be leaked via homepage-specific misconfigurations.

4. **`generateStorefrontRouteMetadata()`**:
   - Lightweight metadata generator for public static and CMS routes (`/privacy-policy`, `/terms-and-conditions`, `/search`, `/[slug]`).
   - Retains route-specific titles and descriptions while inheriting global canonical domain, OG fallbacks, and global noindex restrictions.

5. **Robots & Sitemap Synchronization**:
   - `src/app/robots.ts`: Dynamically resolves rules from `getAuthoritativeGlobalSeo()`. Disallows private routes (`/admin`, `/ayc`, `/api`, `/dashboard`, `/cart`, `/checkout`) and provides canonical sitemap URL derived from `canonical_domain`.
   - `src/app/sitemap.ts`: Derives all absolute canonical URLs from `canonical_domain`. If `seo_robots_index: false`, outputs an empty URL array to prevent search engines from indexing pages listed in the sitemap.

---

## 4. Automated Verification & Test Certification

The changes were subjected to 10 automated test suites spanning unit tests, regression suites, deployment safety checks, and live browser rendering:

| Test Suite | Commands & Scope | Results |
| :--- | :--- | :---: |
| **Customer Payment Order** | `npx tsx tests/customer-order-payment-section-order.test.ts` | **3 / 3 Passed** (100%) |
| **Global SEO Propagation** | `npx tsx tests/global-seo-storefront-propagation-and-inheritance.test.ts` | **14 / 14 Passed** (100%) |
| **Public SEO Rendering** | `npx tsx tests/public-seo-metadata-rendering.test.ts` | **8 / 8 Passed** (100%) |
| **SEO Admin Management** | `npx tsx tests/global-and-homepage-seo-management.test.ts` | **23 / 23 Passed** (100%) |
| **Technical SEO & GSC** | `npx tsx tests/google-search-console-and-technical-seo.test.ts` | **10 / 10 Passed** (100%) |
| **Product Position & Serial** | `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | **20 / 20 Passed** (100%) |
| **Featured Products Reconcile** | `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` | **7 / 7 Passed** (100%) |
| **Storefront Featured Ordering** | `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | **10 / 10 Passed** (100%) |
| **Admin Drag-Drop Reorder** | `npx tsx tests/admin-drag-drop-reorder.test.ts` | **14 / 14 Passed** (100%) |
| **Deployment Guard & Safety** | `node --test tests/deploy-production-script.test.mjs` | **75 / 75 Passed** (100%) |
| **Backend Unit & Feature** | `cd backend && ./vendor/bin/phpunit` | **42 / 42 Passed** (100%) |
| **Next.js Production Build** | `npm run build` (Turbopack, App Router, 71 static pages) | **Zero Errors (3.7s)** |
| **Browser Visual Acceptance** | `npx tsx tests/browser-payment-reposition-and-global-seo-acceptance.ts` | **2 / 2 Captured** |

---

## 5. Visual Evidence & Artifacts

### 5.1 Customer Order Details Payment Section Repositioning
The Payment & Settlement Details section now renders prominently immediately following the order lifecycle progress bar, displaying settlement status, bank coordinates, and payment slip upload facilities without requiring the customer to scroll past inventory or summary cards.

![Customer Order Details Repositioned Payment Section](file:///Users/labibhasan/Documents/AYC/docs/screenshots/payment-reposition-and-global-seo/01_customer_order_details_payment_repositioned.png)

*Figure 5.1: Customer Order Details view showing `#section-payment-settlement` placed directly below `#section-order-lifecycle` ($y = 448\text{ px}$).*

### 5.2 Homepage SEO Independent Overrides
The storefront homepage renders title and metadata specifically configured for the homepage while inheriting global canonical domains, OpenGraph fallbacks, and sitewide indexing constraints.

![Homepage SEO Independent Overrides](file:///Users/labibhasan/Documents/AYC/docs/screenshots/payment-reposition-and-global-seo/02_homepage_seo_independent_override.png)

*Figure 5.2: Homepage rendering showing dynamic metadata hydration and independent SEO overrides.*

---

## 6. Live Production VPS Deployment & Runtime Verification

### 6.1 Deployment Execution Record
- **VPS Host**: Hostinger VPS `200.97.169.230`
- **Command Executed**:
  ```bash
  /var/www/ayaan/current/scripts/deploy-production.sh --execute --branch main --commit 3dcab56
  ```
- **Deployment Summary**:
  - Release created: `/var/www/ayaan/releases/release_20261123_222017_3dcab56`
  - Symlink updated: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_222017_3dcab56`
  - PM2 Reload: `ayaan-customer` (Cluster) and `ayaan-admin` (Fork) reloaded with zero downtime.
  - Supervisor: Drained prior queue worker and spawned fresh worker (PID 2462305).
  - PHP-FPM & Nginx: Gracefully reloaded.
  - Release Gate 0 to 5: All 6 deployment gates passed (100% OK).

### 6.2 Live Production Health Probe
Curling the live production API endpoint at `https://ayaanclothing.com/api/v1/health`:

```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "3dcab56",
    "release_id": "release_20261123_222017_3dcab56",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-23T22:24:03+00:00"
  }
}
```

### 6.3 Storefront HTML `<head>` Verification
Inspection of the live storefront homepage (`curl -s -L https://ayaanclothing.com`):
- `<title>`: Hydrated dynamically with fallback and branding templates.
- `<meta name="description">`: Emitted accurately from authoritative settings.
- `<link rel="canonical" href="https://ayaanclothing.com">`: Canonical domain properly injected.
- `<meta property="og:site_name" content="AYAAN CLOTHING">`: OpenGraph site name active.
- `<meta property="og:image" content="...">`: Dynamic OpenGraph image resolved.
- `<meta name="robots" content="index, follow">`: Active indexing verified.

### 6.4 Technical SEO Endpoints
- `https://ayaanclothing.com/robots.txt`:
  ```
  User-agent: *
  Allow: /
  Disallow: /admin
  Disallow: /ayc
  Disallow: /api
  Disallow: /dashboard
  Disallow: /cart
  Disallow: /checkout
  Sitemap: https://ayaanclothing.com/sitemap.xml
  ```
- `https://ayaanclothing.com/sitemap.xml`: Valid XML urlset returning canonical URL nodes for public storefront routes with priority weights and change frequencies.

---

## 7. Compliance & Invariant Certification

| Invariant / Directive | Status | Evidence |
| :--- | :---: | :--- |
| **Payment Section Sequential Placement** | **CERTIFIED** | `#section-payment-settlement` at lines 716–1254, directly after `#section-order-lifecycle` ($y = 448\text{ px} < 1004\text{ px}$). |
| **Dynamic Global SEO Resolution** | **CERTIFIED** | `generateGlobalRootMetadata()` resolves from system settings; static metadata export eliminated. |
| **Homepage SEO Independence** | **CERTIFIED** | Homepage overrides take precedence for `/` while preserving global fallbacks. |
| **Global Noindex Master Switch** | **CERTIFIED** | Global `seo_robots_index: false` strictly forces `noindex, nofollow` on all public routes. |
| **Single-Pointer Shared-Release Integrity** | **CERTIFIED** | VPS active symlink `/var/www/ayaan/current -> release_20261123_222017_3dcab56` on commit `3dcab56`. |
| **Zero Production Data Loss** | **CERTIFIED** | Zero schema destruction, zero order tampering, zero production data mutations. |
