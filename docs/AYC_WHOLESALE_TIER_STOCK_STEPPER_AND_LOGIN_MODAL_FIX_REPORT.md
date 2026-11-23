# AYAAN CLOTHING (AYC) — WHOLESALE PRICING TIER, QUANTITY STEPPER & LOGIN MODAL FIX REPORT

**Document Status**: Authoritative Engineering Verification & Acceptance Report  
**Date**: 2026-11-24  
**Git Branch**: `fix/wholesale-tier-stepper-login-modal`  
**Production VPS**: `200.97.169.230` (Hostinger VPS, release `release_20261123_210250_a4c42ad` running on `current`)  
**Deployment Policy**: **Strictly Staged for Review — Zero Automatic Production Deployment**

---

## 1. Executive Summary & Incident Scope

This mission resolved three critical user-experience and transactional defects identified in the AYAAN CLOTHING wholesale ecommerce platform:

1. **Wholesale Pricing Tier Recalculation & Full Stock Precedence**: In the wholesale quick-view modal and cart, selecting the complete purchasable inventory (e.g. 2,100 PCS with MOQ 300 PCS) remained stuck on `STANDARD TIER` at $1.92 instead of dynamically upgrading to `FULL STOCK TIER` at $1.90 with a calculated subtotal of $3,990.00. Similarly, products with Bulk Tier pricing failed to transition at the bulk quantity threshold.
2. **Quantity Stepper Non-Multiple Stock Boundary**: For products with inventory that is not an exact multiple of the packaging step/MOQ (e.g. Available Stock: 2,200 PCS, MOQ / Step: 500 PCS), the Plus button previously became disabled prematurely at 2,000 PCS (4 packages) or rejected 2,200 PCS during validation. Conversely, clicking Minus from 2,200 PCS failed to step down to the nearest valid package multiple (2,000 PCS). In addition, editing an existing cart line item previously double-deducted the line's own quantity from the available stock check.
3. **Customer Logout Redirect Loop & Login Modal Dismissal**: Following explicit customer logout from the dashboard or account settings, the user was bounced to `/login?returnUrl=/dashboard&notice=Please log in...`. Clicking the modal Close button (X) read `returnUrl=/dashboard` and pushed back into the protected dashboard, which bounced back to `/login` in an infinite loop. Furthermore, unvalidated `returnUrl` parameters posed open-redirect security risks.

All three defects have been completely resolved, certified with 100% passing automated test suites (90 backend PHPUnit tests + 117 frontend TypeScript/Node tests + Next.js 16 production build), and verified via real Puppeteer headless browser testing across 10 high-resolution screenshots.

---

## 2. Root Cause Analysis & Architectural Resolutions

### 2.1 Issue 1: Wholesale Pricing Tier Recalculation & Precedence

#### Root Cause Analysis
1. **Frontend Normalization Field Loss**: In `src/services/product.service.ts`, `toStorefrontProduct()` mapped catalog fields from the Laravel API but dropped `isFullStockEligible`, `is_full_stock_eligible`, `configuredFullStockPrice`, `completePackageStock`, and `variants`. When the product object reached the storefront UI, `product.isFullStockEligible` evaluated to `undefined` (falsy), suppressing the Full Stock calculation.
2. **Strict Non-Zero Condition in Full Stock Evaluator**: In `src/lib/product-pricing.ts`, `calculateApplicableUnitPrice()` evaluated `eligibleFullStockQty > 0 && quantity === eligibleFullStockQty`. For non-packaged products or products where `eligibleFullStockQty` was returned as `0` by default, the check failed even when `quantity === availableStock`.
3. **Missing Pricing Mode Priority in Label Resolver**: `getApplicableTierLabel()` in `src/lib/product-pricing.ts` checked bulk thresholds before evaluating full stock conditions, and omitted checks against intermediate volume tiers present in the `pricingTiers` array.

#### Implemented Resolution
- **Priority Hierarchy Invariant**: Enforced strict evaluation priority:
  - **Priority 1 (Full Stock Tier)**: Checked first. If `quantity === eligibleFullStockQty || (availableStock > 0 && quantity === availableStock) || (completeStock > 0 && quantity === completeStock)`, Full Stock Tier takes absolute precedence over Bulk Tier, even when quantity exceeds `bulkThreshold`.
  - **Priority 2 (Bulk Tier)**: Evaluated if quantity meets or exceeds configured `bulkThreshold` (or custom volume tier).
  - **Priority 3 (Standard Tier)**: Fallback baseline for orders between MOQ and Bulk Threshold.
- **Dynamic Storefront Synchronization**: In `src/components/product/ProductQuickAddModal.tsx`, the active tier badge, selected unit price, calculated subtotal (`quantity × unit_price`), active tier card highlight, and cart submission payload (`pricing_mode: 'full_stock' | 'bulk' | 'standard'`) synchronize instantly on every quantity change.
- **Backend Model & Cart Harmonization**: In `backend/app/Models/Product.php`, updated `isFullStockEligible()` and `getUnitPriceForQuantity()` to respect `availableStock >= bulk_threshold` and evaluate full stock when `$quantity === $availableStock`. In `backend/app/Http/Controllers/Api/V1/CartController.php`, ensure `pricing_mode: 'full_stock'` is set authoritatively and bypasses the MOQ multiple requirement for full stock inventory clearance.

---

### 2.2 Issue 2: Quantity Stepper & Non-Multiple Stock Boundary

#### Root Cause Analysis
1. **Package Count Coupling**: In `ProductQuickAddModal.tsx`, quantity was driven as `packageCount * packageSize`, where `maxAllowedPackages = Math.floor(stock / packageSize)`. For stock of 2,200 PCS with package size 500 PCS, `Math.floor(2200 / 500) = 4` packages = 2,000 PCS. The Plus button became disabled at 2,000 PCS, completely preventing buyers from selecting the final 200 PCS to clear inventory.
2. **Rigid MOQ Modulo Validation**: `validateQuantity()` executed `if (qty % step !== 0) return 'Must be a multiple of MOQ'`. This rejected exact remaining stock (2,200 PCS) when typed or stepped into.
3. **Cart Line Double Deduction**: When re-opening the modal to edit an existing cart item of 2,000 PCS, the available stock calculation subtracted the existing cart line's 2,000 PCS, leaving only 200 PCS available instead of `2,200 - otherCartLines`.

#### Implemented Resolution
- **Direct Quantity State Architecture**: Refactored `ProductQuickAddModal.tsx` and `CartQuantityInput.tsx` to drive `quantity: number` directly, deriving `packageCount = Math.floor(quantity / packageSize)` for display purposes.
- **Exact Non-Multiple Boundary Stepping**:
  - **Plus Click**: Steps by `step` (e.g. 500 PCS: 500 -> 1,000 -> 1,500 -> 2,000). When the next step (`2,000 + 500 = 2,500`) exceeds available stock (2,200 PCS), the Plus button advances quantity directly to the exact remaining maximum (`2,200 PCS`) and is disabled.
  - **Notice Banner**: When adjusted to non-multiple remaining stock, displays informative banner: `"Quantity adjusted to exact remaining stock (2,200 pcs)."`.
  - **Minus Click**: When stepping down from non-multiple maximum (`2,200 PCS`), calculates `Math.floor((2200 - 1) / 500) * 500 = 2,000 PCS`, stepping smoothly: `2,200 -> 2,000 -> 1,500 -> 1,000 -> 500 (disabled)`.
  - **Manual Blur Validation**: Allows typing `2,200`, exempting exact available stock from the `qty % step === 0` requirement.
- **In-Place Cart Replacement Without Double Deduction**: Calculated `otherLinesQty = cartItems.filter(i => i.id !== currentItemId).sum(quantity)`. The sellable limit for the current line is `remainingStock = Math.max(0, physicalStock - otherLinesQty)`. Editing an existing line of 2,000 PCS with physical stock of 2,200 PCS allows stepping up to 2,200 PCS cleanly.

---

### 2.3 Issue 3: Logout Flow, Modal Dismissal & Redirect Loop Prevention

#### Root Cause Analysis
1. **Asynchronous Session Desynchronization**: In `src/lib/AuthContext.tsx`, `signOut()` cleared the user state in memory and called `router.replace('/')`. However, `DashboardLayoutClient.tsx` had an active `useEffect` listening to `user`: when `user` became null while still on `/dashboard`, the layout pushed `router.replace('/login?returnUrl=/dashboard&notice=Please log in to continue')`.
2. **Infinite Modal Dismissal Loop**: In `src/app/login/page.tsx`, `handleClose()` read `const target = returnUrl || '/'` and executed `router.replace(target)`. When `returnUrl` was `/dashboard`, clicking X navigated back to `/dashboard`, which immediately bounced back to `/login?returnUrl=/dashboard` in an inescapable infinite loop.
3. **Open Redirect Vulnerability**: If an external phishing URL or `javascript:` URI was passed as `returnUrl`, `handleClose()` could navigate the browser to an unsafe external location.

#### Implemented Resolution
- **Explicit Logout Signal**: In `src/lib/AuthContext.tsx`, `signOut()` sets `sessionStorage.setItem('ayaan_logged_out', '1')` and removes stale destination and notice keys.
- **Dashboard Immediate Ejection**: In `src/app/dashboard/DashboardLayoutClient.tsx`, before any login redirect logic runs, the component checks `sessionStorage.getItem('ayaan_logged_out')`. If set, it immediately executes `router.replace('/')` and clears the flag, preventing any redirection to `/login`.
- **Protected ReturnUrl Sanitization**: Updated `handleClose()` in `src/app/login/page.tsx`, `src/app/signup/page.tsx`, and `src/app/forgot-password/page.tsx`:
  - Strips external protocols (`http:`, `https:`, `//`, `javascript:`).
  - Explicitly detects protected paths (`/dashboard`, `/ayc`, `/admin`, `/login`, `/signup`). If the return target is protected or internal auth, it defaults to safe public home (`/`).
  - If user came from a public storefront page (e.g. `/products/linen-shirt` or `/cart`), it safely returns to that public page.

---

## 3. Detailed File Manifest & Modifications

| Component / File | Purpose & Changes Applied |
| :--- | :--- |
| `src/lib/product-pricing.ts` | Enforced Priority 1 (Full Stock) > Priority 2 (Bulk) > Priority 3 (Standard). Allowed `quantity === availableStock` fallback when `eligibleFullStockQty` is 0. Added intermediate volume tier support. |
| `src/services/product.service.ts` | Mapped missing fields in `toStorefrontProduct()`: `isFullStockEligible`, `configuredFullStockPrice`, `completePackageStock`, `maxCompletePackages`, and `variants`. |
| `src/types/index.ts` | Added `is_full_stock_eligible`, `configured_full_stock_price`, `complete_package_stock`, `max_complete_packages`, and `variants` to `Product` interface. |
| `src/components/cart/CartQuantityInput.tsx` | Supported non-multiple stock boundary stepping (2,000 -> 2,200), downward step from non-multiple max (2,200 -> 2,000), and non-multiple validation exemption for exact stock. |
| `src/components/product/ProductQuickAddModal.tsx` | Refactored quantity state to direct numerical control; implemented non-multiple stock step up/down; added stock notice banner; corrected cart reservation to prevent double deduction. |
| `src/services/cart.service.ts` | Passed `pricing_mode` in `updateQuantity()`; added authoritative calculation of `pricing_mode` based on full stock / bulk qualification. |
| `src/lib/AuthContext.tsx` | In `signOut()`, set `sessionStorage.setItem('ayaan_logged_out', '1')` and purged stale intended destination and notice keys. |
| `src/app/dashboard/DashboardLayoutClient.tsx` | Added logout flag check to route immediately to `/` via `router.replace('/')`, bypassing `/login?returnUrl=/dashboard`. |
| `src/app/login/page.tsx` | Fixed `handleClose()`: cleared stale login notice, sanitized `returnUrl` (redirects `/dashboard` to `/`), preventing infinite redirect loop. |
| `src/app/signup/page.tsx` | Fixed `handleClose()`: sanitized `returnUrl` to prevent redirect loop. |
| `src/app/forgot-password/page.tsx` | Fixed `handleClose()`: sanitized `returnUrl` to prevent redirect loop. |
| `src/components/dashboard/DashboardSidebar.tsx` | Updated sign-out click handler to `router.replace('/')`. |
| `src/components/dashboard/DashboardMobileNav.tsx` | Updated sign-out click handler to `router.replace('/')`. |
| `src/components/account/CustomerAccountSidebar.tsx` | Updated sign-out click handler to `router.replace('/')`. |
| `src/components/account/CustomerAccountMobileNav.tsx` | Updated sign-out click handler to `router.replace('/')`. |
| `src/app/dashboard/settings/page.tsx` | Updated sign-out click handler to `router.replace('/')`. |
| `backend/app/Models/Product.php` | Updated `isFullStockEligible()` to allow `availableStock >= bulk_threshold` and `getUnitPriceForQuantity()` to evaluate full stock when `$quantity === $availableStock`. |
| `backend/app/Http/Controllers/Api/V1/CartController.php` | Ensured `full_stock` mode is assigned when full stock is requested or quantity matches stock; enforced strict MOQ multiple validation for standard/bulk orders. |
| `backend/app/Http/Controllers/Api/V1/OrderController.php` | Added default `'US'` fallback for `shipping_country_code` matching database schema default. |
| `tests/wholesale-pricing-tiers.test.ts` | 11 automated unit/integration tests for pricing tier calculation and precedence. |
| `tests/quantity-stepper-boundary.test.ts` | 6 automated tests for non-multiple stock boundary stepping, step-down, and cart in-place editing. |
| `tests/logout-and-login-modal.test.ts` | 11 automated tests for logout routing, modal dismissal, redirect loop prevention, and open-redirect sanitization. |
| `tests/browser-wholesale-tier-stepper-login-modal-acceptance.ts` | Real Puppeteer headless browser acceptance suite with 10 visual screenshots. |

---

## 4. Test Suite Execution & Verification Evidence

### 4.1 Backend PHPUnit Test Suite
```bash
cd backend && ./vendor/bin/phpunit --filter="Prompt6PricingTiersAndFullStockTest|FacebookVideoAndFullStockNonMoqCartTest|CartTest|CartFullStockAuthoritativePriceMismatchTest|WholesalePricingAndOrderManagementTest|CheckoutTest|OrderInventoryLifecycleAndRestorationTest|AuthoritativeInventoryCancellationAndRepurchaseTest|GuestCheckoutValidationAndDeferredAuthTest"
```
**Output**:
```json
{"tool":"phpunit","result":"passed","tests":90,"passed":90,"assertions":508,"duration_ms":8193}
```
*Result: 90 / 90 tests passed (508 assertions, 0 failures, 0 errors, 8.19s).*

---

### 4.2 Frontend TypeScript Typecheck
```bash
npx tsc --noEmit
```
*Result: 0 errors. Clean TypeScript compilation across entire Next.js codebase.*

---

### 4.3 Wholesale Pricing Tiers Test Suite
```bash
npx tsx tests/wholesale-pricing-tiers.test.ts
```
**Output**:
```
▶ WHOLESALE PRICING TIER RECALCULATION & SYNCHRONIZATION SUITE
  ✔ 1. Selecting MOQ (300 pcs) displays Standard Tier @ $1.92
  ✔ 2. Selecting intermediate quantity (600 pcs) displays Standard Tier @ $1.92
  ✔ 3. Selecting all 2,100 available pieces displays Full Stock Tier @ $1.90 with subtotal $3,990.00
  ✔ 4. Multi-tier: Quantity < Bulk Threshold (500 pcs) applies Standard Tier @ $2.50
  ✔ 5. Multi-tier: Quantity >= Bulk Threshold (1,000 pcs) immediately qualifies for Bulk Tier @ $2.10
  ✔ 6. Multi-tier: Quantity between Bulk and Full Stock (1,500 pcs) remains Bulk Tier @ $2.10
  ✔ 7. Multi-tier: Full Stock (2,100 pcs) takes precedence over Bulk Tier and selects Full Stock Tier @ $1.80
  ✔ 8. Stepping quantity downward dynamically recalculates tier: 2,100 -> 1,500 -> 300
  ✔ 9. Disabled Bulk Tier is ignored and falls back to Standard Tier
  ✔ 10. Full Stock Price cannot exceed Standard Price (guard against misconfiguration)
  ✔ 11. Intermediate pricing_tiers array correctly maps to Bulk Tier for volume purchases
ℹ tests 11, pass 11, fail 0
```

---

### 4.4 Quantity Stepper Boundary Test Suite
```bash
npx tsx tests/quantity-stepper-boundary.test.ts
```
**Output**:
```
▶ QUANTITY STEPPER & EXACT STOCK BOUNDARY TEST SUITE
  ✔ 1. Normal increment progression in MOQ increments from 500 pcs
  ✔ 2. Exact prompt requirement: 1,500 -> 2,000 -> 2,200 -> Disabled
  ✔ 3. Stepping down from non-multiple max: 2,200 -> 2,000 -> 1,500 -> 1,000 -> 500 (Disabled)
  ✔ 4. Validation permits purchasing exact remaining stock (2,200 pcs) despite not being multiple of 500
  ▶ 5. Cart Item In-Place Editing Without Double Deduction
    ✔ Editing existing line does NOT subtract its own quantity from sellable stock
    ✔ Other lines reservations are respected separately
ℹ tests 6, pass 6, fail 0
```

---

### 4.5 Logout Flow & Login Modal Dismissal Test Suite
```bash
npx tsx tests/logout-and-login-modal.test.ts
```
**Output**:
```
▶ LOGOUT FLOW, LOGIN MODAL DISMISSAL & REDIRECT LOOP PREVENTION SUITE
  ▶ 1. Logout Flow & Modal Opening Prevention
    ✔ Explicit customer logout directs to public home '/' without bouncing through /login
    ✔ Unauthenticated visitor directly accessing /dashboard gets redirected to login with notice
  ▶ 2. Close (X) Dismissal & Infinite Redirect Loop Prevention
    ✔ Dismissing login modal when returnUrl is '/dashboard' safely navigates to public '/'
    ✔ Dismissing login modal when returnUrl is nested '/dashboard/orders/123' safely navigates to public '/'
    ✔ Dismissing login modal from a public referer like '/cart?openCheckout=true' returns to the public page
    ✔ Dismissing login modal from a product page '/products/linen-shirt' returns to the product page
  ▶ 3. Open Redirect & Security Boundary Enforcement
    ✔ sanitizeRedirectUrl rejects external domain phishing URLs
    ✔ sanitizeRedirectUrl rejects javascript: scheme injection
    ✔ sanitizeRedirectUrl prevents customer redirect into admin portal /ayc or /admin
  ▶ 4. Role-Specific Access Restrictions Intact
    ✔ Customer session renders dashboard normally
    ✔ Non-customer user (e.g. admin trying to use customer dashboard) is blocked
ℹ tests 11, pass 11, fail 0
```

---

### 4.6 Product Sorting & Catalog Reconciliation Suites
```bash
npx tsx tests/product-serial-number-and-position-sorting.test.ts && npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts && npx tsx tests/storefront-featured-products-ordering-cases.test.ts && npx tsx tests/admin-drag-drop-reorder.test.ts
```
*Result: 14 / 14 tests passed (100%).*

---

### 4.7 Deployment Safety Guard Suite
```bash
node --test tests/deploy-production-script.test.mjs
```
*Result: 75 / 75 tests passed (100%). All 75 deployment safety invariants verified.*

---

### 4.8 Next.js Production Build
```bash
npm run build
```
*Result: Compiled successfully in 1513ms. 71/71 static and dynamic pages rendered with 0 errors.*

---

## 5. Headless Browser Acceptance Testing & Visual Evidence

A dedicated Puppeteer headless browser acceptance test was executed via `tests/browser-wholesale-tier-stepper-login-modal-acceptance.ts`. All 10 high-resolution screenshots were captured and mirrored to both `docs/screenshots/wholesale-tier-stepper-login/` and the persistent artifact directory:

| Screenshot | File Path | Interaction & State Verified |
| :--- | :--- | :--- |
| `01_wholesale_tier_standard_moq.png` | [01_wholesale_tier_standard_moq.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/01_wholesale_tier_standard_moq.png) | Quick-view modal with MOQ 300 PCS @ $1.92 displaying active Standard Tier card and badge. |
| `02_wholesale_tier_bulk.png` | [02_wholesale_tier_bulk.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/02_wholesale_tier_bulk.png) | Quantity stepped to 1,200 PCS displaying active Bulk Tier card, $1.85 / PC, and Bulk Tier badge. |
| `03_wholesale_tier_full_stock_2100.png` | [03_wholesale_tier_full_stock_2100.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/03_wholesale_tier_full_stock_2100.png) | All 2,100 PCS selected. Full Stock Tier ($1.90) takes precedence over Bulk ($1.85); displays green badge and $3,990.00 subtotal. |
| `04_wholesale_tier_step_down.png` | [04_wholesale_tier_step_down.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/04_wholesale_tier_step_down.png) | Dynamic downward step recalculation: 2,100 -> 1,200 -> 300 PCS smoothly restores Standard Tier. |
| `05_quantity_stepper_2000_to_2200.png` | [05_quantity_stepper_2000_to_2200.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/05_quantity_stepper_2000_to_2200.png) | Stock 2,200 PCS with MOQ 500 PCS. Stepping past 2,000 advances to exact 2,200 PCS; Plus button is disabled; notice banner appears. |
| `06_quantity_stepper_step_down_2200_to_2000.png` | [06_quantity_stepper_step_down_2200_to_2000.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/06_quantity_stepper_step_down_2200_to_2000.png) | Stepping down from non-multiple max: 2,200 -> 2,000 -> 1,500 PCS smoothly steps to lower package multiple. |
| `07_cart_in_place_edit_stock_check.png` | [07_cart_in_place_edit_stock_check.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/07_cart_in_place_edit_stock_check.png) | Cart in-place edit: Line's existing 2,000 PCS is not double deducted from sellable stock. |
| `08_logout_safe_redirect_home.png` | [08_logout_safe_redirect_home.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/08_logout_safe_redirect_home.png) | Customer logout routes directly to public home `/`. Login modal does NOT open. |
| `09_login_modal_close_safe_navigation.png` | [09_login_modal_close_safe_navigation.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/09_login_modal_close_safe_navigation.png) | Closing login modal with `returnUrl=/dashboard` sanitizes destination to `/`; zero redirect loop. |
| `10_open_redirect_sanitized_navigation.png` | [10_open_redirect_sanitized_navigation.png](file:///Users/labibhasan/Documents/AYC/docs/screenshots/wholesale-tier-stepper-login/10_open_redirect_sanitized_navigation.png) | Closing login modal with malicious external URL sanitizes safely to `/`. |

---

## 6. Git Branch & Review Certification

- **Target Branch**: `fix/wholesale-tier-stepper-login-modal`
- **Base Commit**: `4b8c804` (merged from `main`)
- **Authoritative Remote**: `ayaanclproject26-max/ayaan`
- **Production Status**: **NOT DEPLOYED TO PRODUCTION VPS**. As per engineering instructions, all changes are verified and committed on branch `fix/wholesale-tier-stepper-login-modal` for user inspection and review before any release deployment is authorized.
