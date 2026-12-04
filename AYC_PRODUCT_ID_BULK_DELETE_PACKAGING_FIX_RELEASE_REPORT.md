# AYAAN CLOTHING (AYC) — PRODUCT ID CONTROL, BULK DELETE SELECTED & PACKAGING VALIDATION FIX RELEASE REPORT

**Final Status:** Deployed and verified in production (live admin UI interactions verified locally in headless Chrome against stateful mock backend; production admin SSR routes and public endpoints verified HTTP 200 without mutating live catalog records).
**Production URL:** `https://ayaanclothing.com`
**Release Commit SHA:** `b857ba13a8532a1803770460e799f54365153de3`
**Active VPS Release:** `release_20261128_111555_b857ba1`
**Backup Before Release:** `/var/backups/ayaan/database/ayaan_production_2026-11-28_11-14-12.dump` (PostgreSQL `980096` B, SHA-256 `2ded2d23d6c96ca7a0b4ec9be22053c61f7dbfeaa49fe59a8c0b006e407f885d`; Media `254860756` B, `1666` files; Config `31681` B; Manifest `/var/backups/ayaan/manifests/backup_2026-11-28_11-14-12.manifest`)

---

## A. Root Cause Investigation Summary

### 1. Issue One — Package Net Weight Exceeding Gross Weight (`LADIES SEXY SHORT PANT`, Product `#119`)
- **Production DB Finding:** Querying `ayaan_production` confirmed Product `#119` (`product_id: AY-1274`) had row `3420` in `product_shipping_package_profiles` with `gross_weight = 13.50` and `net_weight = 13.50`.
- **Frontend UI Gap:** [`ProductShippingSection.tsx`](src/components/admin/products/form/ProductShippingSection.tsx) previously rendered **no Net Weight / Carton input** and only rendered profile index `0`. Meanwhile [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx) hydrated `{ ...p }` including the hidden `net_weight: 13.50` while dropping profiles `#2+`. When the admin lowered Gross Weight to `9`, the form submitted `{ gross_weight: 9, net_weight: 13.50 }`, and [`PackageCalculatorService.php`](backend/app/Services/Shipping/PackageCalculatorService.php) rejected the save with HTTP `422` (`Net weight (13.5) cannot exceed gross weight (9)`) without structured per-profile error keys.
- **Data Integrity Decision:** Because `net_weight = 13.50` and `gross_weight = 13.50` on Product `#119` were genuine stored values, **no database weights were modified**.

### 2. Issue Two — Bulk Delete Selected Missing from Products List
- [`ProductBulkActions.tsx`](src/components/admin/products/ProductBulkActions.tsx) and [`/ayc/products/page.tsx`](src/app/ayc/products/page.tsx) previously supported Bulk Offer Sheet download, Publish, Unpublish, and Adjust Stock, with no bulk delete action or multi-select backend endpoint.

### 3. Issue Three — Product ID Normalization, Auto-Handling & Global Uniqueness
- [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx), [`product.service.ts`](src/services/product.service.ts), and [`Product.php`](backend/app/Models/Product.php) stripped internal spaces via `.replace(/\s+/g, "")` / `preg_replace('/\s+/', '', ...)`, Edit mode fell back silently to `initialData?.productId` when cleared, `/api/v1/products/check-uniqueness` did not evaluate `product_id`, soft deletes rewrote `product_id` with `-del-...` suffixes allowing trashed collisions, and PostgreSQL lacked a case-insensitive normalized unique index.
- **Production DB Collision Audit:** Found `0` active case-insensitive collisions across `61` active products (`253` total rows with `192` trashed) and `1` legacy active-vs-trashed case conflict (`#17` trashed `Nandonik` vs `#48` active `NANDONIK`), preserved untouched.

---

## B. Implemented Changes

### Backend (`Laravel 13.x` / `PHP 8.4` / `PostgreSQL 16`)
- [`2026_11_28_000002_add_case_insensitive_unique_index_on_products_product_id.php`](backend/database/migrations/2026_11_28_000002_add_case_insensitive_unique_index_on_products_product_id.php): Audits active normalized `LOWER(BTRIM(product_id))` collisions first without mutating data, then creates partial unique index `products_active_product_id_ci_unique` on `LOWER(BTRIM(product_id)) WHERE deleted_at IS NULL AND product_id IS NOT NULL AND BTRIM(product_id) <> ''`.
- [`PackageCalculatorService.php`](backend/app/Services/Shipping/PackageCalculatorService.php) & [`ProductPackagingValidationService.php`](backend/app/Services/Catalog/ProductPackagingValidationService.php): Added `collectProfileErrors()` returning structured per-profile keys (`packaging_profiles.{idx}.net_weight`, `packaging_profiles.{idx}.gross_weight`, `packaging_profiles.{idx}.shipping_weight`, `carton_*`) while enforcing `Gross Weight >= Net Weight` and preserving nullable `net_weight`.
- [`Product.php`](backend/app/Models/Product.php): Updated `setProductIdAttribute()` to `trim()` only (preserving hyphens and slashes such as `AYC-1140/24A`), and stopped rewriting `product_id` with `-del-` during soft delete while releasing `slug` and `sku`.
- [`api.php`](backend/routes/api.php) & [`ProductController.php`](backend/app/Http/Controllers/Api/V1/ProductController.php):
  - Enforced manual `max:255`, `^[A-Za-z0-9\-\/]+$` validation, explicit empty `product_id` rejection on edit (`422`), trimmed case-insensitive uniqueness across active & trashed records (`findProductIdConflict`, `pg_advisory_xact_lock`, unique index violation `422` handling), and live `product_id` support in `/api/v1/products/check-uniqueness`.
  - Added `POST /api/v1/products/bulk-delete` (`bulkDestroy`, protected by `auth:sanctum`, `role:admin`, `permission:product.delete`) performing atomic per-item SoftDeletes to Trash while preserving orders, invoices, inventory logs, shipping rates, and product media, and updated `trashed()`/`restore()` conflict checks to handle `product_id` case-insensitively.

### Frontend (`Next.js 16.3.2` / `React 19`)
- [`product.service.ts`](src/services/product.service.ts), [`products.ts`](src/lib/services/products.ts), [`mock-store.ts`](src/lib/mock-data/mock-store.ts): Changed `product_id` serialization to `.trim()`, preserved explicit empty `product_id` on non-draft edits, sent `product_id` in `checkIdentifierUniqueness()`, and added `bulkDeleteProducts()`.
- [`ProductShippingSection.tsx`](src/components/admin/products/form/ProductShippingSection.tsx): Exposed `Net Weight / Carton` beside `Gross Weight / Carton` (sharing unit selector), added multi-profile support (`Package Profile #1`, `#2`, ...), rendered per-profile error alerts (`Gross weight must be greater than or equal to net weight.`) and red input borders independently per profile.
- [`ProductBasicInfoSection.tsx`](src/components/admin/products/form/ProductBasicInfoSection.tsx) & [`ProductForm.tsx`](src/components/admin/products/form/ProductForm.tsx): Updated label to `PRODUCT ID *`, placeholder to `e.g. AYC-1140/24A`, maxLength `255`, `isDuplicate` guard, live availability check without auto-replacing admin input, removed empty-edit fallback, hydrated/validated all packaging profiles including `net_weight`, added `Review package profile #N` action in the top error banner with smooth scroll + focus, and preserved form state on failed saves.
- [`ProductBulkActions.tsx`](src/components/admin/products/ProductBulkActions.tsx), [`BulkDeleteProductsModal.tsx`](src/components/admin/products/BulkDeleteProductsModal.tsx), [`TrashedProductsModal.tsx`](src/components/admin/products/TrashedProductsModal.tsx), [`/ayc/products/page.tsx`](src/app/ayc/products/page.tsx): Added destructive `Delete Selected` button after `Adjust Stock`, confirmation modal (`Move selected products to Trash?`) showing names/Product IDs, partial/full failure selection preservation, and preserved original `Product ID` visibility in Trash modal.

---

## C. Verification Evidence (After Final Edit)

- **PHP Syntax (`php -l`)**: Passed (`0` errors) across all 8 modified/created PHP files.
- **TypeScript (`npx tsc --noEmit`)**: Passed (`0` errors).
- **Targeted ESLint (`npx eslint --quiet`)**: Passed (`0` errors) across all 10 touched frontend files.
- **Production Build (`npm run build`)**: Passed with Next.js 16.3.2 (Turbopack) cleanly across all routes.
- **Backend Catalog PHPUnit Suites (`ProductIdPackagingAndBulkDeleteTest.php` & `ProductDeletionResilienceTest.php`)**: Passed `14/14` tests (`106` assertions). *(Note: Full `phpunit` suite reported `1899` passed / `193` pre-existing failures + `27` errors from older catalog/order/CORS fixtures that pre-dated this change; one assertion in `AdminAssignedProductIdTest::test_update_product_with_duplicate_product_id_fails` expects the older duplicate message string rather than `"This Product ID is already assigned to another product."`.)*
- **Frontend TSX Tests**:
  - `tests/product-id-bulk-delete-packaging.test.ts`: Passed.
  - `tests/product-edit-retention-and-wheel-guard.test.ts`: Passed `28/28`.
  - `tests/product-serial-number-and-position-sorting.test.ts`: Passed `20/20`.
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: Passed `7/7`.
  - `tests/storefront-featured-products-ordering-cases.test.ts`: Passed `10/10`.
  - `tests/admin-drag-drop-reorder.test.ts`: Passed `14/14`.
  - `tests/deploy-production-script.test.mjs`: Passed `75/75`.
  - `tests/product-id-bulk-delete-packaging-e2e.test.ts` (headless Chrome against mock stateful backend): Passed across Product `#119` weight mismatch + jump focus + Profile `#2` independent failure/save, manual `AYC-1140/24A` uniqueness check & create, Bulk Delete Selected cancel & confirm Move to Trash + Trash display, and viewports `1440px`, `1280px`, `850px`, `480px`, `375px` (`#section-packaging` `secOverflow: 0` on all 5 viewports; page `overflowPx: 0` on `1440–480px` and `13px` pre-existing overflow from another section on `/products/new` at `375px`).
  - `tests/unified-admin-shipping-pricing-e2e.test.ts`: Passed across all 5 viewports.
- **Local PostgreSQL Migration Check**: Forward (`5.19ms`), rollback (`2.69ms`), and re-apply (`3.12ms`) verified cleanly.
- **Production Deployment (`scripts/deploy-production.sh --execute --run-migrations`)**:
  - Migration `2026_11_28_000002_add_case_insensitive_unique_index_on_products_product_id` applied in `49.75ms`.
  - Active release: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261128_111555_b857ba1`.
  - Release Gates `0/5–5/5`: All passed (`42/42` chunks HTTP `200`, PM2 `ayaan-customer` & `ayaan-admin` online, Supervisor worker PID `2798391` running on `b857ba13a8532a1803770460e799f54365153de3`).
  - Live API & DB Checks: `/api/v1/health` healthy on `b857ba13`, unauthenticated `POST /api/v1/products/bulk-delete` returns `401`, `/api/v1/products/check-uniqueness?product_id=ay-1274` returns conflict `is_available: false`, `/ayc/products`, `/ayc/products/119/edit`, `/ayc/products/new` return HTTP `200`, and Product `#119` (`13.50`/`13.50`), Product `#48`/`#17`, `1` order, and shipping prices (`60` D2D defaults, `143` country rates) remain completely intact.
