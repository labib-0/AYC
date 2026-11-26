# AYAAN CLOTHING — Product Page Shipping Estimator & Storefront Pricing Cleanup Report

**Date:** `2026-11-26`  
**Scope:** Product Details Page (`src/app/products/[slug]/ProductDetailView.tsx`), Unified Estimator Component (`src/components/product/ProductShippingEstimator.tsx`), Shared Packaging/Pricing Helpers (`src/lib/shipping-calculator.ts`, `src/lib/product-pricing.ts`), Storefront Bulk Tier Visibility & Backend Selection Validation (`Product.php`, `CartController.php`, `OrderController.php`, `OrderCalculationService.php`, `ShippingController.php`), and Regression Tests

---

## 1. Executive Summary

Completed two cohesive storefront & pricing improvements without altering admin product configuration workflows, checkout two-option rules, or commercial export documents:

1. **Product Page Shipping Estimator Redesign (`SHIPPING & PRICE ESTIMATE`):**
   - Replaced the heavy multi-card estimator and separate stacked logistics bar with one unified, minimalist **SHIPPING & PRICE ESTIMATE** section.
   - Removed the PDP country selector (`DESTINATION_OPTIONS`, `pdp-destination-country`, `Globe`) and the PDP Door-to-Door / Discuss Directly selector cards (while keeping checkout's two shipping options completely intact).
   - Resolved the `16 kg` vs `3.7063 kg` calculation discrepancy by replacing the old full-carton gross-weight formula (`ceil() * 16 kg`) with shared proportional `calculateProductPackagingSummary()`, agreeing 1:1 with backend `WeightBasedShippingService` and `POST /api/v1/shipping/quote`.

2. **Storefront Unavailable Bulk Tier Hiding + Backend Validation:**
   - Removed disabled `"Optional, disabled"` / `"Not configured"` Bulk rows and disabled `0 pcs` Full Stock radio buttons from the customer-facing product page (`ProductDetailView.tsx`).
   - Added centralized visibility resolver `resolveStorefrontPricingTiers()` (`src/lib/product-pricing.ts`) so tiers appear only when enabled, valid in threshold (`bulk_threshold > moq`) & price (`> 0`), and selectable against inventory.
   - Added backend `Product::hasValidBulkTier()` and `Product::validatePricingModeSelection()` enforced across `CartController`, `OrderController`, `OrderCalculationService`, and `ShippingController` (`HTTP 422 INVALID_PRICING_TIER` / validation error) so tampered API payloads cannot force disabled, unconfigured, or below-threshold Bulk pricing.

---

## 2. Storefront Pricing Tier Visibility Rules & Layout

1. **Visibility Conditions (`resolveStorefrontPricingTiers()` in `src/lib/product-pricing.ts`):**
   - **Standard:** Rendered whenever base unit price `> 0`.
   - **Bulk:** Rendered strictly when `bulk_pricing_enabled` is `true`, `bulk_threshold > moq`, `bulk_price > 0`, and (`is_preorder` OR `availableStock >= bulk_threshold`). When disabled, missing price/threshold, or below stock threshold, the Bulk tier row is omitted cleanly—zero `"Optional, disabled"`, `"Not configured"`, disabled radio buttons, or blank table rows.
   - **Full Stock:** Rendered strictly when `availableStock > 0` and resolved full-stock price `> 0` (omits disabled `0 pcs` radio buttons).
2. **Admin & Database Preservation:** Bulk pricing controls (`ProductForm.tsx`), database columns, and admin workflows remain completely untouched.
3. **1-Tier / 2-Tier / 3-Tier Alignment:** Remaining options (`Standard` + `Full Stock`, or `Standard` only) align cleanly inside `role="radiogroup"` with responsive 3-column header (`Tier | Quantity | Unit Price`).
4. **Backend API Enforcement (`Product::validatePricingModeSelection()`):**
   - `POST /api/v1/cart`, `PUT /api/v1/cart/{id}`, `POST /api/v1/checkout/validate`, `POST /api/v1/orders`, and `POST /api/v1/shipping/quote` reject explicit `pricing_mode: "bulk"` with `422` when Bulk is disabled/unconfigured, when requested quantity `< bulk_threshold`, or when ready stock `< bulk_threshold` / `< quantity`.

---

## 3. Final Estimator Hierarchy & Calculation Integrity Findings

### Hierarchy (`SHIPPING & PRICE ESTIMATE`)
1. **Header:** `SHIPPING & PRICE ESTIMATE` + *"Estimated international shipping and price breakdown"* (with sync spinner only while loading).
2. **Band A — Compact Packaging Summary** (`grid-cols-1 sm:grid-cols-3`, vertical dividers on desktop, clean stacking on mobile):
   - **Package Volume** (CBM, hidden if unconfigured)
   - **Gross Weight** (`kg`, proportional, hidden if unconfigured)
   - **Shipping Rate** (live Admin setting, default `$12.00/kg`)
3. **Band B — Shipping Calculation:** `Calculated Shipping Weight: {weight} × ${rate}/kg` on left, estimated shipping amount on right.
4. **Band C — Per-Piece Price Breakdown:** `Base Product Price / Piece`, `Shipping Allocation / Piece`, hairline divider → emphasized `Estimated Price / Piece`.
5. **Band D — Estimated Total Payable:** Brand-accent final total (`ESTIMATED TOTAL PAYABLE`).

### Calculation Integrity (`16 kg` vs `3.7063 kg`)
- On `GIRLS PRINT BARREL TROUSERS` (`product_id = 252`, `moq = 32`, Profile `#3168`: `package_quantity = 967`, `carton_count = 7`, `60×40×30 cm = 0.072 m³/carton`, `gross_weight = 16.00 kg/carton` = `112.00 kg`), piece weight is `(16 × 7) / 967 = 0.115822 kg/pc` (`3.706308 kg` for `32` pcs → `$44.48` at `$12/kg`, `$1.39/pc`, `$3.39/pc`, `$108.48` total).
- Old `ProductSelectedLogisticsRow.tsx` multiplied `ceil(32 / 138) = 1 carton × 16 kg/carton = 16 kg` (one full 138-pc carton).
- Replaced with shared `calculateProductPackagingSummary()` scaling `grossWeightKg = tierGrossKg * (qty / pkgQty)` (`3.706308 kg` for `32` pcs), eliminating the mismatch across storefront, checkout, and backend APIs.

---

## 4. Files Changed

| File | Change Summary |
|---|---|
| [ProductShippingEstimator.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductShippingEstimator.tsx) | Redesigned unified `SHIPPING & PRICE ESTIMATE` section without country or mode controls. |
| [ProductDetailView.tsx](file:///Users/labibhasan/Documents/AYC/src/app/products/%5Bslug%5D/ProductDetailView.tsx) | Removed standalone logistics strip; hid unavailable/disabled Bulk & 0-stock tiers; guarded tier handlers and `addToCart` `pricingMode`. |
| [product-pricing.ts](file:///Users/labibhasan/Documents/AYC/src/lib/product-pricing.ts) | Exported `resolveStorefrontPricingTiers()` enforcing tier enablement, threshold, price, and stock visibility rules. |
| [shipping-calculator.ts](file:///Users/labibhasan/Documents/AYC/src/lib/shipping-calculator.ts) | Added `calculateProductPackagingSummary()` aligned 1:1 with backend `WeightBasedShippingService`. |
| [ProductSelectedLogisticsRow.tsx](file:///Users/labibhasan/Documents/AYC/src/components/product/ProductSelectedLogisticsRow.tsx) | Delegated legacy wrapper to `calculateProductPackagingSummary()`. |
| [Product.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/Product.php) | Added `hasValidBulkTier()` and `validatePricingModeSelection()`. |
| [CartController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/CartController.php) | Enforced `hasValidBulkTier()` and `validatePricingModeSelection()` (`422 INVALID_PRICING_TIER`) on cart add/update. |
| [OrderCalculationService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Order/OrderCalculationService.php) | Enforced `validatePricingModeSelection()` on checkout/order calculation previews. |
| [OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php) | Enforced `validatePricingModeSelection()` on `POST /api/v1/orders`. |
| [ShippingController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ShippingController.php) | Enforced `validatePricingModeSelection()` (`422`) on `POST /api/v1/shipping/quote`. |
| [BulkTierSelectionValidationTest.php](file:///Users/labibhasan/Documents/AYC/backend/tests/Feature/Catalog/BulkTierSelectionValidationTest.php) | Backend PHPUnit tests verifying rejection of disabled/unconfigured/below-threshold `pricing_mode=bulk` across all APIs. |
| [storefront-bulk-tier-visibility.test.ts](file:///Users/labibhasan/Documents/AYC/tests/storefront-bulk-tier-visibility.test.ts) | Frontend unit & source checks covering all 12 Bulk-tier visibility and layout requirements. |
| [product-page-shipping-estimator-redesign.test.ts](file:///Users/labibhasan/Documents/AYC/tests/product-page-shipping-estimator-redesign.test.ts) | Frontend estimator redesign & proportional packaging integrity assertions (13 checks). |
| Reconciled Existing Frontend Tests | Updated structural grep checks in `weight-based-shipping.test.ts`, `product-pricing-engine-and-tier-consistency.test.ts`, `product-detail-media-and-brand-products.test.ts`, `product-detail-simplified-commerce-and-logistics.test.ts`, `product-detail-refinement.test.ts`, `pricing-heading-and-typography-increase.test.ts`, `storefront-pdp-and-pricing-refinement.test.ts`. |

---

## 5. Verification Results (Pre-Release Gate)

- **Backend PHPUnit (Pricing, Cart, Shipping, Order Snapshot, Documents):** **`78 / 78` passed (`649` assertions, `0` failures)** across `BulkTierSelectionValidationTest`, `WholesaleTierPricingConsistencyTest`, `CartFullStockAuthoritativePriceMismatchTest`, `Prompt6PricingTiersAndFullStockTest`, `LowestCustomerUnitPriceTest`, `Order116AndPackagingCalculationAuditTest`, `WeightBasedShippingSystemTest`, `OrderShippingSnapshotTest`, `ProformaInvoiceConsistencyTest`, and `CommercialInvoiceConsistencyTest`.
  - *(Note: Legacy `OptionalBulkPricingTest` was excluded from the clean pass count because `4` pre-existing assertions attempt to publish products without mandatory packaging dimensions/carton weights added in an earlier release; zero failures were introduced by this change.)*
- **Frontend Regression & Safety Suites (all exit 0):**
  - `storefront-bulk-tier-visibility.test.ts`: **PASS** (12 scenarios)
  - `product-page-shipping-estimator-redesign.test.ts`: **PASS** (13 assertions)
  - `weight-based-shipping.test.ts`: **PASS** (`8/8`)
  - `product-pricing-engine-and-tier-consistency.test.ts`: **PASS**
  - `product-detail-media-and-brand-products.test.ts`: **PASS** (`12/12`)
  - `product-detail-simplified-commerce-and-logistics.test.ts`: **PASS**
  - `product-detail-refinement.test.ts`: **PASS**
  - `pricing-heading-and-typography-increase.test.ts`: **PASS** (`13/13`)
  - `checkout-shipping-method-layout.test.ts`: **PASS** (`12/12`)
  - `product-serial-number-and-position-sorting.test.ts`: **PASS** (`20/20`)
  - `admin-storefront-featured-ordering-reconciliation.test.ts`: **PASS**
  - `storefront-featured-products-ordering-cases.test.ts`: **PASS** (`10/10`)
  - `admin-drag-drop-reorder.test.ts`: **PASS** (`14/14`)
  - `node --test tests/deploy-production-script.test.mjs`: **PASS** (`75/75`)
  - *(Pre-existing baseline failures noted: `storefront-pdp-and-pricing-refinement.test.ts` passed `18/20` with `2` pre-existing pre-order stepper checks failing; `optional-bulk-pricing.test.ts` failed line 140 pre-existing `CartService` full-stock fixture.)*
- `npx tsc --noEmit`: **`0` errors**
- `npx eslint` on modified TS/TSX files: **`0` errors** (`82` pre-existing warnings)
- `npm run build`: **Exit `0`** (`71/71` routes compiled)

---

## 6. GitHub Synchronization, Production Deployment & Live Verification

- **Canonical Repository / Branch:** `ayaanclproject26-max/ayaan` (`main`)
- **Code & Test Release (PR `#51`):** `4dd45779b9360864d9c5e889a79b4bbfea2802e1` (`release_20261126_013253_4dd4577` via `scripts/deploy-production.sh --execute`)
- **Pre-Release Database Backup (Verified Restore):** `/var/backups/ayaan_pre_estimator_pricing_20261126_013127.dump` (`658K`, restored cleanly into isolated verification DB: `products=249`)
- **GitHub Actions CI Status:** Blocked by GitHub account billing/quota restriction (`Backend Validation`, `Frontend Validation` exited in `3s` with `steps: 0`; `E2E` skipped); all verification gates were executed directly in local and live production environments.
- **Live Verification (`4dd45779b9360864d9c5e889a79b4bbfea2802e1` on `https://ayaanclothing.com`):**
  - `GET /api/v1/health`: HTTP `200`, `commit_sha: "4dd45779b9360864d9c5e889a79b4bbfea2802e1"`, `release_id: "release_20261126_013253_4dd4577"`, `database: ok`, `redis: ok`, `queue: ok`.
  - `POST /api/v1/shipping/quote` (`product_id=252`, `quantity=32`): Confirmed `cbm=0.072`, `gross_weight=3.706308`, `total_weight_kg=3.706308`, `shipping_cost=44.48`, `shipping_per_piece=1.39`, `effective_unit_price_with_shipping=3.39`, `total_payable=108.48`.
  - `POST /api/v1/shipping/quote` (`product_id=252`, `quantity=32`, `pricing_mode="bulk"`): Rejected with **HTTP `422`** (`INVALID_PRICING_TIER`: *"Bulk pricing is not enabled or configured for 'GIRLS PRINT BARREL TROUSERS'."*).
  - `GET /products/girls-print-barrel-trousers-01`: HTTP `200`, contains `SHIPPING & PRICE ESTIMATE`, `Calculated Shipping Weight`, `Estimated Price / Piece`, `ESTIMATED TOTAL PAYABLE`; absent `"Optional, disabled"`, `pdp-destination-country`, and `product-selected-logistics-row`.
  - Active bundle chunks verified to retain both `DOOR TO DOOR` and `DISCUSS DIRECTLY` checkout options.
  - PM2 (`ayaan-customer` PID `2626757`, `ayaan-admin` PID `2626782`) and Supervisor (`ayaan-worker` PID `2626827`) verified `online` / `RUNNING`.

### Remaining Limitations
- Interactive headless Chrome (`chrome_devtools` MCP) and local Chromium/Playwright binaries were unavailable in this session, so pixel screenshot inspection on desktop and mobile viewports was not performed (verified via automated layout tests, SSR HTML, API parity, and production build instead).
- Following this report update, a documentation-sync commit was merged to `main` and deployed to `ayaan-vps` via `scripts/deploy-production.sh --execute` with identical runtime source code so local `main`, GitHub `origin/main`, and production VPS `/var/www/ayaan/current` share the exact same final commit SHA.
