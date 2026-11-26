# AYAAN CLOTHING — Order 116 Shipping Weight, Packaging & Financial Calculation Audit Report

**Order Investigated:** `#116` (`AYN-20261126-I1XXZP`, placed `2026-11-26T00:31:27+00:00`, customer `user_id = 193`)  
**Production Baseline Audited:** `main@8d33048a36a32429b6922250b9b17a9f5fe6540c` (`/var/www/ayaan/current -> release_20261126_002102_8d33048`)  
**Audit Status:** Root Causes Confirmed, Fixed Across Shared Backend & Frontend Layers, Verified by Automated Tests

---

## 1. Executive Summary

Order **116** (`AYN-20261126-I1XXZP`) exhibited an apparent discrepancy on customer order views and commercial documents:
- **Displayed Billable Shipping Weight:** `103.7063 kg` (producing `$1,244.48` shipping at `$12.00/kg`, and `$2,293.28` Grand Total on `$1,048.80` merchandise)
- **Displayed Physical Packaging Summary:** `12 cartons`, `212 kg Gross Weight`, `121.5 kg Net Weight`, `0.864 m³` CBM volume
- **Displayed Label Defect:** Customer order page rendered `"FOB Products Subtotal"` despite the order using `DOOR TO DOOR` (`door_to_door`) shipping.

### Definitive Audit Findings
1. **No volumetric weight rule caused the difference:** Neither `WeightBasedShippingService`, `PackageCalculatorService`, nor `system_settings` uses a dimensional/volumetric divisor (`5000`/`6000`). Door-to-Door (`Aramex / UPS (Export Operations Assigned)`) bills linearly on configured shipment weight (`shipping_weight_kg * $12.00/kg`).
2. **Financial totals (`$1,048.80`, `$1,244.48`, `$2,293.28`) were mathematically consistent:** All three product lines had valid unit weights derived from their active `ProductShippingPackageProfile` tiers (`total_gross_kg / package_quantity`), yielding `40.000000 + 60.000000 + 3.706308 = 103.706308 kg` (`× $12.00 = $1,244.48`).
3. **Confirmed Root Cause #1 (Unscaled Tier Fallback Bug in Backend Packaging Aggregation):**
   - Item 3 (`product_id = 252`, `GIRLS PRINT BARREL TROUSERS`) had `stock = 32`, `moq = 32`, and customer ordered **`32` pcs**, whereas its active packaging profile (`#3168`) was configured for **`package_quantity = 967`** (`7` cartons × `16.00 kg` gross = `112.00 kg`, `13.50 kg` net = `94.50 kg`, `60×40×30 cm` = `0.504 m³`).
   - `WeightBasedShippingService::resolveProductUnitWeight()` correctly scaled unit weight to `112 / 967 = 0.115822 kg/pc` (`3.706308 kg` for `32` pcs).
   - However, `WeightBasedShippingService.php:224` attached the **unscaled** `967`-piece profile as `matched_profile`, and `calculateOrderShipping()` (alongside identical unscaled `if ($qty <= $pkgQty)` branches in `ProformaInvoiceService::calculateShipmentTotals()` and `CommercialInvoiceService::calculateShipmentTotals()`) added **all `7` cartons (`112 kg` gross weight, `94.5 kg` net weight, `0.504 m³` CBM)** instead of scaling proportionally to `32 / 967`.
4. **Confirmed Root Cause #2 (Hardcoded FOB Subtotal Label):**
   - `src/app/dashboard/orders/[id]/page.tsx:1585` and `src/app/dashboard/quotes/[id]/page.tsx:605` hardcoded `"FOB Products Subtotal"` regardless of delivery mode or incoterm, and `src/lib/shipping-calculator.ts:458,463` still referenced removed FOB options in unavailable messages.

---

## 2. Line-by-Line Production Audit of Order 116

### 2.1 Ordered Items & Catalog Profiles (`ayaan_production`)

| Line ID | Product ID / SKU | Product Name | Qty | Unit Price | Line Total | Active Package Profile | Configured Tier Weight & Cartons | Unit Weight (kg/pc) | Line Weight (kg) |
|---:|---|---|---:|---:|---:|---|---|---:|---:|
| `344` | `239` / `PUM-TSH-PUM-9941-01` | Puma Mens T-shirt | `200` | `$3.30` | `$660.00` | `#3144` (`pkg_qty=200`, `2` ctn, `60×40×30 cm`) | `20.00 kg/ctn` gross (`40.00 kg`), `13.50 kg/ctn` net (`27.00 kg`), `0.1440 m³` | `0.200000` | `40.000000` |
| `345` | `251` / `ZAR-TSH-BOY-2563-01` | BOYS SHORT SLEEVE T-SHIRT | `232` | `$1.40` | `$324.80` | `#3020` (`pkg_qty=232`, `3` ctn, `60×40×30 cm`) | `20.00 kg/ctn` gross (`60.00 kg`), `net=null`, `0.2160 m³` | `0.258621` | `60.000000` |
| `346` | `252` / `ZAR-TRO-GIR-1427-01` | GIRLS PRINT BARREL TROUSERS | `32` | `$2.00` | `$64.00` | `#3168` (`pkg_qty=967`, `7` ctn, `60×40×30 cm`) | `16.00 kg/ctn` gross (`112.00 kg`), `13.50 kg/ctn` net (`94.50 kg`), `0.5040 m³` | `0.115822` | `3.706308` |
| **Total** | **3 SKUs** | — | **`464`** | — | **`$1,048.80`** | — | **Unscaled:** `12` ctn / `212 kg` / `0.864 m³` | — | **`103.706308`** |

### 2.2 Financial & Payment Reconciliation

| Metric | Production Value | Verification Formula | Status |
|---|---:|---|---|
| Products Subtotal | `$1,048.80` | `$660.00 + $324.80 + $64.00` | Exact |
| Discount / Tax / Other | `$0.00` | None applied (`tax_rate = null`) | Exact |
| Billable Weight | `103.706308 kg` | `40.000000 + 60.000000 + 3.706308` | Exact |
| Rate Per KG | `$12.00 / kg` | Configured `system_settings.shipping_rate_per_kg_usd = 12.00` | Exact |
| Shipping & Freight | `$1,244.48` | `round(103.70630816959669 × 12.00, 2)` | Exact |
| Grand Total | `$2,293.28` | `$1,048.80 + $1,244.48` | Exact |
| Payment `#125` | `$2,293.28` (`pending`) | Confirmed paid: `$0.00`, Balance due: `$2,293.28` | Unpaid (`pending`) |

### 2.3 Before vs After Packaging Snapshot Reconciliation (Order 116)

For SKU 3 (`32` ordered out of `967` configured in `#3168`, `scale = 32 / 967 = 0.03309204`):
- **Carton Count:** `ceil((32 / 967) * 7) = ceil(0.2316) = 1 carton` -> Order Total **`2 + 3 + 1 = 6 cartons`** (was `12`)
- **CBM Volume:** `1 * 0.072 = 0.072 m³` -> Order Total **`0.144 + 0.216 + 0.072 = 0.4320 m³`** (was `0.864 m³`)
- **Gross Weight:** `112.00 * (32 / 967) = 3.706308 kg` -> Order Total **`40 + 60 + 3.706308 = 103.706308 kg` (`103.71 KG`)** (was `212 kg`)
- **Net Weight:** `94.50 * (32 / 967) = 3.127198 kg` -> Order Total **`27.00 + 3.127198 = 30.127198 kg` (`30.13 kg`)** (was `121.5 kg`)

---

## 3. Code Changes Implemented

1. **Unified Proportional Packaging & Shipment Summary Engine (`backend/app/Services/Shipping/WeightBasedShippingService.php`)**:
   - Fixed `resolveProductUnitWeight()` (`matched_profile`) so fallback profiles are no longer misreported as exact tier matches.
   - Added `calculateLinePackagingSpecs(Product $product, int $quantity, ?ProductShippingPackageProfile $explicitProfile = null)` which scales cartons (`ceil((qty / pkgQty) * profileCartons)`), CBM, gross weight (`totalTierGrossKg * (qty / pkgQty)`), and net weight proportionally when `qty` falls outside an exact/range tier.
   - Added `summarizeOrderShipmentTotals(Order $order, string $weightUnitSuffix = 'KG')` shared by Proforma Invoice and Commercial Invoice generators, preserving scaled immutable snapshots (`packaging_scaled: true`) when already frozen on an order.
   - Updated `calculateOrderShipping()` to use `calculateLinePackagingSpecs()` and tag generated snapshots with `'packaging_scaled' => true`.
2. **Eliminated Duplicate Logic in Documents & Quotes**:
   - `backend/app/Services/Documents/ProformaInvoiceService.php`: Delegated `calculateShipmentTotals()` to `WeightBasedShippingService::summarizeOrderShipmentTotals($order, 'KG')`, updated `calculateShipmentTotalsForQuotation()` to use `calculateLinePackagingSpecs()`, fixed `$netWeight` extraction from `summarizeOrderShipmentTotals()`, and fixed `$orderShippingSnapshot` preservation in `generateForOrder()`.
   - `backend/app/Services/Documents/CommercialInvoiceService.php`: Delegated `calculateShipmentTotals()` to `WeightBasedShippingService::summarizeOrderShipmentTotals($order, 'kg')`, fixed `$netWeight` extraction, and fixed `$orderShippingSnapshot` preservation in `generateForOrder()`.
   - `backend/app/Http/Controllers/Api/V1/ShippingController.php`: Updated `quote()` (`POST /api/v1/shipping/quote`) to resolve proportional `calculateLinePackagingSpecs()` when ordered quantity does not match an exact tier (`calculateShipmentSpecsForQuantity()` unavailable), bringing Checkout Quotes into exact parity with Order persistence and PDFs.
3. **Frontend Non-FOB Labeling & Calculator Copy**:
   - `src/app/dashboard/orders/[id]/page.tsx`: Changed `"FOB Products Subtotal"` to conditional `{order.shipping_delivery_mode === "fob" ? "FOB Products Subtotal" : "Products Subtotal"}`.
   - `src/app/dashboard/quotes/[id]/page.tsx`: Changed `"FOB Products Subtotal"` to conditional `{!quotation.incoterm || quotation.incoterm.toUpperCase() === "FOB" ? "FOB Products Subtotal" : "Products Subtotal"}`.
   - `src/lib/shipping-calculator.ts`: Updated unavailable messages to `"Please choose Discuss Directly."`.

---

## 4. Verification Results

- **New Comprehensive Backend Audit Suite (`backend/tests/Feature/Shipping/Order116AndPackagingCalculationAuditTest.php`) + Core Shipping & Document Suites:**
  - `Order116AndPackagingCalculationAuditTest`, `WeightBasedShippingSystemTest`, `OrderShippingSnapshotTest`, `ProformaInvoiceConsistencyTest`, `CommercialInvoiceConsistencyTest`: **`50 / 50` passed (`516` assertions, `0` failures)**.
- **Frontend Regression & Build Checks:**
  - `npx tsx tests/order-116-packaging-and-label-regression.test.ts`: **PASS**
  - `npx tsx tests/proforma-invoice-final-cleanup.test.ts`: **PASS** (`22/22` assertions)
  - `npx tsx tests/checkout-shipping-method-layout.test.ts`: **PASS** (`12/12`)
  - `npx tsx tests/product-serial-number-and-position-sorting.test.ts`: **PASS** (`20/20`)
  - `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **PASS**
  - `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`: **PASS** (`10/10`)
  - `npx tsx tests/admin-drag-drop-reorder.test.ts`: **PASS** (`14/14`)
  - `node --test tests/deploy-production-script.test.mjs`: **PASS** (`75/75`)
  - `npx tsc --noEmit`: **0 errors**
  - `npx eslint` on modified TS/TSX files: **0 errors**
  - `npm run build`: **Exit 0** (`71/71` routes built)
