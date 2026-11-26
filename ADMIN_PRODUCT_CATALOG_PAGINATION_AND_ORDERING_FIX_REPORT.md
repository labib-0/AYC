# AYAAN CLOTHING — Admin Product Catalog Pagination, Accurate Counts & Stable Product Ordering Fix Report

**Release Date (UTC):** 2026-11-26  
**Repository:** `ayaanclproject26-max/ayaan` (`main`)  
**Code PR:** [#75](https://github.com/ayaanclproject26-max/ayaan/pull/75) (`5b913a8068c0ae1dcba7fa1134323ba07e0b8319`)  
**Previous Active Production Release:** `release_20261126_175114_704781c`  
**Deployed Production Release:** `release_20261126_184420_5b913a8` (`/var/www/ayaan/current`)  
**Production Host:** `srv2010990` (`https://ayaanclothing.com/ayc/products`)

---

## 1. Audited Root Causes

### 1.1 Product Loading & KPI Count Discrepancies
1. **Unbounded initial catalog fetch (`all=true`):** `src/app/ayc/products/page.tsx` previously called `getAllProducts` (`all: true`) in both `loadProducts` and `loadMasterCatalogPositions`, fetching the entire product catalog twice instead of server-paginating 10 items per batch, then sliced the browser array to `DEFAULT_ADMIN_PAGE_SIZE` (`5` rows / 34 pages).
2. **Local draft KPI inflation:** `loadGlobalMetrics()` in `src/app/ayc/products/page.tsx` incremented `total` and `draft` counts by `+1` whenever an unsaved local draft was present rather than relying exclusively on authoritative server statistics (`GET /api/v1/products/statistics`).

### 1.2 Unexpected Catalog Position Changes on Ordinary Edit & DB Ordering Anomalies
1. **`pinned_order = 0` sorting above ranked pinned products (`ayaan_production`):** `Product::authoritativePinnedConditionSql()` and `Product::authoritativePinnedOrderExprSql()` (`backend/app/Models/Product.php`) evaluated `COALESCE(pinned_order, ...)` without ignoring `0`. On `ayaan_production`, 4 pinned products (`is_pinned = true`, `pinned_order = 0`, `featured_sort_order = 0`, `sort_order = 161..164`) floated ahead of ranked pinned rows (`pinned_order >= 1`).
2. **Publishing a pinned product overwrote existing rank:** `ProductCatalogOrderingService::handleProductPublished()` unconditionally assigned `$maxPinnedOrder + 1` even when the product already held a valid `pinned_order > 0`. On `ayaan_production`, publishing product `id=251` (`BOYS SHORT SLEEVE T-SHIRT`) displaced it from position `#6` to `#23`.
3. **Unintended unpinning on expired `featured_until` edits:** `ProductForm` (`src/components/admin/products/form/ProductForm.tsx`) initialized `isFeatured` from `isFeaturedActive()` (which is `false` when `featured_until` is expired) and `ProductService.toBackendPayload()` (`src/services/product.service.ts`) copied `isFeatured` into `is_pinned`, silently unpinning pinned items during ordinary edits.
4. **Duplicate ranks and tie-breaker drift:**
   - Pre-migration `ayaan_production` contained `17` duplicate `sort_order` groups (`min = 1`, `max = 164` across `169` active products).
   - `ProductController::updatePosition()` ordered ties by `id desc` whereas `index()` and `normalizeCatalogPositions()` used `id asc`.
   - `ProductController::update()` lacked explicit stripping of ranking fields during ordinary edits when callers included them.

---

## 2. Summary of Changes

### 2.1 Backend & Migration (`backend/`)
- **[backend/app/Models/Product.php](backend/app/Models/Product.php):**
  - Updated `authoritativePinnedConditionSql()` and `authoritativePinnedOrderExprSql()` to apply `NULLIF(..., 0)` so `pinned_order = 0` or `featured_sort_order = 0` never outranks valid positive pinned ranks (`1, 2, ...`) in `scopeAuthoritativeCatalogOrder()`.
- **[backend/app/Services/Catalog/ProductCatalogOrderingService.php](backend/app/Services/Catalog/ProductCatalogOrderingService.php):**
  - Fixed `insertAtFirstUnpinnedPosition()` using `whereRaw("NOT {$pinnedCond}")`.
  - Updated `handleProductPublished()` and `handleProductPinned()` to preserve existing positive `pinned_order > 0` instead of moving already-pinned items to the end of the pinned block.
  - Aligned `normalizeCatalogPositions()` with `scopeAuthoritativeCatalogOrder()`.
- **[backend/app/Http/Resources/Api/V1/ProductResource.php](backend/app/Http/Resources/Api/V1/ProductResource.php):**
  - Exposed `catalog_position`, `catalogPosition`, `position`, and `isPinnedConfigured` alongside `isFeaturedConfigured`.
- **[backend/app/Http/Controllers/Api/V1/ProductController.php](backend/app/Http/Controllers/Api/V1/ProductController.php):**
  - Applied `NULLIF(..., 0)` sorting, bounded `per_page` (`1..100`), global `catalog_position` computation for admin rows, `has_more`, `next_page`, and `counts.featured` / `counts.pinned` metadata in `index()`.
  - Prevented `pinned_order = 0` persistence in `store()` and `update()`.
  - Stripped `sort_order`, `pinned_order`, and `featured_sort_order` on ordinary `update()` calls and preserved untouched `is_featured` / `is_pinned` state.
  - Updated `reorder()` to handle partial Load More prefix reorders safely and aligned `updatePosition()` tie-breaking with `authoritativeCatalogOrder()`.
- **[backend/database/migrations/2026_11_27_000001_normalize_catalog_product_ordering_and_index.php](backend/database/migrations/2026_11_27_000001_normalize_catalog_product_ordering_and_index.php):**
  - Added composite index `products_active_sort_order_id_idx` (`deleted_at, sort_order, id`) and ran idempotent `ProductCatalogOrderingService::normalizeCatalogPositions()`.

### 2.2 Frontend & Admin UI (`src/`)
- **[src/types/admin-listing.ts](src/types/admin-listing.ts) & [src/types/b2b.ts](src/types/b2b.ts):**
  - Added `ADMIN_PRODUCTS_PAGE_SIZE = 10` (preserving `DEFAULT_ADMIN_PAGE_SIZE = 5` for all other admin modules) and added `isPinnedConfigured`, `isFeaturedConfigured`, `catalogPosition`, `catalog_position`, and `position`.
- **[src/services/product.service.ts](src/services/product.service.ts):**
  - Extended `PaginatedProductsResult` (`hasMore`, `nextPage`, `counts.featured`, `counts.pinned`), mapped `catalogPosition` / `isFeaturedConfigured` / `isPinnedConfigured`, set default paginated size `10`, and removed implicit `payload.is_pinned = input.isFeatured` overwriting in `toBackendPayload()`.
- **[src/components/admin/products/form/ProductForm.tsx](src/components/admin/products/form/ProductForm.tsx):**
  - Initialized featured toggle state from `isFeaturedConfigured` and tracked explicit user modifications via `featuredModifiedRef`, omitting untouched `isFeatured` / `is_pinned` / `featured_until` fields from ordinary edit `PUT` payloads.
- **[src/components/admin/products/ProductPagination.tsx](src/components/admin/products/ProductPagination.tsx) & [src/components/admin/products/ProductTable.tsx](src/components/admin/products/ProductTable.tsx):**
  - Implemented progressive Load More UI (`Showing X of Y products`, `LOAD MORE PRODUCTS (+next of remaining)`, loading spinner, inline `Retry` error bar, `All X products loaded` state) and updated loading skeleton row count to `10`.
- **[src/app/ayc/products/page.tsx](src/app/ayc/products/page.tsx):**
  - Replaced duplicate `all: true` fetches, 5-per-page client slicing, and `+1` local draft KPI inflation with `getProductsPaginated` (`per_page=10`), duplicate-click guard + ID deduplication in `handleLoadMore()`, window-preserving `reloadLoadedProducts()`, accurate server-backed KPIs (`getProductStatistics`), filter/sort reset to first 10 items, and continuous drag/sort reordering across loaded items using global `catalog_position`.

---

## 3. Production Database Audit (`ayaan_production`)

### Pre-Deployment Backup
- **File:** `/var/www/ayaan/shared/backups/ayaan_production_pre_pr75_20261126_184350.dump`
- **Size:** `935K` (`pg_dump -Fc`, non-zero size verified prior to release activation)

### Migration Execution
- Executed automatically inside `scripts/deploy-production.sh --execute --run-migrations`:
  - `2026_11_27_000001_normalize_catalog_product_ordering_and_index` — **`215.63ms DONE`**

### Pre- vs. Post-Migration Schema & Sequence State

| Metric (`products WHERE deleted_at IS NULL`) | Pre-Migration (`704781c`) | Post-Migration (`5b913a8`) |
| :--- | :---: | :---: |
| Total Active Products | `169` | `169` |
| Published / Draft | `0` / `169` | `0` / `169` |
| Pinned Products (`is_pinned = true`) | `23` | `23` |
| Pinned Rows w/ Null or `0` `pinned_order` | `4` | **`0`** |
| Duplicate `sort_order` Groups | `17` | **`0`** |
| `sort_order` Bounds (`MIN` .. `MAX`, zero count) | `1` .. `164` (`0` zeros) | **`1` .. `169`** (`0` zeros) |
| Pinned Contiguous Range (`min_p` .. `max_p`, count) | Non-contiguous | **`1` .. `23`** (`23`) |
| Unpinned Contiguous Range (`min_u` .. `max_u`, count) | Overlapping | **`24` .. `169`** (`146`) |
| Composite Index `products_active_sort_order_id_idx` | `false` | **`true`** |

---

## 4. Verification Results

### 4.1 Automated Backend & Frontend Suites (Post-Final Edit)
- **Targeted PHPUnit (`9` suites including [AdminProductCatalogPaginationAndOrderingFixTest.php](backend/tests/Feature/Catalog/AdminProductCatalogPaginationAndOrderingFixTest.php)):**
  - `./vendor/bin/phpunit` across `AdminProductCatalogPaginationAndOrderingFixTest`, `CatalogPersistentReorderingTest`, `PinnedProductsManagementTest`, `StorefrontFeaturedProductsOrderingTest`, `ProductPositionSortingTest`, `ShippingPricingPublishAndDraftResetTest`, `AdminProductMetricsConsistencyTest`, `Order116AndPackagingCalculationAuditTest`, and `tests/Feature/Shipping/`: **`89/89` tests passed (`814` assertions, `0` failures)**.
- **TypeScript & ESLint:**
  - `npx tsc --noEmit`: `0` errors.
  - `npx eslint` on all modified/created TS/TSX files: `0` errors.
- **Production Next.js Build:**
  - `npm run build`: exited `0` (`71/71` pages generated).
- **Frontend & Deployment Test Suites:**
  - `npx tsx tests/admin-product-catalog-pagination-and-ordering.test.ts`: **6/6 pass**
  - `npx tsx tests/product-serial-number-and-position-sorting.test.ts`: **20/20 pass**
  - `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7/7 pass**
  - `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`: **10/10 pass**
  - `npx tsx tests/admin-drag-drop-reorder.test.ts`: **14/14 pass**
  - `npx tsx tests/admin-product-count-metrics-consistency.test.ts`: **15/15 pass**
  - `npx tsx tests/admin-product-reordering-visibility-rules.test.ts`: **21/21 pass**
  - `npx tsx tests/admin-global-reordering-show-all.test.ts`: **19/19 pass**
  - `npx tsx tests/admin-reordering-and-category-button.test.ts`: **16/16 pass**
  - `npx tsx tests/shipping-precision-conditional-availability.test.ts`: **5/5 pass**
  - `node --test tests/deploy-production-script.test.mjs`: **75/75 pass**
  - `npx tsx tests/admin-global-listing-standardization.test.ts`: **29/30 pass, 1 pre-existing unrelated fail** on `src/app/ayc/inventory/page.tsx` (`DEFAULT_ADMIN_PAGE_SIZE`); all Products module assertions passed.

### 4.2 Local Headless Chrome E2E (`http://localhost:3001/ayc/products`)
- Loaded strictly `10` rows initially (`Serial No. 1..10`), summary `Showing 10 of 35 products`, `LOAD MORE PRODUCTS(+10 of 25)`, zero `all=true` network calls (`page=1&per_page=10&sort=manual`).
- Sequentially clicked `LOAD MORE PRODUCTS` through `20 -> 30 -> 35` rows (`All 35 products loaded`, unique IDs, no duplicates).
- Edited Serial `#5` (`id=7`, `Men's Sherpa-Lined Corduroy Trucker Jacket`) and clicked `Save Draft` (`PUT 200`); verified row stayed at Serial `#5`.
- Verified Sort Modal reposition (`#5 -> #6 -> #5`) and restored original product description cleanly.
- Verified Draft KPI filter reset (`Showing 10 of 33`) and Total Products reset (`Showing 10 of 35`).

### 4.3 Production Release Gate & Live Chrome E2E (`https://ayaanclothing.com/ayc/products`)
- **VPS Release Gate (`scripts/deploy-production.sh` Gates 0–5):**
  - Release ID `release_20261126_184420_5b913a8`, runtime commit `5b913a8068c0ae1dcba7fa1134323ba07e0b8319` verified via `/api/v1/health` (`database: ok`, `cache: ok`, `queue: ok`), PM2 (`ayaan-customer`, `ayaan-admin`) ONLINE, Supervisor worker `PID 2696612` RUNNING, `42/42` static chunks `200 OK`.
- **Live Admin Chrome E2E Verification (short-lived verification Sanctum token created and immediately revoked on exit):**
  - **KPI parity vs. `/api/v1/products/statistics`:** Total Products `169`, Published `0`, Draft `169`, Low Stock `41`, Cost Pending `168`, Featured `21` (100% match).
  - **Initial load:** Strictly `10` rows (`Serial No. 1..10`, IDs `[242, 249, 252, 253, 254, 257, 258, 260, 261, 262]`), `Showing 10 of 169 products`, button `LOAD MORE PRODUCTS(+10 of 159)`, single request `GET /ayc/api/v1/products?isAdmin=true&page=1&per_page=10&sort=manual` (no `all=true`).
  - **Load More:** 2 clicks appended cleanly (`20` -> `30` unique IDs, `Showing 30 of 169 products`).
  - **Edit stability on expired-featured pinned row (`id=242`):** Saved draft via `/ayc/products/242/edit` (`PUT 200`) and restored cleanly; verified `id=242` remained at `Serial No. 1` with `is_pinned: true`, `pinned_order: 1`, `sort_order: 1`, `featured_sort_order: 1`, and intact `featured_until` (`2026-11-14T17:59:59.000000Z`).
  - **Search filter:** Searched `AY-1375` and verified the pagination summary updated to `Showing 1 of 1` without 5xx or uncaught console/page errors.
