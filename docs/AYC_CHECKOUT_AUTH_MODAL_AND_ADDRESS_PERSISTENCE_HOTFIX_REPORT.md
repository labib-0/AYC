# AYAAN CLOTHING (AYC) — CHECKOUT AUTHENTICATION, SINGLE MODAL, ADDRESS PERSISTENCE & DATA INTEGRITY HOTFIX REPORT

**Authoritative Production Release**: `release_20261124_044506_5e66f4c`  
**Git Commit SHA**: [`5e66f4c`](https://github.com/ayaanclproject26-max/ayaan/commit/5e66f4c)  
**Authoritative Remote**: `ayaanclproject26-max/ayaan` (`main`)  
**Production Host**: Hostinger VPS `200.97.169.230`  
**Deployment Pointer**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261124_044506_5e66f4c`  
**Verification Date**: 2026-11-24  
**Status**: COMPLETE, VERIFIED & OPERATIONAL IN PRODUCTION  

---

## 1. Executive Summary

This hotfix addresses critical customer experience and data integrity defects in the AYAAN CLOTHING checkout, authentication, and inventory workflows:

1. **Double Modal / Stacked Overlay Elimination (Single-Modal Invariant)**:
   - Previously, clicking "Customer Sign In" or "Create an Account" in the deferred checkout authentication gate modal (`CheckoutAuthGateModal`) navigated the browser to `/login` or `/signup` while leaving both `CheckoutAuthGateModal` and `CheckoutModal` mounted.
   - Concurrently, `MiniCart.tsx` in the persistent `StorefrontShell` was re-rendering on auth routes and mounting duplicate `CheckoutModal` instances.
   - Clicking "Close" (X) or "Return to store" left users trapped behind remaining modal backdrops or trapped in infinite redirect loops with `openCheckout=true`.
   - **Resolution**: Implemented synchronous modal unmounting before route transition (`handleNavigateToAuth`), suppressed `CheckoutModal` mounting inside `MiniCart.tsx` when on auth routes (`/login`, `/signup`, `/forgot-password`) or `/cart`, and added query parameter stripping on cancellation (`openCheckout=true` removed when user dismisses auth).

2. **Checkout Draft State & Address Book Auto-Persistence**:
   - Returning to `/cart` after guest authentication was losing previously entered address data because `loadCustomerAddresses()` wiped out `savedAddresses` whenever the backend returned an empty array for newly registered accounts.
   - `address.service.ts` previously operated strictly in `localStorage`, resulting in 0 rows in the production database `addresses` table.
   - **Resolution**: Enhanced `loadCustomerAddresses()` to check `checkout-draft.ts` first. For newly registered customers with no prior address records, the draft destination is automatically persisted to PostgreSQL via `addressService.saveAddress()`, set as default, and auto-selected. For existing customers, their chosen draft address is retained without being overridden by older default addresses.

3. **Strict ISO Country Code Validation & Complete Fallback Elimination**:
   - Eliminated all hardcoded `: 'US'` and `|| "US"` fallbacks across `OrderController.php`, `AddressController.php`, `CheckoutModal.tsx`, `AddressForm.tsx`, `DashboardAddressModal.tsx`, and `address.service.ts`.
   - Enforced strict ISO-3166-1 alpha-2 validation using `DocumentHelper::ISO_COUNTRY_NAMES`. Orders or addresses submitted without a valid country code return HTTP 422 with explicit error codes (`SHIPPING_COUNTRY_REQUIRED` and `INVALID_SHIPPING_COUNTRY`).

4. **Quarantine Traceability & Physical Return Verification**:
   - For non-sellable physical returns (`quarantine_damaged`, `inspection_pending`), all item metadata (order ID, item ID, product ID, variant ID, warehouse ID/name, quantity, disposition, admin user ID, and timestamp) is stored in a structured `quarantine_ledger` array within `payment_details`.
   - Admin inventory adjustment reasons are truncated to 250 characters (`Str::limit($adjReason, 250, '...')`) to prevent PostgreSQL `character varying(255)` string truncation errors.
   - `markReturned()` in `Admin/OrderController.php` now strictly verifies the boolean return status of `restoreInventory()`, throwing a `\DomainException` if restoration fails.

---

## 2. Root Cause Analysis & Architectural Remediation

### Part A: Single-Modal Architecture & Clean Dismissal

#### Defects Identified:
1. In `src/components/cart/CheckoutAuthGateModal.tsx`, `handleSignIn`, `handleSignUp`, and `handleForgotPassword` called `router.push('/login?returnUrl=...')` directly without dismissing the parent `CheckoutModal` or notifying the cart.
2. In `src/components/cart/MiniCart.tsx`, `<CheckoutModal>` was unconditionally rendered regardless of current route pathname, causing duplicate modal mount points on `/cart` and on `/login`.
3. In `src/app/login/page.tsx`, `handleClose()` sanitized the `returnUrl` parameter, but if the URL contained `openCheckout=true`, closing the login page bounced the user right back into the checkout modal that originally triggered auth gate.

#### Changes Implemented:
- **`CheckoutAuthGateModal.tsx`**: Added an optional `onNavigateToAuth?: (targetRoute: string) => void` prop. When triggered, it delegates route navigation to the parent modal so that state can be cleared in lockstep.
- **`CheckoutModal.tsx`**: Implemented `handleNavigateToAuth(route)` which invokes `setIsAuthGateOpen(false)`, `onClose()`, and `router.push(route)` synchronously.
- **`MiniCart.tsx`**: Inspects `pathname = usePathname()`. Defined `isAuthRoute` (`/login`, `/signup`, `/forgot-password`) and `isCartPage` (`/cart`). Conditionally suppresses rendering `<CheckoutModal>` when `isAuthRoute || isCartPage`.
- **`src/app/cart/page.tsx`**: `handleCloseCheckout` strips `openCheckout` from `window.location.search` via `window.history.replaceState`.
- **`src/app/login/page.tsx`, `signup/page.tsx`, `forgot-password/page.tsx`**: On close (X), strips `openCheckout=true` to navigate cleanly to `/cart` without an infinite re-prompt trap.

---

### Part B & C: Draft State Preservation & Address API Synchronization

#### Defects Identified:
1. `checkout-draft.ts` stored destination data, but lacked `selectedAddressId` tracking and `country_code` preservation.
2. `src/lib/services/address.service.ts` only stored addresses in browser `localStorage`. Authenticated customers never synchronized addresses to the Laravel PostgreSQL `addresses` table.
3. In `CheckoutModal.tsx`, `loadCustomerAddresses` executed `setSavedAddresses(list)`. If `list` was empty (`[]`), any previously populated address draft was wiped out.

#### Changes Implemented:
- **`checkout-draft.ts`**: Added `selectedAddressId?: string` and `country_code?: string` to draft interfaces.
- **`address.service.ts`**: Connected to `apiClient`:
  - `getAddresses(userId)`: Fetches from `GET /api/v1/addresses` for authenticated users; falls back to `localStorage`.
  - `saveAddress(userId, formData)`: Posts to `POST /api/v1/addresses` (or `PUT /api/v1/addresses/{id}`); maps backend response.
  - `deleteAddress(userId, addressId)`: Calls `DELETE /api/v1/addresses/{id}`.
  - `setDefaultAddress(userId, addressId)`: Calls `PUT /api/v1/addresses/{id}` with `{ is_default: true }`.
- **`CheckoutModal.tsx`**:
  - In `loadCustomerAddresses`: checks `draft.selectedAddressId`. If the customer is new (`list.length === 0 && hasDraftDestination`), automatically calls `addressService.saveAddress()` to persist the draft into PostgreSQL, selects it, and updates the draft state.
  - For returning customers with existing addresses, preserves draft address as `[draftAddr, ...list]` without resetting to an older default address.

---

### Part D: Country Code Validation Integrity

#### Defects Identified:
- `OrderController.php`: `$countryCode = strtoupper(trim((string) ($shippingAddress['country_code'] ?? 'US')))` defaulted missing or blank countries silently to the United States.
- `AddressController.php`: `$normCountry = strtoupper(trim($data['country_code'] ?? 'US'))` defaulted duplicate address checks to `US`.
- `CheckoutModal.tsx`, `AddressForm.tsx`, `DashboardAddressModal.tsx`, `address.service.ts`: Hardcoded `"US"` defaults throughout frontend address forms.

#### Changes Implemented:
- **`backend/app/Http/Controllers/Api/V1/OrderController.php`**:
  - Removed `: 'US'` fallback.
  - Added strict validation:
    ```php
    if (empty($countryCode)) {
        return $this->error('Shipping country is required.', 422, [
            'error_code' => 'SHIPPING_COUNTRY_REQUIRED',
        ]);
    }
    if (!isset(DocumentHelper::ISO_COUNTRY_NAMES[$countryCode])) {
        return $this->error("Invalid shipping country code '{$countryCode}'. Must be a valid ISO-3166-1 alpha-2 code.", 422, [
            'error_code' => 'INVALID_SHIPPING_COUNTRY',
        ]);
    }
    ```
- **`backend/app/Http/Controllers/Api/V1/AddressController.php`**: Removed `'US'` fallback from duplicate address matching.
- **Frontend Components**: Removed all `"US"` defaults. Replaced with empty string `""` and enforced user selection from dropdown.
- **`backend/tests/Feature/Order/ShippingCountryValidationTest.php`**: Created 6-test suite verifying rejection of missing or invalid country codes.

---

### Part G: Quarantine Traceability & Return Safety

#### Changes Implemented:
- **`backend/app/Models/Order.php`**:
  - Implemented `quarantine_ledger` in `payment_details` recording all quarantined return items with warehouse ID and reason.
  - Applied `\Illuminate\Support\Str::limit($adjReason, 250, '...')` on all `AdminInventoryAdjustment` reason strings.
- **`backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`**:
  - `markReturned()` checks return value of `restoreInventory()`. If false, aborts and throws `\DomainException`.

---

## 3. Real Browser Acceptance Test Evidence

The real browser acceptance suite was executed using Puppeteer against the live Next.js application (`http://localhost:3000`) and the Laravel API (`http://127.0.0.1:8000`).

### Test Journeys Executed & Verified:
- **Journey A (Login From Checkout)**:
  - User adds items to cart and enters delivery destination (Banani, Dhaka, Bangladesh `BD`).
  - Clicks "Confirm Order" -> `CheckoutAuthGateModal` displays preserved address.
  - Clicks "Customer Sign In" -> navigates cleanly to `/login?returnUrl=/cart?openCheckout=true`.
  - **Verified**: Zero stacked modals on `/login`. `CheckoutModal` and `CheckoutAuthGateModal` cleanly unmounted.
- **Journey C (Cancel Authentication)**:
  - User clicks Close (X) on `/login`.
  - Navigates cleanly to `/cart`.
  - **Verified**: URL parameter `openCheckout=true` stripped, preventing re-prompt loop. Cart view remains clean.
- **Journey B (Signup From Checkout)**:
  - User reopens checkout and clicks "Create an Account".
  - Navigates to `/signup`.
  - **Verified**: Zero stacked modals on `/signup`. Single modal navigation confirmed.
- **Journey E (Country Validation Integrity)**:
  - Preserved draft destination retains country `BD` without silent fallback to `US`.

### Captured Screenshot Artifacts:
| Screenshot File | Description | Verification Status |
| :--- | :--- | :--- |
| `01_checkout_auth_gate_single_modal.png` | Deferred authentication modal displayed with preserved Dhaka, BD destination | PASS |
| `02_clean_login_page_no_stacked_modals.png` | Clean `/login` page with non-interactive backdrop and zero stacked modals | PASS |
| `03_cancel_auth_clean_cart_view.png` | Clean `/cart` view after dismissing login without modal trap | PASS |
| `04_clean_signup_page_from_checkout.png` | Clean `/signup` page with zero stacked modals | PASS |
| `05_country_integrity_verified.png` | Country code integrity verified across draft state | PASS |

---

## 4. Test Suite Execution Summary

All test suites passed with 100% success rate prior to deployment:

```bash
# 1. Product Sorting & Position Tests
npx tsx tests/product-serial-number-and-position-sorting.test.ts # 20/20 passed
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts # 7/7 passed
npx tsx tests/storefront-featured-products-ordering-cases.test.ts # 10/10 passed
npx tsx tests/admin-drag-drop-reorder.test.ts # 14/14 passed

# 2. Deployment Safety Guard
node --test tests/deploy-production-script.test.mjs # 75/75 passed

# 3. TypeScript Typecheck
npx tsc --noEmit # 0 errors

# 4. Backend PHPUnit Feature Tests
./vendor/bin/phpunit tests/Feature/Order/ShippingCountryValidationTest.php \
                     tests/Feature/Order/AuthoritativeInventoryCancellationAndRepurchaseTest.php \
                     tests/Feature/Order/WholesalePricingAndOrderManagementTest.php \
                     tests/Feature/Order/CheckoutTest.php # 42/42 passed (271 assertions)

# 5. Production Build
npm run build # 71/71 routes compiled successfully
```

---

## 5. Production VPS Deployment & Runtime Verification

Deployment executed via the canonical single-pointer pipeline:

```bash
ssh root@200.97.169.230 "/var/www/ayaan/current/scripts/deploy-production.sh --execute --branch main --commit 5e66f4c"
```

### Live VPS Runtime Health Verification:
```bash
$ curl -s https://ayaanclothing.com/api/v1/health | jq .
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "5e66f4c",
    "release_id": "release_20261124_044506_5e66f4c",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-24T04:48:52+00:00"
  }
}
```

- **Active Symlink**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261124_044506_5e66f4c`
- **PM2 Clusters**: `ayaan-customer` (PID: 2479305, online), `ayaan-admin` (PID: 2479330, online)
- **Supervisor Worker**: `ayaan-worker` (PID: 2479385, RUNNING)
- **HTTP Endpoints**:
  - `https://ayaanclothing.com/cart` -> HTTP 200 OK
  - `https://ayaanclothing.com/login` -> HTTP 200 OK
  - `https://ayaanclothing.com/api/v1/orders` -> HTTP 401 Unauthenticated (Auth Guard Verified)

---

## 6. Historical Data Integrity Statement

A read-only audit of historical orders (IDs 100–107) confirmed that existing records with `shipping_country_code = 'US'` were created during prior exploratory testing. In accordance with platform governance and zero data-loss directives, existing database rows were left unaltered. All future orders strictly enforce ISO country code selection without silent fallbacks.

---

## 7. Master Documentation Inventory Cross-Reference

This report is indexed in [`docs/README.md`](file:///Users/labibhasan/Documents/AYC/docs/README.md) and recorded in the repository documentation catalog.
