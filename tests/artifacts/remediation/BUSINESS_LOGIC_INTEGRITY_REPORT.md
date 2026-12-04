# AYC — Phase 5 Business Logic Integrity & PHPUnit Certification Report

**Audit Date:** 2026-12-04  
**Branch:** `remediation/full-platform-hardening-20261204`  
**Status:** Complete (`FIXED_LOCAL`) — **2,135 tests, 2,134 passed, 1 skipped, 0 failed, 0 errors (12,758 assertions, 303.7s)** on live PostgreSQL 16.16 (`ayaan_testing`).

---

## 1. Executive Summary

Starting from the Phase 0 baseline (`73` failing/error PHPUnit suites — `194` failures, `27` errors across `2,126` tests), every suite was triaged to distinguish genuine application bugs from stale pre-Nov 24–28 business-rule fixtures (Single-Pool Inventory `9b1d491c`, Priority 1 > 2 > 3 wholesale pricing `9cda7626`, below-MOQ & packaging publish readiness `d2c9d279`, normalized Door-to-Door / Sea Cargo / FOB shipping modes `ad49e517`, RBAC `coupon.sales.view` isolation `d604c0e0`, and deferred email verification / anti-bot checkout hardening `SEC-*`).

---

## 2. Genuine Application Bugs Discovered & Fixed in Code

1. **HTTP 500 Undefined Variable `$imagePath` on Homepage Banner Uploads (`SEC-SVG-01` Follow-Up):**
   - [HomepageManagementController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/HomepageManagementController.php#L161-L168) left `$imagePath` uninitialized on banner save/upload paths; initialized `$imagePath = null;` and assigned `$imagePath = $result['path'] ?? null;`.
2. **POS Order Creation Validation Gap:**
   - [PosController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/PosController.php#L193) permitted null/unvalidated `customer_id` during `store()` (`nullable` retained only on `calculate()`), tightened to `['required', 'integer', 'exists:users,id']`.
3. **Full Stock Pricing Boundary Parity with `isFullStockEligible()`:**
   - [Product.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/Product.php#L864-L876) `getResolvedFullStockPrice()` still checked `$availableStock <= $bulkMinimum` while `isFullStockEligible()` (`9cda7626`) checked `$availableStock < $bulkMinimum`. Aligned `getResolvedFullStockPrice()` to `$availableStock < $bulkMinimum` so `availableStock === bulk_threshold` resolves Full Stock consistently across both methods and API payloads.
4. **Publish Readiness Prospective Stock on Variant-Distributed & Variantless Drafts:**
   - [ProductController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php#L1430-L1436) previously evaluated prospective stock as `0` when variants existed without per-variant `stock` even when `initial_stock > 0` was provided for automatic remainder distribution, and [ProductController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php#L2445-L2449) omitted `$prospectiveUpdateStock` when publishing a variantless draft with `stock` / `initial_stock`. Also prevented minimal draft saves without explicit stock input from fabricating empty `0`-stock `Inventory` rows.
5. **Cart MOQ Multiple vs Variant Stock Boundary Precision:**
   - [CartController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/CartController.php#L312-L315) & [`invalidMoqMultipleResponse()`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/CartController.php#L1226-L1243) check non-MOQ-multiple requests against `$maxPoolStock = $variant ? $availableStock : $totalAvailStock` BEFORE complete-package clamping so variant oversells return `INSUFFICIENT_STOCK` (`81 > 80`) while non-variant non-multiple total-pool quantities (`80` of `125`, `150` of `1550`) return `INVALID_MOQ_MULTIPLE`.
6. **Clean-Command Verification Bug (`db:production-cleanup`):**
   - [ProductionDatabaseCleanupCommand.php](file:///Users/labibhasan/Documents/AYC/backend/app/Console/Commands/ProductionDatabaseCleanupCommand.php#L117-L220) generated random demo passwords via `Str::random(24)` when `DEMO_ADMIN_PASSWORD` / `DEMO_CUSTOMER_PASSWORD` were unset, yet verified against legacy literal strings `'Admin@12345'` / `'Customer@12345'`, causing every default execution to exit `1`. Updated post-cleanup credential verification to check against the resolved provisioned password variables (`$demoAdminPassword`, `$demoCustomerPassword`).

---

## 3. Authoritative Suite Reconciliation Summary

- **Auth, Email Verification & Anti-Bot (`82 passed`):** Configured `EMAIL_VERIFICATION_ENABLED=true` in `backend/phpunit.xml`, relaxed `throttle:verification-resend` IP guard so `VERIFICATION_RESEND_COOLDOWN` applies as documented, generated single-use `X-Form-Token` tokens properly in anti-bot tests, and aligned checkout/Google Auth expectations with `13ab0a5b` and `d31fad2b`.
- **Coupon Sales RBAC (`46 passed`):** Attached `sales_manager_coupon` (`coupon.sales.view`), added `coupon_discount_amount` snapshots, and enforced `403` isolation for unbound `coupon_id` exports (`d604c0e0`).
- **PostgreSQL Concurrency & Single-Pool Inventory (`62 passed` across PG concurrency + inventory suites):** Satisfied `inventories_product_direct_unique` and `inventories_variant_unique`, removed dropped `warehouses`/`warehouse_id` query assumptions (`9b1d491c`), and enforced valid order/item column fixtures.
- **Commercial PDFs, Dates & Dompdf (`75+ passed`):** Deterministic `Carbon::setTestNow` where `created_at` is non-fillable, `shipping_included_in_payable` flags for non-`per_piece` shipping, and updated Dompdf / mail branding expectations.
- **Catalog, Packaging, MOQ & Publish Readiness (`Cluster 1` + `Cluster 5`):** Added required `shipping_package_profiles` (`carton_count >= 1`, positive dimensions & weight), `stock >= moq`, `full_stock_price`, `product_id`, normalized `shipping_delivery_mode => 'fob'`, Priority 1 > 2 > 3 expectations, and RBAC separation (`product_upload` creates draft -> Inventory stocked -> publishes without `inventory.adjust`).

---

## 4. Full Certification Evidence

- Command: `cd backend && ./vendor/bin/phpunit` (PostgreSQL 16.16 `ayaan_testing`)
- Result: **`tests: 2135, passed: 2134, assertions: 12758, skipped: 1, failed: 0, errors: 0`** (`duration_ms: 303722`).
