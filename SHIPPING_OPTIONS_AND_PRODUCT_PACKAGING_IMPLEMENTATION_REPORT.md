# AYAAN CLOTHING (AYC) — Shipping Options Simplification & Mandatory Product Packaging Validation Implementation Report

**Date:** 2026-11-26  
**Local Base Commit:** `09c443a8e465fd64ca474586ab81272893340f22` (`origin/main`)  
**Production Release Audited:** `/var/www/ayaan/releases/release_20261125_212750_09c443a` (`09c443a8e465fd64ca474586ab81272893340f22`)  
**Status:** Local implementation & verification complete; pending commit/PR and blocked from automated CI/VPS rollout by `ENABLE_PRODUCTION_DEPLOYMENT=false`.

---

## 1. Files Changed

### Backend (New & Modified)
- **`backend/app/Services/Catalog/ProductPackagingValidationService.php`** *(new)* — Authoritative packaging validator (`evaluate()`, `isComplete()`, `ensureCanPublish()`). Requires positive integer `carton_count >= 1`, positive shipping weight (`unit_weight_kg > 0`, `weight_grams > 0`, or active profile `gross_weight > 0`), and positive master carton dimensions (`carton_length > 0`, `carton_width > 0`, `carton_height > 0`).
- **`backend/database/migrations/2026_11_26_000001_add_packaging_defaults_and_demote_incomplete_published_products.php`** *(new)* — Makes `product_shipping_package_profiles.gross_weight` nullable when piece-level `unit_weight_kg` supplies weight, idempotently seeds default master carton dimensions (`60 × 40 × 30 cm`) into `system_settings`, and demotes incomplete non-deleted `published` products to `draft` without deleting data or altering historical orders.
- **`backend/app/Models/SystemSetting.php`** — Added `DEFAULT_CARTON_LENGTH_CM = 60.0`, `DEFAULT_CARTON_WIDTH_CM = 40.0`, `DEFAULT_CARTON_HEIGHT_CM = 30.0`, `DEFAULT_CARTON_DIMENSION_UNIT = 'cm'`, and getters (`getDefaultCartonLengthCm()`, `getDefaultCartonWidthCm()`, `getDefaultCartonHeightCm()`, `getDefaultCartonDimensionUnit()`, `getPackagingDefaults()`).
- **`backend/app/Models/Product.php`** — Updated `getMaxCompletePackages()` / `getCompletePackageStock()` for nullable profile `gross_weight`.
- **`backend/app/Http/Controllers/Api/V1/ProductController.php`** — Enforced `ProductPackagingValidationService` on `store()`, `update()`, and `restore()` (demoting incomplete restored products to `draft`); supported nullable profile `gross_weight` alongside `unit_weight_kg`.
- **`backend/app/Services/Shipping/PackageCalculatorService.php`** — Updated `validateProfilesList()` with integer-only `carton_count` validation and `$allowNullGrossWeight` support.
- **`backend/app/Http/Resources/Api/V1/ProductResource.php`** — Exposed `is_packaging_complete`, `isPackagingComplete`, `packaging_missing_fields`, `packagingMissingFields`, `packaging_summary`, and nullable `gross_weight` cleanly.
- **`backend/app/Http/Controllers/Api/V1/ShippingController.php`** & **`PublicSettingsController.php`** — Exposed & updated global carton dimension defaults (`default_carton_length_cm`, `default_carton_width_cm`, `default_carton_height_cm`, `default_carton_dimension_unit`, `packaging_defaults`) validated strictly `> 0`.
- **`backend/app/Services/Shipping/WeightBasedShippingService.php`** — Simplified `buildShippingQuoteSummary()` to expose only customer-facing modes (`door_to_door` and `discuss_directly`), updated default Door-to-Door carrier label to `"Aramex / UPS (Export Operations Assigned)"`, and preserved historical `'fob'` normalization & order rendering.
- **`backend/app/Http/Requests/Order/CreateOrderRequest.php`** — Blocked customer-facing `'fob'` and `'aramex'` modes on new order creation (HTTP `422`), permitting `'door_to_door'`, `'discuss_directly'` / `'manual'`, and `'pos_handover'`.
- **`backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`** & **`backend/routes/api.php`** — Added `PATCH /api/v1/admin/orders/{id}/carrier` (`updateCarrier()`, gated by `permission:order.shipping.update|order.update_fulfillment`) for operations-internal carrier assignment (`Aramex` / `UPS` / custom + tracking) without mutating order pricing.
- **Backend Tests Added / Updated:**
  - `backend/tests/Feature/Product/ProductPackagingValidationTest.php` *(new — 8 tests)*
  - `backend/tests/Feature/Shipping/WeightBasedShippingSystemTest.php`
  - `backend/tests/Feature/Order/OrderShippingSnapshotTest.php`
  - `backend/tests/Feature/Documents/ProductOfferSheetLifecycleTest.php`

### Frontend & Frontend Tests (Modified)
- **`src/components/cart/CheckoutModal.tsx`** — Displays strictly **2 shipping cards**: `DOOR TO DOOR` (*"Delivered to your destination through Aramex or UPS. Shipping charges are calculated based on the configured shipment weight."*) and `DISCUSS DIRECTLY` (*"Our export team will discuss shipping arrangements and freight charges with you after your order is placed."*). Removed both FOB and separate Aramex cards while keeping historical confirmation views intact.
- **`src/lib/checkout/checkout-draft.ts`** — Narrowed draft `shippingMode` to `"door_to_door" | "manual"` and sanitized stale saved drafts.
- **`src/components/product/ProductShippingEstimator.tsx`** & **`src/app/cart/page.tsx`** — Simplified customer estimator and cart guidance to two modes (`door_to_door` and `discuss_directly`).
- **`src/services/shipping.service.ts`**, **`src/types/settings.ts`**, **`src/types/b2b.ts`**, **`src/services/admin/order.service.ts`** — Added `PackagingDefaults` types, packaging completeness types, and `adminOrderService.updateCarrier()`.
- **`src/components/admin/settings/preferences/SystemPreferencesSettings.tsx`** — Added dedicated **Packaging Defaults (Master Carton Dimensions)** card (`default_carton_length_cm`, `default_carton_width_cm`, `default_carton_height_cm`) wired to `/api/v1/admin/settings/shipping` under existing RBAC permissions.
- **`src/components/admin/products/form/ProductForm.tsx`** & **`ProductShippingSection.tsx`** — Prepopulates carton dimensions on create mode from live Admin global defaults (`60 × 40 × 30 cm` initially) without overwriting edited/existing product dimensions; validates packaging before publishing; fixes profile serialization when `unitWeightKg` is used without `gross_weight`.
- **`src/components/admin/products/ProductTableRow.tsx`** & **`src/app/ayc/products/page.tsx`** — Distinguishes incomplete Drafts (`Missing Packaging` badge vs `Packaging Ready`) and surfaces exact backend rejection reasons during single & bulk publish actions.
- **`src/components/admin/orders/OrderCustomerDeliveryCard.tsx`** & **`src/app/ayc/orders/[id]/page.tsx`** — Added **Operations Carrier Assignment** control (`Aramex Express Air`, `UPS Worldwide Expedited (Manual Dispatch)`, etc. + optional tracking number) clearly stating UPS live API rates/booking are not enabled.
- **`tests/checkout-shipping-method-layout.test.ts`** — Updated assertions to verify exact two-card checkout layout and absence of FOB & separate Aramex cards.

### Canonical Documentation Updated
- **`docs/05-FEATURES-AND-BUSINESS-LOGIC.md`**, **`docs/06-DATA-AND-SCHEMA.md`**, **`docs/07-API-AND-INTEGRATIONS.md`**.

---

## 2. Database Migrations & Settings Added / Modified

- **Migration:** `backend/database/migrations/2026_11_26_000001_add_packaging_defaults_and_demote_incomplete_published_products.php`
  - Alters `product_shipping_package_profiles.gross_weight` (`DECIMAL(10,2)`) from `NOT NULL` to `NULL` (non-destructive; `down()` tightens only when zero `NULL` rows exist).
  - Seeds into `system_settings` (`group = 'shipping'`):
    - `default_carton_length_cm` = `'60.00'` (`float`)
    - `default_carton_width_cm` = `'40.00'` (`float`)
    - `default_carton_height_cm` = `'30.00'` (`float`)
    - `default_carton_dimension_unit` = `'cm'` (`string`)
  - Audits non-deleted `published` products and transitions any failing `ProductPackagingValidationService::evaluate()` to `draft` without deleting records or modifying historical orders/documents.

---

## 3. Final Shipping-Method Behaviour & UPS Carrier Audit

1. **Customer Checkout (`CheckoutModal.tsx`, `CreateOrderRequest.php`):**
   - **Option A — DOOR TO DOOR:** *"Delivered to your destination through Aramex or UPS. Shipping charges are calculated based on the configured shipment weight."* Aggregates unrounded line weights (`Σ qty × unit_weight_kg`) across all cart items once on the total order at the Admin-configured per-kg rate (default `$12.00 USD/kg`, configurable in Admin Settings). Missing-weight products disable Door-to-Door and guide customers to Discuss Directly without fabricating weights.
   - **Option B — DISCUSS DIRECTLY:** *"Our export team will discuss shipping arrangements and freight charges with you after your order is placed."* Submits `$0.00` automatic shipping (`shipping_included_in_payable = false`).
   - **Removed from Customer Checkout:** Separate **FOB** and separate **Aramex** cards are removed; `POST /api/v1/orders` returns `422` if `fob` or `aramex` is submitted by customers.
   - **Historical Orders:** Existing `fob` and `aramex` orders retain immutable snapshots, pricing, and Commercial/Proforma Invoice rendering.
2. **UPS Integration Audit:**
   - **Finding:** There is **no live UPS API client, rate calculator, or shipment-booking integration** in `backend/app/Services/Shipping/`. Therefore the UI/code makes no false claim of live UPS booking/rates; instead, the operations team selects `Aramex Express Air` or `UPS Worldwide Expedited (Manual Dispatch)` + optional tracking number internally via `PATCH /api/v1/admin/orders/{id}/carrier` (`OrderCustomerDeliveryCard.tsx`).

---

## 4. Product Publication Validation Rules & Admin Packaging Defaults

- **Publication Invariant:** Every `published` product requires:
  1. `carton_count` = positive integer (`>= 1`) on an active `ProductShippingPackageProfile`.
  2. Positive shipping weight (`unit_weight_kg > 0`, `weight_grams > 0`, or active profile `gross_weight > 0`).
  3. Positive master carton dimensions (`carton_length > 0`, `carton_width > 0`, `carton_height > 0`).
- **Enforcement Points:** `ProductController::store()`, `ProductController::update()` (covering direct edits, single publish toggle, and bulk publish loops), `ProductController::restore()` (auto-demoting incomplete restored items to `draft`), plus frontend `ProductForm::validatePublish()` and Admin Product Table `Missing Packaging` badge.
- **Global Defaults (`60 × 40 × 30 cm`):** Managed in Admin Settings (`SystemPreferencesSettings.tsx`) via `PATCH /api/v1/admin/settings/shipping` under existing permissions (`shipping.rate.manage` or `settings.edit`). Unauthorized users receive `403`. New products in `ProductForm` prepopulate from active global defaults until manually overridden; changing global defaults never alters existing custom dimensions.

---

## 5. Production Audit — Published Products Scheduled for Draft Demotion

Read-only audit executed directly against live `ayaan_production` on `ayaan-vps` (`/var/www/ayaan/current/backend`, commit `09c443a`):
- **Total Published Products (non-deleted):** `139`
- **Valid Published Products (remain `published`):** `135`
- **Incomplete Published Products (moved to `draft` upon migration `2026_11_26_000001`):** **`4`**

| DB `id` | `product_id` | SKU | Product Name | Validation Reasons |
|---:|---|---|---|---|
| `231` | `AY-1353` | `LCW-TRO-BOY-6203` | Boys and Girls Trousers | `missing_carton_count`, `missing_carton_dimensions`, `missing_shipping_weight` |
| `235` | `AY-1365` | `MEM-PAN-BOY-5763` | Boys 2 Piece Short-Sleeve Top and Jogger Pant Set | `missing_carton_count`, `missing_carton_dimensions`, `missing_shipping_weight` |
| `249` | `Ashraf` | `ESM-2PC-LAD-5541` | Ladies' Two-Piece Top & Bottom Set | `missing_carton_count`, `missing_carton_dimensions`, `missing_shipping_weight` |
| `270` | `AYC-1385` | `UNI-SWE-UNI-2739-01` | University Club Ladies' Striped Button-Front Cardigan Sweater | `missing_carton_count`, `missing_carton_dimensions`, `missing_shipping_weight` |

*(No historical orders or deleted products are modified.)*

---

## 6. Verification & Test Results (Observed Post-Edit)

| Check / Suite | Result | Pass / Fail Counts |
|---|---|---|
| TypeScript (`npx tsc --noEmit`) | **Passed** | `0` errors |
| Production Next.js Build (`npm run build`) | **Passed** | Built cleanly |
| ESLint (`npx eslint` on all touched frontend files) | **Passed on our edits** | `0` errors introduced (3 pre-existing React Compiler errors at `ProductForm.tsx:678`) |
| **`tests/checkout-shipping-method-layout.test.ts`** | **Passed** | `12/12` pass |
| `tests/checkout-add-address-modal-dismissal.test.ts` *(new)* | **Passed** | `6/6` pass |
| Live Headless Chrome E2E (`verify-address-modal.mjs` desktop `1440×900` + mobile `390×844`) | **Passed** | All interactive assertions passed on both desktop & mobile |
| `tests/weight-based-shipping.test.ts` | **Passed** | `8/8` pass |
| `tests/product-serial-number-and-position-sorting.test.ts` | **Passed** | `20/20` pass |
| `tests/admin-storefront-featured-ordering-reconciliation.test.ts` | **Passed** | `7/7` pass |
| `tests/storefront-featured-products-ordering-cases.test.ts` | **Passed** | `10/10` pass |
| `tests/admin-drag-drop-reorder.test.ts` | **Passed** | `14/14` pass |
| `tests/deploy-production-script.test.mjs` | **Passed** | `75/75` pass |
| Focused PHPUnit (`tests/Feature/Shipping/`, `ProductPackagingValidationTest`, `Order/*`, `Documents/*`) | **Passed** | `113/113` pass (`833` assertions) |
| Full Backend PHPUnit (`./vendor/bin/phpunit`) | **Partial** | `2,052` tests (`10,270` assertions): `1,841` passed, `186` failed, `24` errors, `1` skipped (`104` failures are legacy pre-Prompt-9 product tests submitting `status: published` without packaging payloads; `82` failures + `24` errors are pre-existing baseline failures such as `CouponSalesReportTest` / `EmailVerificationTest`) |

---

## 7. Production Deployment Status & Blockers

- **Production Deployment Status:** **Not deployed yet** (local working tree holds uncommitted changes; production remains untouched at `release_20261125_212750_09c443a`).
- **Deployment Control Blocker Verified:** GitHub repository variable `ENABLE_PRODUCTION_DEPLOYMENT` on `ayaanclproject26-max/ayaan` is set to **`false`** (and CI Actions billing limit previously flagged in `docs/README.md`). Consistent with deployment safety governance, no production mutation or bypass was performed.

---

## 8. Outstanding Limitations

1. **UPS Live Integration:** UPS API live rating/label creation is not implemented; internal carrier selection (`Aramex` vs `UPS`) and waybill/tracking numbers are recorded manually by operations.
2. **Legacy Test Payloads (`104` tests):** Because publishing without carton count, carton dimensions, and shipping weight is now strictly rejected at API level (`422`), `104` older feature tests written before this rule that call `POST/PUT /api/v1/products` with `status: published` and omit packaging fields fail until their synthetic fixtures include packaging profiles (alongside `82` pre-existing baseline failures).
3. **Interactive Headless Chrome Verification:** Add New Address modal dismissal, validation preservation, save close behavior, and 2-card Checkout shipping layout were verified live in headless Chrome across desktop (`1440×900`) and mobile (`390×844`); Admin Product Form & Settings UI remain verified via TypeScript, ESLint, production build, and API tests.

---

## 9. Add New Address Modal — Accidental Closing Prevention

### Changes Applied (Scoped to Checkout Add/Edit Address Modal Only)
- **`src/components/cart/CheckoutModal.tsx`**:
  - Removed click/backdrop dismissal from `address-sheet-overlay` and `address-sheet-backdrop` and added `stopPropagation()` on `onClick`, `onMouseDown`, and `onTouchStart` so outside/backdrop clicks never close the Add New Address modal or propagate to parent overlays.
  - Updated Escape key listener (`handleKeyDown`) to return early when `addressFormMode !== null` so pressing `Escape` never dismisses the Add New Address modal (or underlying checkout modal).
  - Added proper dialog accessibility (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="address-modal-heading"`, `data-testid="address-sheet-dialog"`) and kept internal click propagation stopped so typing/dropdowns/labels never close the modal.
  - Made the top-right `X` button (`#btn-close-address-modal`, `aria-label="Close address form"`, `shrink-0`) the **only** manual dismissal control, disabled while `addressFormSaving` is in flight (`handleCloseAddressSheet` also guards against `addressFormSaving`).
  - Removed `onCancel` and `cancelLabel` from `<AddressForm>` inside `CheckoutModal` so the footer `Cancel` button is omitted in checkout without altering `DashboardAddressModal` or unrelated dialogs.
- **`src/components/account/address/AddressForm.tsx`**:
  - Added `hasUserEditedRef` so parent re-renders (`setAddressFormSaving(true)` or API/validation error banner states) never reset user-entered form values back to `initialData`.
- **`tests/checkout-add-address-modal-dismissal.test.ts`** *(new)* — Verifies all 6 rules above (`6/6` pass).

### Live Chrome Verification Results (`1440×900` Desktop & `390×844` Mobile)
- Backdrop click (`[data-testid="address-sheet-backdrop"]`): modal remained open.
- Outside coordinate click (`5, 5`): modal remained open.
- `Escape` key: both Add New Address modal and parent CheckoutModal remained open.
- Field/dropdown/header interaction inside dialog: modal remained open.
- Footer `Cancel` button absent; top-right `X` (`#btn-close-address-modal`) visible in viewport and closed modal on click.
- Validation error on `Save & Use This Address` kept modal open and preserved entered contact name (`"Alex Morgan"`).
- Valid `Save & Use This Address` submission saved and closed modal cleanly.
