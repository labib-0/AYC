# AYAAN CLOTHING — PROMPT 3/4 FINAL REPORT
## RFQ Line Item Image Management, Sequential Checkout Modal Architecture, Duplicate Address Prevention & Customer Account Layout Integration

**Repository**: `ayaanclproject26-max/ayaan`  
**Development Branch**: `feat/prompt3-rfq-address-account-fixes`  
**Production Site**: https://ayaanclothing.com  
**Active Production Symlink**: `release_20261117_041633_86bf2d5` (VPS `200.97.169.230`) — **Completely Untouched**  
**Audit & Implementation Date**: November 17, 2026  
**Scope Status**: Fully Implemented, Unit Tested (26/26), Browser Certified (9/9), and Regression Verified (126/126)  

---

## Executive Summary

This report delivers the authoritative resolution for the five core operational and workflow requirements specified in **Prompt 3/4**:
1. **Modal Sequential State Machine (Part 1)**: Eliminated overlapping dialogs between "Confirm Commercial Order" and "Add New Address". Implemented a clean sequential transition (`ORDER_CONFIRMATION <-> ADDRESS_FORM`) where the main modal is completely suspended (`hidden pointer-events-none` and `aria-hidden="true"`) while the address sheet is active. Guarantees exactly one active backdrop in the DOM, preserves all form and checkout state across transitions, auto-selects newly created addresses upon save, and handles cancellations without data loss.
2. **RFQ Reference Image Management (Part 2)**: Added reference image upload, preview lightbox modal, replacement, and removal to the RFQ line item workflow. Enforces a 5MB client-side size cap and PNG/JPEG/WebP MIME validation. Displays clear "Custom Ref" vs "Catalog" badges with hover quick-view and provides an atomic "Reset" button that restores the original catalog imagery without mutating catalog records. Persists across navigation in `RfqContext` and sends `image_url` in the quote payload.
3. **Target Delivery Date Calendar & Leap-Year Validation (Part 3)**: Implemented dual-layer date validation across both backend (`RfqController.php`) and frontend (`src/app/rfq/page.tsx`). Strictly rejects impossible calendar dates (e.g. February 30, April 31), enforces Gregorian leap-year rules (accepts 2024/2028 Feb 29; rejects 2026/2027 Feb 29), rejects past dates relative to `Asia/Dhaka` timezone, and binds a dynamic `min` constraint on the input.
4. **Duplicate Shipping Address Prevention (Part 4)**: Implemented pre-save duplicate destination detection in both backend (`AddressController.php`) and frontend (`address.service.ts`). Normalizes addresses (lowercase, collapsed whitespace, punctuation-stripped) and postal codes (alphanumeric only). When a duplicate is detected, the backend returns HTTP 422 with `error_code: DUPLICATE_ADDRESS` and existing address details; the frontend displays a dedicated warning banner with a one-click **"Use This Saved Address"** CTA.
5. **Customer Account Layout Integration on `/rfq` (Part 5)**: Embedded the RFQ workflow into the customer portal shell (`DashboardLayoutClient`). Authenticated customers experience consistent sidebar navigation, mobile navigation, and breadcrumbs (`Customer Portal > Request for Quotation`). Unauthenticated guests retain unrestricted bookmarkable access with an informative wholesale banner and sign-in CTA without triggering forced redirects.

---

## Section A — Root Cause Analysis & Architecture

### 1. Overlapping Address & Order Confirmation Modals
- **Defect Mechanism**:
  - In `src/components/cart/CheckoutModal.tsx`, opening the address creation form previously mounted the `AddressForm` within or directly on top of the open checkout modal. Both modals rendered fixed backdrop overlays (`bg-ink/60` and `bg-ink/40`), creating an unsightly dark stacked backdrop artifact.
  - Clicks intended to dismiss the address sheet could inadvertently trigger the underlying modal backdrop click handler, abruptly closing the entire checkout process and discarding user draft information.
- **Architectural Resolution**:
  - Implemented a formal sequential state machine:
    $$\text{ORDER\_CONFIRMATION} \underset{\text{cancel / save / resolve}}{\overset{\text{open Add / Edit}}{\rightleftharpoons}} \text{ADDRESS\_FORM}$$
  - When `addressFormMode !== null`, the outer container `checkout-modal-overlay` applies `hidden pointer-events-none` and `aria-hidden="true"`.
  - The Address Form sheet renders in its own isolated portal layer with a dedicated backdrop.
  - Upon saving an address, the newly generated address ID is automatically selected in `selectedAddressId`, form fields are synced to state, and the modal view seamlessly restores with zero page reloads.
  - If saving fails or encounters duplicate warnings, the sheet remains open with detailed error messaging.

---

### 2. RFQ Line Item Reference Image Management
- **Architectural Implementation**:
  - Augmented `RfqItem` in `src/types/b2b.ts` with `customImage?: string` and `originalImage?: string`.
  - Updated `RfqContext.tsx` with `updateRfqItemImage(itemId: string, customImage: string | null)`. When adding catalog products to the RFQ, `originalImage` is captured alongside `image`. Setting `customImage` updates the line item display and quotation payload; passing `null` cleanly reverts to `originalImage` without affecting database catalog assets.
  - In `src/app/rfq/page.tsx`:
    - Added hidden `<input type="file" accept="image/png,image/jpeg,image/webp">` refs per line item.
    - Validates file size ($\le 5\text{ MB}$) and MIME types (`image/jpeg`, `image/png`, `image/webp`).
    - Added full-size modal lightbox (`[data-testid="rfq-image-preview-modal"]`) triggered by thumbnail clicks or hover preview icons.
    - Added visually distinct badges: "Catalog" (neutral/slate) vs "Custom Ref" (amber/gold).

---

### 3. Target Delivery Date Calendar & Leap-Year Validation
- **Architectural Implementation**:
  - **Backend (`RfqController.php`)**:
    - Replaced generic date validation with an authoritative validation closure:
      1. Strict format check: `/^\d{4}-\d{2}-\d{2}$/`.
      2. Calendar verification: `checkdate($month, $day, $year)`. Enforces valid day limits per month (e.g. 28 days for non-leap February, 30 days for April/June/September/November).
      3. Real future date enforcement: Date must be greater than or equal to `Carbon::today('Asia/Dhaka')`.
      4. Actionable error message: `"The target delivery date must be a real future calendar date (YYYY-MM-DD)."`
  - **Frontend (`src/app/rfq/page.tsx`)**:
    - Created `isValidFutureCalendarDate(dateStr: string)`.
    - Evaluates leap-year rule: Year is leap if divisible by 4, except if divisible by 100 unless also divisible by 400.
    - Dynamic bound on input: `min={new Date().toISOString().split("T")[0]}`.
    - Immediate inline validation feedback with `border-destructive` and summary error banner.

---

### 4. Duplicate Shipping Address Prevention
- **Architectural Implementation**:
  - **Normalization Standard**:
    - Address fields: lowercased, trimmed, whitespace collapsed (`\s+` to single space), trailing commas/periods stripped.
    - Postal codes: lowercased, all spaces, hyphens, and punctuation stripped via `/[^a-z0-9]/gi`.
    - Country codes: trimmed, uppercased 2-letter ISO (`US`, `GB`, `BD`, etc.).
  - **Backend (`AddressController.php`)**:
    - Implemented `findDuplicateAddress($user, array $data, ?int $excludeId = null)`.
    - Returns HTTP 422 with structured JSON payload:
      ```json
      {
        "message": "This shipping address already exists in your address book.",
        "error_code": "DUPLICATE_ADDRESS",
        "data": {
          "existing_address": { "id": 101, "address_line_1": "742 Evergreen Terrace", ... },
          "error_code": "DUPLICATE_ADDRESS"
        }
      }
      ```
  - **Frontend Integration (`CheckoutModal.tsx` & `addresses/page.tsx`)**:
    - Catches `DUPLICATE_ADDRESS` error and renders a prominent amber alert banner (`[data-testid="duplicate-address-banner"]`).
    - Provides a one-click CTA: **"Use This Saved Address"** that auto-selects the existing address, closes the address sheet, and restores the order confirmation screen.
    - When editing an existing address, the address's own ID is excluded from matching.

---

### 5. RFQ in Customer Account Layout
- **Architectural Implementation**:
  - Created client wrapper `src/app/rfq/RfqLayoutClient.tsx` and wired it into `src/app/rfq/layout.tsx`.
  - When authenticated as a customer (`user && user.role === "customer"`), renders inside `DashboardLayoutClient` with standard dashboard sidebar, header, mobile navigation, and breadcrumbs.
  - Updated `DashboardSidebar.tsx` and `DashboardMobileNav.tsx`:
    - Highlights the **RFQ** item with `bg-amber-500` and `aria-current="page"` when `pathname === "/rfq"` or `pathname.startsWith("/rfq")`.
  - Updated `DashboardLayoutClient.tsx` breadcrumb generator:
    - Pathname `/rfq` generates: `Customer Portal > Request for Quotation`.
  - Preserves unrestricted public access for unauthenticated guests, presenting an informative wholesale banner and sign-in button without redirecting away from `/rfq`.

---

## Section B — Browser Certification & Visual Evidence

Headless Chrome browser certification was conducted against the local test runtime (`http://localhost:3000`). All 9 required screenshots were captured and verified:

| # | Screenshot Artifact | Verification Objective | Status |
|---|---------------------|------------------------|--------|
| 1 | `01_checkout_confirm_commercial_order_modal.png` | Main Order Confirmation dialog rendered cleanly with single backdrop | **Verified** |
| 2 | `02_checkout_address_form_sequential_view.png` | Order Confirmation dialog hidden while Add Address sheet is active | **Verified** |
| 3 | `03_checkout_duplicate_address_warning.png` | Duplicate address warning banner and "Use This Saved Address" CTA | **Verified** |
| 4 | `04_checkout_restored_order_confirmation_with_selected_address.png` | Order Confirmation restored with existing address selected | **Verified** |
| 5 | `05_rfq_selected_products_initial_catalog_items.png` | Catalog line items displayed in RFQ with "Catalog" badges | **Verified** |
| 6 | `06_rfq_custom_reference_image_attached.png` | "Custom Ref" badge and "Reset" button displayed for custom tech pack | **Verified** |
| 7 | `07_rfq_image_preview_lightbox_modal.png` | Full-size reference image preview lightbox modal opened | **Verified** |
| 8 | `08_rfq_target_delivery_date_validation_feedback.png` | Date validation feedback and error banner displayed for invalid date | **Verified** |
| 9 | `09_rfq_inside_customer_account_layout.png` | RFQ page rendering inside customer portal with active RFQ sidebar | **Verified** |

All screenshot files reside on disk at `docs/qa/prompt3-certification/screenshots/` and in the persistent artifact directory.

---

## Section C — Comprehensive Test Verification Results

### 1. Prompt 3 Integration Test Suite
Command: `npx tsx tests/rfq-address-account-integration.test.ts`
- **Total Tests**: 26
- **Passed**: 26 (100%)
- **Failed**: 0
- **Execution Time**: 11.85 ms
- **Coverage**: Modal transitions, backdrop isolation, image attachment/reversion, date bounds, leap-year calculations, address normalization, duplicate detection, and account shell integration.

### 2. Product Sorting & Catalog Reconciliation Suite
Commands:
- `npx tsx tests/product-serial-number-and-position-sorting.test.ts` (20/20 passed)
- `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` (7/7 passed)
- `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` (10/10 passed)
- `npx tsx tests/admin-drag-drop-reorder.test.ts` (14/14 passed)
- **Total Invariant Tests**: 51 / 51 passed (100%)

### 3. Deployment Safety Guard Suite
Command: `node --test tests/deploy-production-script.test.mjs`
- **Total Tests**: 75
- **Passed**: 75 (100%)
- **Failed**: 0
- **Duration**: 53.5 s

### 4. Production Build Verification
Command: `npm run build`
- **Engine**: Next.js 16.3.2 (Turbopack)
- **Status**: Compiled successfully in 1,784 ms
- **Generated Routes**: 70 / 70 dynamic & static routes
- **TypeScript & ESLint Check**: 0 errors, 0 warnings

---

## Section D — File Modification Summary

```
backend/app/Http/Controllers/Api/V1/AddressController.php  |  91 ++++++
backend/app/Http/Controllers/Api/V1/RfqController.php      |  29 +-
scripts/local-api-proxy.js                                 |  27 +-
src/app/dashboard/DashboardLayoutClient.tsx                |   1 +
src/app/dashboard/addresses/page.tsx                       |   8 +-
src/app/dashboard/layout.tsx                               |   1 +
src/app/rfq/RfqLayoutClient.tsx                            |  30 +++
src/app/rfq/layout.tsx                                     |   3 +-
src/app/rfq/page.tsx                                       | 332 +++++++++++++++++++--
src/components/cart/CheckoutModal.tsx                      |  62 +++-
src/components/dashboard/DashboardMobileNav.tsx            |   8 +
src/components/dashboard/DashboardSidebar.tsx              |   8 +
src/lib/RfqContext.tsx                                     |  25 ++
src/lib/services/address.service.ts                        |  68 +++++
src/services/cart.service.ts                               |   4 +-
src/types/b2b.ts                                           |   2 +
tests/rfq-address-account-integration.test.ts               | 266 +++++++++++++++++
scripts/certify-prompt3-browser.mjs                        | 402 +++++++++++++++++++++++++
```

---

## Section E — Production Release Notice

> [!IMPORTANT]
> **NO PRODUCTION DEPLOYMENT WAS PERFORMED IN PROMPT 3/4.**
> In accordance with project instructions, all code changes and certification evidence are committed and pushed to the dedicated development branch `feat/prompt3-rfq-address-account-fixes`.
> Cross-feature regression testing, staging verification, and final authorized VPS production deployment will take place in **Prompt 4/4**.
