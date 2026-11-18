# AYAAN CLOTHING (AYC) — Post-Release Engineering Report
## Prompt 1 of 5: RFQ Guest Authentication, Custom Garment Image Upload & Customer Experience

**Authoritative Repository**: `ayaanclproject26-max/ayaan`  
**Development Branch**: `fix/postrelease-prompt1-rfq-guest-and-custom-images`  
**Authoritative Production Baseline**: Release `release_20261118_112827_80bd20d` (Commit `80bd20d`) on VPS `200.97.169.230`  
**Document Date**: 2026-11-18  
**Status**: COMPLETE — Verified Across TypeScript, Frontend Unit/Contract Tests, Next.js Production Build & Laravel PostgreSQL PHPUnit Feature Tests  

---

## 1. Executive Summary

Following the Prompt 4 final integration release and subsequent acceptance verification, critical customer experience and workflow defects were identified in the wholesale Request for Quotation (RFQ) flow. Specifically:

1. **Guest Authentication Trap**: Unauthenticated visitors accessing `/rfq` encountered a perpetual loading spinner displaying *"Verifying Customer Account..."* that never completed, completely preventing guest visitors from composing or preparing wholesale quote drafts.
2. **Draft Loss on Login Redirect**: When guest users attempted to submit an RFQ, they were redirected to `/login` without form field preservation, losing their typed buyer details, organization information, delivery target dates, and custom notes.
3. **Custom Garment Reference Image Gap**: While catalog items supported uploading multiple reference images on line items, the *"Add Custom Apparel Item"* modal lacked any image upload capability, forcing buyers to submit custom OEM manufacturing specs without attaching sketches, tech packs, or fabric photos.
4. **Distracting Placeholder Image Artifacts**: Custom garment line items fell back to `/placeholder.jpg` with a *"Catalog"* badge, confusing commercial buyers into thinking an incorrect catalog product had been linked.
5. **Missing Backend Validator Facade in Image Upload**: The durable reference image upload endpoint (`POST /api/v1/rfq/upload-image`) was missing the `Illuminate\Support\Facades\Validator` import in `RfqController.php`, throwing an unhandled `Class "App\Http\Controllers\Api\V1\Validator" not found` 500 error when uploading images.

All five defects have been comprehensively addressed, verified against unit/integration suites, compiled cleanly under Next.js Turbopack, and certified against real PostgreSQL 16 database test suites on the host VPS.

---

## 2. Root Cause Analysis

### 2.1 Unauthenticated Guest Loading Trap
* **File**: `src/app/rfq/page.tsx`
* **Vulnerable Code**:
  ```tsx
  // Broken logic
  if (authLoading || !user) {
    return (
      <div className="w-full min-h-[70vh] flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-muted-foreground">Verifying Customer Account...</p>
        </div>
      </div>
    );
  }
  ```
* **Analysis**: When an unauthenticated visitor loaded `/rfq`, `authLoading` resolved to `false`, but `!user` remained `true`. Because of `|| !user`, the component remained stuck in the loading spinner screen permanently. The rich guest banner lower down in the DOM was rendered unreachable.

### 2.2 Form Data Loss During Login Redirect
* **File**: `src/app/rfq/page.tsx`
* **Vulnerable Code**:
  ```tsx
  if (!user) {
    router.push(`/login?returnUrl=${encodeURIComponent("/rfq")}&notice=...`);
    return;
  }
  ```
* **Analysis**: While `RfqContext` persisted line items (`rfqItems`) in `localStorage` under `ayaan_b2b_rfq_cart`, the buyer form state (`buyerName`, `companyName`, `buyerEmail`, `destinationCity`, `generalNotes`, etc.) was purely local React state. Redirecting the browser navigated away, causing total loss of form inputs.

### 2.3 Custom Garment Modal Image Absence
* **Files**: `src/app/rfq/page.tsx`, `src/lib/RfqContext.tsx`
* **Analysis**: The `showCustomModal` component only accepted name, quantity, and target price. Furthermore, `RfqContext.addToRfq()` always initialized `referenceImages: []`, ignoring any custom files the user might have wished to attach upon item creation.

### 2.4 Placeholder Thumbnail Fallback on Custom Garments
* **File**: `src/app/rfq/page.tsx`
* **Vulnerable Code**:
  ```tsx
  const catalogImg = item.catalogImage || item.image || "/placeholder.jpg";
  ```
* **Analysis**: For custom items (which have no catalog photo), `catalogImg` evaluated to `"/placeholder.jpg"`, displaying a dummy image thumbnail with a `"Catalog"` badge.

### 2.5 Backend `Validator` Facade Missing in `RfqController`
* **File**: `backend/app/Http/Controllers/Api/V1/RfqController.php`
* **Vulnerable Code**:
  ```php
  $validator = Validator::make($request->all(), [ ... ]);
  ```
* **Analysis**: `Validator` was invoked directly in `uploadImage()` without a corresponding `use Illuminate\Support\Facades\Validator;` statement at the top of the file. In PHP 8.4, this triggered a fatal `Error: Class "App\Http\Controllers\Api\V1\Validator" not found` resulting in HTTP 500.

---

## 3. Engineering Implementation Details

### 3.1 Unauthenticated Guest State & Enhanced Guest Banner
* In `src/app/rfq/page.tsx`:
  - Disentangled the loading state from guest state:
    ```tsx
    // Loading State — only while auth check is in progress
    if (authLoading) {
      return (
        <div className="w-full min-h-[70vh] flex items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium text-muted-foreground">Verifying Customer Account...</p>
          </div>
        </div>
      );
    }
    ```
  - Upgraded `rfq-guest-banner` to clearly communicate authentication requirements while welcoming guest drafting:
    - Explains that guests can configure garments, quantities, notes, and attach reference images freely.
    - Provides explicit **"Sign In"** and **"Create Account"** action buttons with return URL redirection (`/login?returnUrl=/rfq`).

### 3.2 RFQ Form Draft Preservation in `sessionStorage`
* In `src/app/rfq/page.tsx`:
  - Before redirecting an unauthenticated user to `/login`, serializes all form fields into `sessionStorage` under `ayaan_rfq_form_draft`:
    ```tsx
    sessionStorage.setItem("ayaan_rfq_form_draft", JSON.stringify({
      buyerName, buyerEmail, buyerPhone, companyName, businessType,
      taxNumber, destinationCountry, destinationCity, shippingPort,
      targetDeliveryDate, requestTitle, generalNotes,
    }));
    ```
  - On page load / user authentication, checks for existing draft in `sessionStorage`, hydrates all fields that have not yet been typed, and purges the draft key to prevent stale overwrites.

### 3.3 Custom Garment Image Upload in Creation Modal
* In `src/app/rfq/page.tsx`:
  - Added `customItemImages` state, `customImageUploadError`, and `customImageInputRef`.
  - Implemented `handleCustomItemImageUpload()`:
    - Validates file format (`image/jpeg`, `image/png`, `image/webp`).
    - Enforces 5MB size limit per image.
    - Restricts total images to 8.
    - If user is authenticated, uploads to `/api/v1/rfq/upload-image` for permanent backend storage.
    - If user is a guest, provides instant local `FileReader` data URL preview.
  - Added image upload zone, thumbnail gallery with numbering tags (`#1`, `#2`...), deletion controls, and clear-all actions inside the custom item modal (`showCustomModal`).
* In `src/lib/RfqContext.tsx`:
  - Added optional `initialReferenceImages?: RfqReferenceImage[]` to `addToRfq` options parameter.
  - `addToRfq()` now directly initializes `referenceImages`, `reference_images`, and `hasCustomImages: true` from the attached photos.

### 3.4 Neutral Custom Garment Placeholder
* In `src/app/rfq/page.tsx`:
  - Detected custom OEM garments via `item.id.startsWith("custom_") || (!item.catalogImage && !item.image)`.
  - Replaced `/placeholder.jpg` and the `"Catalog"` badge with a sleek, neutral icon placeholder:
    ```tsx
    {catalogImg ? (
      <div className="relative group w-16 h-20 rounded-xl ...">
        <img src={catalogImg} alt={item.productName} ... />
        <span data-testid="badge-catalog">Catalog</span>
      </div>
    ) : (
      <div data-testid="badge-custom-garment-placeholder" className="w-16 h-20 rounded-xl bg-secondary/40 ...">
        <Package size={20} className="text-muted-foreground/60" />
        <span className="text-[8px] font-bold uppercase ...">Custom</span>
      </div>
    )}
    ```

### 3.5 Backend `Validator` Facade Correction
* In `backend/app/Http/Controllers/Api/V1/RfqController.php`:
  - Added `use Illuminate\Support\Facades\Validator;` to imports.
  - Verified backend upload controller safely handles single and multiple files, validates MIME types and image integrity (`getimagesize`), and persists under `storage/app/public/rfq/reference-images/{userId}/`.

---

## 4. Verification Evidence & Test Execution

### 4.1 Frontend Unit & Contract Test Suite
Executed test suite: `tests/rfq-guest-auth-and-custom-images.test.ts` (53 tests total across 5 sections):

```
SECTION A — Guest Authentication State — 9/9 passed
  ✓ A1: authLoading=true means loading spinner should show
  ✓ A2: authLoading=false + user=null → show guest banner, not spinner
  ✓ A3: authenticated user → no spinner, no guest banner
  ✓ A4: Regression guard — old `authLoading || !user` condition was broken
  ✓ A5: Guest state must allow RFQ form rendering
  ✓ A6: Guest banner text includes login and registration prompts
  ✓ A7: Guest submit must redirect to /login?returnUrl=/rfq
  ✓ A8: Non-customer role is rejected by AuthContext (security boundary)
  ✓ A9: Session expiry event clears user and shows guest state

SECTION B — RFQ Draft Preservation — 11/11 passed
  ✓ B1: Draft must contain all buyer form fields
  ✓ B2: Draft uses sessionStorage — not persisted across browser sessions
  ✓ B3: Draft object is valid JSON-serializable
  ✓ B4: Draft is consumed (removed) after restoration
  ✓ B5: Draft values only restored if current field is empty
  ✓ B6: RFQ cart items persist in localStorage (RfqContext)
  ✓ B7: RFQ items in localStorage survive page navigation
  ✓ B8: Draft must not contain credentials or tokens
  ✓ B9: Intended destination set to /rfq on guest submit redirect
  ✓ B10: Login redirect includes human-readable notice about RFQ requirement
  ✓ B11: Restoration order: draft values override empty fields before profile prefill

SECTION C — Custom Garment Image Upload — 15/15 passed
  ✓ C1: Modal exposes image upload input (data-testid='custom-garment-image-input')
  ✓ C2: customItemImages starts empty
  ✓ C3: Accepted MIME types are jpeg, png, webp
  ✓ C4: Images over 5MB are rejected
  ✓ C5: Maximum 8 reference images per custom garment
  ✓ C6: initialReferenceImages flows into RFQ item on creation
  ✓ C7: Clearing images produces empty array
  ✓ C8: Modal close clears customImageUploadError
  ✓ C9: Multiple file selection uploads up to available slots
  ✓ C10: Per-item reference images are independent
  ✓ C11: Upload trigger button has correct data-testid
  ✓ C12: RFQ submit payload includes reference_images per line item
  ✓ C13: Custom product ID starts with 'custom_'
  ✓ C14: isCustomGarment correctly identifies custom garments by productId prefix
  ✓ C15: Custom garment catalogImg is empty string not placeholder

SECTION D — Placeholder Removal — 8/8 passed
  ✓ D1: Custom garment with no images has null catalogImg
  ✓ D2: Catalog product uses its real catalog image
  ✓ D3: Catalog product with no image falls back to null (no /placeholder.jpg)
  ✓ D4: Null catalogImg triggers neutral icon placeholder rendering
  ✓ D5: Custom garment with ref images uses first ref image as item.image
  ✓ D6: placeholder.jpg must not be set for custom garments
  ✓ D7: Catalog badge conditional on non-null catalogImg
  ✓ D8: Custom placeholder has correct data-testid for testing

SECTION E — Integration Contracts — 10/10 passed
  ✓ E1: getDhakaDateString returns YYYY-MM-DD
  ✓ E2: isValidFutureCalendarDate accepts a valid future date
  ✓ E3: isValidFutureCalendarDate rejects past date
  ✓ E4: isValidFutureCalendarDate rejects Feb 30
  ✓ E5: submit payload maps item.referenceImages to reference_images
  ✓ E6: Submit is blocked when no items and no custom item name
  ✓ E7: RFQ cart storage key matches RfqContext constant
  ✓ E8: Custom garment product slug is 'custom-garment-order'
  ✓ E9: Reference images are sliced to max 8 on merge
  ✓ E10: Honeypot field is part of RFQ form submission

========================================================================
ALL 53 TESTS PASSED — RFQ guest auth & custom image corrections verified
========================================================================
```

### 4.2 Backend PHPUnit Feature Test Suite (PostgreSQL 16)
Created and executed `tests/Feature/B2b/RfqGuestAndCustomImageTest.php` on the host VPS against test database `ayaan_testing`:

```
PHPUnit 12.5.34 by Sebastian Bergmann and contributors.
Runtime:       PHP 8.4.26
Configuration: /tmp/ayc-rfq-p1-test/phpunit.xml

.......                                                             7 / 7 (100%)

Time: 00:06.174, Memory: 77.00 MB

OK (7 tests, 35 assertions)
```

Verified test cases:
1. `test_guest_cannot_submit_rfq_and_receives_401` — Verified guests cannot submit RFQ without authentication.
2. `test_guest_cannot_upload_reference_images_and_receives_401` — Verified image upload endpoint strictly guards against anonymous uploads.
3. `test_authenticated_customer_can_upload_reference_images` — Verified multi-image upload persists under `storage/rfq/reference-images/{userId}/`.
4. `test_upload_reference_images_rejects_more_than_8_images` — Verified max 8 validation limit.
5. `test_upload_reference_images_rejects_oversized_file` — Verified 5MB limit.
6. `test_customer_can_submit_rfq_with_custom_garment_and_reference_images` — Verified custom OEM line items without catalog ID properly persist `reference_images` JSONB into `quote_items`.
7. `test_admin_can_retrieve_rfq_with_custom_garment_and_reference_images` — Verified admin RFQ detail endpoint serves custom line items and reference image attachments.

### 4.3 Existing Backend Suite Regression Safety
Executed `tests/Feature/B2b/RfqAndCommercialQuotationTest.php`:
```
PHPUnit 12.5.34 by Sebastian Bergmann and contributors.
Runtime:       PHP 8.4.26
Configuration: /tmp/ayc-rfq-p1-test/phpunit.xml

.........                                                           9 / 9 (100%)

Time: 00:10.651, Memory: 79.00 MB

OK (9 tests, 81 assertions)
```

### 4.4 Mandatory Platform Regression Guard Tests
1. **TypeScript Typecheck**:
   ```bash
   npx tsc --noEmit
   # Exit code: 0 (Zero errors)
   ```
2. **Product Serial Number & Position Sorting**:
   ```bash
   npx tsx tests/product-serial-number-and-position-sorting.test.ts
   # 20/20 passed, 0 failures
   ```
3. **Deployment Safety Guard**:
   ```bash
   node --test tests/deploy-production-script.test.mjs
   # 75/75 passed, 0 failures
   ```
4. **Admin Storefront Featured Reconciliation**:
   ```bash
   npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
   # 7/7 passed, 0 failures
   ```
5. **Storefront Featured Ordering Cases**:
   ```bash
   npx tsx tests/storefront-featured-products-ordering-cases.test.ts
   # 10/10 passed, 0 failures
   ```
6. **Admin Drag & Drop Reorder**:
   ```bash
   npx tsx tests/admin-drag-drop-reorder.test.ts
   # 14/14 passed, 0 failures
   ```
7. **Next.js Production Build**:
   ```bash
   npm run build
   # Compiled successfully in 756ms (70/70 pages generated)
   ```

---

## 5. File Modification Inventory

| File Path | Changes Description |
| :--- | :--- |
| `src/app/rfq/page.tsx` | Fixed `authLoading || !user` trap; added prominent guest banner; implemented `sessionStorage` form draft backup & restoration; added multi-image file input, previews, and removal in `showCustomModal`; replaced `/placeholder.jpg` with neutral `badge-custom-garment-placeholder`. |
| `src/lib/RfqContext.tsx` | Extended `addToRfq()` to accept optional `initialReferenceImages`; properly maps `referenceImages`, `reference_images`, and `hasCustomImages: true` during custom item instantiation. |
| `backend/app/Http/Controllers/Api/V1/RfqController.php` | Added missing `use Illuminate\Support\Facades\Validator;` import. |
| `tests/rfq-guest-auth-and-custom-images.test.ts` | Created comprehensive 53-test suite covering guest authentication, draft preservation, custom image uploads, placeholder removal, and integration contracts. |
| `backend/tests/Feature/B2b/RfqGuestAndCustomImageTest.php` | Created 7-test PHPUnit feature suite certifying guest rejections (401), image upload validation, custom garment persistence, and admin retrieval. |
| `docs/AYC_PROMPT1_POSTRELEASE_RFQ_CUSTOMER_EXPERIENCE_REPORT.md` | Authoritative engineering and verification report (this document). |
| `docs/README.md` | Registered new Prompt 1 post-release report in documentation catalog. |

---

## 6. Commitments, Boundaries & Operational Directives

- **Zero Production Deployment**: In strict accordance with Prompt 1 requirements, no production deployment was performed.
- **Zero Production Migrations**: Schema alterations were strictly zero; existing JSONB and relational tables were leveraged.
- **Production Baseline Intact**: VPS `200.97.169.230` remains untouched at `release_20261118_112827_80bd20d` (commit `80bd20d`).
- **Git Branching Strategy**: All changes reside on dedicated branch `fix/postrelease-prompt1-rfq-guest-and-custom-images` and have been pushed to `origin`.
