> **UI Label Update (`2026-11-27` — PR `#81` / `e030d485` / `release_20261127_091651_e030d48`):** Customer-facing shipping selectors (PDP, Cart, Mini-Cart, Checkout Modal, Customer Order Summary) and new FOB quote/document labels have been simplified from `FOB — DISCUSS DIRECTLY` / `FOB — Discuss Directly` to **`FOB`** with short description **`International shipping arranged by buyer.`** while preserving the underlying buyer-arranged (`$0.00`, `shipping_included_in_payable = false`) pricing behavior, internal `'fob_discuss_directly'` identifier, and historical orders unchanged. See [`PRODUCT_SPECIFIC_SHIPPING_PRICING_IMPLEMENTATION_REPORT.md` §15](PRODUCT_SPECIFIC_SHIPPING_PRICING_IMPLEMENTATION_REPORT.md).

# AYAAN CLOTHING — `FOB — DISCUSS DIRECTLY` Shipping Simplification Implementation & Production Release Report

**Date:** `2026-11-27`  
**Pull Request:** [`ayaanclproject26-max/ayaan#79`](https://github.com/ayaanclproject26-max/ayaan/pull/79)  
**Merged `origin/main` Commit SHA:** `3a2b57458450eabbf134971a7a1273917206eebd` (implementation commit `a74068f8`)  
**Production Release Activated (`ayaan-vps`):** `release_20261127_081755_3a2b574` (`/var/www/ayaan/current`)  
**Supersedes FOB Pricing Portions Of:** [`PRODUCT_SPECIFIC_SHIPPING_PRICING_IMPLEMENTATION_REPORT.md`](PRODUCT_SPECIFIC_SHIPPING_PRICING_IMPLEMENTATION_REPORT.md)

---

## 1. Executive Summary

This release simplifies the AYAAN CLOTHING customer and admin shipping workflow so that **Door-to-Door** is the sole AYAAN-priced shipping method (via product-specific USD/piece rates and ISO-2 country overrides with `DECIMAL(18,8)` precision), while **FOB** is standardized as an always-available, non-priced, buyer-arranged option labeled **`FOB — DISCUSS DIRECTLY`**.

Key behavioral guarantees delivered across Admin, Storefront PDP, Cart, Checkout, Order Creation, API Resources, Commercial Documents, and Email templates:

1. **Strictly Two Customer-Facing Shipping Options:**
   - **Option A — `DOOR TO DOOR`:** Description `"Delivered to your destination by Aramex or UPS."` Displays Aramex and UPS vector logos (`/brands/aramex.svg`, `/brands/ups.svg`), uses exact Door-to-Door country override → product default resolution, and preserves up to 8-decimal precision (`$0.00032`, `$0.00001`, `$0.00000125`).
   - **Option B — `FOB — DISCUSS DIRECTLY`:** Card title `FOB — DISCUSS DIRECTLY`. Storefront PDP description: `"International shipping is arranged by the buyer. Our export team can discuss the arrangements with you."` Checkout description: `"International shipping is arranged by the buyer. Contact our export team to discuss shipping arrangements."` Supporting caption: `"Freight arranged separately by the buyer."` Renders zero courier logos, calculates zero FOB shipping fee (`shipping_cost = 0`, `shipping_included_in_payable = false`), and leaves `Estimated Unit Price = Product Unit Price` and `ESTIMATED FOB TOTAL = Merchandise Subtotal`.
   - No 3rd `"Discuss Directly"` card/method is ever offered on storefront selectors or checkout.
2. **Conditional Disabled State for Unpriced Door-to-Door Products:**
   - **Both** Door-to-Door product default (`shipping_door_to_door_default_usd`) and country overrides are optional.
   - When a product (or any item in a checkout cart) lacks an active Door-to-Door rate for the destination country, the **`DOOR TO DOOR`** card remains visible in a disabled grey state (`disabled`, `aria-disabled="true"`, `tabIndex={-1}`, `"Unavailable"` badge — no fabricated `$0.00` rate), the notice `"Door-to-Door delivery is not currently available for this product. Choose FOB to discuss shipping arrangements with our export team."` (or cart-wide equivalent in checkout) is shown, and active selection automatically falls back to **`FOB — DISCUSS DIRECTLY`**.
3. **Removed Obsolete FOB Pricing Configuration & Non-Blocking Publish Rules:**
   - Removed Admin product form inputs for Default FOB Price (`shipping_fob_default_usd`) and Country FOB Override (`fob_price_usd`) from `ProductShippingPricingSection.tsx` and `ProductForm.tsx`.
   - Displayed neutral Admin guidance: `"Door-to-Door delivery will be unavailable until a rate is configured. FOB remains available."` and removed misleading `"Setup Required"` badges from `ProductTableRow.tsx`.
   - Missing Door-to-Door pricing **no longer blocks product publishing** (`ProductPackagingValidationService` & `ProductForm`), while mandatory packaging rules (`carton_count >= 1`, `carton_length > 0`, `carton_width > 0`, `carton_height > 0`, `gross_weight > 0 kg`), pricing, and MOQ remain strictly enforced.
4. **Legacy Database & Historical Order Compatibility:**
   - Preserved legacy DB columns (`products.shipping_fob_default_usd`, `product_shipping_country_rates.fob_price_usd`) and existing historical rows without destructive schema drops.
   - `ProductController` rejects FOB-only country override rows (`422`) and sets `shipping_fob_default_usd = null` / `fob_price_usd = null` on new creates/updates; `ProductResource`, `ProductShippingPricingService`, `CartController`, `CartItemResource`, `ShippingController`, `OrderCalculationService`, and `OrderController` mask legacy FOB pricing columns and ignore any pre-existing FOB prices on new quotes, carts, and orders.
   - Historical orders with explicitly persisted `shipping_pricing_model = 'per_piece_product'`, `shipping_delivery_mode = 'fob'`, `shipping_included_in_payable = true`, and `shipping_cost > 0` retain their original totals across `Order::calculateAuthoritativeTotal()`, `ProformaInvoiceService`, `CommercialInvoiceService`, `OfferSheetService`, and email/PDF templates.

---

## 2. Modified & Added File Inventory (`57` Files in PR `#79`)

### Backend (`backend/` — 31 Files)
- **Shipping & Catalog Validation Services:**
  - `app/Services/Shipping/ProductShippingPricingService.php` (`PRICING_MODEL_FOB = 'fob_discuss_directly'`, always-available `$0` FOB resolution/quoting, Door-to-Door-only rate/country resolution, non-blocking `evaluateProductDefaults()`).
  - `app/Services/Catalog/ProductPackagingValidationService.php` (removes `shipping_pricing` publish gate while enforcing carton count, dimensions, and positive gross weight).
- **Controllers, Requests, Models & Resources:**
  - `app/Http/Controllers/Api/V1/ProductController.php`
  - `app/Http/Controllers/Api/V1/ShippingController.php`
  - `app/Http/Controllers/Api/V1/CartController.php`
  - `app/Http/Controllers/Api/V1/OrderController.php`
  - `app/Http/Requests/Order/CreateOrderRequest.php` (accepts normalized `'FOB — DISCUSS DIRECTLY'` alias while continuing to reject legacy `'discuss_directly'`, `'manual'`, `'aramex'`, `'weight_based'`, `'pos_handover'`).
  - `app/Http/Resources/Api/V1/ProductResource.php`
  - `app/Http/Resources/Api/V1/CartItemResource.php`
  - `app/Models/Order.php`
  - `database/factories/ProductFactory.php`
- **Order Calculation, Commercial Documents & Blade Views:**
  - `app/Services/Order/OrderCalculationService.php`
  - `app/Services/Documents/ProformaInvoiceService.php`
  - `app/Services/Documents/CommercialInvoiceService.php`
  - `app/Services/Documents/OfferSheetService.php`
  - `resources/views/pdf/proforma-invoice.blade.php`
  - `resources/views/pdf/commercial-invoice.blade.php`
  - `resources/views/emails/orders/order-confirmation.blade.php`
  - `resources/views/emails/orders/order-confirmation-text.blade.php`
- **Backend Tests (`1` New + `11` Updated):**
  - **New:** `tests/Feature/Shipping/FobDiscussDirectlySimplificationTest.php`
  - **Updated:** `tests/Feature/Catalog/ShippingPricingPublishAndDraftResetTest.php`, `tests/Feature/Order/GuestCheckoutValidationAndDeferredAuthTest.php`, `tests/Feature/Shipping/{Ayc175AndCatalogShippingAuditRegressionTest,CartCheckoutShippingReconciliationTest,Order116AndPackagingCalculationAuditTest,ProductSpecificShippingPricingTest,ShippingPrecisionCountryPersistenceAndConditionalMethodsTest,ShippingProviderTest,ShippingQuoteTest,ShippingSettingsTest,WeightBasedShippingSystemTest}.php`.

### Frontend & Verification (`src/`, `tests/` — 26 Files)
- **Admin Components:**
  - `src/components/admin/products/form/ProductShippingPricingSection.tsx`
  - `src/components/admin/products/form/ProductForm.tsx`
  - `src/components/admin/products/ProductTableRow.tsx`
- **Storefront, Cart, Checkout, Calculator, Services & Types:**
  - `src/components/product/ProductShippingEstimator.tsx`
  - `src/components/cart/CheckoutModal.tsx`
  - `src/components/cart/MiniCart.tsx`
  - `src/app/cart/page.tsx`
  - `src/app/dashboard/orders/[id]/page.tsx`
  - `src/lib/shipping-calculator.ts`
  - `src/lib/checkout/checkout-draft.ts`
  - `src/lib/pdf-generator.ts`
  - `src/services/product.service.ts`
  - `src/services/cart.service.ts`
  - `src/types/index.ts`
  - `src/types/b2b.ts`
- **Frontend & Browser Tests (`1` New + `10` Updated):**
  - **New:** `tests/fob-discuss-directly-simplification.test.ts`
  - **Updated:** `tests/{admin-shipping-country-combobox,browser-admin-shipping-country-combobox,browser-pdp-shipping-method-cards,checkout-shipping-method-layout,pdp-shipping-estimator-header-sync-and-combobox,pdp-shipping-method-cards-and-carrier-logos,product-page-shipping-estimator-redesign,product-specific-shipping-pricing,shipping-precision-conditional-availability,weight-based-shipping}.test.ts`.

---

## 3. Automated Test & Build Verification (Executed Post-Final-Edit on `a74068f8`)

| Check / Suite | Result | Details |
| :--- | :--- | :--- |
| **Backend Targeted Suite (`phpunit`)** | **PASS (`64/64`, `653` assertions)** | Covered `Shipping/*` (including `FobDiscussDirectlySimplificationTest`), `Catalog/ShippingPricingPublishAndDraftResetTest`, `Order/{OrderShippingSnapshot,ShippingCountryValidation,DiscussDirectlyShippingOrder,GuestCheckoutValidationAndDeferredAuth}Test` |
| **TypeScript (`npx tsc --noEmit`)** | **PASS (`0` errors)** | Full workspace typecheck after final `CheckoutModal.tsx` edit |
| **ESLint (`npx eslint ... --quiet`)** | **PASS (`0` errors)** | All `16` touched `.ts`/`.tsx` application & test files |
| **Next.js Production Build (`npm run build`)** | **PASS (`exit 0`)** | Full Turbopack production build (`71` routes cleanly built) |
| **`tests/fob-discuss-directly-simplification.test.ts`** | **PASS (`4/4`)** | Legacy FOB DB/UI ignore, PDP disabled D2D + selected FOB, Checkout/Cart/MiniCart/PDF FOB copy, Admin publish & FOB removal |
| **`tests/product-specific-shipping-pricing.test.ts`** | **PASS (`6/6`)** | Per-piece calculation engine & Door-only country resolution |
| **`tests/shipping-precision-conditional-availability.test.ts`** | **PASS (`5/5`)** | 8-decimal precision (`$0.00032`, `$0.00000125`) & conditional availability |
| **`tests/pdp-shipping-method-cards-and-carrier-logos.test.ts`** | **PASS (`5/5`)** | Prominent equal cards, carrier SVGs on D2D, disabled D2D grey card, keyboard radio semantics |
| **`tests/pdp-shipping-estimator-header-sync-and-combobox.test.ts`** | **PASS (`6/6`)** | Header/country sync & cart isolation |
| **`tests/admin-shipping-country-combobox.test.ts`** | **PASS (`4/4`)** | Admin Door-only country override UI & search |
| **`tests/checkout-shipping-method-layout.test.ts`** | **PASS (`12/12`)** | Two-column layout, FOB Discuss Directly & mobile stacking |
| **`tests/product-page-shipping-estimator-redesign.test.ts`** | **PASS** | PDP estimator layout, totals & accessibility |
| **`tests/weight-based-shipping.test.ts`** | **PASS (`8/8`)** | Unit weight metadata conversion parity |
| **Product Sorting & Deployment Safety Suites** | **PASS (`126/126`)** | `product-serial-number-and-position-sorting` (`20/20`), `admin-storefront-featured-ordering-reconciliation` (`7/7`), `storefront-featured-products-ordering-cases` (`10/10`), `admin-drag-drop-reorder` (`14/14`), `deploy-production-script.test.mjs` (`75/75`) |
| **`tests/browser-pdp-shipping-method-cards.test.ts`** | **PASS** | Real headless Chrome verification across Desktop (`1280×900`) & Mobile (`375×812`) |
| **`tests/browser-admin-shipping-country-combobox.test.ts`** | **PASS (`15/15`)** | Real headless Chrome Admin country override & removed FOB DOM verification |

*(Note: An earlier full-repository `phpunit` baseline run prior to updating legacy shipping test expectations recorded `200` pre-existing unrelated failures across `AdminApiTest`, `CouponSales*`, stale hardcoded `2026-11-17` date assertions, `Phase4DocumentCoverageAuditTest`, and pre-existing missing-packaging fixtures; after all code changes and shipping/publish test updates, every single shipping, packaging-publish, snapshot, country-validation, and guest-checkout test passed `64/64`.)*

---

## 4. Direct Hostinger VPS Deployment & Before/After Catalog Readiness Audit

Following explicit repository-owner authorization for direct Hostinger VPS SSH deployment via [`scripts/deploy-production.sh`](scripts/deploy-production.sh) (leaving `ENABLE_PRODUCTION_DEPLOYMENT=false` untouched while GitHub Actions runners remain billing-restricted):

### Backup, Release & Process Identity
- **Pre-Deployment PostgreSQL Backup (`ayaan_production`):**
  - **File:** `/var/backups/ayaan_pre_fob_simplify_20261127.dump` (`chmod 600`)
  - **Size:** `937K`
  - **SHA-256:** `42de7af97773f55c2127fea4335274c6057951779adae65576ea76bcd7e0065e`
  - **`pg_restore --list` Entries:** `727` verified cleanly
- **Dry-Run Preflight & Atomic Deployment:**
  - Verified `/var/www/ayaan/scripts/deploy-production.sh` checksum: `24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`.
  - Executed `bash /var/www/ayaan/scripts/deploy-production.sh --execute --commit 3a2b57458450eabbf134971a7a1273917206eebd --branch main --expected-checksum 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`.
  - No database migrations were pending (`Database schema is up to date`).
  - Activated symlink `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261127_081755_3a2b574` (`previous` rollback release retained: `release_20261126_194950_7b2e205`).
  - Passed all `5` Release Gates (`42/42` unique static chunks `HTTP 200`, `ayaan-customer` & `ayaan-admin` PM2 online, Supervisor queue worker `PID 2730222` `RUNNING` on SHA `3a2b57458450eabbf134971a7a1273917206eebd`).

### Before vs. After Production Catalog Readiness (`ayaan_production` — `169` Non-Deleted Products)

| Metric | Before PR `#79` (`release_20261126_194950_7b2e205`) | After PR `#79` (`release_20261127_081755_3a2b574`) |
| :--- | :---: | :---: |
| **Total Non-Deleted Products** | `169` (`50` published / `119` draft) | `169` (`50` published / `119` draft) |
| **Publish-Ready Products (`isComplete()`)** | **`61`** (blocked `103` by missing shipping rates + `5` missing packaging) | **`164`** (**`+103`** unlocked cleanly) |
| **Products Blocked by Missing Packaging** | `5` | `5` (`IDs: 231, 235, 244, 249, 270`) |
| **Door-to-Door Product Defaults Retained** | `61` | **`61`** (`100%` preserved) |
| **Door-to-Door Country Overrides Retained** | `120` | **`120`** (`100%` preserved) |
| **Legacy DB FOB Defaults / Country Rows** | `2` / `1` | `2` / `1` preserved in DB; `ProductResource(118)` masks `shipping_fob_default_usd` to `null` |
| **Historical Orders Total / Per-Piece Orders** | `4` / `0` | `4` / `0` (untouched) |

---

## 5. Live Production API & Chrome UI Verification (`https://ayaanclothing.com`)

Performed strictly non-destructive, read-only & guest-only UI/API checks on live production (no customer accounts registered and no orders/payments submitted):

1. **Live Health Endpoint (`GET https://ayaanclothing.com/api/v1/health`):**
   - Returned `HTTP 200`, `status: "ok"`, `commit_sha: "3a2b57458450eabbf134971a7a1273917206eebd"`, `release_id: "release_20261127_081755_3a2b574"`, `database: "ok"`, `redis: "ok"`.
2. **Live Shipping Quote API (`POST https://ayaanclothing.com/api/v1/shipping/quote` for Product `251`, `232` pcs, `US`):**
   - `modes.door_to_door`: `available: true`, `label: "DOOR TO DOOR"`, `shipping_per_piece: 1.7`, `shipping_cost: 394.4`, `total_payable: 719.2`, `shipping_included_in_payable: true`.
   - `modes.fob`: `available: true`, `label: "FOB — DISCUSS DIRECTLY"`, `shipping_per_piece: null`, `shipping_cost: 0`, `total_payable: 324.8`, `shipping_included_in_payable: false`, `rate_source: "fob_discuss_directly"`.
3. **Real Headless Chrome UI Check on Live `https://ayaanclothing.com/products/boys-short-sleeve-t-shirt-01` & `/cart`:**
   - **Desktop (`1280×900`):** Verified `2` radio cards rendered side-by-side (`DOOR TO DOOR` with Aramex & UPS SVG logos + `FOB — DISCUSS DIRECTLY` with `"International shipping is arranged by the buyer..."`, caption `"Freight arranged separately by the buyer."`, and `0` courier logos). No `"Discuss Directly"` 3rd card exists.
   - **US Door-to-Door:** Displayed `$1.70/pc` shipping, `$394.40` shipping total, `$3.10` estimated unit price, and `$719.20` estimated total with shipping.
   - **UK (`GB`) Country Switch:** Live country override updated Door-to-Door rate cleanly to `$1.03/pc`.
   - **FOB Selection (`US`):** Selecting `FOB — DISCUSS DIRECTLY` applied active white card border styling, rendered `Discuss Directly (Buyer Arranged)` and `Freight arranged separately by the buyer.`, and set `ESTIMATED FOB TOTAL` to merchandise subtotal `$324.80` (`$1.40/pc`).
   - **Guest `/cart` Check:** Verified `/cart` showed `FOB — Discuss Directly · US`, Preferred Shipping Mode toggle (`DOOR TO DOOR | FOB — DISCUSS`), `Buyer Arranged`, and `EST. FOB TOTAL $324.80`, then cleared the temporary guest cart item.
   - **Mobile (`375×812`):** Stacked vertically cleanly with `0` horizontal estimator overflow and `0` horizontal document overflow.

*(Observation: Live Chrome noted a pre-existing Next.js hydration error #418 warning unrelated to shipping cards; the built-in `chrome_devtools` MCP tool was unavailable in the subagent environment, so live production UI checks were performed directly via Google Chrome + `puppeteer-core`.)*
