# AYAAN CLOTHING (AYC) — GUEST-FIRST CHECKOUT, DEFERRED AUTHENTICATION & CHECKOUT STATE PRESERVATION REPORT

**Document Type:** Production Engineering & Verification Report  
**Authoritative Status:** Active Production Architectural Directive  
**Target Repository:** `ayaanclproject26-max/ayaan`  
**Production Domain:** `https://ayaanclothing.com`  
**Production Hostinger VPS:** `200.97.169.230`  
**Active Release:** `release_20261123_192645_d31fad2`  
**Git Commit SHA:** [`d31fad2`](https://github.com/ayaanclproject26-max/ayaan/commit/d31fad2)  
**Technology Stack:** Next.js 16.3.2 (Turbopack, App Router, React 19), Laravel 13.x (PHP 8.4), PostgreSQL 16, Redis 7.x, Sanctum  

---

## 1. Executive Summary & Objective

Prior to this implementation, unauthenticated storefront visitors were prematurely forced to authenticate as soon as they clicked **Proceed to Checkout** in the Cart or MiniCart drawers. This artificial barrier created customer friction and drop-off during the commercial procurement lifecycle, contrary to high-converting B2B e-commerce best practices.

### Core Objectives Delivered:
1. **Unconstrained Checkout Preparation Access**: Unauthenticated visitors can view the cart, trigger the Commercial Order Checkout modal, enter or specify delivery/consignee address details, choose shipping methods (Aramex Priority Air / Discuss Directly), input special packaging and shipping instructions, enter and validate promotional coupons with authoritative pricing tier discounts, and review line items, unit prices, and grand totals without having to log in or register beforehand.
2. **Deferred Authentication Gate at Final Confirmation**: Authentication is strictly deferred until the customer clicks **Confirm Order**. When clicked by an unauthenticated visitor, the order is **never submitted unauthenticated**, the cart is **never wiped**, and the entered data is preserved. Instead, an explicit, high-conversion modal dialog (`CheckoutAuthGateModal`) is presented with options for **Customer Sign In**, **Create an Account**, **Forgot Password?**, and **Return to Checkout**.
3. **Tab-Scoped, Versioned Checkout State Preservation (`sessionStorage`)**: All user-entered checkout parameters (consignee details, shipping method, instructions, applied coupon code, subtotal, and total) are persisted with schema versioning (`version: 1`), a 2-hour TTL, and zero sensitive credential leakage.
4. **Seamless Post-Authentication Revalidation & Restoration**: Whether an existing customer signs in or a new customer registers, they are automatically redirected back to `/cart?openCheckout=true` without a redundant second login. The modal auto-opens, restores the draft, re-validates inventory and coupon eligibility, and allows placing the order with one final confirmation click.
5. **Strict Backend Architectural Partitioning**: The final order creation endpoint (`POST /api/v1/orders`) remains strictly guarded by `auth:sanctum` and `role:customer`. The public validation endpoint (`POST /api/v1/checkout/validate`) was decoupled from mandatory authentication to allow real-time guest price validation while verifying all pricing rules from the database.

---

## 2. Architectural Architecture & Key Modifications

```mermaid
flowchart TD
    Guest[Unauthenticated Visitor] -->|1. Adds Wholesale Items| Cart[Shopping Cart / MiniCart]
    Cart -->|2. Clicks Proceed to Checkout| Modal[Checkout Modal Opens Unauthenticated]
    Modal -->|3. Fills Destination, Shipping, Notes, Promo| Draft[In-Memory / Session Draft Key ayc_guest_checkout_draft_v1]
    Draft -->|4. Clicks Confirm Order| GateCheck{Is Authenticated Customer?}
    GateCheck -->|No| AuthGate[CheckoutAuthGateModal Displays]
    GateCheck -->|Yes| BackendSubmit[POST /api/v1/orders auth:sanctum]
    AuthGate -->|Sign In / Sign Up| AuthPage[/login or /signup with returnUrl=/cart?openCheckout=true]
    AuthPage -->|Authenticates via Sanctum| ReturnCart[Redirects to /cart?openCheckout=true]
    ReturnCart -->|Restores Destination, Shipping, Promo| RestoredModal[Checkout Modal Restores Draft with Welcome Toast]
    RestoredModal -->|One-Click Final Confirm| BackendSubmit
    BackendSubmit --> OrderSuccess[Order Details / Confirmation Page /dashboard/orders/:id]
```

### Component & Controller Breakdown

| Component / File | Purpose & Architectural Adjustments |
| :--- | :--- |
| `src/lib/checkout/checkout-draft.ts` | **New State Engine**: Schema version `1`, 2-hour TTL (`CHECKOUT_DRAFT_TTL_MS`), storage key `ayc_guest_checkout_draft_v1`. Manages `saveCheckoutDraft`, `getCheckoutDraft`, `clearCheckoutDraft`, and `hasValidCheckoutDraft` without storing passwords, tokens, or PII in URL parameters. |
| `src/components/cart/CheckoutAuthGateModal.tsx` | **New Deferred Authentication UI**: Fixed overlay dialog (`z-[10000]`), displaying heading *"Sign in to confirm your order"*, explanatory subtitle, saved order summary (consignee recap, units, subtotal, promo discount, total payable), primary **Customer Sign In** action, secondary **Create an Account** action, **Forgot Password?** recovery link, and **Return to Checkout** dismiss action. |
| `src/components/cart/CheckoutModal.tsx` | **Refactored Checkout Modal**: Removed premature login redirection for guests. Initialized in-memory draft destination for address card and form. Moved `useEffect` for applied promo draft synchronization before early `if (!isOpen) return null` check to eliminate React #310 hook discrepancy. Synchronized draft restoration on mount and return from authentication with welcome toast notification. In `handlePlaceOrder`, gates unauthenticated customers by saving draft and opening `CheckoutAuthGateModal`. Empties draft upon order placement success. |
| `src/app/cart/page.tsx` | **Unauthenticated Entry**: Removed premature login redirect in `handleProceedToCheckout`. Updated `openCheckout` effect to resume modal regardless of initial auth state. |
| `src/components/cart/MiniCart.tsx` | **Unauthenticated Entry**: Removed login redirection guard from proceed button, allowing guests to open the checkout modal directly. |
| `backend/routes/api.php` | Moved `POST /api/v1/checkout/validate` outside `auth:sanctum` group into public storefront rate limiter `throttle:checkout-order` and `storefront.country.access`. Protected final order placement (`POST /api/v1/orders`) under `auth:sanctum` and `role:customer`. |
| `backend/app/Http/Controllers/Api/V1/OrderController.php` | Updated `validateCheckout` to allow unauthenticated guests (`$user = null`), resolving items from request payload or session cart without throwing 401 unauthenticated errors. |

---

## 3. Headless Browser Visual Acceptance Verification

All mandatory acceptance flows were executed on localhost and captured via Puppeteer into dual locations (`docs/screenshots/guest-checkout/` and the artifacts directory).

| Screenshot File | Stage | Visual Verification Highlights |
| :--- | :--- | :--- |
| [`01_guest_checkout_modal_ready.png`](file:///Users/labibhasan/Documents/AYC/docs/screenshots/guest-checkout/01_guest_checkout_modal_ready.png) | Guest Checkout Modal | Unauthenticated guest has entered shipping destination (Alex Morgan / Morgan Global Logistics in Dallas, TX), selected **Discuss Directly** shipping, entered special instructions, applied promo code `AYCGUEST10`, and verified the line item subtotal ($384.00) and grand total. |
| [`02_guest_auth_gate_modal.png`](file:///Users/labibhasan/Documents/AYC/docs/screenshots/guest-checkout/02_guest_auth_gate_modal.png) | Deferred Auth Gate Modal | Guest clicks **Confirm Order**; order is not placed unauthenticated. Modal appears with heading *"Sign in to confirm your order"*, summary box displaying Consignee details, total units, payable total ($384.00), and actions: **Customer Sign In**, **Create an Account**, and **Return to Checkout**. |
| [`03_login_page_with_return_url.png`](file:///Users/labibhasan/Documents/AYC/docs/screenshots/guest-checkout/03_login_page_with_return_url.png) | Safe Return URL Parameter | Customer clicks **Customer Sign In**; navigation targets `/login?returnUrl=%2Fcart%3FopenCheckout%3Dtrue` with sanitized internal return target and login form ready. |
| [`04_checkout_restored_after_login.png`](file:///Users/labibhasan/Documents/AYC/docs/screenshots/guest-checkout/04_checkout_restored_after_login.png) | Restored State Post-Auth | Customer logs in, returns automatically to `/cart?openCheckout=true`. Checkout modal auto-opens with preserved Discuss Directly shipping mode, destination details, and cart totals intact. |
| [`05_order_success_confirmed.png`](file:///Users/labibhasan/Documents/AYC/docs/screenshots/guest-checkout/05_order_success_confirmed.png) | Order Confirmed & Success | Authenticated customer places order with one final confirmation click; successfully redirected to canonical customer order details view (`/dashboard/orders/4`). |

---

## 4. Automated Test Suites & Quality Assurance

### 1. Frontend Test Suites
- **Guest-First & State Preservation Architecture**: `tests/guest-first-checkout-and-state-preservation.test.ts`
  - **16/16 tests passed across 7 test suites (0 failures)**.
  - Validates unauthenticated cart/minicart entry, in-memory guest address creation, deferred auth gate modal rendering, tab-scoped draft persistence (2-hour TTL), safe URL sanitization, and backend route partitioning.
- **Checkout Shipping Method Layout & Functionality**: `tests/checkout-shipping-method-layout.test.ts`
  - **12/12 tests passed**.
- **Checkout Error Handling & Order Confirmation**: `tests/checkout-error-and-order-confirmation.test.ts`
  - **6/6 tests passed**.
- **Checkout Coupon Validation**: `tests/coupon-checkout-validation.test.ts`
  - **25/25 tests passed**.
- **Customer Cart UI Redesign Audit**: `tests/customer-cart-redesign.test.ts`
  - **27/27 tests passed**.
- **Canonical Customer Order Lifecycle**: `tests/canonical-customer-order-lifecycle.test.ts`
  - **17/17 tests passed**.
- **Deployment Safety Guard**: `node --test tests/deploy-production-script.test.mjs`
  - **75/75 safety assertions passed**.
- **TypeScript Typecheck**: `npx tsc --noEmit` &mdash; **0 errors**.
- **Next.js Production Build**: `npm run build` &mdash; **Compiled successfully in 1863ms (71/71 static/dynamic routes)**.

### 2. Backend Feature Test Suites
- **Guest Checkout Validation & Deferred Auth Suite**: `backend/tests/Feature/Order/GuestCheckoutValidationAndDeferredAuthTest.php`
  - **7/7 tests passed (32 assertions)**.
  - Verifies public access to `/checkout/validate` without auth tokens.
  - Verifies database authoritative stock checks and coupon discount calculations for guests.
  - Verifies final order submission without auth returns HTTP 401.
  - Verifies authenticated customer order submission succeeds with inventory deduction.
  - Verifies administrative users cannot place customer orders.

---

## 5. Production VPS Deployment & Live Certification

Deployment executed via atomic single-pointer release pipeline to Hostinger VPS `200.97.169.230`:
- **Release Directory**: `/var/www/ayaan/releases/release_20261123_192645_d31fad2`
- **Active Symlink**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_192645_d31fad2`
- **Target Git Commit**: `d31fad2`
- **PM2 Processes**:
  - `ayaan-customer` (id 0): Online, adoption verified.
  - `ayaan-admin` (id 1): Online, adoption verified.
- **Supervisor Queue Worker**: Worker PID `2451870` running with matching runtime SHA `d31fad2`.
- **PHP-FPM 8.4**: Opcode cache reloaded.
- **Nginx Reverse Proxy**: Syntax tested and configuration reloaded.

### Production Health Probes
```bash
$ curl -s https://ayaanclothing.com/api/v1/health
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "d31fad2",
    "release_id": "release_20261123_192645_d31fad2",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-23T19:29:23+00:00"
  }
}

$ curl -s -I https://ayaanclothing.com/cart
HTTP/1.1 200 OK
Server: nginx
Content-Type: text/html; charset=utf-8
```

### Route Security Verification on Production
```bash
# Public guest checkout validation (No auth required)
$ curl -s -X POST https://ayaanclothing.com/api/v1/checkout/validate -H "Content-Type: application/json" -d '{"items":[]}'
{"success":false,"message":"No items provided for checkout validation."}

# Final order creation (Strictly guarded by auth:sanctum)
$ curl -s -X POST https://ayaanclothing.com/api/v1/orders -H "Content-Type: application/json" -H "Accept: application/json" -d '{"items":[]}'
{"success":false,"message":"Unauthenticated"}
```

---

## 6. Document Inventory & Release Reference

- **Companion Documentation**: [`docs/AYC_GUEST_FIRST_CHECKOUT_AND_STATE_PRESERVATION_REPORT.md`](file:///Users/labibhasan/Documents/AYC/docs/AYC_GUEST_FIRST_CHECKOUT_AND_STATE_PRESERVATION_REPORT.md)
- **Primary Master Index**: [`docs/README.md`](file:///Users/labibhasan/Documents/AYC/docs/README.md)
- **Active Release SHA**: `d31fad2`
- **Active Release Identifier**: `release_20261123_192645_d31fad2`
