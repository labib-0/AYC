# AYAAN CLOTHING (AYC) — Shipping Calculation Catalog Audit, Data Fix & Door-to-Door / FOB Selection Report

**Report Date:** 2026-11-26  
**Scope:** Root-cause investigation of the `$2,200.00` Door-to-Door shipping overquote on SKU `AYC-175`, full 169-product production catalog audit, backend & frontend calculation parity fixes, admin packaging guardrails, customer `DOOR TO DOOR` / `FOB` selection rollout, live VPS migration (`ayaan-vps`), and production verification.  
**Pre-Fix Database Backup (`ayaan-vps`):** `/var/backups/ayaan_pre_shipping_audit_fix_20261126_091128.dump` (`653K`, SHA-256 `1ccdba3b70b2d527fa320109e6ea654729dd484ed0bd494d830a111768ac8976`)  
**Verified Production Release (Code + Migration):** `release_20261126_091745_4fc477f` (commit `4fc477f6cc874033f01ea2ffd6779517760eaaac`)

---

## 1. Executive Summary

1. **Exact Root Cause (`AYC-175`, `$2,200.00` vs `$264.00`):**
   - Product ID `275` (`AYC-175`, *G.Q.C Men's Solid Short Sleeve T-Shirt*) had a stale manual `products.unit_weight_kg = 1.833333` (`= 22 / 12`, saved before its final MOQ carton profile `#3259`: `100 pcs`, `1` carton, `60×40×30 cm` = `0.072 m³`, `22.00 kg` gross weight = `0.22 kg/pc`).
   - Because `WeightBasedShippingService::resolveProductUnitWeight()` resolves weight strictly in priority order `(1) unit_weight_kg -> (2) weight_grams / 1000 -> (3) active package_profile`, it computed `1.8333333333 kg/pc × 100 pcs × $12.00/kg = $2,200.00`, while `shipment_specs.gross_weight` simultaneously rendered the carton profile's `22 kg` (`22 × $12.00 = $264.00` expected).
   - Two sibling published T-shirts shared the exact same root cause: **`ID 272` (`AYC-172`)** and **`ID 273` (`AYC-174`)**, each carrying stale `unit_weight_kg = 5.000000` alongside MOQ-100 single-carton profiles (`20.00 kg` -> `0.20 kg/pc`), overquoting `$6,000.00` instead of `$240.00`.
2. **Database & Offer Sheet Remediation:**
   - Executed reversible migration `backend/database/migrations/2026_11_26_000004_clear_stale_unit_weight_on_ayc_tshirts_with_carton_profiles.php` during deployment (`25.62ms`), clearing `unit_weight_kg` to `NULL` on `ID 272`, `ID 273`, and `ID 275` only after matching their verified MOQ-100 single-carton `kg` profiles.
   - Rebuilt stale cached Offer Sheets via `php artisan ayaan:pregenerate-offer-sheets` (`168` eligible PDFs verified current, `3` regenerated for `AYC-172`/`AYC-174`/`AYC-175`, `1` incomplete draft `ID 269` flagged, `0` failed).
   - All existing orders (`#110`, `#111`, `#112`, `#115`), payments, and order financial totals remain completely untouched.
3. **Engine, Admin Guardrail & Customer `DOOR TO DOOR` / `FOB` Selection:**
   - Fixed proportional range-profile (`quantity_max != null`) carton & weight scaling in both `WeightBasedShippingService::calculateLinePackagingSpecs()` and `src/lib/shipping-calculator.ts::calculateProductPackagingSummary()`.
   - Added a `>10%` conflict warning banner and one-click clear button in admin `ProductShippingSection.tsx` whenever `unit_weight_kg` diverges from an active carton profile's derived piece weight.
   - Added two-option customer selection (**`DOOR TO DOOR`** vs **`FOB`**, keeping per-kg rate hidden on product pages) synced across Product Details (`ProductShippingEstimator.tsx`), Cart (`src/app/cart/page.tsx`), Checkout (`CheckoutModal.tsx`), and `POST /api/v1/shipping/quote` / `POST /api/v1/orders` (`CreateOrderRequest`), while preserving internal `discuss_directly` alias compatibility for historical orders.

---

## 2. Corrected Product Metrics (`AYC-172`, `AYC-174`, `AYC-175`)

| Product ID | SKU | Name | MOQ Profile (`package_quantity` / `carton_count` / Dims / Gross Wt) | Before `unit_weight_kg` | Before Door-to-Door (`qty=100` @ `$12/kg`) | After `unit_weight_kg` (Resolved `kg/pc`) | After Door-to-Door (`qty=100` @ `$12/kg`) | After Door-to-Door Total Payable | Rebuilt Offer Sheet PDF (Bytes) |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|
| **272** | `AYC-172` | Best Choice Men's Solid Short Sleeve T-Shirt | `100 pcs` / `1 ctn` / `60×40×30 cm` (`0.072 m³`) / `20.00 kg` | `5.000000` | `$6,000.00` | `null` (`0.20` via `package_profile`) | **`$240.00`** | **`$380.00`** (`$1.40/pc` + `$2.40` ship = `$3.80/pc`) | `148,233` (`match=YES`) |
| **273** | `AYC-174` | Falls Creek Men's Solid Short Sleeve T-Shirt | `100 pcs` / `1 ctn` / `60×40×30 cm` (`0.072 m³`) / `20.00 kg` | `5.000000` | `$6,000.00` | `null` (`0.20` via `package_profile`) | **`$240.00`** | **`$390.00`** (`$1.50/pc` + `$2.40` ship = `$3.90/pc`) | `151,107` (`match=YES`) |
| **275** | `AYC-175` | G.Q.C Men's Solid Short Sleeve T-Shirt | `100 pcs` / `1 ctn` / `60×40×30 cm` (`0.072 m³`) / `22.00 kg` | `1.833333` (`22/12`) | `$2,200.00` | `null` (`0.22` via `package_profile`) | **`$264.00`** | **`$364.00`** (`$1.00/pc` + `$2.64` ship = `$3.64/pc`) | `129,345` (`match=YES`) |

### `AYC-175` Live Multi-Quantity Scaling Verification (`POST https://ayaanclothing.com/api/v1/shipping/quote`)

| Scenario | Quantity | Cartons | CBM | Total Weight (kg) | Goods Value | `door_to_door` Shipping | `door_to_door` Payable (`$/pc`) | `fob` Shipping | `fob` Payable |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Standard MOQ | `100` | `1` | `0.072` | `22.00` | `$100.00` | `$264.00` | `$364.00` (`$3.64`) | `$0.00` | `$100.00` |
| Scaled Range Qty | `500` | `5` | `0.360` | `110.00` | `$500.00` | `$1,320.00` | `$1,820.00` (`$3.64`) | `$0.00` | `$500.00` |
| Full Stock Tier | `1450` | `15` | `1.080` | `319.00` | `$1,450.00` | `$3,828.00` | `$5,278.00` (`$3.64`) | `$0.00` | `$1,450.00` |

---

## 3. Full 169-Product Production Catalog Audit Summary

Audited all **169** non-deleted products (`138` published, `31` draft) on live production PostgreSQL after migration deployment:

- **`unit_weight_kg` vs active carton-profile conflicts (`> 10%`):** **`0`** remaining across all `169` products.
- **Weight source breakdown:** `package_profile`: **`163`** products; `missing`: **`6`** products (all `draft`).
- **Published products missing weight (`missing_published`):** **`0`**.
- **First-active profile non-metric units (`non_metric_profiles`):** **`0`** on primary active profiles. *(Note: secondary/higher-tier profiles or legacy entries were left untouched.)*
- **Preserved existing orders (`orders_preserved`):** `ID 110` (`AYN-20261125-CUESLB`, `$14,907.00`), `ID 111` (`AYN-20261125-RQNO0R`, `$650.00`), `ID 112` (`AYN-20261125-MPRNA3`, `$1,300.00`), `ID 115` (`AYN-20261125-59CF5V`, `$12,627.00`) — zero financial/shipping mutations.

### 3.1 Missing-Weight Draft Products (`6` Draft Items — Door-to-Door Automatically Blocked, `FOB` Allowed)

Live quote check on draft ID `231` (`qty=50`, `USD 80.00`) returned `door_to_door.available = false` with `"Door-to-Door weight-based shipping is unavailable because package weight is not configured for: Boys and Girls Trousers. Please choose FOB."` and `fob.available = true` (`$0.00` shipping, `$80.00` payable).

| ID | SKU | Status | Name |
|---:|---|---|---|
| 231 | `LCW-TRO-BOY-6203` | draft | Boys and Girls Trousers |
| 235 | `MEM-PAN-BOY-5763` | draft | Boys 2 Piece Short-Sleeve Top and Jogger Pant Set |
| 244 | `PEP-BAB-KID-6721-09` | draft | Kids Long sleeve keeper Bodysuit |
| 249 | `ESM-2PC-LAD-5541` | draft | Ladies' Two-Piece Top & Bottom Set |
| 269 | `AYN-APP-PRD-3579` | draft | *(Unnamed)* |
| 270 | `UNI-SWE-UNI-2739-01` | draft | University Club Ladies' Striped Button-Front Cardigan Sweater |

### 3.2 Flagged High-Piece-Weight Outliers (`40` Products with `resolved_unit_weight_kg > 1.2 kg/pc` — Intentionally Unmodified for Admin Review)

These **`40`** products (`27` published, `13` draft) exhibit high implied piece weights (`1.44 – 7.50 kg/pc`) because `carton_count × gross_weight / package_quantity` exceeds normal apparel garment weights (typically indicating total full-stock carton counts were entered against a lower MOQ `package_quantity`). **Because zero authoritative pcs/carton documentation exists in the database or descriptions, none of these values were guessed or overwritten.** They remain flagged below for merchandise admin verification:

| ID | SKU | Status | Product Name | Profile Qty (`pcs`) | Profile Cartons | Carton Gross Weight | Resolved (`kg/pc`) |
|---:|---|---|---|---:|---:|---:|---:|
| 38 | `PUL-JAC-MEN-8945` | published | Men's Padded Bomber Jacket | 30 | 4 | 30.00 kg | 4.000000 |
| 39 | `PUL-JAC-MEN-9680` | published | Men's Padded Hooded Jacket | 60 | 30 | 15.00 kg | 7.500000 |
| 126 | `MIX-JAC-LAD-8894` | published | LADIES PADDING LONG JACKET | 115 | 15 | 20.00 kg | 2.608696 |
| 160 | `HUR-SWI-BOY-1993` | published | Boys' Stretch Fancy Swim Shorts | 500 | 50 | 18.00 kg | 1.800000 |
| 163 | `KIM-LON-WOM-2398` | published | Women's Plus Size Long Hooded Sherpa Coat | 300 | 104 | 18.00 kg | 6.240000 |
| 167 | `GEO-JEA-GIR-7256-01` | published | Girls' Straight-Fit Jeans | 500 | 140 | 20.00 kg | 5.600000 |
| 168 | `GEO-JEA-GIR-5520-01` | published | Girls Wide leg jeans | 500 | 113 | 20.00 kg | 4.520000 |
| 170 | `GEO-JEA-GIR-3573-01` | published | Girls' Straight Jeans | 100 | 13 | 20.00 kg | 2.600000 |
| 172 | `GEO-JEA-GIR-3725-01` | published | Girls' Straight-Fit Jeans | 200 | 23 | 20.00 kg | 2.300000 |
| 173 | `GEO-JEA-GIR-6553-01` | published | Girls Leopard Print Jeans | 200 | 18 | 20.00 kg | 1.800000 |
| 174 | `GEO-JOG-GIR-4466-01` | published | Girls slim Jeggings | 500 | 75 | 20.00 kg | 3.000000 |
| 175 | `GEO-JEA-BOY-2104-01` | published | Boys loose fit light weight jeans | 300 | 45 | 17.00 kg | 2.550000 |
| 177 | `FAC-TSH-MEN-6074-01` | draft | Men's AOP T-shirt | 300 | 36 | 21.00 kg | 2.520000 |
| 181 | `SIN-FRA-GIR-6159-01` | published | Girls' Frock | 500 | 60 | 18.00 kg | 2.160000 |
| 182 | `WRA-PAN-MEN-1642-01` | published | MEN'S DENIM LONG PANTS | 300 | 83 | 24.00 kg | 6.640000 |
| 195 | `JAC-JAC-MEN-1096-01` | published | Men’s Jacket | 100 | 27 | 16.00 kg | 4.320000 |
| 198 | `JAC-JAC-MEN-1363-01` | published | Mens Interlock Jacket | 100 | 9 | 16.00 kg | 1.440000 |
| 202 | `HM-BAB-BAB-1745-01` | draft | Baby Long Sleeve Cotton Romper – Printed & Solid | 1000 | 110 | 18.00 kg | 1.980000 |
| 203 | `PEP-JAC-LAD-2849-01` | draft | Ladies Jacket | 200 | 77 | 18.00 kg | 6.930000 |
| 209 | `GRU-SHO-MEN-7477-03` | published | Men’s Short | 100 | 13 | 24.00 kg | 3.120000 |
| 211 | `URB-TRO-LAD-1042-01` | draft | LADIES TROUSER | 100 | 20 | 16.00 kg | 3.200000 |
| 212 | `LAC-WIN-LAD-5573-01` | draft | LADIES WINTER SETS | 100 | 8 | 20.00 kg | 1.600000 |
| 219 | `DOP-FRO-GIR-2146-01` | draft | Girls Full Sleeve Frock | 500 | 45 | 18.00 kg | 1.620000 |
| 221 | `WRA-PAN-MEN-5523-01` | draft | Men's Twill Long Pants | 300 | 50 | 24.00 kg | 4.000000 |
| 223 | `WUN-SWE-LAD-8865-03` | published | ladies set Short sleeve sweater | 300 | 80 | 17.00 kg | 4.533333 |
| 225 | `DIP-MIN-SLE-9234-01` | published | Sleeveless Crinkle Smocked Mini Dress | 300 | 22 | 20.00 kg | 1.466667 |
| 226 | `WON-SWE-BOY-1105-01` | draft | Boys' Terry Sweatshirt | 500 | 117 | 18.00 kg | 4.212000 |
| 227 | `POC-KID-BOY-7182-04` | published | Boy's & Girls Dangi | 200 | 20 | 18.00 kg | 1.800000 |
| 228 | `GEO-TSH-LAD-5801-01` | published | Ladies' Short Sleeve Printed T-Shirt | 300 | 42 | 18.00 kg | 2.520000 |
| 232 | `OLD-SHI-MAN-5564-01` | draft | Man's shirt | 300 | 30 | 15.00 kg | 1.500000 |
| 233 | `OLD-SHI-MEN-4921-02` | draft | Men's short sleeve shirt | 100 | 10 | 17.00 kg | 1.700000 |
| 234 | `SIN-TUN-LAD-7521-01` | published | Ladies Short Sleeve Long Tunic | 300 | 42 | 18.00 kg | 2.520000 |
| 237 | `GUE-TSH-MEN-2005-01` | published | Mens Guess T-Shirt | 200 | 31 | 18.00 kg | 2.790000 |
| 241 | `LEE-TOP-LEE-7896-14` | draft | Lee Cooper Girl 2 pices Set | 200 | 28 | 18.00 kg | 2.520000 |
| 242 | `HM-SHI-LED-4918-01` | draft | Ladies Lilen 100% Cotton Shirt | 500 | 64 | 17.00 kg | 2.176000 |
| 256 | `FIL-SWE-LAD-8265` | draft | Ladies loose-fit sweater | 51 | 15 | 17.00 kg | 5.000000 |
| 257 | `ORI-SWE-LAD-9735-01` | published | Ladies Sweater Top | 500 | 6 | 120.00 kg | 1.440000 |
| 258 | `SIN-TSH-TEE-6601-02` | published | Teen age Girls S/SLV T-shirt | 500 | 120 | 16.00 kg | 3.840000 |
| 260 | `SIN-TSH-BOY-2680` | published | Boys Short Sleeve T-Shirt | 500 | 130 | 16.00 kg | 4.160000 |
| 261 | `SIN-TSH-GIR-3338-01` | published | Girls Short Sleeve T-Shirt | 500 | 130 | 16.00 kg | 4.160000 |

---

## 4. Modified Files & Implemented Changes

### Backend
- `backend/database/migrations/2026_11_26_000004_clear_stale_unit_weight_on_ayc_tshirts_with_carton_profiles.php`: Clears stale `unit_weight_kg` (`1.833333` / `5.000000`) on `AYC-172`, `AYC-174`, `AYC-175` after verifying active MOQ-100 single-carton `kg` profile; reversible via `down()`.
- `backend/app/Services/Shipping/WeightBasedShippingService.php`: Exposes `door_to_door` and `fob` in `buildShippingQuoteSummary()`, keeps `discuss_directly` alias normalization, guides missing-weight failures to FOB, and scales range profiles (`quantity_max !== null`) proportionally in `calculateLinePackagingSpecs()`.
- `backend/app/Http/Requests/Order/CreateOrderRequest.php`: Accepts `door_to_door`, `fob`, and legacy `discuss_directly`; rejects standalone `aramex`.
- `backend/tests/Feature/Shipping/Ayc175AndCatalogShippingAuditRegressionTest.php` & `WeightBasedShippingSystemTest.php`: Regression tests covering `AYC-175`/`AYC-172`/`AYC-174`, range scaling, Door-to-Door & FOB quoting/checkout, and legacy compatibility.

### Frontend & Docs
- `src/lib/checkout/checkout-draft.ts`: Added `CustomerShippingMode = "door_to_door" | "fob"`, `getPreferredShippingMode()`, `setPreferredShippingMode()`, `normalizeCustomerShippingPreference()`.
- `src/lib/shipping-calculator.ts` & `src/services/shipping.service.ts`: Proportional range-profile scaling, FOB mode support, and FOB fallback messages.
- `src/components/product/ProductShippingEstimator.tsx`: Added compact `DOOR TO DOOR | FOB` toggle (`radiogroup`), Door-to-Door vs FOB display (`ESTIMATED TOTAL WITH SHIPPING` vs `ESTIMATED FOB TOTAL` + `Product price only; freight arranged separately.`), persistence to draft preference, and FOB switch action on missing weight. Per-kg shipping rate remains hidden on PDP.
- `src/app/cart/page.tsx`, `src/components/cart/CheckoutModal.tsx`, `src/components/admin/settings/preferences/SystemPreferencesSettings.tsx`: Syncs customer preference across PDP -> Cart -> Checkout, relabels second checkout card as `FOB`, preserves `$0.00` separately arranged FOB handling.
- `src/components/admin/products/form/ProductShippingSection.tsx`: Displays `unit_weight_kg` vs carton-profile conflict warning (`>10%`) with one-click clear.
- Updated `tests/*.test.ts` and canonical `docs/{05,07,10,21}*.md`.

---

## 5. Verification & Deployment Evidence

### Automated Checks (`2026-11-26`)
- `npx tsc --noEmit`: **Passed (`0` errors)**.
- `tests/product-page-shipping-estimator-redesign.test.ts`: **PASS**.
- `tests/order-116-packaging-and-label-regression.test.ts`: **PASS**.
- `tests/weight-based-shipping.test.ts`: **8 / 8 passed**.
- `tests/checkout-shipping-method-layout.test.ts`: **12 / 12 passed**.
- `tests/guest-first-checkout-and-state-preservation.test.ts`: **16 / 16 passed**.
- `tests/product-serial-number-and-position-sorting.test.ts`: **20 / 20 passed**.
- `tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7 / 7 passed**.
- `tests/storefront-featured-products-ordering-cases.test.ts`: **10 / 10 passed**.
- `tests/admin-drag-drop-reorder.test.ts`: **14 / 14 passed**.
- `node --test tests/deploy-production-script.test.mjs`: **75 / 75 passed**.
- `npm run build`: **Compiled & generated `71 / 71` App Router routes cleanly (`exit 0`)**.
- Targeted Backend PHPUnit (`Shipping/`, `ShippingPackageProfileTest`, `ProductPackagingValidationTest`, `DiscussDirectlyShippingOrderTest`, `CheckoutTest`, `OrderShippingSnapshotTest`, `GenuineOrderRecoveryTest`): **`62` tests, `62` passed, `505` assertions (`0` failed, `0` skipped)**.
- Full Backend PHPUnit (`./vendor/bin/phpunit --no-coverage`): `2,075` tests run (`1,865` passed, `185` pre-existing unrelated fixture/schema failures, `1` skipped).
- Live Production API & SSR Verification (`https://ayaanclothing.com` at `4fc477f6`):
  - `GET /api/v1/health`: `status: "ok"`, `commit_sha: "4fc477f6cc874033f01ea2ffd6779517760eaaac"`, `database: "ok"`, `redis: "ok"`, queue worker & PM2 daemons adopted (`Gates 0–5` passed).
  - `POST /api/v1/shipping/quote`: Verified `AYC-175` (`100/500/1450` + `FOB`), `AYC-172`, `AYC-174`, multi-line quote (`275+272+252` = `$642.99` on `53.582213 kg`), representative items (`11, 251, 259, 262`), and missing-weight draft (`231`).
  - Live SSR HTML on `/products/gqc-mens-solid-short-sleeve-t-shirt-02`: Verified presence of `SHIPPING & PRICE ESTIMATE`, `DOOR TO DOOR`, `FOB`, and `ESTIMATED TOTAL WITH SHIPPING`.
  - **Verification limitation noted:** Chrome DevTools MCP browser tools were unavailable in this session, so interactive client-side UI click-through in a real Chrome window was not executed; live verification relied on production API payloads, SSR HTML inspection, and automated frontend unit/source tests.
