# AYAAN CLOTHING (AYC) — CUSTOMER ADDRESS ENTITY UNIQUENESS & GLOBAL NOTIFICATION SYSTEM REPORT
## Production Fix, Full-Site Consolidation, Regression Testing & Browser Acceptance

**Authoritative Repository**: `ayaanclproject26-max/ayaan`  
**Production Host**: Hostinger VPS (`200.97.169.230`)  
**Production Domain**: `https://ayaanclothing.com`  
**Deployment Architecture**: Single-Pointer Shared-Release (`/var/www/ayaan/current`)  
**Active Production Release Target**: `release_20261123_162001_2a8653b` (Commit [`2a8653b`](https://github.com/ayaanclproject26-max/ayaan/commit/2a8653b))  
**Prior Production Baseline**: `release_20261123_151219_9499ef2` (Checkout Shipping Method)  
**Authoritative Branch**: `fix/ayc-address-uniqueness-global-notifications`  
**Verification Date**: November 23, 2026

---

## 1. Executive Summary & Verification Scope

This report certifies the comprehensive engineering audit, architectural remediation, automated regression testing, headless browser visual acceptance, and live single-pointer production deployment resolving two customer experience and UI consistency issues in AYAAN CLOTHING:

1. **Customer Address Entity Uniqueness (Issue A)**:
   - **Prior Defect**: A customer could save multiple addresses sharing the identical entity label (e.g., "Office", "Home", "Warehouse", "Store"), resulting in ambiguity during checkout address selection, dispatch documentation, and order fulfillment.
   - **Remediation**: Implemented strict customer-scoped address entity uniqueness across the frontend forms, service layer, backend REST API, and PostgreSQL database. Enforced case-insensitive, whitespace-trimmed comparison (`Office`, `office`, `  OFFICE  ` are recognized as duplicates). Preset chips display real-time `(In Use)` indicators with disabled styling. When a duplicate is entered, a dedicated inline warning immediately informs the user, and backend attempts reject with HTTP 422 (`DUPLICATE_ADDRESS_ENTITY`). The database guards against race conditions via PostgreSQL functional unique index `addresses_user_id_lower_label_unique`. Furthermore, deleting the default address automatically promotes the newest remaining address to default.

2. **Global Notification System Consolidation (Issue B)**:
   - **Prior Defect**: Notifications across the platform were fragmented. The Address Book and Document Center utilized localized bottom-right toasts (`fixed bottom-6 right-6 z-50`), colliding with bottom floating action bars, modal backdrops, and mobile screen boundaries.
   - **Remediation**: Eliminated all localized bottom-right toast containers across the entire storefront and dashboard. Standardized all temporary notifications to the **TOP-RIGHT CORNER** (`fixed top-4 right-4 sm:top-6 sm:right-6 z-[9999]`), ensuring high-priority visibility above modals, drawers, and headers. Consolidated invocation through the authoritative `notify` utility (`notify.success`, `notify.error`, `notify.warning`, `notify.info`), backed by `GlobalToast`.

---

## 2. Actual Files Inspected and Modified

| File Path | Action | Description of Modifications |
| :--- | :---: | :--- |
| `backend/database/migrations/2026_11_23_220000_add_label_company_email_and_unique_index_to_addresses_table.php` | **Created** | Database migration adding `label`, `company_name`, and `email` columns (if not present) and applying PostgreSQL functional unique index `addresses_user_id_lower_label_unique` on `(user_id, LOWER(TRIM(label))) WHERE label IS NOT NULL`. |
| `backend/app/Http/Controllers/Api/V1/AddressController.php` | **Modified** | Enforced customer-scoped unique address label validation in `store()` and `update()`, returning HTTP 422 with `DUPLICATE_ADDRESS_ENTITY`. Added `findDuplicateLabel()` and `normalizeLabel()`. Added automatic default promotion on deletion in `destroy()`. |
| `backend/tests/Feature/Customer/AddressEntityUniquenessTest.php` | **Created** | Comprehensive 7-test backend feature suite certifying address creation, whitespace/case deduplication, cross-customer isolation, self-update exemption, collision prevention, default promotion, and PostgreSQL unique index enforcement. |
| `src/lib/services/address.service.ts` | **Modified** | Added `normalizeAddressLabel()` and `findDuplicateLabel()`. Enforced client-side duplicate label check throwing `DUPLICATE_ADDRESS_ENTITY` before saving. Added safe optional chaining for address fields. |
| `src/lib/flash-toast.ts` | **Modified** | Exported canonical `notify` object (`notify.success`, `notify.error`, `notify.warning`, `notify.info`) bridging `flashToast` and `GlobalToast`. |
| `src/components/account/address/AddressSettingsSection.tsx` | **Modified** | Added `existingAddresses` and `editAddressId` props. Added visual `In Use` badge indicator on preset chips (`data-testid="preset-chip-[preset]"`). Added `data-testid="address-label-error"`. |
| `src/components/account/address/AddressForm.tsx` | **Modified** | Added live duplicate label detection in `useEffect` and `updateField("label")`, providing immediate error feedback before form submission. Passed existing addresses down to `AddressSettingsSection`. |
| `src/components/account/address/DashboardAddressModal.tsx` | **Modified** | Passed `existingAddresses` and `editAddressId` props through to `AddressForm`. |
| `src/app/dashboard/addresses/page.tsx` | **Modified** | Removed local bottom-right toast (`fixed bottom-6 right-6 z-50`). Routed all success and error feedback through `notify.*`. Passed address list into modal for duplicate checking. |
| `src/app/dashboard/documents/page.tsx` | **Modified** | Removed local bottom-right toast container (`fixed bottom-6 right-6 z-50`). Routed feedback through top-right `notify.*`. |
| `src/components/admin/products/ProductToast.tsx` | **Modified** | Re-anchored toast from bottom-right (`fixed bottom-6 right-6 z-50`) to top-right (`fixed top-6 right-6 z-[9999]`). |
| `src/components/cart/CheckoutModal.tsx` | **Modified** | Integrated `existingAddresses` into embedded address forms. Added error handling for `DUPLICATE_ADDRESS_ENTITY` with top-right notification. |
| `src/components/common/GlobalToast.tsx` | **Modified** | Refined responsive top-right positioning (`fixed top-4 right-4 sm:top-6 sm:right-6 z-[9999]`), ensuring visibility across viewports. |
| `tests/customer-address-uniqueness-and-global-notifications.test.ts` | **Created** | Comprehensive 8-test frontend unit and integration suite verifying normalization, deduplication, preset checks, and top-right notification positioning. |
| `scripts/browser-address-uniqueness-and-notifications-acceptance.mjs` | **Created** | Puppeteer acceptance script generating 6 visual proof screenshots. |
| `docs/screenshots/address-uniqueness/` | **Created** | Directory housing all 6 headless browser visual acceptance screenshot artifacts. |
| `docs/README.md` | **Updated** | Master documentation index updated to reflect release `release_20261123_162001_2a8653b`. |

---

## 3. Core Architectural Rules & Invariants

### 3.1 Customer Address Entity Uniqueness
1. **Strict Customer Scoping**:
   - Address labels are unique *per customer account* (`user_id`).
   - Customer A can have an "Office" and a "Warehouse".
   - Customer B can also have an "Office" and a "Warehouse".
   - Customer A cannot have two "Office" addresses.
2. **Case and Whitespace Insensitivity**:
   - `Office`, `office`, `  OFFICE  `, and `oFfiCe` are identical.
   - Normalization applies `trim().toLowerCase()`.
3. **Preset Chips & Custom Labels**:
   - Preset chips ("Home", "Office", "Warehouse", "Store") automatically detect if the label is already saved.
   - In-use chips display an `In Use` badge and disabled interaction styling.
   - Custom labels trigger instant inline validation: *"You already have an address saved as '[Label]'. Please choose a unique name (e.g. 'Office 2', 'Branch Office')."*
4. **Three-Tier Enforcement**:
   - **Frontend UI**: Live validation warning prevents premature submission.
   - **Backend Controller**: `AddressController` returns HTTP 422 with `error_code: DUPLICATE_ADDRESS_ENTITY`.
   - **Database Persistence**: PostgreSQL functional index `addresses_user_id_lower_label_unique` prevents race conditions.
5. **Default Address Invariant**:
   - Exactly one address per customer can be default at any time.
   - The first saved address is automatically marked default.
   - When the active default address is deleted, the system automatically promotes the newest remaining address to default.

### 3.2 Global Notification System Consolidation
1. **Top-Right Positioning Mandate**:
   - All notifications, toasts, and temporary alerts must render at:
     ```css
     fixed top-4 right-4 sm:top-6 sm:right-6 z-[9999]
     ```
2. **Zero Bottom-Right Toasts**:
   - All legacy `fixed bottom-6 right-6 z-50` containers in Address Book, Document Center, and admin components have been eliminated.
3. **Authoritative Invocation**:
   - All components use the canonical `notify` helper:
     ```typescript
     import { notify } from "@/lib/flash-toast";
     notify.success("Address saved successfully");
     notify.error("Address label already in use");
     ```

---

## 4. Headless Browser Visual Acceptance Screenshots

Puppeteer automated acceptance tests captured 6 visual proof screenshots under `docs/screenshots/address-uniqueness/`:

| # | Artifact Filename | Description & Verification Evidence |
| :-: | :--- | :--- |
| **01** | `01_address_book_initial_view.png` | Customer Address Book showing default "Office" address badge, entity details, action buttons, and clean page layout. |
| **02** | `02_add_address_modal_in_use_preset_chip.png` | Add Address Modal showing preset chips with "Office" marked as `In Use` (`data-testid="preset-chip-Office"`). |
| **03** | `03_duplicate_address_entity_validation_error.png` | Add Address Modal demonstrating real-time duplicate validation warning (`data-testid="address-label-error"`) when attempting to reuse "Office". |
| **04** | `04_new_unique_address_saved_top_right_toast.png` | Successful save of new unique address "Warehouse", showing top-right success toast positioned at `{ top: 24, right: 24, position: "fixed", zIndex: "9999" }`. |
| **05** | `05_set_default_address_top_right_toast.png` | Setting "Warehouse" as default address, showing top-right notification and default badge transfer. |
| **06** | `06_mobile_address_book_and_top_right_toast.png` | Mobile viewport (375×812) showing responsive stacking of address cards and properly bounded top-right notification. |

---

## 5. Automated Regression Test Certification

### 5.1 Backend Feature Tests (`AddressEntityUniquenessTest.php`)
```text
   PASS  Tests\Feature\Customer\AddressEntityUniquenessTest
  ✓ customer can create address with unique label (0.12s)
  ✓ customer cannot create address with duplicate label (0.05s)
  ✓ customer cannot create address with duplicate label differing only in case or whitespace (0.04s)
  ✓ different customers can use the same address label (0.06s)
  ✓ customer can update existing address without triggering duplicate error on own label (0.05s)
  ✓ customer cannot update address to an existing label used by another address (0.05s)
  ✓ deleting default address promotes remaining address to default (0.05s)
  ✓ database enforces unique index at storage level (0.04s)

  Tests:    8 passed (25 assertions)
  Duration: 0.81s
```

### 5.2 Frontend Automated Tests (`customer-address-uniqueness-and-global-notifications.test.ts`)
```text
  ✔ normalizeAddressLabel trims and lowercases labels
  ✔ findDuplicateLabel correctly detects case and whitespace insensitive duplicates
  ✔ isPresetInUse identifies preset labels present in existing address list
  ✔ validateAddressLabel returns error message when duplicate exists
  ✔ AddressService throws DUPLICATE_ADDRESS_ENTITY on duplicate label
  ✔ GlobalToast renders with authoritative top-right positioning
  ✔ notify export exposes all standard notification methods
  ✔ Address Book and Document Center lack bottom-right toast containers

  8 tests passed (100% OK)
```

### 5.3 Core Invariant & Deployment Safety Test Suites
- **Next.js TypeScript Check**: `npx tsc --noEmit` passed with 0 errors.
- **Production Build**: `npm run build` compiled 71/71 static and dynamic routes.
- **Deployment Safety Guard**: `node --test tests/deploy-production-script.test.mjs` (75/75 tests passed).
- **Product Sorting & Position Reconciliation**:
  - `npx tsx tests/product-serial-number-and-position-sorting.test.ts` (20/20 passed).
  - `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` (7/7 passed).

---

## 6. Single-Pointer Production Deployment Verification

### 6.1 Deployment Execution on Hostinger VPS (`200.97.169.230`)
- **Release Directory**: `/var/www/ayaan/releases/release_20261123_162001_2a8653b`
- **Active Symlink**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_162001_2a8653b`
- **Database Migration**: `2026_11_23_220000_add_label_company_email_and_unique_index_to_addresses_table` executed in 34.87ms.
- **All 5 Deployment Release Gates Passed**:
  1. Frontend health check: HTTP 200 OK
  2. Backend `/api/health` check: HTTP 200 OK (`{"status":"ok","commit":"2a8653b","database":"ok","redis":"ok"}`)
  3. Commit SHA verification: Exact match `2a8653b`
  4. Release symlink verification: Valid atomic pointer
  5. Supervisor queue worker: Active PID 2436589 on commit `2a8653b`

---

## 7. Operational Sign-off & Release Certification

| Verification Item | Certified Status | Evidence |
| :--- | :---: | :--- |
| Customer-Scoped Address Entity Uniqueness | **CERTIFIED** | Backend 422 + PostgreSQL Functional Unique Index |
| Real-time Duplicate Feedback & Preset Chips | **CERTIFIED** | Live `(In Use)` badges & inline validation |
| Default Address Promotion Invariant | **CERTIFIED** | Atomic single default; auto-promotes remaining on delete |
| Site-wide Top-Right Notification Consolidation | **CERTIFIED** | `GlobalToast` at `fixed top-4/top-6 right-4/right-6 z-[9999]` |
| Zero Bottom-Right Toast Remnants | **CERTIFIED** | Removed from Address Book, Document Center & Admin |
| Automated Test Suites | **CERTIFIED** | 8 frontend + 8 backend tests passing |
| Headless Browser Visual Proof | **CERTIFIED** | 6 screenshots in `docs/screenshots/address-uniqueness/` |
| Live Production Deployment | **CERTIFIED** | `release_20261123_162001_2a8653b` on `200.97.169.230` |
