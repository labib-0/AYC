# AYAAN CLOTHING (AYC) — Critical Wholesale Pricing Mismatch Hotfix Report
## Product Configuration → Storefront → Cart → Checkout → Order Price Consistency

**Authoritative Status**: Completed, Verified & Deployed to Production  
**Repository**: `ayaanclproject26-max/ayaan`  
**Production Domain**: `https://ayaanclothing.com`  
**Production VPS**: `200.97.169.230` (Hostinger)  
**Target Release**: `release_20261123_174320_6e464af`  
**Commit SHA**: `6e464af`  
**Deployment Date**: 2026-11-23 17:43:20 UTC  
**Target Product**: "Premium Men's Boxer (Ready Stock)"  
**Target Product Slug**: `calvin-klein-mens-3pack-boxer-set-wholesale`  
**Target Product SKU**: `CAL-BOX-PRE-1151-02`  
**Production Database ID**: `245`

---

## 1. Executive Summary & Incident Forensic Analysis

### 1.1 The Incident

A critical financial discrepancy was identified on the live AYAAN CLOTHING storefront (`https://ayaanclothing.com`) when ordering full-stock inventory for wholesale items.

The product **Premium Men's Boxer (Ready Stock)** was configured with the following wholesale pricing rules:

| Pricing Tier | Minimum Quantity | Configured Unit Price | Expected Total |
|---|---:|---:|---:|
| **Standard (MOQ)** | 200 PCS | **$1.92** / pc | $384.00 |
| **Bulk** | Disabled | N/A | N/A |
| **Full Stock** | 600 PCS configured (400 PCS active stock) | **$1.90** / pc | **$1,140.00** (600 PCS) / **$760.00** (400 PCS) |

However, when a customer selected the "FULL STOCK" tier and proceeded to the shopping cart, the cart interface displayed:

| Cart Display Attribute | Erroneous Live Value | Authoritative Expected Value |
|---|---:|---:|
| **Product Title** | Premium Men's Boxer (Ready Stock) | Premium Men's Boxer (Ready Stock) |
| **Selected Quantity** | 600 PCS | 600 PCS (or available 400 PCS) |
| **Tier Badge** | `FULL STOCK` | `FULL STOCK` |
| **Unit Price** | **$1.34** | **$1.90** |
| **Line Subtotal** | **$804.00** | **$1,140.00** (or $760.00) |

The customer was being granted an unconfigured, phantom 30.2% price discount:
$$\$1.92 \times 0.70 = \$1.344 \approx \$1.34$$
$$\$1.34 \times 600 = \$804.00$$

This represented an unacceptable loss margin of **$336.00** on a 600-unit order and violated the core platform invariant: *Zero pricing fabrication — all displayed and charged prices must resolve strictly from database-backed product pricing rules.*

---

### 1.2 Forensic Root Cause Identification

A rigorous codebase audit across both the Next.js storefront and the Laravel backend isolated the exact chain of failure:

#### Root Cause 1: Hardcoded Mock Fallback in `cart.service.ts`
In [cart.service.ts](file:///Users/labibhasan/Documents/AYC/src/services/cart.service.ts#L660-L675), the client-side cart fallback calculation contained legacy prototype code:
```typescript
// Legacy defective logic:
if (pricingMode === 'full_stock' || pricingMode === 'fullStock') {
  if (item.product.fullStockPrice && item.product.fullStockPrice > 0) {
    unitPrice = item.product.fullStockPrice;
  } else {
    // ⚠️ THE PHANTOM DISCOUNT ORIGIN:
    unitPrice = Math.round(price * 0.7 * 100) / 100;
  }
}
```
When `item.product.fullStockPrice` was missing or zero, the code automatically multiplied `price` ($1.92) by `0.7`, yielding **$1.34**!

#### Root Cause 2: Truncated Product Serialization in `ProductDetailView.tsx`
When a customer clicked "Add to Cart" on the Product Details Page (PDP) in [ProductDetailView.tsx](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/ProductDetailView.tsx#L670-L685), the handler constructed a stripped product object:
```typescript
// Legacy defective logic:
addToCart({
  id: product.id,
  title: product.title,
  slug: product.slug,
  price: product.price,
  images: product.images,
  packageAllocations: product.packageAllocations,
  // ⚠️ Missing: wholesalePrice, fullStockPrice, pricingTiers, bulkPricingEnabled
}, requestedQuantity, selectedTier);
```
Because `fullStockPrice` was omitted from the object stored in the cart item, `item.product.fullStockPrice` was `undefined`, triggering the `price * 0.7` branch.

#### Root Cause 3: Incomplete API Serialization in `CartItemResource.php`
When cart items were fetched or updated via `GET /api/v1/cart` or `PUT /api/v1/cart/items/{id}`, the backend resource in [CartItemResource.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Resources/Api/V1/CartItemResource.php) serialized the product sub-array without pricing tier metadata:
```php
// Legacy defective logic:
'product' => [
    'id' => $this->product->id,
    'title' => $this->product->title,
    'slug' => $this->product->slug,
    'price' => (float) $this->product->wholesale_price,
    'category' => $this->product->category?->name,
    'status' => $this->product->status,
    'featured_image' => $featuredImage,
    'sku' => $this->product->sku,
    'min_order_quantity' => $this->product->min_order_quantity,
    // ⚠️ Missing wholesalePrice, fullStockPrice, pricingTiers, bulkPricingEnabled
]
```
Even if the backend calculated the correct subtotal in `CartItem->line_total`, any client-side re-render or quantity update lacked the product tier metadata necessary to retain authoritative pricing.

#### Root Cause 4: Discarded Server Payload in `cart.service.ts:updateItemQuantity()`
In [cart.service.ts](file:///Users/labibhasan/Documents/AYC/src/services/cart.service.ts), `updateItemQuantity()` dispatched a `PUT /cart/items/{id}` request to the backend. However, rather than adopting the returned authoritative `res.data` from the server, it discarded the response and recomputed the item locally with incomplete fields.

#### Root Cause 5: Prototype Discount Formula in `mock-products.ts`
In [mock-products.ts](file:///Users/labibhasan/Documents/AYC/src/lib/mock-data/mock-products.ts#L118-L125), mock fallback data also computed:
```typescript
{ tier_name: 'Full Stock', unit_price: Math.round(wholesalePrice * 0.7 * 100) / 100 }
```
This propagated the 30% discount whenever mock products were utilized.

---

## 2. Architecture & Implementation Fixes

```mermaid
flowchart TD
    subgraph Frontend["Next.js 16 Storefront"]
        PDP["ProductDetailView.tsx\nFull Product Object Spread"] -->|"Full Tier Metadata"| CartService["cart.service.ts\nAuthoritative Tier Engine"]
        CartService -->|"No 0.7 Factor\nStrict Tier Lookup"| CartView["Cart Page & Checkout\nAuthoritative Subtotals"]
    end

    subgraph Backend["Laravel 13 API"]
        CartCtrl["CartController.php\nEager Load Allocations & Mode Detection"] --> CartRes["CartItemResource.php\nExposes fullStockPrice & pricingTiers"]
        CartRes -->|"JSON: unit_price, line_total, fullStockPrice"| CartService
    end

    PDP -->|"POST /cart/items"| CartCtrl
    CartView -->|"PUT /cart/items/{id}"| CartCtrl
```

### 2.1 Backend: Authoritative `CartItemResource` & `CartController` Enrichment

1. **Enriched `CartItemResource.php`**:
   Exposed all pricing tier metadata in both camelCase and snake_case formats to ensure 100% interoperability across TypeScript interfaces:
   - `wholesalePrice` / `wholesale_price`: Base wholesale price ($1.92).
   - `standardPrice` / `standard_price`: Standard MOQ price ($1.92).
   - `bulkPricingEnabled` / `bulk_pricing_enabled`: Boolean flag.
   - `bulkThreshold` / `bulk_threshold`: Minimum bulk quantity.
   - `bulkPrice` / `bulk_price`: Bulk unit price.
   - `fullStockPrice` / `full_stock_price`: Full stock unit price ($1.90).
   - `configuredFullStockPrice`: Raw database configuration.
   - `isFullStockEligible` / `is_full_stock_eligible`: Boolean stock eligibility.
   - `fullStockQuantity` / `full_stock_quantity`: Total available package units.
   - `pricingTiers` / `pricing_tiers`: Comprehensive tier matrix.

2. **Automated Mode Detection in `CartController.php`**:
   In `CartController::addItem()` and `updateItem()`:
   - Eager-loaded `items.product.packageAllocations` to eliminate N+1 queries.
   - Added automated full stock mode detection: when an item is added with quantity matching or exceeding the full stock eligible units, `pricing_mode` is automatically set to `full_stock`.

---

### 2.2 Frontend: Zero-Discount Pricing Invariant in `cart.service.ts`

1. **Eliminated `* 0.7` and `* 0.8` Calculations**:
   Replaced all mock fallback formulas with strict hierarchical lookups:
   ```typescript
   if (pricingMode === 'full_stock' || pricingMode === 'fullStock') {
     const configuredFullStockPrice =
       item.product.fullStockPrice ??
       item.product.pricingTiers?.find(t => t.name?.toLowerCase().includes('full stock') || t.tier_name?.toLowerCase().includes('full stock'))?.unit_price;

     if (configuredFullStockPrice && configuredFullStockPrice > 0) {
       unitPrice = configuredFullStockPrice;
     } else {
       // Strict zero-fabrication: default to base wholesale price
       unitPrice = price;
     }
   }
   ```
2. **Server Response Adoption**:
   `updateItemQuantity()` now directly ingests the backend response payload from `res.data` to immediately reflect authoritative server-side line calculations.
3. **Cart Syncing on Load**:
   `getCart()` now reconciles cached client cart state against server cart items to ensure continuous alignment.

---

### 2.3 Storefront: Full Product Metadata in `ProductDetailView.tsx`

Updated `ProductDetailView.tsx` to pass the entire `product` object directly into `addToCart(...)`:
```typescript
addToCart(
  {
    ...product,
    wholesalePrice: product.wholesalePrice ?? product.price,
    standardPrice: product.standardPrice ?? product.wholesalePrice ?? product.price,
    fullStockPrice: product.fullStockPrice,
    bulkPrice: product.bulkPrice,
    bulkPricingEnabled: product.bulkPricingEnabled,
    pricingTiers: product.pricingTiers,
  },
  requestedQuantity,
  selectedTier
);
```

---

## 3. Automated Verification Suites

### 3.1 Backend PHPUnit Tests
Created and ran `CartFullStockAuthoritativePriceMismatchTest.php` and `WholesaleTierPricingConsistencyTest.php`:
```bash
cd backend && ./vendor/bin/phpunit tests/Feature/Order/CartFullStockAuthoritativePriceMismatchTest.php tests/Feature/Order/WholesaleTierPricingConsistencyTest.php
```
**Results**:
- `test_full_stock_pricing_is_authoritative_and_rejects_mock_30_percent_discount`: **PASSED** (strictly asserts that line total is $760.00 / $1,140.00 and NEVER $804.00, unit price is $1.90 and NEVER $1.34).
- `test_standard_moq_quantity_uses_standard_wholesale_price`: **PASSED** (200 units @ $1.92 = $384.00).
- `test_cart_item_resource_serializes_authoritative_full_stock_and_tier_fields`: **PASSED** (verifies all camelCase and snake_case tier properties).
- `test_cart_controller_auto_detects_full_stock_mode_on_add_item`: **PASSED**.
- Total: **8 tests, 56 assertions — 100% PASSED**.

---

### 3.2 Frontend TypeScript Tests
Ran dedicated pricing suite `cart-full-stock-authoritative-pricing.test.ts`:
```bash
npx tsx tests/cart-full-stock-authoritative-pricing.test.ts
```
**Results**:
- Suite 1: Mathematical reproduction of legacy defect ($1.92 * 0.7 = $1.34) — **PASSED**.
- Suite 2: Authoritative pricing resolver behavior ($1.90 for full stock, $1.92 for MOQ, fallback to wholesale price) — **PASSED**.
- Suite 3: CartService quantity changes and tier switching — **PASSED**.
- Suite 4: Static source code audit certifying ZERO occurrences of `* 0.7` in `cart.service.ts` and `mock-products.ts` — **PASSED**.
- Total: **11 tests — 100% PASSED**.

---

### 3.3 Regression & Quality Gate Summary

| Quality Gate | Command | Status | Result |
|---|---|:---:|---|
| **TypeScript Typecheck** | `npx tsc --noEmit` | **PASS** | 0 errors |
| **Product RBAC Tests** | `npx tsx tests/product-rbac-save-publish-authorization.test.ts` | **PASS** | 8/8 tests passed |
| **Product Sorting & Positions** | `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | **PASS** | 20/20 tests passed |
| **Storefront Featured Ordering** | `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | **PASS** | 6/6 tests passed |
| **Deployment Guard Suite** | `node --test tests/deploy-production-script.test.mjs` | **PASS** | 75/75 tests passed |
| **Next.js Production Build** | `npm run build` | **PASS** | 71/71 pages compiled cleanly in 2.4s |

---

## 4. Headless Browser Visual Acceptance Testing

Automated visual acceptance was conducted using Puppeteer on `http://localhost:3000` executing `scripts/browser-cart-full-stock-pricing-acceptance.mjs`.

All 7 real screenshots were captured and stored in `docs/screenshots/cart-pricing/`:

| Step / Screenshot | File Link | Verified Visual State |
|---|---|---|
| **Step 1: PDP Pricing Table** | [01_pdp_pricing_table.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/01_pdp_pricing_table.png) | Tier table cleanly displays Standard: 200 PCS @ $1.92, Bulk: Disabled, Full Stock: 400 PCS @ $1.90. |
| **Step 2: PDP Full Stock Selected** | [02_pdp_full_stock_selected.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/02_pdp_full_stock_selected.png) | Full Stock radio button selected; quantity locked to 400 PCS, subtotal shows $760.00. |
| **Step 3: Cart Full Stock Subtotal** | [03_cart_full_stock_row_subtotal.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/03_cart_full_stock_row_subtotal.png) | Cart row displays `FULL STOCK`, unit price **$1.90/pc**, subtotal **$760.00**. Zero occurrences of $1.34 or $804.00! |
| **Step 4: Stepper Decreased to 200** | [04_cart_quantity_stepper_decrease_to_200.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/04_cart_quantity_stepper_decrease_to_200.png) | Decreased quantity to 200 PCS; tier drops to Standard MOQ, unit price switches to **$1.92/pc**, subtotal is **$384.00**. |
| **Step 5: Full Stock Reselected** | [05_cart_full_stock_reselected.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/05_cart_full_stock_reselected.png) | Returned quantity to 400 PCS; tier immediately re-activates `FULL STOCK` @ **$1.90/pc** with subtotal **$760.00**. |
| **Step 6: Refresh Persistence** | [06_cart_page_refresh_persistence.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/06_cart_page_refresh_persistence.png) | Full browser reload; cart state accurately persisted with **$1.90/pc** and **$760.00**. |
| **Step 7: Checkout Modal Subtotal** | [07_checkout_modal_subtotal.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/cart-pricing/07_checkout_modal_subtotal.png) | Checkout modal launched; order summary subtotal confirms **$760.00**. |

---

## 5. Production VPS Deployment & Live Verification

### 5.1 Deployment Execution
- **Target Host**: Hostinger VPS `200.97.169.230`
- **Release Directory**: `/var/www/ayaan/releases/release_20261123_174320_6e464af`
- **Active Symlink**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_174320_6e464af`
- **Commit SHA**: `6e464af` (`fix(cart): enforce authoritative tier pricing and eliminate 30% phantom discount`)
- **Process Status**:
  - `ayc-customer-storefront`: PID 2442650, online.
  - `ayc-admin-proxy`: PID 2442663, online.
  - Laravel queue worker: PID 2442748, running on release `6e464af`.
- **Pre-flight & Post-flight Release Gates [0/5 through 5/5]**: **100% PASSED**.

### 5.2 Live Production Verification
- `GET https://ayaanclothing.com/api/v1/health`:
  ```json
  {
    "status": "ok",
    "timestamp": "2026-11-23T17:44:31+00:00",
    "commit_sha": "6e464af",
    "release_id": "release_20261123_174320_6e464af"
  }
  ```
- **Live Product 245 Endpoint**:
  ```json
  {
    "id": 245,
    "title": "Premium Men's Boxer (Ready Stock)",
    "wholesalePrice": 1.92,
    "fullStockPrice": 1.90,
    "bulkPricingEnabled": false,
    "isFullStockEligible": true,
    "fullStockQuantity": 400
  }
  ```
- **Production Cart Evaluation**:
  Invoked backend Cart evaluation directly in production container:
  - 400 PCS Full Stock: `unit_price: 1.90`, `line_total: 760.00`.
  - 200 PCS Standard MOQ: `unit_price: 1.92`, `line_total: 384.00`.
  - Zero traces of $1.34 or $804.00.

---

## 6. Summary of Modified Files

| File Path | Description of Changes |
|---|---|
| [backend/app/Http/Resources/Api/V1/CartItemResource.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Resources/Api/V1/CartItemResource.php) | Enriched `product` sub-resource with `wholesalePrice`, `fullStockPrice`, `bulkPricingEnabled`, `pricingTiers`, and stock eligibility attributes. |
| [backend/app/Http/Controllers/Api/V1/CartController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/CartController.php) | Eager-loaded `items.product.packageAllocations` and added automatic `full_stock` mode detection on `addItem`. |
| [src/services/cart.service.ts](file:///Users/labibhasan/Documents/AYC/src/services/cart.service.ts) | Removed `* 0.7` discount logic; implemented authoritative hierarchical tier pricing; adopted server payload in `updateItemQuantity()`; synchronized cart on load. |
| [src/app/products/[slug]/ProductDetailView.tsx](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/ProductDetailView.tsx) | Passed full product object containing tier metadata into `addToCart`. |
| [src/lib/mock-data/mock-products.ts](file:///Users/labibhasan/Documents/AYC/src/lib/mock-data/mock-products.ts) | Removed arbitrary `* 0.8` and `* 0.7` calculations; registered explicit tier prices only. |
| [backend/tests/Feature/Order/CartFullStockAuthoritativePriceMismatchTest.php](file:///Users/labibhasan/Documents/AYC/backend/tests/Feature/Order/CartFullStockAuthoritativePriceMismatchTest.php) | New backend test suite testing 200, 400, and 600 PCS pricing, resource serialization, and strict rejection of phantom discounts. |
| [tests/cart-full-stock-authoritative-pricing.test.ts](file:///Users/labibhasan/Documents/AYC/tests/cart-full-stock-authoritative-pricing.test.ts) | New frontend TypeScript test suite verifying resolver behavior and auditing codebase for zero `* 0.7` formulas. |
| [scripts/browser-cart-full-stock-pricing-acceptance.mjs](file:///Users/labibhasan/Documents/AYC/scripts/browser-cart-full-stock-pricing-acceptance.mjs) | Puppeteer automated browser acceptance script capturing 7 visual verification screenshots. |
| [docs/AYC_CRITICAL_CART_FULL_STOCK_PRICE_MISMATCH_HOTFIX_REPORT.md](file:///Users/labibhasan/Documents/AYC/docs/AYC_CRITICAL_CART_FULL_STOCK_PRICE_MISMATCH_HOTFIX_REPORT.md) | Authoritative engineering hotfix documentation report. |
| [docs/README.md](file:///Users/labibhasan/Documents/AYC/docs/README.md) | Updated documentation directory with hotfix report index entry. |
