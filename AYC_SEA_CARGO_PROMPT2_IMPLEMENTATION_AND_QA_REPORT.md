# AYAAN CLOTHING — PROMPT 2: SEA CARGO PRICING, ADMIN INTEGRATION, STOREFRONT WIRING & QA REPORT

**Status**: Implementation & Local QA Complete (Ready for Prompt 3 Push & Deployment)  
**Deployment Scope Guard**: Zero `git push`, zero PR/merge operations, and zero SSH or production VPS/DB mutations were executed during this phase.

---

## Section A — Architecture & Data Flow

**Door-to-Door by Sea Cargo (`sea_cargo`)** uses an **independent per-piece pricing model**, isolated from both **Door-to-Door by Courier (`door_to_door`)** and **FOB (`fob`)**:

1. **Resolution Priority (Strictly Independent Channel)**:
   1. **Active Country Rate Override**: `product_shipping_country_rates.sea_cargo_price_usd > 0` (`is_active = true`) matching the ISO-2 country code.
   2. **Product Default Rate Fallback**: `products.shipping_sea_cargo_default_usd > 0` when no active country-specific Sea Cargo rate exists.
   3. **Unavailable**: If neither exists (or values are missing/`null`), Sea Cargo is marked `Unavailable` for that product and country (`null` rate) and cannot be selected or checked out.
2. **Strict Positive Constraint (`> 0`)**:
   - Unlike Courier (`door_to_door >= 0`, which preserves explicit `$0.00` free-shipping test/business behavior), Sea Cargo strictly requires values **`> 0`**.
   - Zero, negative, empty, or non-numeric Sea Cargo inputs are rejected at the PostgreSQL `CHECK` constraint layer, Laravel request validation (`gt:0`), and normalized resolvers (`parsePositiveRate` / `parsePositiveShippingRate`).
   - Missing/`null` rates are never coerced to `$0.00`.
3. **No Weight / CBM Multiplication & No Cross-Channel Leakage**:
   - Sea Cargo totals equal `per_piece_rate_usd * quantity`, calculated once per cart/order line without multiplying by carton weight or CBM.
   - Product carton weight (`kg`) and CBM remain physical packaging/logistics metadata only.
   - Configuring Courier or FOB rates never enables Sea Cargo, and vice versa. Shared rows in `product_shipping_country_rates` hold independent nullable columns (`door_to_door_price_usd` and `sea_cargo_price_usd`), so editing or clearing one channel never overwrites or removes the other.
4. **Alias Disambiguation (`normalizeMethod` / `normalizeCustomerPerPieceShippingMethod`)**:
   - Sea Cargo aliases (`sea_cargo`, `door_to_door_sea_cargo`, `door to door by sea cargo`, etc.) are checked **before** `door_to_door` aliases so `"Door-to-door by Sea Cargo"` never collides with `"Door-to-door by Courier"`.

---

## Section B — Database & Backend Changes (`Laravel 13 / PHP 8.4 / PostgreSQL 16`)

### 1. Schema & Models
- **`backend/database/migrations/2026_11_28_000001_add_sea_cargo_shipping_pricing_schema.php`**
  - Adds nullable `DECIMAL(18,8)` `shipping_sea_cargo_default_usd` to `products`.
  - Adds nullable `DECIMAL(18,8)` `sea_cargo_price_usd` to `product_shipping_country_rates`.
  - Enforces database-level positive check constraints:
    - `chk_products_positive_sea_cargo_default` (`shipping_sea_cargo_default_usd IS NULL OR shipping_sea_cargo_default_usd > 0`)
    - `chk_pscr_positive_sea_cargo` (`sea_cargo_price_usd IS NULL OR sea_cargo_price_usd > 0`)
  - Includes reversible `down()` dropping constraints and columns cleanly.
  - Verified against local `ayaan_testing`: `php artisan migrate --env=testing --force` (`19.95ms DONE`).
- **`backend/app/Models/Product.php`**: Added `'shipping_sea_cargo_default_usd'` to `$fillable` and `'decimal:8'` cast. `scopeShippingFeePending` remains untouched.
- **`backend/app/Models/ProductShippingCountryRate.php`**: Added `'sea_cargo_price_usd'` to `$fillable` and `'decimal:8'` cast.

### 2. Services, Resources & Controllers
- **`backend/app/Services/Shipping/ProductShippingPricingService.php`**:
  - Added `MODE_SEA_CARGO = 'sea_cargo'` and `'SEA CARGO'` label/carrier mapping.
  - Updated `normalizeMethod` (Sea Cargo aliases prioritized before Courier `door_to_door`).
  - Added `parsePositiveRate` (`> 0`) alongside courier's `>= 0` parser.
  - Parameterized `resolveProductRate` for independent channel lookups (`door_to_door`, `sea_cargo`, `fob`).
  - Extended `evaluateProductDefaults`, `calculateOrderShipping`, and `buildQuoteSummary` (returning all 3 modes including `$modes[self::MODE_SEA_CARGO]`).
- **`backend/app/Services/Catalog/ProductPackagingValidationService.php`**: Added `has_sea_cargo_pricing`, `has_sea_cargo_default`, `has_country_sea_cargo_override`, and `sea_cargo_default_usd` to `evaluate()` without modifying `missing_fields` publish readiness blockers.
- **`backend/app/Http/Resources/Api/V1/ProductResource.php` & `CartItemResource.php`**:
  - Exposed positive `shipping_sea_cargo_default_usd` / `shippingSeaCargoDefaultUsd`, `has_sea_cargo_pricing` / `hasSeaCargoPricing`, and `sea_cargo_price_usd` / `seaCargoPriceUsd` on `shipping_country_rates`.
  - Filters active `shipping_country_rates` where either `door_to_door_price_usd !== null` OR `sea_cargo_price_usd > 0`.
- **`backend/app/Http/Controllers/Api/V1/ProductController.php` & `backend/routes/api.php`**:
  - Extended `store()` and `update()` validation (`shipping_sea_cargo_default_usd` `gt:0`, `shipping_sea_cargo_country_rates`), RBAC checks (`product.edit|product.shipping_profile.manage|product.pricing.manage`), `normalizeShippingPricingInputs`, `extractValidatedCountryRates`, `syncCountryShippingRates`, and publish-readiness `$validatedCountryRates['rows'] ?? []` passing.
  - Added RBAC-protected REST endpoints with `CatalogCacheService::invalidateProduct($product)`:
    - `GET /api/v1/products/{id}/sea-cargo-rates`
    - `PUT /api/v1/products/{id}/sea-cargo-rates`
    - `PUT /api/v1/products/{id}/sea-cargo-rates/{countryCode}`
    - `DELETE /api/v1/products/{id}/sea-cargo-rates/{countryCode}` (`countryCode='default'` clears the product default rate without removing country overrides).
- **`backend/app/Http/Controllers/Api/V1/ShippingController.php`, `CartController.php`, `OrderController.php`, `CreateOrderRequest.php`, `OrderCalculationService.php`**:
  - Enabled `sea_cargo` across `/cart/items`, `/cart/{id}`, `/shipping/quote` (3 `$quotes` entries), `/checkout/validate`, `POST /orders`, plus public lookup endpoints `GET /api/v1/shipping/rate` and `GET /api/v1/products/{slugOrId}/shipping-rate`.
  - Server calculates `shipping_cost`, `shipping_rate_per_piece_usd`, and `shipping_line_total_usd` authoritatively from database configuration (tampered client `shipping_cost` payloads are ignored), storing an immutable snapshot on order creation.

### 3. Commercial PDF Documents & Transactional Emails
- **`backend/app/Models/Order.php`**, **`OfferSheetService.php`**, **`ProformaInvoiceService.php`**, **`CommercialInvoiceService.php`**:
  - Guarded legacy Akij Logistics (`Chattogram Sea Port`) substring check (`stripos($shippingMethod, 'Sea') !== false`) so per-piece orders with `sea_cargo` under `per_piece_product` remain classified as Door-to-Door Sea Cargo rather than misclassified as port-based Akij Logistics.
- Updated PDF & email templates:
  - `backend/resources/views/pdf/commercial-invoice.blade.php`
  - `backend/resources/views/pdf/proforma-invoice.blade.php`
  - `backend/resources/views/emails/orders/order-confirmation.blade.php`
  - `backend/resources/views/emails/orders/order-confirmation-text.blade.php`

---

## Section C — Admin Configuration & Usage Instructions

- **`src/components/admin/products/form/ProductShippingPricingSection.tsx`** & **`ProductForm.tsx`**:
  - Replaced mixed shipping inputs with two visually distinct panels:
    1. **Door-to-Door Courier**: Existing default rate (`>= 0`) and country override table (`USD / pc`), preserved untouched.
    2. **Sea Cargo Shipping Pricing**: Dedicated default Sea Cargo rate field (`> $0.00`) with a **Clear** button, inline validation rejecting `<= 0`, and an independent searchable country override table using `SearchableCountryCombobox`.
  - Removing a country from either panel only clears that channel's rate on shared rows in `product_shipping_country_rates` and drops the row only when both channels become `null`.
  - Added Sea Cargo state initialization, edit-mode API rehydration, validation error clearing, and payload mapping (retaining Sea-Cargo-only countries even when Courier is empty).
  - Existing prop contract for Door-to-Door Courier remains backward-compatible (`seaCargoDefaultUsd` and `onSeaCargoDefaultChange` are optional props).

---

## Section D — Storefront, Cart, Checkout & Edge Case Behavior

1. **Product Detail Page (`ProductShippingEstimator.tsx` & `src/app/products/[slug]/ProductDetailView.tsx`)**:
   - Connected `#seaCard` to `resolveProductPerPieceShippingRate(product, "sea_cargo", activeCountryCode)`.
   - Removed all `"Pending setup"` copy across source and estimators.
   - Displays `Available` (teal active highlight when selected) or `Unavailable` (disabled card when unconfigured).
   - Shows per-piece rate (e.g., `$1.10 / pc`), quantity-multiplied shipping total, product + shipping total, and `#shippingLabel` `"Door-to-door sea cargo cost"` updating `#grandTotal` dynamically across **MOQ**, **Bulk** (rounding `bulk_threshold` up to exact MOQ multiples), and **Full Stock** tiers.
   - Changing destination to an unsupported country automatically falls back from `sea_cargo` to `fob` cleanly without stale totals.
   - Preserves 3-way arrow keyboard navigation across `#courierCard`, `#seaCard`, and `#fobCard`.
2. **Cart, MiniCart, Checkout & Dashboard**:
   - **`src/types/index.ts`**, **`src/types/b2b.ts`**, **`src/lib/shipping-calculator.ts`**, **`src/lib/checkout/checkout-draft.ts`**, **`src/services/{product,shipping,cart}.service.ts`**, **`src/lib/pdf-generator.ts`**: Full type, normalization, cart item reconciliation (`door_to_door` vs `sea_cargo` vs `fob` item keys), and PDF generation support.
   - **`src/app/cart/page.tsx`**: Supports 3-mode radiogroup (`DOOR TO DOOR`, `SEA CARGO`, `FOB`) and consolidated multi-line Sea Cargo estimate summaries.
   - **`src/components/cart/MiniCart.tsx`**: Displays compact `SEA CARGO` pill badge with destination ISO code and per-piece rate (e.g., `SEA CARGO · DE ($0.80/pc)`).
   - **`src/components/cart/CheckoutModal.tsx`**: Renders `#shipping-option-sea-cargo` (`SEA CARGO` / `Door-to-Door by Sea Cargo`) alongside `#shipping-option-door-to-door` and `#shipping-option-fob` without any `"Discuss Directly"` copy.
   - **`src/app/dashboard/orders/[id]/page.tsx`**: Displays buyer order shipping details accurately for Sea Cargo orders.

---

## Section E — Verification Results & Legacy PDP Test Audit (Prompt 2 Section 10)

### 1. Verified Test Suites & Build Gates Executed After Final Edits

| Suite / Command | Result | Scope & Notes |
|---|---|---|
| `cd backend && ./vendor/bin/phpunit tests/Feature/Shipping/` | **49 passed, 0 failed** (632 assertions, 12.0s) | All 12 Shipping feature test files including `SeaCargoShippingPricingTest.php`, `ProductSpecificShippingPricingTest.php`, `ShippingQuoteTest.php`, `ShippingProviderTest.php`, `FobDiscussDirectlySimplificationTest.php`, `CartCheckoutShippingReconciliationTest.php`, `ShippingPrecisionCountryPersistenceAndConditionalMethodsTest.php`, and 5 others. |
| `cd backend && ./vendor/bin/phpunit` (full backend) | **1900 passed, 185 failed, 1 skipped** (2,113 total tests, 11,354 assertions, 288.4s) | **Zero** failures in `Tests\Feature\Shipping\*`. The 185 failures are pre-existing across unrelated `Catalog/`, `Product/`, `Admin/`, `Rbac/`, `Auth/`, `B2b/`, `Documents/` suites (e.g., fixtures missing mandatory carton dimensions/weight, coupon RBAC 403s, date/email string assertions, DomPDF assertions, and `WholesaleTierPricingConsistencyTest::test_order_calculation_service_accepts_authoritative_prices` invoking `calculate()` without a shipping method). |
| `npx tsc --noEmit` & `npx eslint` (15 modified frontend files) | **Passed — 0 errors** | 589 pre-existing warnings (`@typescript-eslint/no-explicit-any` and pre-existing unused symbols). |
| `npm run build` | **Passed — Exit 0** (71/71 static/SSR routes built) | Production Next.js 16.3.2 (Turbopack) build completed cleanly. |
| `npx tsx tests/sea-cargo-shipping-pricing.test.ts` | **7 passed, 0 failed** | Normalization, `<= 0` rejection vs D2D `$0`, 10 resolver matrix cases, cart reconciliation, Admin UI, PDP estimator, Cart/MiniCart/Checkout wiring. |
| `npx tsx tests/sea-cargo-pdp-and-admin-e2e.test.ts` | **Passed — Exit 0** | Real headless Chrome + mock API + `next dev` covering Product A/B/C, MOQ/Bulk/Full Stock switches, US override -> DE default fallback, 3-method toggle, Add to Cart payload (`shipping_method: 'sea_cargo'`, `country_code: 'DE'`), Cart page, `#shipping-option-sea-cargo` CheckoutModal, and 5 responsive viewports. |
| `npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` | **Passed — Exit 0** | Confirms zero regressions in Prompt 1 PDP geometry, Courier, FOB, and mobile sticky layout parity. |
| `npx tsx tests/admin-shipping-country-combobox.test.ts` | **4 passed, 0 failed** | Searchable country combobox filtering and independent channel preservation. |
| `npx tsx tests/product-specific-shipping-pricing.test.ts` | **6 passed, 0 failed** | Existing Door-to-Door / FOB per-piece rules verified intact. |
| `npx tsx tests/fob-discuss-directly-simplification.test.ts` | **4 passed, 0 failed** | Verified `"Discuss Directly"` remains absent across all UI and PDFs. |
| `npx tsx tests/admin-below-moq-readiness-and-shipping-fee-pending.test.ts` | **7 passed, 0 failed** | Below-MOQ readiness & `SHIPPING FEE PENDING` KPI regression check. |
| `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | **20 passed, 0 failed** | `AGENTS.md` required sorting regression check. |
| `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` | **7 passed, 0 failed** | `AGENTS.md` required featured ordering reconciliation check. |
| `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | **10 passed, 0 failed** | `AGENTS.md` required storefront ordering check. |
| `npx tsx tests/admin-drag-drop-reorder.test.ts` | **14 passed, 0 failed** | `AGENTS.md` required drag-and-drop reorder check. |
| `node --test tests/deploy-production-script.test.mjs` | **75 passed, 0 failed** | `AGENTS.md` required deployment safety suite (`75` tests; previously summarized as 55 in older docs, now 75 tests). |

### 2. Legacy PDP & Pre-Prompt-1 Test Audit (Prompt 2 Section 10)
All 13 legacy PDP / audit test scripts were inspected and honestly classified (none silently weakened or fudged):
1. **Updated to Current Architecture (Prompt 1/2 Contract)**:
   - `tests/admin-shipping-country-combobox.test.ts` — Updated to assert two separated shipping channel sections without FOB column; passing `4/4`.
   - `tests/product-specific-shipping-pricing.test.ts` — Verified compatible with 3-channel normalization (`door_to_door`, `sea_cargo`, `fob`); passing `6/6`.
   - `tests/fob-discuss-directly-simplification.test.ts` — Verified compatible with active Sea Cargo card state; passing `4/4`.
2. **Retained Unmodified — Superseded by Prompt 1 (`ADD TO CART .html`) Layout**:
   - The following 10 static-markup / Tailwind tests fail intentionally because Prompt 1 replaced the older Tailwind layout (`<CommerceSectionHeader`, `<QuantityStepper>`, `LEVEL 2`, `sm:grid-cols-2`, absent `/ pc`) with `.pdp-ref` semantics (`ProductReferenceGallery`, `pdp-reference.css`, `#moqCard`/`#bulkCard`/`#fullCard`, `.ship-options`):
     - `tests/product-detail-ui-hierarchy.test.ts`
     - `tests/product-detail-refinement.test.ts`
     - `tests/storefront-pdp-and-pricing-refinement.test.ts`
     - `tests/product-detail-simplified-commerce-and-logistics.test.ts` (Suites 1–3 fail on old JSX tags; calculation Suites 4–5 pass)
     - `tests/product-gallery-4-5-size-and-overlays.test.ts`
     - `tests/simplify-product-detail-price-header.test.ts`
     - `tests/pricing-heading-and-typography-increase.test.ts`
     - `tests/product-page-shipping-estimator-redesign.test.ts`
     - `tests/pdp-shipping-method-cards-and-carrier-logos.test.ts`
     - `tests/dynamic-product-specification-boxes.test.ts`
   - `tests/browser-pdp-shipping-method-cards.test.ts`: Retained unmodified; expects old `rgb(255, 255, 255)` selected card background instead of Prompt 1's `#f0f7ff`.
   - `tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`: Passes `5/6`; Test 2 fails only on static-SSR (`renderToStaticMarkup`) expecting `Lebanon (LB)` from `localStorage` and old `$3.35` unit price (Prompt 1 moved `localStorage` sync into client `useEffect` to prevent SSR hydration mismatch; browser header sync is verified in live E2E).
3. **Pre-Existing Audit Failure (Unrelated to Sea Cargo)**:
   - `tests/phase4-final-audit-consistency.test.ts`: Passes `11/12`; Suite 3 fails on pre-existing client-side jsPDF OfferSheet buffer string check (`output.includes("Ayaan Verified Exporter Ltd") || output.length > 5000`), while PI & CI checks pass.

---

## Section F — Visual Verification Across 5 Viewports

All five responsive Sea Cargo PDP captures were generated via headless Chromium and inspected directly via `read_file`:

- **`1440px`** (`/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/sea_cargo_pdp_1440.png`): Unobstructed 2-column layout, US destination selected, `#seaCard` selected in teal styling with `Available`, `$1.10 / pc`, `$220.00` Sea Cargo total (`200 pcs`), `$1,220.00` order total, summary label `"Door-to-door sea cargo cost"`, `0px` horizontal overflow.
- **`1280px`** (`/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/sea_cargo_pdp_1280.png`): Unobstructed desktop layout with `Germany (DE)` fallback active (`$0.80 / pc`, `$160.00`, `$1,160.00`), `"Product default sea cargo rate; final destination quote is confirmed separately."`, Courier at `$2.50 / pc`, `0px` horizontal overflow.
- **`850px`** (`/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/sea_cargo_pdp_850.png`): Clean 1-column tablet stack, crisp card proportions and footer layout, `0px` horizontal overflow.
- **`480px`** (`/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/sea_cargo_pdp_480.png`) & **`375px`** (`/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/sea_cargo_pdp_375.png`): Clean mobile stack with `0px` horizontal overflow and readable Sea Cargo active border/pricing rows. Note: In headless Chromium `fullPage: true` captures, the sticky `.action` button row (`position: sticky; bottom: 0` from Prompt 1's responsive stylesheet) stitches at viewport bottom height (`y = 844px` / `812px`) across the top of the price summary box; in normal viewport scrolling it remains pinned cleanly to the bottom of the screen.

---

## Section G — Outstanding Work & Environment Notes

- No open Sea Cargo implementation gaps remain.
- Local PostgreSQL 16 service was started under `~/.local/var/postgres` (`ayaan_testing`) to run migrations and PHPUnit verification locally.
- Pre-existing unrelated dirty working-tree modifications from earlier tasks (e.g., `AdminPagination.tsx`, `ProductTableRow.tsx`, prior QA reports) were left untouched.

---

## Section H — Prompt 3 Deployment & Release Readiness

- **Migration Readiness**: `2026_11_28_000001_add_sea_cargo_shipping_pricing_schema.php` uses strictly nullable columns (`DECIMAL(18,8)`) and additive `CHECK` constraints (`NULL OR > 0`), making zero-downtime deployment safe alongside atomic `/var/www/ayaan/current` switching. Existing products without Sea Cargo values naturally stay `Unavailable` until admins configure defaults or country rates.
- **Safety State Verified**: Zero `git push`, zero PRs, and zero remote SSH commands executed in Prompt 2. Codebase and tests are verified and ready for Prompt 3 commit, push, GitHub Actions CI, and authorized Hostinger VPS deployment (`200.97.169.230`).
