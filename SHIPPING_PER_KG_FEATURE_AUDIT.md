# AYAAN CLOTHING (AYC) — Weight-Based Shipping Architecture Audit & Implementation Blueprint

**Document Type:** PROMPT 1 — Complete Technical, Business Logic & Production Architecture Audit (Audit-Only)  
**Target Feature:** Admin-Configurable Weight-Based Shipping (`USD $12.00/kg` default; `Shipping Cost = Total Billable Weight (KG) × Configured Rate (USD/KG)`)  
**Repository:** `ayaanclproject26-max/ayaan` (`/Users/labibhasan/Documents/AYC`)  
**Audit Date:** 2026-11-25  
**Evidence Legend:**
- `[CONFIRMED]` — Directly verified in repository source code, migrations, contracts, tests, local git, GitHub metadata, or read-only inspection of `ayaan-vps` / PostgreSQL `ayaan_production`.
- `[INFERRED]` — Architectural or behavioral deduction derived directly from confirmed evidence.
- `[UNVERIFIED]` — Could not be verified read-only (for example, untracked business-owner preference or unexecuted runtime path).
- `[CONFLICTING]` — Multiple files, layers, tests, or documentation sources disagree.

---

## 1. Executive Summary

AYAAN CLOTHING (AYC) currently has **no centralized weight-based shipping pricing engine**, **no admin-configurable per-kilogram shipping rate**, **no Product Detail Page (PDP) shipping estimator or destination/delivery-mode selector**, and **no shipment-level weight calculation authority shared across PDP, Cart, Checkout, Orders, and Commercial Documents**. `[CONFIRMED]`

Instead, shipping logic is fragmented and exhibits several critical architectural and financial integrity defects discovered during this audit:

1. **Client-Trusting Order Creation & Divergent Validation (`[CONFIRMED]` / `[CONFLICTING]`):**
   - `POST /api/v1/checkout/validate` (`OrderController::validateCheckout`) delegates to `OrderCalculationService::calculate()`, which applies a legacy `$15.00` flat fee for `subtotal < $150.00` / `$0.00` for `>= $150.00`, recognizes only `['discuss_directly', 'discuss directly']`, and misses CheckoutModal's literal string `"Discuss Directly — Freight Arranged by Export Team"`.
   - `POST /api/v1/orders` (`OrderController::store`) **bypasses `OrderCalculationService::calculate()`**, blindly accepts client-submitted `shipping_cost`, `shipping_snapshot`, and `discount_amount` (when `coupon_code` is empty), and uses `>` `$150` instead of `>=` `$150` when `shipping_cost` is omitted (`backend/app/Http/Controllers/Api/V1/OrderController.php:702,720-760`).
2. **Product Weight Data Split, Nulls, Unit Bugs & Fabricated Fallbacks (`[CONFIRMED]` / `[CONFLICTING]`):**
   - In live PostgreSQL `ayaan_production`, `products.weight_grams` is **`NULL` on all `249 / 249` products (`167` active, `139` published)** and is absent from `ProductForm.tsx`, `ProductController::store`/`update` validation, `ProductResource`, and `CartItemResource`.
   - Active shipping weights live instead on `product_shipping_package_profiles` (`gross_weight` per carton + `carton_count` + `package_quantity` + `weight_unit`): **`135 / 139` (`97.1%`) published products** have an active profile (`gross_weight > 0`), `4 / 139` (`2.9%`) lack all weight data, `155 / 161` active profiles on non-deleted products have `carton_count > 1`, and **`1` live profile uses `'lbs'`** (`31.00 lbs` for `88 pcs`).
   - Backend services (`ShippingController`, `OrderCalculationService`, `OrderController::store`, `OfferSheetService`, `ProductOfferSheetService`) mistakenly read **single-carton** `gross_weight` instead of `total_gross_weight` (`gross_weight × carton_count`), fail to convert `'lbs'`/`'g'` to kilograms, and silently fall back to fabricated weights (`250 g/pc`, `15 kg`, or `qty * 0.35 + ctn * 1.2` in frontend `src/services/product.service.ts`).
3. **Commercial Document & Dual-Ledger Collision (`[CONFIRMED]` / `[CONFLICTING]`):**
   - `ProformaInvoiceService::generateForOrder()` (`:351`) hardcodes `$shipping = 0.00; // Confirmed business rule: Shipping is excluded from PI total`, and `proforma-invoice.blade.php:545` hardcodes `Excluded`.
   - `CommercialInvoiceService::resolvePaymentAccounting()` (`:54-96`) treats `order->shipping_cost` as already settled (`ciAmountPaid = min(ciTotal, verifiedPaid + shippingSettled)`), while `Order::calculateAuthoritativeTotal()` (`:771-783`) excludes shipping from `customer_collectible_total` and `OrderController::store()` (`:729`) includes `shipping_cost` in `total_amount`.
   - Order `OFFER_SHEET` / `ORDER_SHEET` PDF downloads & confirmation email attachments call `ProductOfferSheetService::getOrGenerateForOrder()`, merging static **product brochure Offer Sheets** (`FOB Dhaka`, `shipping = 0.00`, no order shipping fee), whereas the JSON endpoint returns `OfferSheetService::generateForOrder()` (`total_amount`, `shipping_cost`, order lines).

Introducing the configurable **USD $12.00/kg** weight-based shipping system safely requires:
- One centralized Laravel **`WeightBasedShippingService`** (consuming normalized weight in KG and the admin-configured USD/KG rate) invoked by PDP estimation, Cart, Checkout validation, Order creation, POS (when non-handover), and Documents (`[CONFIRMED]`).
- Preserving **FOB / Discuss Directly** (`$0.00` shipping at checkout) alongside **Door-to-Door Weight-Based Delivery** (`Shipping Cost = Total Billable Weight (KG) × Rate (USD/KG)`) without breaking `AramexShippingService` (`aramex_enabled = false`), `AkijSeaShippingService`, or legacy Dual-Ledger post-quoted orders (`[CONFIRMED]`).
- Resolving **6 explicit Unresolved Business Decisions** (Section 20) before finalizing PDF settlement rows and fallback rules for the 4 weightless live products.

---

## 2. Actual Environment and Commit Verification

All checks were executed read-only against the local workspace, GitHub remote (`gh` / `git ls-remote`), and production Hostinger VPS (`ayaan-vps`).

| Environment | Verified Branch / Target | Verified Commit / Release | Drift / Working Tree State | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **Local Workspace** (`/Users/labibhasan/Documents/AYC`) | `main` | `d08663695250dd47b5461d678e38a9fccb8aac12` | Clean in `src/` and `backend/` (`0` source changes). Uncommitted flat-docs & test-path cleanup (`24 ??`, `392 D`, `71 M`) in `docs/`, `contracts/`, `archive/legacy-docs/`, `README.md`, `AGENTS.md`, `.github/workflows/*`, `scripts/*`, `tests/*`. | `[CONFIRMED]` |
| **GitHub Remote** (`origin`: `ayaanclproject26-max/ayaan.git`) | `main` (`d086636...`), `backend-development` (`b42119b03c95e24d4e5fc92e7cfd2eb751be747e`) | `main` matches local `HEAD` (`d086636...`). `backend-development` lags behind `main`. | `gh run list` shows GitHub Actions workflows failing within `2s–3s` due to billing/spending limit block (`docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md:43`). | `[CONFIRMED]` |
| **Production VPS** (`ayaan-vps`: `200.97.169.230`) | `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261125_100021_870f6a3` | `870f6a3` (`build_id: BLH_RIg54ouwTX7EY_pNw`, `branch: main`, `deployed_at: 20261125_100021`) | `git diff --stat 870f6a3 d086636` shows **only** `AYC_POS_CUSTOM_QUANTITY_ADD_TO_CART_FIX_REPORT.md` and `docs/README.md`. **`0` shipping/backend/frontend code delta** between prod and local `HEAD`. | `[CONFIRMED]` |

### Production Configuration Parity (Redacted, Read-Only)
- **Active VPS Env Flags:** `APP_ENV=production`, `APP_URL=https://ayaanclothing.com`, `DB_DATABASE=ayaan_production`, `ORDER_MAIL_QUEUE=default`, `NEXT_PUBLIC_API_URL=https://ayaanclothing.com/api/v1`. `[CONFIRMED]`
- **Courier Env Flags:** No `ARAMEX_*`, `AKIJ_*`, or `SHIPPING_*` variables are set in `shared/backend.env` or `.env.production` (runtime falls back to `backend/config/services.php` defaults; `aramex_enabled` DB toggle controls availability). `[CONFIRMED]`
- **Live PostgreSQL `system_settings` Snapshot (`ayaan_production`):**
  - `group = shipping`: **only** `aramex_enabled = "0"` (`boolean`). `[CONFIRMED]`
  - `group = financial`: `tax_is_enabled = "0"` (`boolean`), `tax_rate_percent = "0.00"` (`float`). `[CONFIRMED]`
  - `group = document_defaults`: `default_currency = "USD"`, `default_incoterm = "DAP"`, `default_shipping_terms = "Express Air Freight (DAP / DDP)"`, `default_offer_sheet_notes = "Commercial Offer only — Not an invoice. Shipping arranged separately."`. `[CONFIRMED]`
- **Live PostgreSQL `orders` Snapshot (`ayaan_production`):** All `8` orders record `shipping_method = "Discuss Directly — Freight Arranged by Export Team"`, `carrier = "AYAAN CLOTHING Export Desk"`, `shipping_cost = 0` (`numeric(12,2)`), `shipping_quote_id = NULL`, with populated `shipping_snapshot` (`json`) and `document_snapshot` (`jsonb`). `[CONFIRMED]`
- **PROMPT 2 Git Hygiene Warning:** Local workspace carries intentional uncommitted docs/test cleanup changes (`docs/`, `contracts/`, `archive/legacy-docs/`, `scripts/`, `tests/`). PROMPT 2 **must not** run `git checkout -- .` or `git reset --hard` or discard uncommitted files. `[CONFIRMED]`

---

## 3. Existing Shipping Architecture

Shipping currently spans eight disconnected layers with inconsistent formulas:

| Layer | Current Component / File | Behavior | Divergence / Defect | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **Settings Storage** | `SystemSetting` (`backend/app/Models/SystemSetting.php:58-64`) | Stores `aramex_enabled` (`boolean`, default `false`). | No setting for per-kg shipping rate or shipping-calculation mode. | `[CONFIRMED]` |
| **Quote API** | `ShippingController` (`backend/app/Http/Controllers/Api/V1/ShippingController.php:70-215`) | `POST /api/v1/shipping/quote` computes carton specs per item, caches quotes for `600s` under `shipping_quote_{md5}`, calls `ShippingManagerService`. | Uses single-carton `$specs['gross_weight']` (`:142`), ignores `lbs`/`g` unit, falls back to `max(0.2, (weight_grams ?: 250)/1000)` (`:149`), and only quotes courier providers (`aramex` / `akij`). | `[CONFIRMED]` |
| **Carrier Services** | `AramexShippingService.php`, `AkijSeaShippingService.php` (`backend/app/Services/Shipping/`) | `Aramex` calls SOAP/REST rate API (`PPX`) using chargeable weight; `Akij` quotes sea LCL by CBM (`$50` base + destination CBM tariff, `min 1.0 CBM`) and `updateOrderFreightQuote()`. | `config/services.php:40-44` still contains demo fallback credentials for Aramex; `Aramex` is disabled in production. | `[CONFIRMED]` |
| **Package Calculator** | `PackageCalculatorService` (`backend/app/Services/Shipping/PackageCalculatorService.php`) | Validates `shipping_package_profiles` (`gross_weight > 0`, `net_weight <= gross_weight`, `dimension_unit` in `cm/in/m`, `weight_unit` in `kg/lbs/g`) and computes CBM (`carton_length × width × height`). | Has **no weight conversion helper** (`lbs`/`g` -> `kg`) and does not compute weight scaling across arbitrary quantities. | `[CONFIRMED]` |
| **Checkout Preview** | `OrderCalculationService::calculate()` (`backend/app/Services/Order/OrderCalculationService.php:319-403`) | Called by `validateCheckout()` and `AdminPosSaleService`. Checks `discuss_directly` -> `$0`, else uses `$shippingCostOverride` or `$subtotal >= 150 ? 0.00 : 15.00`. | Does **not** match `"Discuss Directly — Freight Arranged by Export Team"`, uses `gross_weight` instead of `total_gross_weight` (`:375`), `250g` fallback (`:381`), and hardcoded `$15/$150` rule. | `[CONFIRMED]` |
| **Order Creation** | `OrderController::store()` (`backend/app/Http/Controllers/Api/V1/OrderController.php:720-795`) | Accepts `shipping_cost`, `shipping_snapshot`, `shipping_method`, `carrier` from `CreateOrderRequest`. | Trusts client `shipping_cost` whenever non-null (`:720-721`), uses `$subtotal > 150` (`:722`, conflicting with `>= 150`), trusts client `shipping_snapshot` (`:738-740`), and never enforces server weight math. | `[CONFIRMED]` |
| **Admin Post-Quote** | `Admin\OrderController` (`updateStatus`, `reviewPaymentProof`, `updateShippingQuote`) | Allows admin to confirm/edit `shipping_fee`/`shipping_cost` at payment verification or status update (`Order::calculateAuthoritativeTotal`), or update Akij sea freight quote. | Excludes `shipping_cost` from `customer_collectible_total` (Dual-Ledger rule) and adds it to `commercial_invoice_total`. `updateShippingQuote` does not recalculate `shipping_cost` via a per-kg engine. | `[CONFIRMED]` |
| **Frontend Services & UI** | `CheckoutModal.tsx`, `shipping.service.ts`, `mock-shipping.ts`, `ProductSelectedLogisticsRow.tsx` | PDP displays carton-stepped CBM + Gross Weight; Checkout renders `ARAMEX` (disabled badge) & `DISCUSS DIRECTLY` (`$0`, WhatsApp CTA); `order.service.ts` sends `shipping_cost = 0` or `aramexQuote.amount`. | Hardcodes `transportMethod = "air"` & `shippingServiceType = "door_to_door"` (`CheckoutModal.tsx:1283-1284`) with no UI selector; `mock-shipping.ts:7` fabricates `$6.50/kg` Aramex fallback when API fails (`shipping.service.ts:135`). | `[CONFIRMED]` |

---

## 4. Product Weight Data Audit

### 4.1 Schema, Admin Entry & Live Database Evidence

| Data Source | Column / Table & Type | Live `ayaan_production` Count | Exposed in Admin Product Form? | Exposed in API (`ProductResource` / `CartItemResource`)? | Current Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Product-level Weight** | `products.weight_grams` (`integer`, nullable, unsigned in migration `2026_08_27_100004_create_products_table.php:36`) | **`0 / 249` populated (`249 / 249` are `NULL`)** `[CONFIRMED]` | **NO** — not in `ProductForm.tsx`, `ProductBasicInfoSection.tsx`, or `ProductBasicSpecificationsSection.tsx` `[CONFIRMED]` | **NO** — omitted from `ProductResource.php`, `CartItemResource.php`, `ProductController::store`/`update` `$request->validate(...)` `[CONFIRMED]` | **Unusable today without data backfill + precision upgrade** (`[CONFIRMED]`) |
| **Variant-level Weight** | `product_variants` (no weight column exists) | `1` published product has variants; `0` weight columns `[CONFIRMED]` | **NO** `[CONFIRMED]` | **NO** `[CONFIRMED]` | **Not supported**; AYC uses uniform garment weights per product `[CONFIRMED]` |
| **Shipping Package Profile (Authoritative Today)** | `product_shipping_package_profiles`: `package_quantity` (`int`), `quantity_max` (`int nullable`), `carton_count` (`int default 1`), `gross_weight` (`decimal(10,2)` per carton), `net_weight` (`decimal(10,2)` nullable), `weight_unit` (`varchar(10)` `'kg'`/`'lbs'`/`'g'`), `is_active` (`bool`) | **`222` active profiles across `222` products (`135 / 139 = 97.1%` of published products have `gross_weight > 0`; `4 / 139 = 2.9%` missing all weight data)**; `221` in `'kg'` (`4.00–123.00`, `pkg_qty 10–20000`), **`1` in `'lbs'`** (`31.00 lbs`, `pkg_qty 88`); `155 / 161` active non-deleted profiles have **`carton_count > 1`** `[CONFIRMED]` | **YES** — `ProductShippingSection.tsx` (`ProductForm.tsx:2148-2152`), edits `gross_weight`, `net_weight`, `weight_unit` (`kg`/`lbs`), `carton_count`, `package_quantity` (locked to `moq` in UI) `[CONFIRMED]` | **Partial** — serialized on `ProductResource.php:240-259` (`gross_weight`, `total_gross_weight`, `net_weight`, `weight_unit`), **missing on `CartItemResource.php:44-94`** `[CONFIRMED]` | **Primary populated weight source (`97.1%`), but carton-level & unit-inconsistent** `[CONFIRMED]` |
| **Product Columns Referenced Erroneously in Code** | `$product->cbm`, `$product->gross_weight` referenced in `OfferSheetService.php:73-75`, `ProductOfferSheetService.php:74-75`, `CommercialPdfArtifactService.php:314-315` | **Columns do not exist on `products` table** `[CONFIRMED]` | **NO** `[CONFIRMED]` | **NO** `[CONFIRMED]` | **Dead/buggy property reads** returning `null`; must read `shippingPackageProfiles` (`[CONFIRMED]`) |

### 4.2 Detailed Findings on Weight Model Adequacy & Reference Arithmetic (`45 kg / 232 pcs`)
- **Gross vs. Net Weight:** `product_shipping_package_profiles` distinguishes `gross_weight` (per-carton packed weight including export carton/polybags, required `> 0`) from optional `net_weight` (garments only, `<= gross_weight`; populated on `162 / 222` live rows). International air/courier/freight billing charges on **gross weight** (not net), which matches B2B export conventions. `[CONFIRMED]`
- **CRITICAL BUG — Single Carton vs. Total Package Weight:**
  - `Product::calculateShipmentSpecsForQuantity()` (`backend/app/Models/Product.php:1381-1382`) returns BOTH `'gross_weight' => (float) $profile->gross_weight` *(per carton)* AND `'total_gross_weight' => round((float) $profile->gross_weight * $cartonCount, 2)`.
  - Yet `ShippingController.php:142`, `OrderCalculationService.php:375`, `OrderController.php:751`, `OfferSheetService.php:75`, and `ProductOfferSheetService.php:75` all read `$specs['gross_weight']` or `$moqProfile->gross_weight`! Because **`155 / 161` live active profiles on non-deleted products have `carton_count > 1`**, every quote/order snapshot currently **under-reports shipment weight by a factor of `carton_count`**! (`[CONFIRMED]`)
  - Meanwhile, `ProformaInvoiceService.php` & `CommercialInvoiceService.php:249-251` compute `lineCartons * perCartonGw` (correct `total_gross_weight` when `weight_unit == 'kg'`), and `OrderShippingSnapshotTest.php:135` explicitly asserts the buggy single-carton `$snapshot['gross_weight'] = 24.0` even though `carton_count = 2`! `[CONFLICTING]`
- **CRITICAL BUG — Unconverted Weight Units (`'lbs'` / `'g'`):**
  - `PackageCalculatorService::VALID_WEIGHT_UNITS` allows `['kg', 'lbs', 'g']`, and `1` published product in `ayaan_production` has `weight_unit = 'lbs'` (`gross_weight = 31.00 lbs`). Neither backend nor frontend multiplies `'lbs'` by `0.45359237` or divides `'g'` by `1000`! `[CONFIRMED]`
- **Reference Arithmetic Validation (`232 pcs`, `$1.40/pc`, `45 kg`, `$12/kg`):**
  - Reference numbers: `232 × $1.40 = $324.80`; `45 kg × $12.00/kg = $540.00`; `$324.80 + $540.00 = $864.80`; `$540.00 / 232 = $2.327586... ≈ $2.33/pc`; shipping-inclusive unit price `= $1.40 + ($540.00 / 232) = $3.727586... ≈ $3.73/pc`. `[CONFIRMED]`
  - **Can `products.weight_grams` (integer grams) support exact `45 kg` for `232 pcs`?** **NO.** `45,000 g / 232 pcs = 193.9655... g/pc`. Stored as integer `194 g`, `232 × 0.194 kg = 45.008 kg` -> `$540.10` (`+$0.10` drift). Stored as `193 g`, `232 × 0.193 kg = 44.776 kg` -> `$537.31` (`-$2.69` drift). `[CONFIRMED]`
  - **Can `product_shipping_package_profiles` support exact `45.00 kg` for `232 pcs`?** **YES**, if `package_quantity = 232`, `carton_count = 3` (or `1`), `gross_weight = 15.00` (`45.00` for 1 carton), `weight_unit = 'kg'` -> `total_gross_weight = 45.00 kg` -> `$540.00` exact. `[CONFIRMED]`
  - **Smallest Backward-Compatible Extension (Hybrid Authoritative Weight Resolver):** Reuse existing `product_shipping_package_profiles` (converting `'kg'`/`'lbs'`/`'g'` -> KG and using `total_gross_weight = gross_weight * carton_count`) AND add nullable `unit_weight_kg` (`decimal(10,4)` or `decimal(12,6)`) on `products` (exposed optionally in Admin Product Form and serialized in `ProductResource` & `CartItemResource`), OR standardize via `WeightBasedShippingService::resolveProductUnitWeightKg()`: if explicit `products.unit_weight_kg > 0` exists, use it; else derive from `products.weight_grams > 0` (`weight_grams / 1000`); else derive from active MOQ `ProductShippingPackageProfile` (`total_gross_weight_kg / package_quantity`) — vs. carton-stepped scaling (`Decision UBD-1` in Section 20). `[INFERRED]`

### 4.3 Legacy / Fabricated Weight Logic That Must NOT Be Reused
1. `src/services/product.service.ts:320-323`: `gross_weight: Number(sp.gross_weight || 15)` and `net_weight: ... : 13.5` (silently invents `15 kg` gross weight when null/0!). `[CONFIRMED]`
2. `src/services/product.service.ts:1472-1473`: `Math.round((quantity * 0.35 + cartonCount * 1.2) * 10) / 10` (invents `0.35 kg/pc + 1.2 kg/ctn`). `[CONFIRMED]`
3. `src/lib/mock-data/mock-shipping.ts:24-28`: `totalQuantity * 0.35 + cartonCount * 1.2` and `$6.50/kg` Air fallback. `[CONFIRMED]`
4. `backend/app/Http/Controllers/Api/V1/ShippingController.php:149`, `OrderCalculationService.php:381`, `OrderController.php:757`: `$product->weight_grams ?: 250` fallback (`0.25 kg/pc`), and `CommercialInvoiceService.php:627` / `ProformaInvoiceService.php:343` fallbacks (`0.40 kg/pc`, `20.0 kg` flat!). `[CONFIRMED]`

---

## 5. Product Detail Page (PDP) Impact

### 5.1 Current PDP Architecture & Quantity Model
- **Primary Route & Files:** `src/app/products/[slug]/ProductDetailView.tsx` (1,398 lines), `src/components/product/QuantityStepper.tsx` (95 lines), `src/components/product/CommerceSummary.tsx` (44 lines), `src/components/product/ProductSelectedLogisticsRow.tsx` (213 lines). `[CONFIRMED]`
- **How Quantity Stepping Works in AYC vs. External Reference:**
  - The external reference screenshot showed a "1x" MOQ multiplier button while displaying `232` pieces. AYC **does NOT use a `1x`/`2x` multiplier input**; `QuantityStepper.tsx` operates directly in **physical pieces** stepped by `+moq` / `-moq` (`ProductDetailView.tsx:1105-1114`), with a numeric piece input snapped/validated to exact multiples of `moq` (except **Full Stock** mode where `quantity = fullStockQuantity`). `[CONFIRMED]`
  - **Future Calculation Rule (`[CONFIRMED]`):** Shipping weight and shipping price must always use `quantity` (**actual physical pieces**, e.g., `232` or `464`), never multiplier indices.
- **Current Logistics Widget (`ProductSelectedLogisticsRow.tsx:1130-1135`):**
  - Already mounted directly beneath `QuantityStepper` and `CommerceSummary`.
  - Dynamically displays `CBM` and `GROSS WEIGHT` for the selected `quantity` using exact profile match -> range match -> fallback `requiredCartons = ceil(quantity / piecesPerCarton) * grossWeightPerCarton`. `[CONFIRMED]`
  - Bug: Displays raw `weight_unit` (`"LBS"` on 1 live product) without converting to KG, and uses carton ceiling even if product weight isn't configured (`"Not configured"`). `[CONFIRMED]`
- **What Is Missing on PDP:**
  - No `Shipping Method` / `Delivery Term` selector (**Door-to-Door Delivery** vs **FOB — Buyer Arranged Shipping**). `[CONFIRMED]`
  - No `Destination Country` selector on PDP. `[CONFIRMED]`
  - No display of configured **shipping rate (`$12.00/kg`)**, **estimated shipping charge (`$540.00`)**, **shipping-inclusive per-piece price (`$3.73/pc`)**, or **gross estimated total including shipping (`$864.80`)**. `[CONFIRMED]`
  - Frontend does not fetch `shippingRatePerKgUsd` via `shippingService.getSettings()` on PDP mount. `[CONFIRMED]`

### 5.2 Proposed PDP Structure & Calculation Ownership
- **Shared Pure Utility (`src/lib/shipping-calculator.ts`):** Mirroring the Laravel `WeightBasedShippingService` formulas (rate in USD/KG received dynamically from `GET /api/v1/shipping/settings`), so `ProductDetailView.tsx`, `ProductSelectedLogisticsRow.tsx`, `CartDrawer`/`cart/page.tsx`, and `CheckoutModal.tsx` never duplicate formulas (`[INFERRED]`).
- **Proposed PDP Breakdown Block (inside/beside Level 3.2 `CommerceSummary` + `ProductSelectedLogisticsRow`):**
  1. **Delivery Mode Toggle:** `Door to Door Delivery` *(default when product weight exists)* vs `FOB (Shipping by Buyer)`. `[INFERRED]`
  2. **Destination Country Selector:** Optional/informational ISO country dropdown (`ISO_COUNTRIES` already in `src/lib/data/countries.ts`, pre-seeded in `CheckoutDraft`) showing where the shipment rate applies (confirming globally flat `$rate/kg` applies identically across countries unless restricted). `[CONFIRMED]`
  3. **Live Calculated Lines (never mutating DB `wholesale_price` / `unit_price`):**
     - Base Product Price: `$1.40 / pc` (`unitPrice`)
     - Selected Quantity: `232 pcs` (`MOQ: 232 pcs`)
     - Billable Shipment Weight: `45.00 kg` (from active profile / unit weight)
     - Shipping Rate (`Door-to-Door`): `$12.00 / kg` *(live admin setting; displays `$0.00 / kg — Buyer Arranged` under `FOB`)*
     - Estimated Shipping: `$540.00 USD` *(`$0.00` under `FOB`; explicit `"Weight not configured — Discuss Directly at Checkout"` state if `weight == null`)*
     - Shipping per Piece: `+$2.33 / pc` *(`shippingCost / quantity`)*
     - **Shipping-Inclusive Est. Unit Price:** **`$3.73 / pc`** *(`baseUnitPrice + (shippingCost / quantity)`)*
     - Product Subtotal: `$324.80 USD`
     - **Estimated Gross Total (incl. Shipping):** **`$864.80 USD`** (`+ $540.00` when Door-to-Door; `$324.80` when FOB)
- **Invariant Check:** `addToCart(...)` MUST continue sending only `product_id`, `quantity`, `size`, `variantId`, `packageBreakdown`, `pricingMode` — **never** a mutated shipping-inclusive `unit_price`. `[CONFIRMED]`

---

## 6. Cart and Checkout Impact

### 6.1 End-to-End Flow Trace
| Stage | Current Implementation | Gap / Risk Found |
| :--- | :--- | :--- |
| **1. Add to Cart (`CartController::addItem`, `src/services/cart.service.ts`)** | Stores `{cart_id, product_id, product_variant_id, size, quantity, pricing_mode, package_breakdown}` in `cart_items` (or `localStorage` for guests). Validates MOQ multiples & stock (`package_assortment` cannot select individual variants). | `CartItemResource` (`:44-94`) **omits** `shipping_package_profiles` and `weight_grams`, so `/cart` and `CheckoutModal` cannot know real product weights from the cart API alone! Currently `CartContext` / `CheckoutModal` gets weights only by calling `/shipping/quote` or falling back to fabricated numbers. `[CONFIRMED]` |
| **2. Guest -> Auth Cart Merge (`CartContext.tsx:180-197`, `CartController::merge`)** | On login, `mergeGuestCart()` posts `session_id` to `POST /api/v1/cart/merge`. Both `CartResource` and `CartController::index`/`merge` eager-load `items.product.images, brand, variant, pricingTiers`, **not `shippingPackageProfiles`**. | After login/merge, weight calculations require eager-loading `items.product.shippingPackageProfiles` on `CartController` and including server-computed shipment weight summary in `CartResource`. `[CONFIRMED]` |
| **3. Quantity Updates & Revalidation (`POST /cart/revalidate`)** | Enforces MOQ / package multiples & stock on every drawer open, quantity change, and pre-checkout. | Does not recalculate shipment weight or notify if a cart item lacks configured shipping weight when Door-to-Door is selected. `[CONFIRMED]` |
| **4. Checkout Entry (`/checkout` -> `/cart?openCheckout=true`)** | `src/app/checkout/page.tsx:1-37` redirects authenticated buyers to `/cart?openCheckout=true`, opening `CheckoutModal.tsx`. Guest state survives redirect via `CheckoutDraft`. | `CheckoutDraft` (`CheckoutModal.tsx:598-600`) restores `shippingMode`, `country`, etc., and must also save/restore `shippingServiceType` (`door_to_door` vs `fob`). `[CONFIRMED]` |
| **5. Checkout Validation (`POST /api/v1/checkout/validate`)** | Runs `OrderCalculationService::calculate()`. | **Double-charge / Drift Hazard:** Returns legacy `$15 / >=$150` flat fee or `$0` only if string literally equals `discuss_directly`; ignores per-kg rate. `[CONFIRMED]` |
| **6. Order Creation (`POST /api/v1/orders`)** | `OrderController::store()` (`:600-920`) re-queries products, validates stock & coupons, then **independently re-implements shipping & totals inline** instead of calling `OrderCalculationService::calculate()`. | **CRITICAL:** Trusts `$request->input('shipping_cost')` and `$request->input('shipping_snapshot')`! `[CONFIRMED]` |

### 6.2 Multi-Line Aggregation, Discounts, Taxes, Other Charges & Double-Charging Analysis
- **Multi-Product Weight Aggregation (Anti-Per-Item-Multiplication Guarantee):**
  - Example A: `Product A (0.5 kg) + Product B (0.5 kg) = 1.0 kg total -> 1.0 × $12 = $12.00` (NOT `$12 + $12 = $24`).
  - Example B: `5 lines totaling 3.0 kg -> 3.0 × $12 = $36.00`.
  - Example C: `10 pcs × 0.2 kg/pc = 2.0 kg -> 2.0 × $12 = $24.00`.
  - **Aggregation Order (`[CONFIRMED]` design):** Compute each line's exact weight in KG cleanly (`line_weight_kg`), sum **unrounded** `total_weight_kg = sum(line_weight_kg)` across all **selected checkout items** (`selectedKeys` subset!), then round/bill weight and multiply **once**: `shipping_cost = round(total_billable_weight_kg * rate_per_kg_usd, 2)`. Wait: note `CartContext.tsx` / `CheckoutModal.tsx:95` supports **partial cart selection** (`selectedItems`); both frontend checkout and `POST /api/v1/orders` / `checkout/validate` must compute shipment weight strictly over the `items` being checked out, **never** over unselected items remaining in `cart_items`! `[CONFIRMED]`
- **Interaction with Discounts & Coupons:**
  - `TaxCalculationService::calculate()` applies coupons/manual discounts ONLY to merchandise subtotal (`netMerchandiseValue = max(0, subtotal - discount)`). `[CONFIRMED]`
  - Weight-based shipping is a physical logistics charge (`total_weight_kg × rate_per_kg`) and is **not reduced by percentage merchandise coupons** (a `10%` garment coupon reduces garment price, not physical weight). `[CONFIRMED]`
- **Interaction with Tax & Other Charges:**
  - `TaxCalculationService.php:95` & `OrderCalculationService.php:343-354`: Shipping and `other_charges` are **strictly excluded from the taxable base** (`tax_amount = round(netMerchandise * tax_rate / 100, 2)`). `total_amount = round(netMerchandise + shippingCost + taxAmount + otherCharges, 2)`. `[CONFIRMED]`
  - **Potential Double-Charging Vectors Identified:**
    1. Submitting `shippingCost` from PDP + adding it again in Checkout -> Prevented because `cart_items` / `AddToCart` only store merchandise `unit_price` (`$1.40`), while `Checkout` calculates shipping once on the shipment subtotal. `[CONFIRMED]`
    2. `CheckoutModal.tsx:1041` adding `aramexShippingCost` AND buyer thinking Admin later adds shipping again via `reviewPaymentProof` (`OrderController::reviewPaymentProof`: `$order->calculateAuthoritativeTotal($confirmedShippingFee)`). Look carefully at `Admin/OrderController.php:1311-1318`: if `$confirmedShippingFee` is null (blank in form), `calculateAuthoritativeTotal(null)` falls back to existing `$order->shipping_cost`, NOT adding twice — **EXCEPT** if admin mistakenly types a second fee into `input-admin-shipping-fee` (`OrderPaymentInventoryCard.tsx:309`) or if `total_amount` was overridden! `[CONFIRMED]`

---

## 7. Existing Shipping Integration Analysis

| Integration / Mode | Config / Code Location | Current Status (`ayaan_production`) | Coexistence Recommendation with Per-KG System |
| :--- | :--- | :--- | :--- |
| **Aramex Priority Air Express** | `AramexShippingService.php`, `CreateOrderRequest::withValidator` (`:129`), `SystemSetting::isAramexEnabled()` | **Disabled (`aramex_enabled = "0"`)**, credentials in `config/services.php` are placeholders (`demo@ayaanclothing.com`). Active code supports `getQuotes` & `POST /admin/orders/{id}/shipment/aramex`. | **RETAIN INTACT.** `aramex_enabled` stays a separate toggle for live Aramex API quoting/waybill creation. Note: `CheckoutModal` & `OrderCalculationService` must clearly distinguish `aramex` (live API quote when `aramex_enabled = true`) vs `weight_based` (AYC configured `$/kg` door-to-door rate) vs `fob` / `discuss_directly` (`$0.00`). `[CONFIRMED]` |
| **Akij Sea Logistics (LCL Ocean)** | `AkijSeaShippingService.php`, `ShippingManagerService.php`, `OceanFreightQuoteModal.tsx`, `PATCH /admin/orders/{id}/shipping-quote` | Active in backend code & Admin Order UI (`OceanFreightQuoteModal.tsx`), quotes `$50 + CBM tariff` (`1000 kg/CBM` chargeable); not exposed as a direct checkout buyer card in `CheckoutModal`. | **RETAIN INTACT.** Admin sea-freight quoting for post-order LCL shipments continues working. `Admin\OrderController::updateShippingQuote` must invalidate `CommercialPdfArtifactService` cache / update snapshot fields consistently if a freight quote is later adjusted on non-locked orders. `[CONFIRMED]` |
| **UPS / Other Couriers** | Searched entire repo (`grep -rni "ups\|dhl\|fedex"`) | Mentioned only in static copy (`CheckoutModal` label / fallback string `"DHL / Aramex International"` in `dashboard/orders/[id]/page.tsx:1511`). **No UPS/DHL/FedEx API integration exists.** | N/A — keep copy accurate without building unrequested courier APIs. `[CONFIRMED]` |
| **Discuss Directly (Manual Freight Desk)** | `CheckoutModal.tsx:2100-2140`, `OrderController`, WhatsApp `wa.me` deep link | Currently the **default and only active option** on all 8 production orders (`"Discuss Directly — Freight Arranged by Export Team"`, `shipping_cost = 0`). | **RETAIN** alongside / mapped cleanly to **FOB (Buyer Arranged Shipping)** or optional **"Discuss Custom Freight (Sea / Bulk)"** depending on business-owner choice in Section 20 (`UBD-2`). `[CONFIRMED]` |

---

## 8. FOB and Door-to-Door Implications

### 8.1 Current Code Reality vs. Intended UX
- **Database Columns vs. Actual Use:** `CheckoutModal.tsx:1242,1283-1284` and `src/services/order.service.ts:456-457` send `transport_method: "air"` and `shipping_service_type: "door_to_door"` inside `shipping_snapshot.service_type` and the request JSON. **However**, `orders` table in PostgreSQL has **NO `transport_method` or `shipping_service_type` column** (`backend/database/migrations/2026_08_27_100012_create_orders_table.php` & `2026_08_31_110000...`), `CreateOrderRequest.php` ignores `shipping_service_type`, `ShippingInfoCard.tsx:78-87` checks `order.shipping_service_type` (only populated if `shipping_snapshot.service_type` is mapped on frontend normalize!), and the buyer has **NO UI toggle** to choose Door-to-Door vs. FOB on either PDP or Checkout! `[CONFIRMED]` / `[CONFLICTING]`
- **Conflicting Default Incoterms Across Layers (`[CONFLICTING]`):**
  - `system_settings` in live `ayaan_production`: `default_incoterm = "DAP"`, `default_shipping_terms = "Express Air Freight (DAP / DDP)"`.
  - `DocumentHelper.php:316`: fallback default `'FOB Chattogram'`.
  - `OfferSheetService.php:157-158, 430-431`: `'FOB Dhaka (Port / Airport) Export'`, `'incoterm' => 'FOB'`.
  - `AdminDocumentSettingsController.php:62`: `'pi_shipping_terms'` defaults to `'FOB'`.
  - `src/app/dashboard/orders/[id]/page.tsx:1565`: labels `order.subtotal` as `"FOB Products Subtotal"`!
  - `src/components/admin/settings/preferences/SystemPreferencesSettings.tsx:25`: hardcodes mock `"FOB Dhaka"`.

### 8.2 Financial Treatment Rules (Door-to-Door vs. FOB)
1. **Door-to-Door Delivery (`door_to_door` / `weight_based`):**
   - Seller arranges DDP/DAP door delivery at the admin-configured USD/kg rate (`Shipping Cost = Total Billable Weight KG × Rate USD/KG`).
   - Shipping fee is **calculated on PDP (indicative) and authoritatively at Checkout / `POST /api/v1/orders`**, persisted on the order, and **payable by the buyer** (`Grand Total = Net Merchandise + Tax + Shipping + Other Charges`). `[INFERRED]`
2. **FOB — Shipping Arrangement by Buyer (`fob` / buyer-arranged or Discuss Directly):**
   - Buyer arranges own freight forwarder from Dhaka / Chattogram (`shipping_cost = $0.00`).
   - Must **NEVER silently apply the `$12/kg` fee** to an FOB order! `shipping_cost` MUST be `0.00`, `shipping_snapshot.delivery_mode = 'fob'`, `shipping_snapshot.applied_rate_per_kg_usd = null` (or `0.00` informational, `quoted_shipping_charge = 0.00`), and Commercial Documents must print `Incoterm: FOB` / `Shipping: Buyer Arranged (FOB) — $0.00` (or `Excluded`) rather than charging `$12/kg`. `[CONFIRMED]`
3. **Coexistence Note:** Because `CheckoutModal` currently uses `aramex` vs `manual` (`"DISCUSS DIRECTLY"`), adding explicit **Door-to-Door ($rate/kg)** vs **FOB (Buyer Arranges)** (while keeping `Aramex` when enabled and `Discuss Custom Freight` if desired) requires confirming exact checkout card taxonomy in Section 20 (`UBD-2`). `[CONFIRMED]`

---

## 9. Admin Configuration and RBAC Impact

### 9.1 Existing Admin Settings & Document Settings Architecture
| Mechanism | Controller & Route | Current Permissions (`backend/routes/api.php`) | Storage & Caching | Current UI Page |
| :--- | :--- | :--- | :--- | :--- |
| **Shipping Settings** | `ShippingController::settings` (`GET /api/v1/shipping/settings` public; `GET/PATCH/POST /api/v1/admin/settings/shipping`) | Public read; Admin read `permission:settings.view`; Admin write `permission:settings.edit` (`api.php:706-711`). **BUG:** Currently writes NO `AuditLog`/`ActivityLogger` entry! `[CONFIRMED]` | `SystemSetting` (`group = 'shipping'`, key `aramex_enabled`). Does NOT invalidate `site_settings_public` cache. | `/ayc/settings?tab=preferences` (`SystemPreferencesSettings.tsx`) — top card **only** toggles `aramex_enabled`. Bottom form saves only to `mockStore`! `[CONFIRMED]` |
| **Tax & Document Settings** | `AdminDocumentSettingsController` (`GET/PUT /api/v1/admin/document-settings`, `POST .../preview`) | `permission:documents.manage` (requires `['document.view', 'settings.view']` in `Permission.php:267`). Logs via `ActivityLogger`. `[CONFIRMED]` | `SystemSetting` (`group = 'financial'` for `tax_rate_percent` `float`, `tax_is_enabled` `boolean`). | `/ayc/document-management` (`TaxConfigurationTab.tsx`) — validated numeric rate + live preview sandbox + clear historical-order notice! `[CONFIRMED]` |
| **Public Site Settings** | `PublicSettingsController::getPublicSettings` (`GET /api/v1/settings/public`) | Public, cached `site_settings_public` for `3600s` (`PublicSettingsController.php:20`). `AdminSettingsController` flushes `Cache::forget('site_settings_public')`. | Redis cache DB 1 (`cache.php` / `database.php`). | Consumed across storefront header/footer/SEO. |

### 9.2 RBAC & Storage Design Recommendation
- **Storage Convention:** Store inside existing `system_settings` table under `group = 'shipping'`:
  - `weight_shipping_enabled` (`boolean`, default `'1'`) — enables/disables the fixed USD/kg delivery option without breaking courier/FOB toggles.
  - `shipping_rate_per_kg_usd` (`float`, stored formatted `12.00`, default `12.00`) — matches `SystemSetting::get(..., 12.00)` & `tax_rate_percent` (`float`, `financial`) conventions.
  - Optional future-proofing: `weight_shipping_method_label` (`string`, default `'Door to Door Delivery'`) & `weight_shipping_basis` (`string`, default `'gross_weight_kg'`). `[INFERRED]`
- **RBAC Analysis (Least Privilege):**
  - Look at `backend/app/Models/Permission.php:117-121,299-303`:
    - `settings.edit` currently grants write access to Site Title, Logo, WhatsApp, Social Links, Legal Pages, Business/Bank settings (`PUT /admin/settings`, `PUT /admin/settings/business`, `PUT /admin/legal/{type}`). Giving a shipping/logistics manager `settings.edit` purely to update the USD/kg rate would violate least-privilege by exposing bank accounts, legal pages, and SEO settings! `[CONFIRMED]`
    - Conversely, `aramex.settings.edit` (under Integrations) is scoped only to Aramex credentials/test, while `shipping_operator` role (`RbacPermissionCatalogSeeder.php:278-291`) only has `order.shipping.view`, `order.shipping.update`, and `aramex.settings.view`. `[CONFIRMED]`
  - **Recommended Least-Privilege Strategy:** Introduce a dedicated granular permission slug **`shipping.rate.manage`** (requires `['settings.view']` or standalone Logistics Settings read **`shipping.rate.view`**), OR gate `PATCH /admin/settings/shipping` rate updates by `can($user, 'shipping.rate.manage') || can($user, 'settings.edit')` while adding a dedicated **"Shipping Rate Configuration"** card/sub-route so a non-Super-Admin pricing/logistics manager can adjust `shipping_rate_per_kg_usd` without gaining `settings.edit` over bank details or legal pages (`[INFERRED]` — confirm role assignment in Section 20 `UBD-5`).
- **Effect of Admin Rate Change (`$12/kg -> $15/kg`) Across Lifecycles:**
  1. **New PDP Views:** Fetch fresh public shipping config (`GET /api/v1/shipping/settings` cached briefly or invalidated immediately on `PATCH /admin/settings/shipping` + `Cache::forget('shipping_settings_public')` + `Cache::forget('site_settings_public')`), so PDP immediately displays `$15.00/kg`. `[CONFIRMED]`
  2. **Existing Cart Sessions:** Cart stores *merchandise quantities only*, not locked shipping quotes — so revisiting cart/checkout dynamically recalculates at `$15.00/kg` and shows an updated estimate before `Confirm Order`. `[CONFIRMED]`
  3. **Checkout Validation & Submission:** Backend always computes shipping cost from live DB `shipping_rate_per_kg_usd` (or returns `409 Conflict` / clear price-updated notice if client passes an `expected_shipping_rate` that drifted while modal was open!). `[INFERRED]`
  4. **Existing Pending Orders & Previously Issued Offer Sheets / PIs / CIs:** **MUST NOT CHANGE.** Order records and commercial documents must read strictly from persisted `orders.shipping_cost` and frozen `orders.shipping_snapshot` (`shipping_rate_per_kg_usd`), never re-querying live `SystemSetting` (`shipping_rate_per_kg_usd`)! `[CONFIRMED]`

---

## 10. Database and API Impact

### 10.1 Exact Existing Schema Inspection (`backend/database/migrations/` & Live PostgreSQL)
- **`products`:** Has `weight_grams` (`integer`, nullable, currently all `NULL` in prod). No `unit_weight_kg`, `gross_weight`, or `cbm` column. `[CONFIRMED]`
- **`product_variants`:** No weight columns. `[CONFIRMED]`
- **`product_shipping_package_profiles`:** `id`, `product_id (FK cascade)`, `package_quantity (int)`, `quantity_max (int nullable)`, `carton_count (int default 1)`, `carton_length/width/height (numeric 10,2)`, `dimension_unit (varchar 10 default 'cm')`, `gross_weight (numeric 10,2)`, `net_weight (numeric 10,2 nullable)`, `weight_unit (varchar 10 default 'kg')`, `notes (varchar 255 nullable)`, `is_active (bool default true)`. **Missing composite unit-weight or precision beyond `decimal(10,2)`** (max precision `0.01 kg` = `10 g`). `[CONFIRMED]`
- **`orders`:** `subtotal (decimal 12,2)`, `shipping_cost (decimal 12,2)`, `tax_rate (decimal 5,2 nullable)`, `tax_amount (decimal 12,2)`, `other_charges (decimal 12,2)`, `discount_amount (decimal 12,2)`, `total_amount (decimal 12,2)`, `shipping_method (varchar 100 nullable)`, `carrier (varchar 100 nullable)`, `shipping_quote_id (varchar 100 nullable)`, `shipping_snapshot (json nullable)`, `document_snapshot (jsonb nullable)`. **Note:** `shipping_cost`, `subtotal`, `total_amount` are `numeric(12,2)`. `shipping_service_type` and `transport_method` columns do **NOT** exist on `orders` table (they only exist optionally inside JSON `shipping_snapshot`). `[CONFIRMED]`
- **`order_items` / `cart_items` / `quotation_items`:** No `unit_weight_kg`, `line_weight_kg`, or `shipping_cost` columns exist (`2026_08_27_100013_create_order_items_table.php` + follow-up migrations). `[CONFIRMED]`
- **`system_settings`:** `key` (unique string), `value` (`text nullable`), `type` (`string`: `'boolean'`, `'integer'`, `'float'`, `'json'`, `'string'`), `group` (`string`). No migration needed to store new keys (`shipping_rate_per_kg_usd`, `weight_shipping_enabled`), though a data migration/seeder should insert default `shipping_rate_per_kg_usd = '12.00'` idempotently (like `2026_11_14_000001` does for SEO keys). `[CONFIRMED]`

### 10.2 API Endpoint & OpenAPI Impact Audit (`contracts/openapi.yaml` & `docs/07` / `21`)
| Endpoint | Current Payload / Contract | Required Phase 2 Changes | OpenAPI Update Required (`contracts/openapi.yaml`) |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/shipping/settings` | Returns `{aramex_enabled, is_aramex_enabled, aramex_status}` | Add `weight_shipping_enabled`, `shipping_rate_per_kg_usd` (float formatted `12.00`), `currency: 'USD'`, `supported_delivery_modes`. | Yes (`get_shipping_settings` response schema) `[CONFIRMED]` |
| `PATCH / POST /api/v1/admin/settings/shipping` | Accepts `aramex_enabled` / `is_aramex_enabled` booleans only (`permission:settings.edit`). | Accept & validate `shipping_rate_per_kg_usd` (`numeric`, `min:0`, `max:10000`, `decimal:0,2`), `weight_shipping_enabled` (`boolean`), log via `ActivityLogger`, invalidate cache, gate cleanly with `shipping.rate.manage` / `settings.edit`. Also consider `POST /admin/settings/shipping/preview` matching `TaxConfigurationTab`. | Yes (`ShippingController@updateSettings` + optional preview route) `[CONFIRMED]` |
| `GET /api/v1/products`, `GET /api/v1/products/{slugOrId}` (`ProductResource`) | Exposes `shipping_package_profiles` with `gross_weight` & `total_gross_weight`; omits `weight_grams` & unit KG weight. | Expose normalized `unit_weight_kg` (precision 4 decimals), `weight_source` (`package_profile`/`product`/`missing`), `has_weight_configured`, and `weight_grams` (read/write if used), plus profile `total_gross_weight_kg` (converted from `lbs`/`g` to `kg`). `ProductController::store`/`update` must validate `weight_grams` / `unit_weight_kg`. | Yes (`Product` schema + `POST/PUT /products` validation contract) `[CONFIRMED]` |
| `GET /api/v1/cart`, `POST /api/v1/cart/items`, `PUT /api/v1/cart/items`, `POST /api/v1/cart/merge` (`CartResource` / `CartItemResource`) | `CartItemResource` omits weights & profiles; `CartResource` omits shipment weight & shipping estimate. | Eager-load `items.product.shippingPackageProfiles`; expose `unit_weight_kg`, `line_weight_kg`, `has_weight_configured` on `CartItemResource` and `shipment_weight_kg` / `estimated_weight_shipping` on `CartResource`. | Yes (`CartResource` / `CartItemResource` schemas) `[CONFIRMED]` |
| `POST /api/v1/shipping/quote` (`ShippingController::quote`) | Returns courier quotes (`aramex`, `akij`) + `shipment_specs`. | Fix `total_gross_weight` & `lbs`/`g` unit conversion bug; include authoritative `weight_based_quote` breakdown (`total_billable_weight_kg`, `rate_per_kg_usd`, `shipping_cost_usd`, `line_weights`, `missing_weight_product_ids`) and `fob` zero-cost metadata; never fall back to `250g/pc` silently when missing. | Yes (`post_shipping_quote` request/response schema) `[CONFIRMED]` |
| `POST /api/v1/checkout/validate` & `POST /api/v1/orders` | `validateCheckout` calls `OrderCalculationService`; `OrderController::store` runs divergent inline code trusting client `shipping_cost`. | Unify BOTH on `OrderCalculationService::calculate()` + `WeightBasedShippingService`. Accept `delivery_mode` / `shipping_service_type` (`door_to_door` \| `fob` \| `aramex` \| `discuss_directly`) & optional `expected_shipping_cost` / `expected_rate_per_kg_usd` for optimistic drift check; **never trust client `shipping_cost`**. | Yes (`CreateOrderRequest` + `OrderResource` schema) `[CONFIRMED]` |
| `GET /api/v1/orders/{id}/documents/{docType}` (`PI`, `CI`, `OFFER_SHEET`) | Reads order totals, hardcodes `$0` PI shipping, reads CI dual-ledger. | Read frozen `shipping_snapshot` (`shipping_weight_kg`, `shipping_rate_per_kg_usd`, `shipping_charge`, `delivery_mode`, `pricing_model`, `items_weight_breakdown`). | Yes (Commercial Document DTO contract) `[CONFIRMED]` |

---

## 11. Order Persistence and Snapshot Requirements

1. **Why Current Storage Is Insufficient (`[CONFIRMED]`):**
   - `orders.shipping_snapshot` (`json` nullable) currently stores `{provider, mode, shipping_method, carrier, quoted_shipping_charge, carton_count, gross_weight, net_weight, weight_unit, cbm, total_cbm, chargeable_weight, quoted_at, is_provisional}`.
   - It lacks `delivery_mode` (`door_to_door` | `fob` | `discuss_directly` | `aramex`), `pricing_model` (`per_kg_flat` | `fob_zero` | `courier_api` | `admin_quoted`), `applied_rate_per_kg_usd`, `rate_currency`, `total_billable_weight_kg`, `raw_total_weight_kg`, `weight_rounding_rule`, `shipping_included_in_collectible` (critical for Dual-Ledger distinction!), and `items` weight breakdown (`[{order_item_id, product_id, sku, quantity, unit_weight_kg, line_weight_kg, weight_source, raw_profile_unit}]`).
   - `order_items` has **zero** weight columns; if a product is later edited (its profile weight changed) or deleted (`product_id` becomes `NULL` on hard delete or soft-deleted), historical PI/CI/Packing Lists lose exact per-line weights if only the order total was saved.
2. **Recommended Persistence Design (Backward-Compatible):**
   - **Option 1 (Minimal Schema Churn — JSON Snapshot + Columns on `order_items`/`orders`):**
     - Add to `orders` (nullable so all historical orders remain 100% intact):
       - `shipping_delivery_mode` (`varchar(32) nullable`, e.g., `'door_to_door'`, `'fob'`, `'aramex'`, `'discuss_directly'`)
       - `shipping_rate_per_kg_usd` (`decimal(10,2) nullable`)
       - `shipping_weight_kg` (`decimal(12,4) nullable`)
       - *(Optional convenience)* `shipping_included_in_payable` (`boolean default false` — `false` for all 8 existing orders and future `fob`/`discuss_directly`/admin-post-quoted orders; `true` for checkout `door_to_door` weight-based orders and prepaid `aramex` orders!).
     - Add to `order_items` (nullable):
       - `unit_weight_kg` (`decimal(12,6) nullable`)
       - `line_weight_kg` (`decimal(12,4) nullable`)
     - Store full reproducible breakdown inside `orders.shipping_snapshot` (`pricing_model`, `delivery_mode`, `total_billable_weight_kg`, `applied_rate_per_kg_usd`, `calculated_shipping_cost_usd`, `items_breakdown`).
   - **Historical Order Invariant:** Leave all existing orders with `shipping_delivery_mode = NULL` and `shipping_included_in_payable = false`, never backfilling new `$12/kg` fees onto historical rows. Changing `shipping_rate_per_kg_usd` (`$12 -> $15`) or editing a product's weight after order placement **never** alters any existing order's `shipping_cost`, `shipping_weight_kg`, `shipping_rate_per_kg_usd`, `total_amount`, or regenerated PDF documents (`[CONFIRMED]`).

---

## 12. Order Sheet / Offer Sheet Impact

### 12.1 Terminological Resolution ("Order Sheet" vs "Offer Sheet") — `[CONFIRMED]` / `[CONFLICTING]`
In AYC's codebase, **`ORDER_SHEET` is mapped directly to `OFFER_SHEET`**:
- `OrderController::document()` (`:1402-1404` & `:1425-1427`): `in_array($normalizedType, ['OFFER_SHEET', 'ORDER_SHEET'])`.
- `DocumentPdfService::VIEW_MAP` (`:24-25`): maps both `'OFFER_SHEET'` and `'ORDER_SHEET'` to `'pdf.offer-sheet'`.
- `OrderShippingSnapshotTest.php:198-205`: `GET /orders/{id}/documents/ORDER_SHEET` returns JSON from `OfferSheetService::generateForOrder()` with `'title' => 'COMMERCIAL OFFER SHEET'`.

### 12.2 CRITICAL ARCHITECTURAL DIVERGENCE ON `OFFER_SHEET` / `ORDER_SHEET` (`[CONFLICTING]`)
When calling `/api/v1/orders/{id}/documents/OFFER_SHEET` (or `ORDER_SHEET`):
- **JSON endpoint (no `?format=pdf`):** Calls `OfferSheetService::generateForOrder($order)` (`OfferSheetService.php:18-169`), which returns the **order's line items, buyer info, `shipping_charge => $order->shipping_cost`, `grand_total => $order->total_amount`** (plus a bug at `:127` hardcoding `+30 days` validity instead of 7 days, and `:75` reading nonexistent `$product->gross_weight`). `[CONFIRMED]`
- **PDF download endpoint (`?format=pdf` / `/pdf`) & `SendOrderConfirmationEmailJob.php:113`:** Calls **`ProductOfferSheetService::getOrGenerateForOrder($order)`** (`ProductOfferSheetService.php:419-448`), which **completely ignores `OfferSheetService::generateForOrder()`** and instead merges static **product-level catalog brochure PDFs** (`offer-sheet.blade.php:451-632`), printing:
  - Standard gallery, product specs, and MOQ/Bulk/Full Stock tier table
  - **`shippingTerms = 'FOB Dhaka (Port / Airport) Export'`, `'shipping' => 0.00`**, **zero buyer name, zero order number, zero ordered shipping charge, zero order total!** `[CONFIRMED]`
  - Only if ALL order products are deleted (`empty($orderedProducts)` on `:437`), does it fall back to `OfferSheetService::generateForOrder($order)` — and if passed to `DocumentPdfService`, `offer-sheet.blade.php` itself only knows how to render **product gallery/specs/pricing tiers**, NOT an Order-level Financial Summary card! `[CONFIRMED]`

### 12.3 What Needs Attention for Offer Sheet / Order Sheet in PROMPT 2
- **Required Decision (`UBD-3` in Section 20):** The user specifically asked for shipping charges to be reflected in **"1. Order Sheet / Offer Sheet. 2. Proforma Invoice (PI). 3. Commercial Invoice (CI)."**
  - Currently, **Order-level JSON** for `ORDER_SHEET`/`OFFER_SHEET` includes `shipping_charge` and `grand_total`, whereas **Order-level PDF / email attachment** is a merged product catalog spec pack (`ProductOfferSheetService`), **not** an order-summary PDF!
  - Furthermore, if catalog product-level Offer Sheets remain static brochures, any product Offer Sheet listing `Weight` / `Gross Weight (MOQ)` (`OfferSheetService.php:75`, `src/lib/offer-sheet.ts:593`) must fix `$product->gross_weight` -> `shippingPackageProfiles` (`total_gross_weight` in kg) and invalidate `ProductOfferSheetService::computeFingerprint()` (`:74-75`) when profile weights change.
  - For **Order-level `ORDER_SHEET` / `OFFER_SHEET` PDF** (and JSON), PROMPT 2 should clarify with the stakeholder (Section 20 `UBD-3`) whether an Order Summary cover page / dedicated order-sheet section (showing order lines, total weight, `$rate/kg`, shipping charge, and order total) should be prepended or whether `ORDER_SHEET` renders an Order Offer Sheet while `ProductOfferSheetService` serves product catalog sheets — while preserving email & download SHA-256 byte parity (`X-PDF-Hash`!). `[CONFIRMED]`

---

## 13. Proforma Invoice (PI) Impact

### 13.1 Current Implementation (`ProformaInvoiceService.php` & `proforma-invoice.blade.php`)
- `ProformaInvoiceService::generateForOrder()` (`:340-465`):
  - `calculateShipmentTotals($order)` computes cartons, CBM, and `total_gross_weight` (`profile->gross_weight * lineCartons`, ignoring `weight_unit` `'lbs'`/`'g'`).
  - Line `351`: **`$shipping = 0.00; // Confirmed business rule: Shipping is excluded from PI total`**. Even if `$order->shipping_cost > 0` in the database, `generateForOrder()` forces `$shipping = 0.00` in `financials.shipping_charge`, `'shipping' => 0.00`, `'shipping_fee' => 0.00`, `'total_payable' => $merchandisePayable + $taxAmount`, and `'grandTotal' => $merchandisePayable + $taxAmount` (`:419-451`)! `[CONFIRMED]`
- `backend/resources/views/pdf/proforma-invoice.blade.php`:
  - Line `79`: `$shippingArrangement = 'Discuss Directly on WhatsApp or Email';`
  - Lines `515-517`: hardcodes `"Arrangements and carrier booking to be confirmed via WhatsApp or email. Shipping charges are excluded from the merchandise total."`
  - Lines `544-546`: hardcodes `"Shipping Charge: Excluded"`! `[CONFIRMED]`
- **Existing Test Assertion (`ProformaInvoiceConsistencyTest.php:170-203`):** Explicitly asserts `$payload['shipping'] == 0.00`, `"Shipping Charge:"` + `"Excluded"` present on a `'Discuss Directly'` order. Meanwhile `OrderShippingSnapshotTest.php:191-193` fails/conflicts because it expects `$piRes->json('data.financials.shipping_charge') === 125.50`! `[CONFLICTING]`

### 13.2 Required Behavior for Weight-Based Shipping & FOB
- **Door-to-Door Weight-Based Order (`shipping_delivery_mode = 'door_to_door'` / `'weight_based'`):**
  - Buyer selected shipping **before** placing the order (`$324.80 + $540.00 = $864.80`).
  - PI **MUST** display and include shipping:
    - Shipment Summary block: Total Weight (`45.00 kg`), Shipping Rate (`$12.00 / kg`), Delivery Mode (`Door to Door Delivery`), CBM.
    - Financial Summary table: `Goods Value / Subtotal ($324.80)`, `Discount ($0.00)`, `Net Merchandise Value ($324.80)`, `Tax ($0.00)`, `Shipping Charge (45.00 kg × $12.00/kg): $540.00`, **`TOTAL PAYABLE AMOUNT: $864.80 USD`**.
    - Left shipping note block: display actual Door-to-Door weight-based shipping method & rate rather than `"Discuss Directly on WhatsApp... Shipping charges are excluded"`. `[CONFIRMED]`
- **FOB / Discuss Directly Order (`shipping_delivery_mode = 'fob'` or `'discuss_directly'` or historical `NULL`):**
  - Preserves existing behavior: `Shipping Charge: Excluded` (or `FOB — Buyer Arranged ($0.00)`), `TOTAL PAYABLE AMOUNT` = `Net Merchandise + Tax` (`ProformaInvoiceConsistencyTest` stays 100% green!). `[CONFIRMED]`

---

## 14. Commercial Invoice (CI) and Dual-Ledger Analysis

### 14.1 How AYC's Existing Dual-Ledger Rule Works (`CommercialInvoiceService.php` & `Order.php`)
Direct verification of `CommercialInvoiceService.php:54-152, 378-550` and `Order.php:761-784`:
- **$collectibleTotal (`Order::calculateAuthoritativeTotal`):**
  - `netMerchandise = max(0, round(subtotal - discount, 2))`
  - `taxAmount = persisted tax_amount` (taxed ONLY on `netMerchandise`)
  - `customer_collectible_total = max(0, round(netMerchandise + taxAmount, 2))` *(historically excluded shipping)*
- **$totalPayable (`commercial_invoice_total`):**
  - `totalPayable = max(0, round(netMerchandise + taxAmount + shipping, 2))`
- **`resolvePaymentAccounting()` (`CommercialInvoiceService.php:85-100`):**
  - `shippingSettled = max(0.0, round($shipping, 2))`
  - `ciAmountPaid = min($ciTotal, round($actualVerifiedPaid + $shippingSettled, 2))`
  - `ciBalanceDue = max(0.0, round($ciTotal - $ciAmountPaid, 2))`
  - Payment status (`PAID` / `PARTIAL` / `PAYMENT PENDING`) uses `$customerCollectibleBalanceDue = max(0, round($collectibleTotal - $actualVerifiedPaid, 2))`. `[CONFIRMED]`

### 14.2 Critical Collision & Dual-Ledger Reconciliation Formula
Look closely at what breaks if `resolvePaymentAccounting()` is left untouched when `Door-to-Door Weight-Based Shipping` is added at checkout:
- Suppose Buyer places the reference order (`subtotal = $324.80`, `tax = $0.00`, `Door-to-Door weight-based shipping = $540.00`, `grand total = $864.80`, **`paid = $0.00`**) and downloads or views an unpaid/admin CI or later uploads partial payment of `$400.00`:
  - Under the **unmodified** Dual-Ledger formula (`paid + $shipping`):
    - Even with `$0.00` verified customer payment, CI would treat `$540.00` shipping as **already settled**, reporting `Amount Paid: $540.00`, `Balance Due: $324.80` instead of `$864.80`!
    - Worse, when admin opens Payment Proof Review expecting buyer to pay `$864.80`, `Order::calculateAuthoritativeTotal()` returns `'total_amount' => $collectibleTotal = $324.80`, letting the buyer mark an `$864.80` order **`PAID`** after wiring only `$324.80` (`-$540.00` revenue loss)!! `[CONFIRMED]`
- **Safe Unified Settlement Model (Preserving Legacy Dual-Ledger Invariant):**
  - Distinguish explicitly via persisted boolean **`orders.shipping_included_in_payable`** (or `delivery_mode` inside `shipping_snapshot`):
    1. **Case A — Checkout-Priced Shipping (`shipping_included_in_payable = true`, e.g., Door-to-Door `$12/kg` or online `Aramex`):**
       - Shipping was part of the checkout commercial offer (`$324.80 + $540.00 = $864.80`).
       - `collectibleTotal = netMerchandise + taxAmount + shippingCost + otherCharges = $864.80`.
       - **`shippingSettled = 0.00`** in `CommercialInvoiceService::resolvePaymentAccounting()`: `ciAmountPaid = actualVerifiedPaid`, `ciBalanceDue = max(0, round($864.80 - actualVerifiedPaid, 2))`. When buyer wires `$864.80`, `Paid = $864.80`, `Balance Due = $0.00`, `Status = PAID`! Neither shipping nor payment is added twice or forged as verified payment. `[INFERRED]`
    2. **Case B — Legacy / FOB / Discuss Directly / Post-Order Admin Freight (`shipping_included_in_payable = false`, all `8` existing orders & `CommercialInvoiceConsistencyTest` cases):**
       - `collectibleTotal = netMerchandise + taxAmount` (shipping excluded from buyer's collectible debt if settled separately offline, `FOB = $0.00`), preserving **100%** backward compatibility with `CommercialInvoiceConsistencyTest` tests `1–16` and existing historical orders (`[CONFIRMED]`).
- **CI Blade Display (`commercial-invoice.blade.php:405-408, 567-574`):**
  - Already prints `TOTAL GROSS WEIGHT`, `TOTAL CBM`, and a `Shipping Fee` row (`Excluded` when `<= 0`, `$X.XX` when `> 0`)! Extend Shipment Summary / Financial Summary to also print the frozen rate (`@ $12.00/kg`) and `FOB — Buyer Arranged` / `Door-to-Door ($12.00/kg)` clarity without altering tax rows or `Total Payable`. `[CONFIRMED]`

---

## 15. Security and Financial Integrity Risks

| Severity | Vulnerability / Risk Found in Current Code | Exact Evidence Location | Required PROMPT 2 Mitigation |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | **Client-Submitted `shipping_cost` & `shipping_snapshot` Trusted Blindly on Order Creation:** Attacker or bug can send `shipping_cost: 0` or `0.01` on `POST /api/v1/orders` for a `100 kg` shipment and `OrderController::store()` persists it without server recomputation. | `OrderController.php:720-721`, `738-740` `[CONFIRMED]` | Reject/ignore client `shipping_cost` and `shipping_snapshot` financial totals; compute strictly via `OrderCalculationService::calculate()` / `WeightBasedShippingService` inside DB transaction. |
| **CRITICAL** | **Dual-Ledger Underpayment Risk on Checkout-Included Shipping:** `Order::calculateAuthoritativeTotal()` (`:771`) omits `shipping_cost` from `customer_collectible_total`; admin payment approval would mark an `$864.80` door-to-door order as `PAID` when only `$324.80` is wired, and CI would show `$540.00` as already paid before receipt! | `Order.php:771-783`, `CommercialInvoiceService.php:88,96`, `Admin\OrderController.php:522-545,1318-1365`, `src/lib/financials/order-financials.ts:56-68` `[CONFIRMED]` | Track `shipping_included_in_payable` explicitly on `orders`; include checkout Door-to-Door shipping in `collectibleTotal` and `total_amount`, while keeping `false` only for legacy post-quoted offline freight & FOB (`$0`). |
| **HIGH** | **Silent Client Discount Injection When No Coupon Is Applied:** `OrderController::store()` line `702` accepts raw `$discountAmountReq` if `coupon_code` is empty (does not check admin permission)! | `OrderController.php:701-705` `[CONFIRMED]` | Eliminate inline `OrderController::store()` math completely and route through `OrderCalculationService::calculate()`. |
| **HIGH** | **Single-Carton & Unit-Conversion Undercharging (`lbs` -> `kg`, `carton_count`):** `1` live product uses `'lbs'` and `155/161` active profiles have `carton_count > 1`; current quote/order code forgets both unit conversion and carton multiplication. | `ShippingController.php:142`, `OrderCalculationService.php:375`, `OrderController.php:751`, `ProformaInvoiceService.php:249`, `CommercialInvoiceService.php:249` `[CONFIRMED]` | Normalize all units (`kg`, `lbs * 0.45359237`, `g / 1000`) and multiply per-carton `gross_weight × carton_count` in one shared `WeightBasedShippingService`. |
| **HIGH** | **Fabricated Weight Fallbacks Mask Missing Weights:** Failing back to `0.25 kg/pc`, `0.35 kg/pc`, or `15 kg/ctn` silently quotes wrong shipping on the `4` live products that have no weight configured. | `ShippingController.php:149`, `OrderController.php:757`, `OrderCalculationService.php:381`, `src/services/product.service.ts:320,1472`, `mock-shipping.ts:24` `[CONFIRMED]` | Never fabricate shipping weights on the backend or frontend; fail closed or block Door-to-Door with explicit missing-weight state / FOB-or-Discuss-Directly fallback (see Section 20 `UBD-4`). |
| **HIGH** | **PDF Cache Stale-Serve Risk & `ProductOfferSheet` Un-hashed Weight Profiles:** `CommercialPdfArtifactService::computeOrderFingerprint()` hashes `shipping_cost` and non-existent `$product->cbm`/`$product->gross_weight`, **not** `shipping_snapshot` weight/rate/mode or `shippingPackageProfiles`! Likewise `ProductOfferSheetService::computeFingerprint()` hashes non-existent `$product->cbm`/`$product->gross_weight`. | `CommercialPdfArtifactService.php:262-283,314-315`, `ProductOfferSheetService.php:74-75` `[CONFIRMED]` | Include `shipping_weight_kg`, `shipping_rate_per_kg_usd`, `shipping_delivery_mode`, `shipping_included_in_payable`, and `shippingPackageProfiles` checksums in fingerprints + bump `LAYOUT_VERSION`. |
| **MEDIUM** | **Precision & Rounding Drift:** `gross_weight` is `decimal(10,2)` (`0.01 kg` step = `$0.12` step at `$12/kg`). `products.weight_grams` is integer grams (`±0.001 kg` -> `±$0.10` drift on `232 pcs @ 45 kg`). Intermediate PHP float rounding before multiplying could lose/add cents. | `2026_08_31_100000...php:21`, `2026_08_27_100004...php:36`, `CartResource.php` `[CONFIRMED]` | Store per-unit weight at **`decimal(12,6)`** (`0.000001 kg` precision), line/order weight at **`decimal(12,4)`**, keep unrounded float/BCMath intermediates through `sum(line_weight_kg)`, apply `round(total_billable_weight_kg * rate, 2)` **once** to USD `decimal(12,2)`. |
| **MEDIUM** | **Catalog / Settings Cache Stale Reads & Overbroad `settings.edit` Permission:** `GET /shipping/settings` reads un-cached DB today (or if cached, must flush on update); `ProductController::store`/`update` writes profiles and calls `CatalogCacheService::invalidateProduct($product)` (`:2547`). Missing dedicated `shipping.rate.manage` permission could grant bank/legal edit via `settings.edit`. Also `ShippingController::updateSettings` omits `ActivityLogger` audit entry and negative/absurd rate bounds! | `ShippingController.php:41-66`, `ProductController.php:2547`, `Permission.php:299-300` `[CONFIRMED]` | Validate `0 <= rate <= 10000` (`numeric`, max 2 decimals), add `ActivityLogger` entry, flush settings cache on update, add granular permission `shipping.rate.manage`. |
| **LOW** | **Negative/NaN Inputs & Prototype `next.config.ts` Build Suppression:** Invalid rate inputs (`-5`, `NaN`, `Infinity`) or missing weight bounds on admin profile forms; `next.config.ts:6` has `ignoreBuildErrors: true` (`npx tsc --noEmit` must still pass cleanly). | `docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md:82`, `PackageCalculatorService.php` `[CONFIRMED]` | Enforce strict backend Laravel validation (`numeric|min:0|max:10000|regex:/^\d+(\.\d{1,2})?$/`) & client guards + run `npx tsc --noEmit`. |

---

## 16. Existing Test Coverage

### 16.1 Relevant Existing Tests Mapped by Domain
| Area | Backend PHPUnit Tests (`backend/tests/`) | Frontend / Integration Tests (`tests/`) | Critical Caveats / Potential Breakages in PROMPT 2 |
| :--- | :--- | :--- | :--- |
| **Shipping Settings & Snapshots** | `Feature/Order/OrderShippingSnapshotTest.php` (`:135` asserts `gross_weight=24.0` single-carton on 2-carton product; `:143,191` expects `$125.50` on PI!); `Feature/Order/DiscussDirectlyShippingOrderTest.php` (`shipping_cost=0`); `Feature/Order/ShippingCountryValidationTest.php`; `Feature/Shipping/AramexShipmentTest.php` | `tests/checkout-shipping-method-layout.test.ts` (asserts 2-column grid, `shipping-option-aramex` first, `shipping-option-manual` second, default `manual`); `tests/browser-checkout-auth-and-address-persistence-acceptance.ts`; `tests/partial-shipment-delivery-safety-and-admin-shipping.test.ts` | **`OrderShippingSnapshotTest`** conflicts with current PI exclusion rule AND tests single-carton `gross_weight=24.0`. **`checkout-shipping-method-layout.test.ts`** regex-matches `CheckoutModal.tsx` DOM ids & default `"manual"` state — updating checkout shipping cards requires updating these contract assertions thoughtfully. `[CONFIRMED]` |
| **Package Profiles & Weights** | `Feature/Catalog/ShippingPackageProfileTest.php` (`test_centralized_cbm_calculation`, `test_admin_can_create_product_with_shipping_package_profiles`, `test_validation_rejects_invalid_dimensions_and_weights`, range matching, full-stock specs) | `tests/product-detail-simplified-commerce-and-logistics.test.ts`; `tests/size-colour-specifications-and-package-assortment.test.ts`; `tests/cleanup-variant-preview-reserved-stock-packaging-cbm.test.ts` | Note `ShippingPackageProfileTest` (`:308-395`) tests `calculateShipmentSpecsForQuantity()`. Updating it to convert `'lbs'`/`'g'` and clarify `gross_weight` vs `total_gross_weight` must preserve existing CBM & range tests. `[CONFIRMED]` |
| **Checkout & Order Calculation** | `Feature/Order/CheckoutTest.php` (`:68,124` explicitly asserts **old `$15 <= $150` and `$0 > $150` flat shipping** + hardcoded `5%` tax!); `Feature/Order/WholesalePricingAndOrderManagementTest.php`; `Feature/Order/GuestCheckoutValidationAndDeferredAuthTest.php`; `Unit/Order/WholesaleFinancialPrecisionArithmeticTest.php` | `tests/financial-precision-and-rounding.test.ts`; `tests/canonical-customer-order-lifecycle.test.ts`; `tests/order-flow-final-regression.test.ts` | **`CheckoutTest.php`** already assumes the legacy `$15 / >$150` rule (`OrderCalculationService.php:335`). Removing `$15/$150` in favor of `$12/kg` / FOB requires updating `CheckoutTest` cleanly. `[CONFIRMED]` |
| **Commercial Documents, PI, CI, Offer Sheet & Emails** | `Feature/Documents/ProformaInvoiceConsistencyTest.php` (`:170-203` asserts `Excluded` on Discuss Directly PI); `Feature/Documents/CommercialInvoiceConsistencyTest.php` (16+ tests asserting dual-ledger CI settlement); `Feature/Documents/DynamicTaxEngineAndOrderLifecycleTest.php`; `Feature/Documents/DocumentSettingsApiTest.php`; `Feature/Order/OrderCommercialDocumentsTest.php`; `Feature/Order/OrderDocumentTotalsAndAddressConsistencyTest.php`; `Feature/Order/OrderConfirmationEmailTest.php`; `Feature/Order/TransactionalOrderEmailLifecycleTest.php` | `tests/commercial-invoice-redesign-and-shipping-fee.test.ts` (20 assertions checking `commercial-invoice.blade.php` and `CommercialInvoiceService` dual-ledger); `tests/proforma-invoice-7-day-validity-and-rejection.test.ts`; `tests/order-totals-pi-address-and-validity.test.ts`; `tests/commercial-and-proforma-documents-visual-regression.test.ts`; `tests/offer-sheet-complete-lifecycle.test.ts`; `tests/offersheet-pdf-compression.test.ts` | **`commercial-invoice-redesign-and-shipping-fee.test.ts:60`** checks literal substring `"max(0.0, round($netMerchandise + $taxAmount + $shipping, 2))"` in `CommercialInvoiceService.php`! Preserve compatibility with those assertions while scoping dual-ledger via `shipping_included_in_payable`. `[CONFIRMED]` |
| **Admin RBAC & POS** | `Feature/Rbac/RbacGranularEnforcementTest.php`; `Feature/Rbac/RbacFoundationTest.php`; `Feature/Admin/AdminPosSaleWorkflowTest.php`; `Feature/Admin/AdminPosPhase3DocumentWorkflowTest.php` | `tests/rbac-authorization-dashboard-and-security.test.ts`; `tests/rbac-pending-admin-and-matrix.test.ts`; `tests/admin-pos-handover-and-invoice-tax.test.ts`; `tests/pos-custom-quantity-add-to-cart.test.ts` | Notice POS must stay unaffected (`shipping_cost = 0`, `POS In-Store Handover`) unless cashier intentionally selects shipped mode; verify RBAC permission count tests (`Permission::catalog()` + `RbacPermissionCatalogSeeder` + `src/lib/permissions.ts`) if adding `shipping.rate.manage`. `[CONFIRMED]` |

---

## 17. Proposed Regression Test Matrix (PROMPT 2)

Every row below must be covered by automated PHPUnit feature/unit tests and TypeScript / Playwright acceptance tests in PROMPT 2 (never using live production financial transactions):

| ID | Scenario / Edge Case | Setup / Inputs | Expected Backend & Frontend Result |
| :--- | :--- | :--- | :--- |
| **T01** | **1 kg shipment @ $12/kg** | 1 product (`1.00 kg` for qty), Door-to-Door | Weight `1.00 kg`, Shipping `$12.00` |
| **T02** | **2 kg shipment @ $12/kg** | 1 product (`2.00 kg` for qty), Door-to-Door | Weight `2.00 kg`, Shipping `$24.00` |
| **T03** | **0.5 kg shipment @ $12/kg** | 1 product (`0.50 kg` for qty), Door-to-Door | Weight `0.50 kg`, Shipping `$6.00` |
| **T04** | **2.5 kg shipment @ $12/kg** | 1 product (`2.50 kg` for qty), Door-to-Door | Weight `2.50 kg`, Shipping `$30.00` |
| **T05** | **5 different products totaling 3 kg** | 5 SKUs (`0.4 + 0.6 + 0.5 + 0.7 + 0.8 = 3.0 kg`) | Combined `3.00 kg × $12 = $36.00` (NOT `5 × $12`) |
| **T06** | **10 pcs weighing 0.2 kg each** | 1 SKU, `qty = 10`, `unit_weight_kg = 0.2000` | Combined `2.00 kg × $12 = $24.00` |
| **T07** | **Reference case (`$1.40 × 232`, `45 kg`)** | `unit_price = $1.40`, `qty = 232`, `weight = 45.00 kg`, `rate = $12.00`, `tax = 0%`, Door-to-Door | Subtotal `$324.80`, Shipping `$540.00`, Gross Total `$864.80`; PDP shows `~$2.33/pc` shipping & `$3.73/pc` inclusive price |
| **T08** | **Admin rate change `$12 -> $15/kg`** | Authorized admin updates `shipping_rate_per_kg_usd = 15.00` | New PDP/Cart/Checkout uses `$15/kg` (`45 kg -> $675.00`); `ActivityLogger` audit row written; cache invalidated |
| **T09** | **Historical order immutability after rate/weight edit** | Order placed at `$12/kg` (`$540.00`); admin raises rate to `$15/kg` & edits product weight | Order still returns `$540.00`, `45 kg`, `$12/kg`, `$864.80`; regenerated PI/CI PDF retains `$540.00` byte-for-byte |
| **T10** | **Weight units normalization (`lbs`, `g`, `kg`)** | Profile in `'lbs'` (`22.0462 lbs ≈ 10 kg`) and `'g'` (`500 g = 0.5 kg`) combined | Correctly converts to KG before summing & multiplying rate |
| **T11** | **Multi-carton profile scaling (`carton_count > 1`)** | `package_quantity = 232`, `carton_count = 3`, `gross_weight = 15.00 kg` (per carton) | Total profile weight resolved as `45.00 kg` (`3 × 15`), NOT single-carton `15.00 kg` |
| **T12** | **Package assortment + Product variants** | Package-assorted product (`MOQ 200`, `S/M/L/XL` breakdown) & variant-based SKU ordered across mixed cart | Package allocation constraints preserved; weight computed by physical pieces (`200`), zero per-variant duplication |
| **T13** | **Zero / Null / Negative / Missing weights** | Admin tries `-1` / `0` weight -> `422` validation error; legacy product with `NULL` weight at checkout | Per UBD-4: blocks Door-to-Door auto-pricing cleanly with explicit error or falls back to FOB / Discuss Directly without fabricating `0.25kg` |
| **T14** | **Tiny weight & USD rounding accuracy** | `unit_weight = 0.001 kg × 3 = 0.003 kg` @ `$12/kg = $0.036` -> `$0.04`; `1/3` fractional cents across multi-line carts | No premature integer gram truncation; final USD rounded once via half-up to 2 decimal places |
| **T15** | **Large wholesale quantity** | `50,000 pcs × 0.35 kg = 17,500 kg × $12 = $210,000.00` | Fits `numeric(12,4)` weight (`up to 99,999,999.9999`) & `numeric(12,2)` USD without overflow |
| **T16** | **Invalid / unauthorized admin rate update** | Customer token, CSR (`settings.view` only), or negative/string/`100000` rate | Returns `401`/`403` for unauthorized roles; `422` for `< 0`, non-numeric, `> max`, or >2 decimals |
| **T17** | **FOB vs Door-to-Door toggle & country change** | Switch PDP & Checkout between `FOB` (`$0` shipping) and `Door-to-Door` (`$540` shipping) + change country (`GB -> US`) | `FOB` keeps `shipping_cost = 0.00` everywhere (order, PI, CI); `Door-to-Door` updates shipping; switching countries preserves flat `$12/kg` cleanly (until country zones exist) |
| **T18** | **Cart mutation & Guest-to-Auth merge** | Add 1 item as guest -> login -> merge -> change qty / deselect 1 of 2 items -> revalidate | Weight & shipping recalculate strictly for selected items; partial checkout only charges shipping for checked-out items |
| **T19** | **Discounts + Dynamic Tax (`5%` & `0%`) interaction** | `subtotal = $1000`, `10% coupon ($100)`, `tax = 5%`, `weight = 10 kg ($120)` | `net_merchandise = $900`, `tax = $45.00` (shipping excluded from tax!), `shipping = $120.00`, `total = $1065.00` |
| **T20** | **Client shipping price tampering rejection** | Malicious `POST /api/v1/orders` sends `shipping_cost: 0.01` & fake `shipping_snapshot.gross_weight: 0.1` for Door-to-Door `45 kg` order | Server ignores client numbers and charges authoritative `$540.00` (or rejects with `422`/`409` if `expected_shipping_cost` mismatch check fails) |
| **T21** | **Payment approval & Dual-Ledger CI parity** | (A) Door-to-Door order (`$324.80 + $540 = $864.80`) paid `$864.80` vs `$400` partial vs `$0` unpaid; (B) Legacy `Discuss Directly` order (`$1000`) + admin adds `$150` freight | (A) Unpaid CI shows `Paid: $0.00, Balance Due: $864.80`; Partial `$400` -> `Due: $464.80`; Full `$864.80` -> `PAID, Due: $0.00`. (B) Legacy Dual-Ledger tests remain `100%` green |
| **T22** | **Returns, Refunds & Cancellations** | Full refund / return / cancellation on paid Door-to-Door order (`$864.80`) | `remaining_refundable` caps at paid `$864.80`, stock restores correctly without mutating `shipping_snapshot` |
| **T23** | **PI, Offer/Order Sheet & CI PDF + Email SHA-256 parity** | Place Door-to-Door order -> queue `SendOrderConfirmationEmailJob` & download `/documents/PI/pdf` & `/documents/OFFER_SHEET/pdf` -> approve -> CI PDF | Downloaded PDF SHA-256 (`X-PDF-Hash`) equals email attachment `checksum_sha256` byte-for-byte; cache invalidates cleanly on status/payment transition without picking up new admin rate |

---

## 18. Exact Implementation File Inventory

Every file listed below was directly inspected in the workspace (`[CONFIRMED]`):

| File Path | Current Responsibility | Required Modification | Reason |
| :--- | :--- | :--- | :--- |
| `backend/database/migrations/2026_11_XX_..._add_weight_shipping_columns.php` *(new)* | N/A (schema extension) | Add `products.unit_weight_kg decimal(12,6) nullable`, `orders.shipping_delivery_mode varchar(32) nullable`, `orders.shipping_rate_per_kg_usd decimal(10,2) nullable`, `orders.shipping_weight_kg decimal(12,4) nullable`, `orders.shipping_included_in_payable boolean default false`, `order_items.unit_weight_kg decimal(12,6) nullable`, `order_items.line_weight_kg decimal(12,4) nullable`; seed `shipping_rate_per_kg_usd = '12.00'` & `weight_shipping_enabled = '1'` in `system_settings`. | Precise sub-gram unit weights, immutable order/line snapshots, zero corruption of 8 historical orders. |
| `backend/app/Services/Shipping/WeightBasedShippingService.php` *(new)* | N/A | Centralize rate retrieval/validation (`SystemSetting`), unit conversion (`kg`/`lbs`/`g` -> KG), product unit-weight resolution, cart/order aggregation, delivery mode rules (`door_to_door`, `fob`, `aramex`, `discuss_directly`), and per-line breakdown snapshots. | Single source of truth across PDP/quote, Cart, Checkout, Order creation, and Documents. |
| `backend/app/Services/Shipping/PackageCalculatorService.php` | Profile validation & CBM math | Add authoritative `convertWeightToKg(float $val, string $unit): float` helper (`kg`, `lbs * 0.45359237`, `g / 1000`) + validate unit weight bounds if supplied. | Fixes `'lbs'`/`'g'` conversion gap (`1` live `'lbs'` product). |
| `backend/app/Models/SystemSetting.php` | Typed `get`/`set` + `isAramexEnabled()` helpers | Add `getShippingRatePerKgUsd()`, `setShippingRatePerKgUsd()`, `isWeightShippingEnabled()`, plus public shipping config DTO helper. | Matches existing `isAramexEnabled()` pattern. |
| `backend/app/Models/Product.php` | Weight `weight_grams` fillables/casts; `calculateShipmentSpecsForQuantity()` | Add `unit_weight_kg` fillable/cast (`decimal:6`), `resolveShippingUnitWeightKg()` / fix `calculateShipmentSpecsForQuantity()` unit conversion and `total_gross_weight` exposure cleanly. | Fixes `gross_weight` vs `total_gross_weight` and missing `unit_weight_kg` access. |
| `backend/app/Models/Order.php` | `calculateAuthoritativeTotal()`, `getCommercialDocument()`, `$fillable`/`$casts` | Add new columns to `$fillable`/`$casts`; update `calculateAuthoritativeTotal()` to include shipping in `customer_collectible_total` & `total_amount` when `shipping_included_in_payable === true`, preserving `false` behavior for legacy/FOB/post-quoted orders. | Prevents underpayment & Dual-Ledger collision on checkout-included Door-to-Door orders. |
| `backend/app/Models/OrderItem.php` | `$fillable`/`$casts` | Add `unit_weight_kg` & `line_weight_kg` fillables/casts. | Preserves per-line weight even if product is later edited or deleted. |
| `backend/app/Models/Permission.php` & `backend/database/seeders/RbacPermissionCatalogSeeder.php` | Defines 157 RBAC permissions & default roles | Add granular permission `shipping.rate.manage` (`requires: ['settings.view']`) and seed onto `super_admin` / appropriate shipping/pricing role. | Least-privilege rate editing without granting bank/legal `settings.edit`. |
| `backend/app/Http/Controllers/Api/V1/ShippingController.php` | `settings()`, `updateSettings()`, `quote()` | Return `shipping_rate_per_kg_usd` & `weight_shipping_enabled` in `settings()`; validate/save rate & write `ActivityLogger` audit + clear cache in `updateSettings()` (authorize `shipping.rate.manage \|\| settings.edit`); fix `quote()` to return weight-based quote, use `total_gross_weight` converted to KG, remove `250g` fabrication; add `preview()` if needed. | Enables zero-deploy rate config + accurate multi-item weight estimation API. |
| `backend/routes/api.php` | Public & Admin `/shipping` and `/admin/settings/shipping` routes | Update permission middleware on `PATCH/POST /admin/settings/shipping` to `permission:shipping.rate.manage\|settings.edit` (or add dedicated `/shipping-rate` route if separated) & register preview route if added. | Enforces RBAC at route boundary. |
| `backend/app/Http/Controllers/Api/V1/ProductController.php` | `store()`, `update()`, `shippingSpecs()`, cache invalidation | Validate/persist optional `unit_weight_kg` / `weight_grams` alongside `shipping_package_profiles`; ensure cache & `ProductOfferSheet` invalidation trigger on weight changes. | Allows admin per-piece or profile weight editing via API. |
| `backend/app/Http/Resources/Api/V1/ProductResource.php`, `CartItemResource.php`, `CartResource.php`, `OrderResource.php`, `OrderItemResource.php` | API JSON serialization | Expose normalized `unit_weight_kg`, `has_weight_configured`, converted profile `total_gross_weight_kg` on `ProductResource` & `CartItemResource`; aggregate cart weight on `CartResource`; expose `shipping_delivery_mode`, `shipping_rate_per_kg_usd`, `shipping_weight_kg`, `shipping_included_in_payable`, `unit_weight_kg`/`line_weight_kg` on Order/OrderItem resources. | Feeds real server weights & totals to PDP, Cart, Checkout, Customer Orders, and Admin UI. |
| `backend/app/Http/Controllers/Api/V1/CartController.php` | `index()`, `addItem()`, `updateItem()`, `merge()`, `revalidate()` | Eager-load `items.product.shippingPackageProfiles` in all cart responses & pass active shipping settings/weight metadata cleanly. | Eliminates missing profile data in Cart & Checkout. |
| `backend/app/Services/Order/OrderCalculationService.php` | `calculate()`, `calculateTotals()` | Replace hardcoded `$subtotal >= 150 ? 0 : 15` and string check with `WeightBasedShippingService`; support `shipping_delivery_mode` (`door_to_door`, `fob`, `aramex`, `discuss_directly`, `pos_handover`), handle `"Discuss Directly — Freight Arranged by Export Team"`, compute normalized `gross_weight` (KG) & `items_weight_breakdown`. Keep `POS` shipping `= 0` by default unless freight requested. | Unifies server-side checkout calculation, coupon, tax, POS, and weight shipping. |
| `backend/app/Http/Requests/Order/CreateOrderRequest.php` | Order request normalization & validation | Normalize & validate `shipping_delivery_mode` / `shipping_service_type`, `expected_shipping_cost`, `expected_rate_per_kg_usd`. | Contracts & rejects invalid delivery modes early. |
| `backend/app/Http/Controllers/Api/V1/OrderController.php` | `validateCheckout()`, `store()`, `document()` | Refactor `store()` to delegate financial/weight/shipping calculation to `OrderCalculationService::calculate()` instead of trusting client `shipping_cost`/`discount_amount`; persist `unit_weight_kg`/`line_weight_kg` on `OrderItem` & frozen `shipping_*` fields + `shipping_snapshot`; pass `shipping_delivery_mode` through `validateCheckout`. | Closes critical client-tampering bypass & duplicate logic drift. |
| `backend/app/Http/Controllers/Api/V1/Admin/OrderController.php` | `updateStatus()`, `reviewPaymentProof()`, `updateShippingQuote()` | Preserve `shipping_included_in_payable` logic on collectible balances; ensure `updateShippingQuote()` / `reviewPaymentProof()` updates `shipping_snapshot` safely and respects historical rate lock. | Keeps admin confirmation, partial payments, and dual-ledger coherent. |
| `backend/app/Services/Documents/ProformaInvoiceService.php` & `backend/resources/views/pdf/proforma-invoice.blade.php` | Generates PI DTO & renders PI PDF | Include `shipping_cost`, `total_weight_kg`, `rate_per_kg_usd`, and `delivery_mode` when `shipping_included_in_payable` (Door-to-Door) is true; print dynamic rate/mode & total payable (`$864.80`) on Blade instead of `"Excluded"`, while keeping `Excluded` / `$0 FOB` for FOB & Discuss Directly orders. Fix `calculateShipmentTotals` unit conversion & per-carton totals. | Makes PI accurate for Door-to-Door orders without breaking FOB/Discuss Directly PIs. |
| `backend/app/Services/Documents/CommercialInvoiceService.php` & `backend/resources/views/pdf/commercial-invoice.blade.php` | Generates CI DTO & Dual-Ledger accounting | In `resolvePaymentAccounting()`: when `$order->shipping_included_in_payable` is `true`, set `$shippingSettled = 0.00` and `$collectibleTotal = $totalPayable`; retain existing dual-ledger (`shippingSettled = $shipping`) strictly when `shipping_included_in_payable` is `false`. Render weight & rate breakdown in Shipment/Financial Summary; fix `calculateShipmentTotals` unit conversion. | Guarantees buyer cannot skip paying Door-to-Door shipping on CI while keeping 16 existing dual-ledger tests intact. |
| `backend/app/Services/Documents/OfferSheetService.php`, `ProductOfferSheetService.php`, `backend/resources/views/pdf/offer-sheet.blade.php`, `packing-list.blade.php` | Offer/Order Sheet & Packing List DTO/PDFs | Fix nonexistent `$product->cbm`/`$product->gross_weight` bugs -> read `shippingPackageProfiles`/`unit_weight_kg` normalized to KG; surface order shipping fee, weight & rate in order `ORDER_SHEET`/`OFFER_SHEET` (subject to UBD-3 decision for order PDF layout vs merged product brochures); standardize unit weight display in `packing-list.blade.php` & `CommercialPdfArtifactService` fingerprint. | Satisfies Order/Offer Sheet accuracy & preserves SHA-256 cache/email parity. |
| `backend/app/Services/Documents/CommercialPdfArtifactService.php` & `DocumentHelper.php` | Order PDF fingerprint caching & snapshots | Bump `LAYOUT_VERSION`; include `shipping_delivery_mode`, `shipping_rate_per_kg_usd`, `shipping_weight_kg`, `shipping_included_in_payable`, `shipping_snapshot` hash, and `shippingPackageProfiles` hash in `computeOrderFingerprint()`; freeze weight/shipping metadata in `DocumentHelper::captureSnapshotData`. | Prevents stale cached PDFs & ensures email attachment == browser download parity. |
| `src/lib/shipping-calculator.ts` *(new)*, `src/services/shipping.service.ts`, `src/lib/financials/order-financials.ts`, `src/types/index.ts`, `src/types/b2b.ts` | Client shipping types, settings fetch, shared UI estimator, financial helper | Fetch & type `shipping_rate_per_kg_usd` & `weight_shipping_enabled`; add pure `calculateWeightBasedEstimate()` helper mirroring backend math; align `order-financials.ts` with `shipping_included_in_payable`. | Single shared client calculation helper across PDP, Cart, Checkout, and Order views. |
| `src/app/products/[slug]/ProductDetailView.tsx` & `src/components/product/ProductSelectedLogisticsRow.tsx` | PDP pricing, quantity stepper & logistics bar | Load dynamic rate (`shipping.service.ts`); add Door-to-Door vs FOB selector + destination country selector; render live weight, rate (`$12/kg`), estimated shipping (`$540`), shipping-inclusive unit price (`$3.73/pc`), and gross estimated total (`$864.80`) without altering stored unit price. Fix `ProductSelectedLogisticsRow` `'lbs'`/`'g'` -> `KG` display. | Delivers the required reference PDP user experience cleanly inside AYC's design system. |
| `src/services/product.service.ts` & `src/lib/mock-data/mock-shipping.ts` | Product normalizer & fallback quote builder | Remove silent fabricated defaults (`|| 15`, `quantity * 0.35 + cartonCount * 1.2`, `$6.50/kg`) and preserve `unit_weight_kg`, `weight_grams`, exact `null` weight state; update `mock-shipping.ts` only for mock frontend-only mode (`$12/kg`). | Prevents silent bogus shipping weights/prices when API weight is missing. |
| `src/lib/CartContext.tsx`, `src/services/cart.service.ts`, `src/app/cart/page.tsx`, `src/components/cart/CartDrawer.tsx` *(if present)*, `src/services/order.service.ts` | Cart state, subtotal, weight mapping & order POST payload | Propagate `unit_weight_kg` / `has_weight_configured` & live shipping settings to cart summary; send selected `shipping_service_type` / `shipping_delivery_mode` in `validateCheckout` & `createOrder`. | Shows accurate multi-SKU combined weight shipping before Checkout Modal opens. |
| `src/components/cart/CheckoutModal.tsx` | Checkout address, shipping options & order confirmation | Replace/extend shipping options cleanly with **Door to Door ($rate/kg)** vs **FOB (Buyer Arranges)** (keeping Aramex toggle & Discuss Custom Freight per UBD-2); persist selection in `CheckoutDraft`; show combined weight, rate, single shipment-level shipping line, discount, tax, and grand total (`$864.80`). | Implements single shipment-level shipping charge on checkout & prevents per-line fee multiplication. |
| `src/components/admin/products/form/ProductForm.tsx` & `ProductShippingSection.tsx` / `ProductBasicSpecificationsSection.tsx` | Admin product creation & editing | Add optional clear **Per-Piece Unit Weight (KG)** input (auto-computable from or synced cleanly with Package Profile `gross_weight / package_quantity`), fix `ProductForm.tsx:1610-1623` silent re-submission bug when clearing profiles, and convert/display total KG clearly. | Enables admins to configure weights on every product (and resolve the 4 weightless live products). |
| `src/components/admin/settings/preferences/SystemPreferencesSettings.tsx`, `src/components/admin/settings/business/BusinessSettings.tsx` *(or SettingsTabs)*, `src/lib/permissions.ts` | Admin shipping toggles & settings UI | Add **Weight-Based Shipping Rate Configuration (`USD/KG`)** panel (rate input, `$12.00` default/reset, toggle, live calculator sandbox matching `TaxConfigurationTab.tsx`, historical order immutability notice, validation & toast feedback), gated cleanly by `shipping.rate.manage` \| `settings.edit` (`SHIPPING_RATE_MANAGE` in `src/lib/permissions.ts`). | Allows authorized admins to update per-kg rate live without code edits or deploy. |
| `src/app/dashboard/orders/[id]/page.tsx`, `src/components/admin/orders/OrderFinancialSummary.tsx`, `ShippingInfoCard.tsx`, `OrderPaymentInventoryCard.tsx`, `src/lib/pdf-generator.ts` | Customer & Admin order financial & document views | Display delivery mode (`Door-to-Door` / `FOB`), weight (`45.00 kg`), rate (`$12.00/kg`), and exact `shipping_cost` matching backend `total_amount` / `shipping_included_in_payable`; align client fallback PDF generator (`pdf-generator.ts`) with weight-based PI/CI totals. | Keeps customer portal, admin panel, and fallback PDFs consistent with backend docs. |
| `contracts/openapi.yaml` + new/updated tests (`backend/tests/...`, `tests/...`) | API contract & regression verification | Update schemas/routes in `contracts/openapi.yaml`; update conflicted legacy assertions (`CheckoutTest`, `OrderShippingSnapshotTest`) and add comprehensive new unit, feature, RBAC, PDF, and Playwright tests from Section 17 matrix. | Keeps OpenAPI verification (`verify-openapi-route-contract.mjs`) and full test suite valid. |

*(Quick check: verify `CartDrawer.tsx` / cart components path before editing in PROMPT 2; `src/app/cart/page.tsx` and `src/components/cart/CheckoutModal.tsx` are confirmed `[CONFIRMED]`.)*

---

## 19. Recommended Implementation Architecture (Blueprint B–F)

### B. Database Changes (Zero Migration Execution in PROMPT 1)
1. **Extend `products` (optional/additive):** `unit_weight_kg` (`decimal(12,6) nullable`, after `weight_grams`). Zero disruption to existing rows; supports sub-gram accuracy (e.g., `0.193966 kg` for `45 kg / 232 pcs`). `weight_grams` stays nullable for backward compatibility.
2. **Reuse `product_shipping_package_profiles`:** Keep existing `gross_weight`, `net_weight`, `weight_unit`, `carton_count`, `package_quantity`, `quantity_max` columns; normalize `'kg'`, `'lbs'` (`× 0.45359237`), and `'g'` (`÷ 1000`) in code, treating `total_gross_weight = gross_weight × carton_count` consistently everywhere. *(Optional future column on profiles: `unit_weight_kg`, or derive dynamically from `total_gross_weight_kg / package_quantity`.)*
3. **Extend `orders` & `order_items` (nullable, additive):**
   - `orders`: `shipping_delivery_mode` (`varchar(32) nullable`), `shipping_rate_per_kg_usd` (`decimal(10,2) nullable`), `shipping_weight_kg` (`decimal(12,4) nullable`), `shipping_included_in_payable` (`boolean default false`).
   - `order_items`: `unit_weight_kg` (`decimal(12,6) nullable`), `line_weight_kg` (`decimal(12,4) nullable`).
4. **Seed `system_settings`:** Migration inserts `shipping_rate_per_kg_usd = '12.00'` (`type = 'float'`, `group = 'shipping'`) and `weight_shipping_enabled = '1'` (`type = 'boolean'`, `group = 'shipping'`) using `updateOrInsert` only if absent (`firstOrCreate` pattern so existing edits aren't overwritten).
5. **Historical Orders Preservation:** No backfill mutating amounts on existing `8` live orders (`shipping_included_in_payable = false`, `shipping_cost = 0`, `shipping_delivery_mode = null`).

### C. Backend Implementation Design (`WeightBasedShippingService`)
Create **`App\Services\Shipping\WeightBasedShippingService`**:
1. `getConfiguredRatePerKgUsd(): float` & `isWeightShippingEnabled(): bool` — reads `SystemSetting` (validating `>= 0`, `<= 10000`, `round(..., 2)`, default `12.00`).
2. `resolveProductWeightForQuantity(Product $product, int $quantity, ?string $policy = null): array`:
   - Priority order (transparent & deterministic):
     1. Active `ProductShippingPackageProfile` matching `$quantity` (exact/range/base MOQ profile per confirmed UBD-1 mode: linear `(total_gross_weight_kg / package_quantity) * quantity` vs carton-stepped `ceil`), normalized via `PackageCalculatorService::convertWeightToKg()`; OR
     2. Explicit `products.unit_weight_kg > 0`; OR
     3. Legacy `products.weight_grams > 0` (`weight_grams / 1000`).
   - Returns `['unit_weight_kg' => ?float, 'line_weight_kg' => ?float, 'weight_source' => 'package_profile'|'product_unit_weight'|'weight_grams'|'missing', 'has_weight_configured' => bool, 'raw_unit' => ?string]`.
3. `calculateShipment(array $lines, string $deliveryMode, ?float $explicitRatePerKg = null, ?string $countryCode = null): array`:
   - For **`door_to_door`**:
     - Sums unrounded `$rawTotalWeightKg = sum(line_weight_kg)` over all lines.
     - Fails closed (throws validation/domain exception unless fallback policy approved in UBD-4) if any line has `has_weight_configured === false` or `weight <= 0`.
     - Computes `$billableWeightKg = round($rawTotalWeightKg, 4)` *(or per UBD-6 rounding rule)* and **`$shippingCostUsd = round($billableWeightKg * $ratePerKg, 2)`** — computed **once at shipment level**, never per SKU line.
   - For **`fob` / `discuss_directly` / `pos_handover`**:
     - Still records informational physical `total_weight_kg` (if available) for Packing List / Commercial Invoice shipment summary, while enforcing **`$shippingCostUsd = 0.00`**, `shipping_included_in_payable = false`, `applied_rate_per_kg_usd = null`.
4. **Integrate Single Authority Everywhere:**
   - `ShippingController::quote()`: calls `WeightBasedShippingService` alongside existing courier quotes (`aramex`, `akij`).
   - `OrderCalculationService::calculate()`: delegates shipping math & `shipping_snapshot` construction directly to `WeightBasedShippingService`; handles `"Discuss Directly — Freight Arranged by Export Team"`, `"fob"`, `"door_to_door"`, `"weight_based"`, `"aramex"`.
   - `OrderController::store()`: calls `OrderCalculationService::calculate()`, writes `order_items.unit_weight_kg`/`line_weight_kg` and `orders.shipping_*`, freezes full breakdown inside `orders.shipping_snapshot`, and rejects `shipping_cost` client spoofing.

### D. Frontend Implementation Design
1. **Shared Utility (`src/lib/shipping-calculator.ts`):** Pure TypeScript functions `normalizeWeightKg(value, unit)`, `resolveProductShippingWeight(product, qty)`, and `calculateShippingEstimate({ items, deliveryMode, ratePerKgUsd })` matching backend formulas cleanly without fabricated defaults.
2. **PDP (`ProductDetailView.tsx` + `ProductSelectedLogisticsRow.tsx`):**
   - Fetch `/shipping/settings` once (via React Query / context / `shippingService.getSettings()`).
   - Display interactive **Shipping Options** (`Door to Door Delivery` vs `FOB — Buyer Arranges`) and **Destination Country Selector** inside the decision column without disrupting `QuantityStepper` or `Add to Cart`.
   - Show dynamic summary lines: `Base Price/pc`, `Qty (pcs)`, `Total Weight (kg)`, `Rate ($12/kg)`, `Estimated Shipping`, **`Shipping-Inclusive Price / pc`** (`baseUnitPrice + shippingCost / qty`), and **`Gross Estimated Total`**.
   - Show crisp disabled/warning guidance if `has_weight_configured === false` (never showing `$0` Door-to-Door silently as if shipping were free!).
3. **Checkout (`CheckoutModal.tsx` & `/cart`):**
   - Render clear shipping mode cards preserving testability & mobile responsiveness (`Door-to-Door Delivery` showing live combined KG × `$rate/kg`, `FOB — Buyer Arranges ($0)`, `Discuss Directly` / `Aramex`).
   - Show single **Estimated Shipping** line (`<total_kg> kg × $<rate>/kg = $<amount>`), **Product Subtotal**, **Discount**, **Tax (on Net Merchandise only)**, and **Estimated Order Total**; persist selection across login redirect via `CheckoutDraft`.

### E. Admin Implementation Design
1. **Shipping Rate Settings Panel:**
   - Mount cleanly inside `/ayc/settings?tab=preferences` (inside the existing `Carrier & Shipping Services` card in `SystemPreferencesSettings.tsx`, right alongside `Aramex Priority Air Express`, wired strictly to real API `/api/v1/admin/settings/shipping` — NOT `mockStore`!) or an intuitive Shipping Settings sub-panel linked under `Settings & Config`, using the proven UX pattern from `TaxConfigurationTab.tsx`:
     - Numeric USD/KG input (`min 0`, `max 10000`, step `0.01`, default `$12.00 USD / KG` badge + quick Reset to Default `$12.00` button).
     - Live enable/disable toggle (`weight_shipping_enabled`).
     - Interactive sandbox weight preview (`e.g. 45 kg -> $540.00`).
     - Explicit banner noting: *"Rate updates apply strictly to new quotes, carts, and future orders; historical orders and issued invoices remain frozen."*
   - Gated by `shipping.rate.manage` (or `settings.edit` fallback on backend/frontend per UBD-5).
2. **Product Weight Management (`ProductForm.tsx` / `ProductShippingSection.tsx`):**
   - Add an explicit **Unit Weight per Piece (KG)** field (supporting 4–6 decimals for light garments like `0.1940 kg` or grams converter helper) synced/cross-checked with Carton Profile `gross_weight` (`kg` / `lbs` converted to KG in real-time preview), and fix `ProductForm.tsx:1610-1623` so editing/updating weights always persists cleanly.

### F. Document Implementation Design (PI, CI, Order/Offer Sheet)
- **Single Source of Truth:** All commercial documents read frozen values from `$order->shipping_delivery_mode`, `$order->shipping_weight_kg`, `$order->shipping_rate_per_kg_usd`, `$order->shipping_cost`, `$order->shipping_included_in_payable`, and `$order->shipping_snapshot` (`DocumentHelper::ensureCommercialIdentitySnapshot` + `computeOrderFingerprint`).
- **Proforma Invoice (`ProformaInvoiceService` + `proforma-invoice.blade.php`):**
  - If `$order->shipping_included_in_payable` (`door_to_door`): display shipment weight, USD/kg rate, delivery method text, numeric `Shipping Charge`, and `TOTAL PAYABLE AMOUNT = Net Merchandise + Tax + Shipping`.
  - If `fob` or `discuss_directly` (`false`): show `Shipping Charge: Excluded` (or `FOB — Buyer Arranged ($0.00)`) and keep `TOTAL PAYABLE AMOUNT = Net Merchandise + Tax`.
- **Commercial Invoice (`CommercialInvoiceService` + `commercial-invoice.blade.php`):**
  - Respect `$order->shipping_included_in_payable` in `resolvePaymentAccounting()` (`shippingSettled = 0` when `true` so shipping is billed & paid by the customer just like merchandise; `shippingSettled = $shipping` ONLY when `false` for legacy post-quoted admin freight).
  - Print Total Weight (`KG`), applied rate (`@ $X.XX/kg` if weight-based), and Delivery Mode / Incoterm (`Door-to-Door DDP/DAP` vs `FOB`) cleanly.
- **Offer Sheet / Order Sheet:** Implement UBD-3 decision while keeping `ProductOfferSheetService` SHA-256 checksum parity across `/documents/OFFER_SHEET/pdf` and `SendOrderConfirmationEmailJob`.

---

## 20. Unresolved Business Decisions (Require Client Confirmation Before PROMPT 2 Code)

| ID | Question | Options Found in Codebase | Recommendation if Unconfirmed |
| :--- | :--- | :--- | :--- |
| **UBD-1** | **Package Weight Scaling on Non-Multiple / Custom Quantities:** When a product only has a carton profile (e.g., `232 pcs` in `3` cartons = `45 kg`, so `1 carton = 15 kg = ~77 pcs`), should arbitrary quantities (`POS`, `Full Stock`, or fractional quantities) scale **linearly per piece** (`(45 / 232) × qty`) or **step up by full cartons** (`ceil(qty / pcsPerCarton) × 15 kg`, as `ProductSelectedLogisticsRow.tsx` does for CBM/GW)? *(For exact MOQ/package multiples on storefront, both are identical when `qty` is a multiple of `package_quantity`!)* | Linear per-piece weight (`unit_weight_kg × qty`) matches Prompt 1's formulas (`10 pcs × 0.2 kg = 2 kg -> $24`); carton-step (`ceil`) avoids fractional cartons in freight reality. | Use **linear per-piece weight (`unit_weight_kg × qty`)** for all shipping cost billing (and retain `ceil` master-carton count strictly for display of physical cartons/CBM in Packing Lists). `[CONFLICTING]` |
| **UBD-2** | **Checkout Shipping Mode Taxonomy (`Door-to-Door`, `FOB`, `Discuss Directly`, `Aramex`):** How should `CheckoutModal.tsx`'s current 2-card UI (`ARAMEX` [disabled] \| `DISCUSS DIRECTLY`) evolve alongside `Door to Door ($12/kg)` and `FOB (Buyer Arranges)`? | (A) Make **Door to Door ($12/kg)** + **FOB (Buyer Arranges)** the primary two delivery options, plus an optional **Discuss Custom Sea/Bulk Freight** link/mode & gated **Aramex** card when enabled; OR (B) Replace default `DISCUSS DIRECTLY` wording with **FOB — Buyer Arranges / Discuss Directly ($0)** alongside **Door-to-Door ($12/kg)**. | Option **(A)/(B)**: Present **`Door to Door Delivery ($rate/kg)`** (default when product weights exist) and **`FOB / Buyer Arranged (or Discuss Directly — $0)`**, keeping `Aramex` card gated cleanly behind `aramex_enabled`. `[INFERRED]` |
| **UBD-3** | **Order Sheet / Offer Sheet PDF vs. Merged Product Brochure PDFs:** Currently `GET /orders/{id}/documents/OFFER_SHEET/pdf` returns merged static **product brochure** PDFs (no order shipping/total table), whereas `GET /orders/{id}/documents/OFFER_SHEET` JSON returns **order-level** financials & `shipping_charge`. | (A) Keep product gallery/spec pages AND **prepend an Order Commercial Summary Cover Page** showing itemized qty, weight, `$rate/kg`, shipping fee, and grand total when downloaded for an Order; OR (B) Render `ORDER_SHEET` purely as an Order Summary PDF and keep `ProductOfferSheetService` for product brochures. | **Option (A)** (prepend 1-page Order Commercial Summary onto the merged Product Offer Sheets via `PdfMergerService`), preserving existing 2–3 page product spec sheets AND fulfilling "shipping included in Order Sheet / Offer Sheet PDF". `[CONFLICTING]` |
| **UBD-4** | **Behavior When Any Cart/Order Product Has Missing (`NULL` / `0`) Weight (`4 / 139` live published products lack weights):** | (A) **Block** Door-to-Door checkout (auto-switch/force `FOB` or `"Discuss Directly"` with explicit UI message `"Shipping weight unavailable — confirm freight directly with export team"`), OR (B) Admin backfills the `4` live products before release and backend throws `422` if weight is missing on Door-to-Door checkout. | **Option (B) + graceful UI fallback to FOB / Discuss Directly**: NEVER fabricate weight (`250g`); backfill the `4` products prior to go-live and fail closed (`422` on Door-to-Door if missing weight) while still allowing `FOB` / `Discuss Directly`. `[CONFIRMED]` |
| **UBD-5** | **RBAC Permission & Settings Tab Placement:** Should non-Super-Admin staff with a narrow **`shipping.rate.manage`** permission edit `$12/kg`, or should it require `settings.edit` / `documents.manage`? And should UI live in `/ayc/settings?tab=preferences` (under `Carrier & Shipping Services`) or a dedicated Shipping Rate tab / Document Management? | Existing `settings.edit` covers branding/banking/legal (`AdminSettingsController`); `documents.manage` covers Tax & Exporter (`AdminDocumentSettingsController`). | Add granular **`shipping.rate.manage`** permission (also satisfied by `isSuperAdmin` / `settings.edit` if opted), and place UI right inside **Admin Settings (`Carrier & Shipping Services`)** with optional link from Document Management. `[INFERRED]` |
| **UBD-6** | **Minimum Billable Weight, Fractional Weight Rounding, and FOB Collection:** Should tiny weights (e.g., `0.2 kg -> $2.40`) charge exact fractional weight (`0.2 kg`), or impose a `0.5 kg`/`1.0 kg` minimum / `ceil` rounding? Also confirm **Tax base** remains strictly `Net Merchandise` (excluding `$12/kg` shipping). | Prompt 1 examples (`0.5 kg -> $6`, `2.5 kg -> $30`, `10 × 0.2 kg = 2 kg -> $24`) prove exact fractional KG weight (`no ceil to 1 kg`) is desired, and `TaxCalculationService` explicitly excludes shipping. | Keep **exact fractional KG weight** (4 decimals) × configured rate rounded once to 2 USD decimals (`round(weight_kg * rate, 2)`), zero `ceil` inflation, and **keep shipping excluded from tax**. `[CONFIRMED]` |

---

## 21. Risks and Implementation Dependencies

1. **Production Missing-Weight Remediation Dependency:** `4 / 139` published products in `ayaan_production` have no weight data, `1` product uses `'lbs'`, and `249 / 249` have `products.weight_grams = NULL`. Before turning on Door-to-Door weight-based shipping as default on production, the catalog manager must audit/populate weights for all published products (especially the `4` missing items and verify the `1` `'lbs'` row & multi-carton `gross_weight` rows!). `[CONFIRMED]`
2. **Existing Failing CI & Test Baseline:** Per `docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md:43`, GitHub Actions is currently blocked on billing (`2026-11-15`), `2,034` PHPUnit tests already have `115` pre-existing failures/errors (`89` failures + `26` errors, largely from tax/warehouse changes), and ESLint has `7` pre-existing errors. Run scoped test suites AND fix any regression introduced cleanly without using pre-existing failures as an excuse. `[CONFIRMED]`
3. **Uncommitted Local Workspace Changes (`main@d086636`):** Local working tree already has uncommitted docs/contracts/scripts cleanup (`24 ??`, `392 D`, `71 M`). Never reset or clobber them when implementing PROMPT 2. `[CONFIRMED]`
4. **Dual-Ledger Test Compatibility:** Updating `CommercialInvoiceService::resolvePaymentAccounting()` or `ProformaInvoiceService` without gating strictly via `shipping_included_in_payable` will break up to `16` tests in `CommercialInvoiceConsistencyTest.php` and `20` checks in `commercial-invoice-redesign-and-shipping-fee.test.ts`. `[CONFIRMED]`
5. **Email Queue & PDF Cache Coordination on VPS:** Order confirmation emails are dispatched onto `ORDER_MAIL_QUEUE=default` via Supervisor (`numprocs=1`). Bumping `CommercialPdfArtifactService::LAYOUT_VERSION` and adding shipping columns/snapshots to `computeOrderFingerprint()` ensures newly placed/updated orders render fresh PDFs immediately without poisoning old cached PDFs or breaking email/download byte parity. `[CONFIRMED]`
6. **In-Flight Tax & `MockStore` Trap:** Never copy the local-storage `mockStore.saveSystemPreferences()` bug from the lower half of `SystemPreferencesSettings.tsx`; rate persistence MUST hit PostgreSQL `system_settings` via Sanctum-authenticated Laravel API (`Aramex` toggle in top half is the real API pattern). `[CONFIRMED]`

---

## 22. Clear Handover Specification & Acceptance Criteria for PROMPT 2

### 22.1 Recommended Phased Implementation Sequence
Execute PROMPT 2 strictly in this dependency order:

1. **Step 1 — Resolve Business Decisions & DB Schema Migration:**
   - Lock decisions `UBD-1`..`UBD-6` with client (or confirm defaults noted in Section 20).
   - Create additive migration adding `products.unit_weight_kg`, `orders.shipping_delivery_mode`, `orders.shipping_rate_per_kg_usd`, `orders.shipping_weight_kg`, `orders.shipping_included_in_payable`, `order_items.unit_weight_kg`, `order_items.line_weight_kg`, and seeding `shipping_rate_per_kg_usd = 12.00` + `weight_shipping_enabled = true` into `system_settings`.
   - Seed `shipping.rate.manage` permission cleanly in `Permission.php` & `RbacPermissionCatalogSeeder.php`.
2. **Step 2 — Core Weight & Shipping Engine (`PackageCalculatorService`, `WeightBasedShippingService`, Models):**
   - Implement `convertWeightToKg()` (`kg`, `lbs`, `g`), `resolveProductWeightForQuantity()`, and `calculateShipment()` in `WeightBasedShippingService` + `SystemSetting` helpers.
   - Update `Order::calculateAuthoritativeTotal()` to branch cleanly on `shipping_included_in_payable`.
   - Write unit tests covering `T01–T07`, `T10–T15`.
3. **Step 3 — Settings, Product & Quote APIs (`ShippingController`, `ProductController`, Resources):**
   - Update `ShippingController::{settings, updateSettings, quote}` with rate validation, `ActivityLogger`, cache invalidation, and real multi-SKU weight-based breakdown (removing `250g` fallback).
   - Expose normalized weights on `ProductResource`, `CartResource`, `CartItemResource`, `OrderResource`, `OrderItemResource` + validate/persist optional `unit_weight_kg` / `weight_grams` in `ProductController::{store, update}` + eager-load `shippingPackageProfiles` in `CartController`.
   - Update `contracts/openapi.yaml`.
4. **Step 4 — Unified Checkout & Order Creation (`OrderCalculationService`, `CreateOrderRequest`, `OrderController`):**
   - Route `OrderController::store()` cleanly through `OrderCalculationService::calculate()`.
   - Freeze `shipping_*` columns + full `shipping_snapshot` (`items_breakdown`) + `order_items.*_weight_kg` at checkout; reject client-tampered `shipping_cost`. Keep `POS` working unchanged (`shipping_cost = 0`, custom whole-number quantities intact).
   - Run & update `CheckoutTest`, `OrderShippingSnapshotTest`, new checkout/tampering tests (`T16–T20`).
5. **Step 5 — Commercial Documents & Email Parity (`PI`, `CI`, `Offer/Order Sheet`, `Packing List`, `CommercialPdfArtifactService`):**
   - Update `ProformaInvoiceService`, `CommercialInvoiceService`, `OfferSheetService`, `ProductOfferSheetService`, `DocumentHelper`, `CommercialPdfArtifactService` (`computeOrderFingerprint` + `LAYOUT_VERSION`), and Blade views (`proforma-invoice.blade.php`, `commercial-invoice.blade.php`, `offer-sheet.blade.php`, `packing-list.blade.php`).
   - Run `ProformaInvoiceConsistencyTest`, `CommercialInvoiceConsistencyTest`, `OrderConfirmationEmailTest`, and add `T21–T23`.
6. **Step 6 — Frontend & Admin UI (`src/`):**
   - Build shared `src/lib/shipping-calculator.ts` (zero fabricated weight defaults).
   - Update Admin Settings (`SystemPreferencesSettings.tsx`, `src/lib/permissions.ts`), Admin Product Form (`ProductForm.tsx` / `ProductShippingSection.tsx`), Admin & Customer Order Details (`OrderFinancialSummary.tsx`, `ShippingInfoCard.tsx`, `OrderPaymentInventoryCard.tsx`, `src/app/dashboard/orders/[id]/page.tsx`, `src/lib/financials/order-financials.ts`, `src/lib/pdf-generator.ts`).
   - Implement reference UX on PDP (`ProductDetailView.tsx`, `ProductSelectedLogisticsRow.tsx`) and Checkout (`CheckoutModal.tsx`, `CartContext.tsx`, `order.service.ts`, `shipping.service.ts`, `product.service.ts`).
7. **Step 7 — Full Verification & Regression Gate (Section 14.G Acceptance Criteria):**
   - Before concluding PROMPT 2, verify ALL acceptance criteria below pass in fresh test runs.

### 22.2 Acceptance Criteria for Feature Completion (Blueprint G)
1. **Dynamic Rate Zero-Deploy Guarantee:** Changing `shipping_rate_per_kg_usd` from `$12.00` to `$15.00` via Admin UI immediately reflects on PDP, Cart, Checkout, and new Orders without code changes, Next.js rebuild, or redeploy (`T08`).
2. **Shipment-Level Weight Arithmetic (`T01–T07`, `T10–T12`):** Multi-SKU carts aggregate total physical KG once (`sum(line_weight_kg) × rate`) with `'lbs'`/`'g'` normalized accurately to KG; reference case (`232 pcs @ $1.40`, `45 kg`, `$12/kg`) produces `$324.80 + $540.00 = $864.80` (`$2.33` shipping/pc, `$3.73` inclusive/pc).
3. **Mode & Security Integrity (`T13`, `T16–T20`):** `FOB` / `Discuss Directly` produces `$0.00` shipping everywhere; tampered `POST /orders` shipping payloads cannot lower server-computed `shipping_cost`; unauthorized staff cannot change the rate; historical orders and pre-existing invoices remain untouched after subsequent rate/product edits (`T09`).
4. **Document, Tax & Email Parity (`T19`, `T21–T23`):** Tax applies strictly to `Net Merchandise`; Door-to-Door shipping is billed on PI and CI without being falsely marked pre-paid; legacy post-quoted dual-ledger tests remain passing; `X-PDF-Hash` matches transactional email attachment `checksum_sha256` byte-for-byte.
5. **Repo Standards (`AGENTS.md` §3):** `npx tsc --noEmit`, `npm run build`, targeted TS tests (`tests/*shipping*`, `tests/checkout-shipping-method-layout.test.ts`, `tests/commercial-invoice-redesign-and-shipping-fee.test.ts`, `tests/deploy-production-script.test.mjs`), and PHPUnit shipping/order/document/RBAC/POS test suites pass cleanly.
