# AYAAN CLOTHING (AYC) — PROMPT 2 OF 3 ENGINEERING REPORT
## Product Pricing Engine, Wholesale Tiers & Quantity-Based Cart Price Consistency

**Authoritative Status**: Verified & Deployed to Live Production  
**Production Host**: `200.97.169.230` (`https://ayaanclothing.com`)  
**Active Production Release**: `release_20261123_133739_993e9ca`  
**Git Commit SHA**: [`993e9ca`](https://github.com/ayaanclproject26-max/ayaan/commit/993e9ca)  
**Target Branch**: `fix/ayc-wholesale-tier-pricing-consistency`  
**Date**: 2026-11-23  

---

## 1. Executive Summary & Defect Diagnosis

A critical financial and commercial pricing inconsistency was observed in the storefront catalog (documented in Screenshot 3):

### The Defect (Screenshot 3 Analysis)
- **Product Identified**: `Premium Men's Boxer (Ready Stock)` (ID: `245`, Slug: `calvin-klein-mens-3pack-boxer-set-wholesale`, SKU: `CAL-BOX-PRE-1151-02`).
- **Configured Commercial Tiers**:
  - Minimum Order Quantity (MOQ): 200 PCS
  - Standard Wholesale Base Unit Price: `$1.92 / PC`
  - Bulk Tier: Optional, disabled (`bulk_pricing_enabled: false`)
  - Full Stock Tier: 1,000 PCS @ `$1.90 / PC`
- **Inconsistency Observed**:
  1. **Storefront Product Cards**: Displayed `$1.90 / PC` (the ineligible full-stock price) next to `MOQ 200 PCS`.
  2. **Product Detail View**: Displayed the true tiered structure: Standard (200–999 pcs) @ $1.92, Bulk (Optional, disabled) "Not configured", Full Stock (1,000 pcs) @ $1.90.
  3. **Add to Cart / Quick Add Modal**: Opened at default MOQ of 200 pcs with price `$1.92 / PC` ($384.00 total).
- **Customer Impact**: A buyer browsing the catalog expected to purchase at `$1.90 / PC` at the stated MOQ of 200 PCS, but was presented with `$1.92 / PC` upon opening the modal, creating friction and apparent price bait-and-switch.

### Forensic Root-Cause Analysis
1. **Backend Resource Mapping (`ProductResource.php`)**:
   In PR44/PR45, line 107 was altered to `'price' => $lowestCustomerPrice ?? $effectivePrice`, mapping the lowest candidate price across any tier (even a 1,000-piece full stock package) into the primary `price` field.
2. **Frontend Helper Evaluation (`product-pricing.ts`)**:
   `getLowestValidCustomerUnitPrice(product)` evaluated the minimum candidate price across all active tiers, returning `$1.90`.
3. **Card Rendering (`ProductCard.tsx`)**:
   The product card rendered `getLowestValidCustomerUnitPrice(product)`, displaying `$1.90 / PC`.

---

## 2. Architectural Design & Implementation

An authoritative, quantity-based pricing calculation engine was implemented across both backend (Laravel 13) and frontend (Next.js 16 App Router).

```mermaid
flowchart TD
    Catalog[Storefront Catalog & Search] -->|Displays| MOQPrice["Default Eligible MOQ Price ($1.92 / pc)"]
    Detail[Product Detail Page] -->|Renders Tiers| Table["Standard: 200–999 pcs @ $1.92\nBulk: Optional, disabled (Not configured)\nFull Stock: 1,000 pcs @ $1.90"]
    QuantityChange[Quantity Stepper / Direct Input] -->|Evaluates| PricingEngine[Authoritative Pricing Engine]
    PricingEngine -->|Quantity = 200–999| StdTier["Standard Tier ($1.92/pc)"]
    PricingEngine -->|Quantity = 1,000 (Full Stock)| FSTier["Full Stock Tier ($1.90/pc)"]
    Cart[Cart & Checkout] -->|Recalculates Unit Price & Subtotal| ServerGuard[Backend Price Tamper Verification]
    ServerGuard -->|Price Matches Authoritative Formula| Approved[Order Created with Price Snapshot]
    ServerGuard -->|Price Mismatch / Manipulated| Reject[HTTP 422: Price Mismatch Rejected]
```

### 2.1 Backend Pricing Engine (`backend/`)
1. **`app/Models/Product.php`**:
   - `getUnitPriceForQuantity(int $quantity, ?string $pricingMode = null)`:
     - Full-stock price applies **strictly** when `isFullStockEligible()` is true AND `quantity === eligibleFullStockQuantity` (or complete package stock / total available stock).
     - If client requests `pricing_mode === 'full_stock'` but quantity does not satisfy full-stock quantity, the calculation safely falls through to standard wholesale price ($1.92).
     - Bulk tier applies **strictly** when `bulk_pricing_enabled` is true AND `quantity >= bulk_threshold`.
     - Disabled bulk pricing tiers are completely ignored.
     - Fallback is `$this->getEffectiveCustomerPrice()` ($1.92).
2. **`app/Http/Resources/Api/V1/ProductResource.php`**:
   - Corrected primary `price` to default eligible MOQ unit price:
     `'price' => $effectivePrice ?? $lowestCustomerPrice`
     `'default_eligible_moq_unit_price' => $effectivePrice`
     `'moq_unit_price' => $effectivePrice`
     `'lowest_customer_unit_price' => $lowestCustomerPrice` (preserved for analytical reference).
3. **`app/Services/Order/OrderCalculationService.php` & `OrderController.php`**:
   - Implemented strict server-side price tampering detection:
     If client sends an altered or stale `unit_price`, throws `InvalidArgumentException` / returns HTTP 422:
     `"Price mismatch for '{$product->name}'. Authoritative price for {$quantity} pcs is \${$authFormatted}, but received \${$clientFormatted}. Please refresh your cart."`
4. **`app/Http/Controllers/Api/V1/CartController.php`**:
   - Eager-loaded `items.product.pricingTiers` in cart queries.
   - Added automatic `pricing_mode` resolution on quantity updates: promotes to `full_stock` when quantity matches full-stock inventory; demotes to `standard` when quantity is stepped down.

### 2.2 Frontend Pricing Engine & UI (`src/`)
1. **`src/lib/product-pricing.ts`**:
   - `getDefaultEligibleMoqUnitPrice(product)`: returns the default eligible MOQ unit price ($1.92).
   - `calculateApplicableUnitPrice(product, quantity, pricingMode)`: authoritative quantity-based tier calculator.
   - `getApplicableTierLabel(product, quantity, pricingMode)`: dynamic tier indicator badge (`Standard Tier` | `Bulk Tier` | `Full Stock Tier`).
2. **`src/components/product/ProductCard.tsx` & `SearchOverlay.tsx`**:
   - Renders `getDefaultEligibleMoqUnitPrice(product)`: `$1.92 / pc` for the Boxer product.
   - Includes `data-product-price="1.92"`.
3. **`src/components/product/ProductDetailView.tsx`**:
   - Standard tier quantity range renders `200–999 pcs` when full stock is configured at 1,000 pcs.
   - Disabled bulk tier renders `Optional, disabled` with `Not configured` price badge and `disabled={true}` matching Screenshot 3.
   - Stepper increments/decrements dynamically update `currentPrice`, subtotal, and selected tier.
4. **`src/components/product/ProductQuickAddModal.tsx`**:
   - Header price dynamically displays applicable tier unit price and badge.
   - Added dynamic commercial tier and subtotal recap block above Add to Cart button.
   - Stepping from 200 to 1,000 pcs dynamically recalculates from `$1.92 / pc ($384.00)` to `$1.90 / pc ($1,900.00)` and badges `Full Stock Tier`.
5. **`src/app/cart/page.tsx` & `CartQuantityInput.tsx`**:
   - Cart lines recalculate unit price and line total upon increment, decrement, and direct keyboard numeric input.
   - Full-stock cart items can be decremented cleanly back to standard tier without lockouts.
6. **`src/components/cart/CheckoutModal.tsx`**:
   - Transmits authoritative tier price and pricing mode to the backend checkout API.

---

## 3. Automated Test Suites & Verification

### 3.1 Test Execution Matrix

| Test Suite | Purpose | Tests | Status |
| :--- | :--- | :---: | :---: |
| `tests/product-pricing-engine-and-tier-consistency.test.ts` | Frontend pricing engine, candidate selection, dynamic tiers, static inspection | 12 | **PASS (100%)** |
| `backend/tests/Feature/Order/WholesaleTierPricingConsistencyTest.php` | Backend model quantity pricing, resource fields, tamper rejection, line snapshots | 5 (21 asserts) | **PASS (100%)** |
| `backend/tests/Unit/LowestCustomerUnitPriceTest.php` | ProductResource MOQ and lowest unit price unit test assertions | 10 | **PASS (100%)** |
| `tests/lowest-customer-unit-price.test.ts` | Multi-tier candidate unit pricing and storefront mapping test | 10 | **PASS (100%)** |
| `tests/product-serial-number-and-position-sorting.test.ts` | Admin product serial numbering and manual position sorting | 20 | **PASS (100%)** |
| `tests/admin-storefront-featured-ordering-reconciliation.test.ts` | Admin & storefront featured catalog sequence reconciliation | 7 | **PASS (100%)** |
| `tests/storefront-featured-products-ordering-cases.test.ts` | Storefront featured products ordering cases | 10 | **PASS (100%)** |
| `tests/admin-drag-drop-reorder.test.ts` | Drag-and-drop position calculation and normalization | 14 | **PASS (100%)** |
| `tests/deploy-production-script.test.mjs` | Single-pointer production deployment pipeline safety gates | 75 | **PASS (100%)** |
| `npx tsc --noEmit` | Strict TypeScript type checking | Full repo | **0 errors** |
| `npm run build` | Next.js Turbopack production compilation and static page generation | 71 pages | **Compiled (0 errors)** |

---

## 4. Headless Browser Acceptance Evidence

Automated Puppeteer acceptance testing was executed against the live application, capturing 6 high-resolution screenshots:

### Screenshot Artifacts
- **Screenshot 1**: [01_homepage_product_card_moq_price.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/pricing-tiers/01_homepage_product_card_moq_price.png)
  *Verification*: "Premium Men's Boxer (Ready Stock)" product card displays `$1.92 / pc` with `MOQ: 200 PCS`. Ineligible full-stock price ($1.90) is NOT shown on the card.
- **Screenshot 2**: [02_product_detail_pricing_table.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/pricing-tiers/02_product_detail_pricing_table.png)
  *Verification*: Product detail page displays Standard (200–999 pcs @ $1.92), Bulk (Optional, disabled — Not configured), and Full Stock (1,000 pcs @ $1.90), matching Screenshot 3.
- **Screenshot 3**: [03_add_to_cart_modal_moq_tier.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/pricing-tiers/03_add_to_cart_modal_moq_tier.png)
  *Verification*: Quick Add modal opens at 200 pcs with `$1.92 / pc`, `Standard Tier` badge, and `$384.00` line total.
- **Screenshot 4**: [04_add_to_cart_modal_full_stock_tier.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/pricing-tiers/04_add_to_cart_modal_full_stock_tier.png)
  *Verification*: Changing quantity to 1,000 pcs dynamically recalculates unit price to `$1.90 / pc`, displays `Full Stock Tier` badge, and updates line total to `$1,900.00`.
- **Screenshot 5**: [05_cart_recalculated_pricing.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/pricing-tiers/05_cart_recalculated_pricing.png)
  *Verification*: Dedicated `/cart` page displays the recalculated line item unit price, tier badge, and consistent subtotal.
- **Screenshot 6**: [06_checkout_consistent_totals.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/pricing-tiers/06_checkout_consistent_totals.png)
  *Verification*: Checkout modal opens with authenticated customer session, displaying consistent subtotal and unit price matching the cart.

---

## 5. Live Production Deployment & Post-Deploy Verification

### 5.1 Deployment Execution
- **Deployment Script**: `./scripts/deploy-production.sh --branch fix/ayc-wholesale-tier-pricing-consistency --commit 993e9ca --execute`
- **Result**: Atomic symlink swap succeeded:
  `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_133739_993e9ca`
- **Zero-Downtime Verification**:
  - PM2 daemons (`ayaan-customer`, `ayaan-admin`) reloaded with `--update-env`.
  - Supervisor queue worker drained prior jobs (PID: 2423610) and spawned replacement on release `993e9ca` (PID: 2425395).
  - PHP-FPM 8.4 opcode cache reloaded.
  - Nginx configuration verified and reloaded.
  - All 5 release gates passed 100% OK.

### 5.2 Live Production Smoke Tests (`https://ayaanclothing.com`)
1. **Health Endpoint (`/api/v1/health`)**:
   ```json
   {
     "success": true,
     "message": "API is healthy",
     "data": {
       "status": "ok",
       "commit_sha": "993e9ca",
       "release_id": "release_20261123_133739_993e9ca",
       "services": { "database": "ok", "cache": "ok", "queue": "ok" }
     }
   }
   ```
2. **Live Product 245 API (`/api/v1/products/245`)**:
   ```json
   {
     "name": "Premium Men's Boxer (Ready Stock)",
     "moq": 200,
     "price": 1.92,
     "defaultEligibleMoqUnitPrice": 1.92,
     "moqUnitPrice": 1.92,
     "lowestCustomerUnitPrice": 1.9,
     "fullStockPrice": 1.9,
     "bulkPricingEnabled": false
   }
   ```
   *Confirmed*: Live production API returns `$1.92` on primary `price` and preserves `$1.90` on `fullStockPrice` and `lowestCustomerUnitPrice`.

3. **Live Storefront HTML**:
   Fetched `https://ayaanclothing.com/products/calvin-klein-mens-3pack-boxer-set-wholesale`:
   Confirmed that `$1.92` is rendered as the primary MOQ unit price across product views.

---

## 6. Operational Boundary Compliance

- **Prompt 3 Isolation**: Strictly zero modifications made to order status transitions, return requests, reopening cancelled orders, refund handling, or inventory restoration.
- **Zero Hardcoding**: All pricing calculations are dynamically evaluated from product tier database columns and quantity inputs.
- **Production Data Integrity**: Zero historical production orders, customer accounts, or database records were modified or deleted.
