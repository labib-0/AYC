# AYAAN CLOTHING — Admin Below-MOQ Product Readiness & Shipping Fee Pending KPI Release Report

**Release Date:** `2026-11-27`  
**Authoritative Repository:** `ayaanclproject26-max/ayaan` (`main`)  
**Code PR / Merged Commit:** PR `#83` (`d84c1ba3f2c5d2234af80ab462b14d0f3019e2c5`)  
**Production Release Activated:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261127_100034_d84c1ba`  
**Previous Production Release (Rollback Target):** `release_20261127_091651_e030d48`  
**Pre-Deployment PostgreSQL Backup:** `/var/backups/ayaan_pre_moq_ship_kpi_20261127.dump` (`942K`, created `2026-11-27 09:57 UTC`)

---

## 1. Executive Summary

This release implements and deploys two Admin Product Management improvements to production (`https://ayaanclothing.com`):

1. **Below-MOQ Product Readiness & Publication Blocking:**
   - Resolved the defect demonstrated by Draft product `AYC44` (`id=43`, `"Men's Brief / Men's Underwear"`, SKU `NEX-UND-MEN-6979`), which had `moq = 200`, authoritative variant inventory `available_stock = 100` (with stale `products.stock = 4598`), and complete packaging (`is_packaging_complete = true`), causing the Admin table to falsely render **`READY TO PUBLISH`**.
   - Enforced authoritative single-pool inventory (`inventories` / `Product::getTotalAvailableStock()` and `ProductVariant::getAvailableStock()`) vs configured `moq` across all backend publish entry points and Admin UI surfaces.
   - Products with `available_stock < moq` now show a prominent **`BELOW MOQ`** warning badge, never display `READY TO PUBLISH`, disable publish triggers in the form and table row menu with explicit remediation actions (`Adjust MOQ` / `Adjust Inventory`), and are rejected with HTTP `422`:
     > `Cannot publish this product: available stock (X pcs) is below the minimum order quantity (Y pcs).`
   - Already-published products whose stock later falls below MOQ remain published (no silent unpublishing), display the **`BELOW MOQ`** warning in Admin, allow non-MOQ metadata updates (e.g., setting Door-to-Door shipping rates), block increasing MOQ further above available stock, and remain blocked from MOQ-violating cart/order creation using authoritative inventory counts.

2. **Clickable `SHIPPING FEE PENDING` KPI Tile & Backend Filter:**
   - Added a **`SHIPPING FEE PENDING`** summary metric card positioned strictly between **`LOW STOCK`** and **`COST PENDING`** across a responsive 7-tile layout (`TOTAL PRODUCTS`, `PUBLISHED`, `DRAFT`, `LOW STOCK`, `SHIPPING FEE PENDING`, `COST PENDING`, `FEATURED`) with a `Truck` icon and amber/warning visual styling matching `COST PENDING`.
   - Defined `shipping_fee_pending` via shared Eloquent query scopes (`Product::scopeShippingFeePending()` / `Product::scopeShippingFeeConfigured()`) counting non-deleted products (`deleted_at IS NULL`) with `shipping_door_to_door_default_usd IS NULL` and no `product_shipping_country_rates` row having `door_to_door_price_usd IS NOT NULL`. Explicit `$0.00` Door-to-Door defaults or country-only Door-to-Door overrides count as configured; FOB columns and carton metadata do not satisfy Door-to-Door configuration.
   - Exposed `shipping_fee_pending` / `shipping_fee_pending_products` identically across `/api/v1/products/statistics`, `/api/v1/products` `meta.counts`, and `/api/v1/admin/dashboard`, and wired clicking the tile and Advanced Filter select to backend query parameter `shipping_fee_status=pending` (with active filter chip `Shipping Fee: Pending`, URL synchronization, page-1 reset, combined multi-filter pagination, and re-click/Clear reset).

---

## 2. Modified & Added Files

### Backend (`backend/`)
- `backend/app/Services/Catalog/ProductPackagingValidationService.php` — Added prioritized `evaluatePublishReadiness()` (1. mandatory info, 2. mandatory packaging, 3. customer pricing & MOQ / pre-order date, 4. authoritative available-to-sell stock vs MOQ, 5. availability conflicts; Door-to-Door shipping pricing remains optional), separated `ensurePackagingValid()` from full `ensureCanPublish()`, and added `resolveAuthoritativeAvailableStock()` avoiding stale `products.stock`.
- `backend/app/Models/Product.php` — Constrained `directInventories()` and `getOnHandStock()` direct lookup with `whereNull('product_variant_id')`, and added `scopeShippingFeePending()` and `scopeShippingFeeConfigured()`.
- `backend/app/Models/ProductVariant.php` — Added single-pool `getAvailableStock()` helper.
- `backend/app/Http/Resources/Api/V1/ProductResource.php` — Exposed `is_below_moq`, `is_ready_to_publish`, `publish_readiness` (with `blockers`, `primary_blocker`, `packaging_valid`, `available_stock`, `moq`) while preserving `is_packaging_complete`.
- `backend/app/Services/Catalog/AdminProductMetricsService.php` — Added server-side `shipping_fee_pending_products` and `shipping_fee_pending` via `Product::shippingFeePending()`.
- `backend/app/Http/Requests/Catalog/ProductQueryRequest.php` — Added `shipping_fee_status` validation (`all | pending | configured`).
- `backend/app/Http/Controllers/Api/V1/ProductController.php` — Wired `shipping_fee_status` filtering (`index`), `shipping_fee_pending` metrics (`statistics` and `index` `meta.counts`), `show`/`restore` inventory relation loading, restore demotion via `evaluatePublishReadiness()`, full readiness enforcement across `store()`, `update()` (draft/archived transitions into `published`, plus MOQ increases above available stock while published), and `bulkPublish()`.
- `backend/app/Http/Controllers/Api/V1/Admin/DashboardController.php` & `backend/app/Http/Resources/Api/V1/Admin/DashboardResource.php` — Included `shipping_fee_pending` / `shipping_fee_pending_products` from `AdminProductMetricsService`.
- `backend/app/Http/Controllers/Api/V1/CartController.php` & `backend/app/Http/Controllers/Api/V1/OrderController.php` — Reused authoritative single-pool `ProductVariant::getAvailableStock()` and `Product::getTotalAvailableStock()`.
- `backend/tests/Feature/Catalog/ProductBelowMoqReadinessAndShippingFeePendingTest.php` — New 8-test PHPUnit suite (119 assertions) covering `AYC44`, MOQ boundaries (`199/200/250`, `300/0/500`), direct `store`, stale `stock` immunity, order deduction/restoration, combined blockers, `restore()` demotion, `bulk-publish`, already-published warnings/order blocks, and all `shipping_fee_pending` metric/filter/mutation scenarios.
- `backend/tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php` & `backend/tests/Feature/Shipping/FobDiscussDirectlySimplificationTest.php` — Added `initial_stock` to unrelated publish test payloads so existing shipping tests satisfy the mandatory MOQ stock rule.

### Frontend (`src/`)
- `src/types/b2b.ts` & `src/types/index.ts` — Extended `publishReadiness` / `publish_readiness` types and added `isBelowMoq` / `isReadyToPublish` fields.
- `src/services/product.service.ts` & `src/lib/services/products.ts` — Added `shipping_fee_status` query param, `shipping_fee_pending` meta/statistics mapping, exported shared `isProductShippingFeePending()`, and wired `filterLocalProducts()` fallback.
- `src/components/admin/products/ProductSummaryMetrics.tsx` — Inserted interactive `#card-metric-shipping-fee-pending` (`Truck` icon) strictly between Low Stock and Cost Pending with 7-column desktop grid (`lg:grid-cols-7`), wrapped multi-word card labels, and bottom-right `ACTIVE` badge layout preventing title truncation.
- `src/components/admin/products/ProductSearchFilters.tsx` — Added `shippingFeeStatus` state, `SHIPPING_FEE_STATUSES` select control, active filter chip (`Shipping Fee: Pending`), filter badge count, and `clearAll` reset.
- `src/app/ayc/products/page.tsx` & `src/app/ayc/products/stock/page.tsx` — Synchronized `shipping_fee_status` URL query, `globalMetrics`, `activeKpi`, tile toggling, filter clearing, and `bulkPublish` fallback messaging.
- `src/components/admin/products/ProductTableRow.tsx` — Fixed `isReadyToPublish` evaluation so `Ready to Publish` is never shown when `availableStock < moq`, missing info/pricing, or missing packaging; displays **`Below MOQ`** badge on both Draft and below-MOQ Published items; disables quick-action **`Publish (Below MOQ)`** when blocked by stock.
- `src/components/admin/products/form/ProductForm.tsx` & `src/components/admin/products/form/ProductPricingSection.tsx` — Added MOQ vs available stock validation to `validatePublish()`, header `BELOW MOQ` badge, `#banner-below-moq-readiness` warning banner with `Adjust MOQ` (focusing `#pricing-standard-moq-input`) and `Adjust Inventory`, disabled Draft/New Publish CTA when below MOQ (`Publish Blocked (Below MOQ)`), and inline `Stock` vs `MOQ` warning indicator inside the Pricing table.

### Frontend & Browser Tests (`tests/`)
- `tests/admin-below-moq-readiness-and-shipping-fee-pending.test.ts` — Unit/integration suite (7/7 passed).
- `tests/browser-below-moq-and-shipping-fee-pending.test.ts` — Real headless Google Chrome E2E verification across `/ayc/products` (`1440x900`, `1280x800`, `768x1024`, `375x812`) and `/ayc/products/43/edit`.

---

## 3. Verification Results (Post-Final-Edit)

### Local Build, Static Checks & Unit/Integration Tests
- `npx tsc --noEmit`: **0 errors**.
- `npx eslint` on all 11 modified `src/` files: **0 errors** (425 pre-existing `@typescript-eslint/no-explicit-any` / unused-var warnings).
- `npm run build`: **Compiled & built cleanly (`71/71` routes)**.
- `cd backend && ./vendor/bin/phpunit --testdox`: **58/58 tests passed (`641` assertions, 0 failures)** across:
  - `ProductBelowMoqReadinessAndShippingFeePendingTest` (8/8 passed)
  - `AdminProductCatalogPaginationAndOrderingFixTest` (8/8 passed)
  - `AdminProductMetricsConsistencyTest` (2/2 passed)
  - `FobDiscussDirectlySimplificationTest` (4/4 passed)
  - `OrderInventoryLifecycleAndRestorationTest` (15/15 passed)
  - `PreorderAndSoldOutTest` (10/10 passed)
  - `ProductActionsAndSoldOutTest` (7/7 passed)
  - `ShippingPrecisionCountryPersistenceAndConditionalMethodsTest` (2/2 passed)
  - `ShippingPricingPublishAndDraftResetTest` (2/2 passed)
  *(Note: earlier runs on unrelated/pre-existing suites recorded known pre-existing failures from prior migrations/specs: `ProductStandardPricingPublishValidationTest` 6/10 failed & `PreorderProductTest` 3/6 failed on missing packaging profiles; `DashboardLowStockTest::test_multiple_variants_and_warehouses_counted_as_single_product` errored on `inventories_variant_unique`; `Prompt5MoqMultipleEnforcementTest` had 2/7 failures (`line 218`, `262`) where package-complete stock triggered `INSUFFICIENT_STOCK` before `INVALID_MOQ_MULTIPLE`.)*
- `npx tsx tests/admin-below-moq-readiness-and-shipping-fee-pending.test.ts`: **7/7 passed**.
- `npx tsx tests/admin-product-count-metrics-consistency.test.ts`: **15/15 passed**.
- `npx tsx tests/admin-product-reordering-visibility-rules.test.ts`: **21/21 passed**.
- `npx tsx tests/product-serial-number-and-position-sorting.test.ts`: **20/20 passed**.
- `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7/7 passed**.
- `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`: **10/10 passed**.
- `npx tsx tests/admin-drag-drop-reorder.test.ts`: **14/14 passed**.
- `node --test tests/deploy-production-script.test.mjs`: **75/75 passed**.
- Real Headless Google Chrome E2E suites:
  - `tests/browser-below-moq-and-shipping-fee-pending.test.ts`: **Passed** (verified 7 KPI tiles row order, `SHIPPING FEE PENDING = 108`, zero horizontal overflow at `1440px`, `1280px`, `768px`, `375px`, `AYC44` `Below MOQ` badge & disabled quick Publish menu, clickable tile filtering & re-click clear, `/ayc/products/43/edit` header badge / banner / disabled Publish CTA & live unlock on `MOQ = 100`).
  - `tests/browser-admin-products-numbered-pagination-and-all.test.ts`: **Passed**.

### Live Production Deployment & Runtime Verification (`https://ayaanclothing.com`)
- **Deployment Script Execution:** Executed `scripts/deploy-production.sh --dry-run` followed by `--execute --commit d84c1ba3f2c5d2234af80ab462b14d0f3019e2c5 --branch main --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`.
- **Release Gate:** All 6 gates (`Gate 0` through `Gate 5`) passed (`42/42` unique static chunks HTTP `200`, `ayaan-customer` & `ayaan-admin` PM2 processes `online`, Supervisor `ayaan-worker` PID `2736002` `RUNNING`, `/api/v1/health` serving `commit_sha: d84c1ba3f2c5d2234af80ab462b14d0f3019e2c5`, `release_id: release_20261127_100034_d84c1ba`, `database: ok`, `redis: ok`).
- **Live HTTPS Production Functional Checks (with `AYC44` unmutated and disposable test record force-purged):**
  - `GET /api/v1/products/statistics` -> HTTP `200`: `total = 169`, `published = 163`, `draft = 6`, `low_stock = 41`, **`shipping_fee_pending = 108`**, `price_pending = 168`, `featured = 21`.
  - `GET /api/v1/products?isAdmin=true&shipping_fee_status=pending&per_page=10&page=1` -> HTTP `200`: `meta.total = 108`, `meta.counts.shipping_fee_pending = 108`.
  - `GET /api/v1/products/43?isAdmin=true` (`AYC44`) -> HTTP `200`: `status = draft`, `available_stock = 100`, `moq = 200`, `is_packaging_complete = true`, **`is_below_moq = true`**, **`is_ready_to_publish = false`**, `publish_readiness.primary_blocker.code = below_moq`.
  - `PUT /api/v1/products/43 {"status":"published"}` -> HTTP `422` (`Cannot publish this product: available stock (100 pcs) is below the minimum order quantity (200 pcs).`); `AYC44` stayed `draft` in PostgreSQL.
  - Disposable test draft (`initial_stock = 100`, `moq = 200`, no Door-to-Door rate) incremented live `shipping_fee_pending` to `109`, blocked publishing at `100 < 200` with `422`, unlocked & published at `200 >= 200` with `0.00` Door-to-Door rate (`is_below_moq = false`, `is_ready_to_publish = true`), and after cleanup restored live `/api/v1/products/statistics` identically to `total = 169`, `published = 163`, `draft = 6`, `low_stock = 41`, `shipping_fee_pending = 108`, `price_pending = 168`, `featured = 21`.
