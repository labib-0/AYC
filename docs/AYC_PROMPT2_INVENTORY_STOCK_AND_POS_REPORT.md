# AYAAN CLOTHING (AYC) — PROMPT 2/4
# INVENTORY STOCK ADJUSTMENT & POS FUNCTIONAL REPAIRS REPORT

**Document Version**: 1.0.0  
**Date**: 2026-11-18  
**Scope**: Prompt 2 of 4 — Inventory Stock Adjustment, Increment/Decrement Controls, Stock Balance Reconciliation, POS Add to Cart, and Editable POS Tax Amount.  
**Authoritative Branch**: `fix/prompt2-inventory-stock-and-pos`  
**Base Ancestry**: Commit `5e81a75` on `fix/prompt1-order-lifecycle-return-refund`  
**Status**: Ready for Code Review & Prompt 3 Continuation (Production Deployment Strictly Deferred)

---

## 1. Executive Summary & Objective

In this second of four planned improvement batches for the AYAAN CLOTHING B2B wholesale platform, we addressed critical discrepancies in administrative inventory stock adjustments and Point of Sale (POS) register operations.

### Key Solved Issues:
1. **Inventory Stock Adjustment Stepper Controls & Manual Input**:
   - Added explicit increment (`+`) and decrement (`-`) stepper buttons (`btn-qty-decrement`, `btn-qty-increment`) flanking the delta and target quantity inputs in both `src/app/ayc/products/stock/page.tsx` and `src/components/admin/inventory/StockAdjustmentModal.tsx`.
   - Prevented negative number inputs via numeric regex sanitization (`replace(/[^0-9]/g, "")`) while preserving direct keyboard entry.
   - Added quick step buttons (`10`, `50`, `100`, `500`) for rapid inventory updates.
   - Live recalculation updates instantaneously: Add (`+`) reflects `currentStock + delta`, Deduct (`-`) reflects `currentStock - delta`. If projected stock is negative, the UI highlights an error badge ("Cannot reduce stock below zero") and disables the submission button.

2. **Root Cause Analysis & Fix for "Cannot reduce stock below zero. Current stock is 0" Error**:
   - **Reported scenario**: Existing stock shows 2,850 units; adjusting with Deduct 50 produced the error `"Cannot reduce stock below zero. Current stock is 0."`
   - **Identified Root Causes**:
     - *Root Cause A (Frontend ID Conflation)*: In `src/app/ayc/products/stock/page.tsx` and `src/app/ayc/products/page.tsx`, `product.id` (e.g. 5) was parsed and passed as `inventory_id: 5`. In the database, auto-increment row `inventories.id = 5` belonged to an entirely different entity with quantity `0`. The backend prioritized `Inventory::where('id', 5)`, bypassing product ID resolution and evaluating previous quantity as `0`.
     - *Root Cause B (Backend Warehouse Balance Desynchronization)*: For products with catalog stock (e.g. 2,850 in `products.stock`), if warehouse inventory records in `inventories` were uninitialized or had quantity `0`, previous quantity evaluated to `0`, causing `0 - 50 = -50` and throwing the error.
   - **Implemented Remediation**:
     - Frontend stops passing `product.id` as `inventory_id`.
     - Backend `InventoryController::adjust` validates that if `inventory_id` is supplied, it strictly belongs to the target `product_id` / `variant_id`. If not matching, it discards the mismatched ID.
     - Authoritative Stock Reconciliation: If the inventory record has quantity `0`, but the parent product has active stock (e.g. 2,850) and total inventory across all records is `0`, the system automatically reconciles the primary warehouse inventory balance with the product's actual stock before executing the adjustment.
     - Result: Deducting 50 from 2,850 accurately computes `2,850 - 50 = 2,800`, updates `inventories.quantity` to `2,800`, synchronizes `products.stock` to `2,800`, and records an audit log in `admin_inventory_adjustments` (`previous_quantity: 2850`, `adjustment_amount: -50`, `resulting_quantity: 2800`).
     - Genuine excessive deductions (e.g. attempting to deduct 3,000 from 2,850) remain strictly guarded and throw `"Cannot reduce stock below zero. Current stock is 2850."`

3. **POS Add to Cart Button on Product Cards**:
   - **Diagnosed Defect**: Catalog product cards in the POS grid previously lacked a direct "Add to Cart" button, only allowing card selection to open the configuration drawer. Furthermore, selecting a product left `addQuantity` at `1` (which violated MOQ rules for products with `moq > 1` such as `50` or `100`, throwing `"Minimum order quantity for '{product}' is 50 pcs"`), and left `selectedVariantId` unselected for variant products.
   - **Implemented Fix**:
     - Added an explicit "Add to Cart" button on every product card in the POS catalog grid (`id="btn-add-to-cart-${product.id}"`).
     - Added `handleCardAddToCart`:
       - For variantless or universal package assortment products, immediately adds `product.moq || 1` pcs to the cart.
       - For variant products, automatically selects the first active available variant and adds `product.moq || 1` pcs to the cart.
     - Fixed `setActiveProduct` to automatically initialize `addQuantity` to `product.moq || 1` and `selectedVariantId` to the first available variant.
     - Robust line item merging: Cart matching checks both `String(item.product.id) === String(product.id)` and `String(item.variant?.id ?? "") === String(variant?.id ?? "")`. Adding matching variants increments the existing line quantity; selecting different variants creates distinct cart lines.

4. **Editable POS Tax Amount**:
   - Replaced static `$0.00` tax display with an editable numeric input (`id="input-pos-tax"`) in the POS register financial summary.
   - Defaulted to `0.00`.
   - Admin can input any non-negative currency amount with up to 2 decimal places.
   - Immediate grand total recalculation: `Grand Total = Subtotal - Discounts + Tax Amount + Other Charges`.
   - Wired `tax_amount` into `PosCalculatePayload`, `PosSalePayload`, `posService.calculatePreview`, `posService.completeSale`, and backend `PosController` / `AdminPosSaleService`.
   - Extended `OrderCalculationService::calculate` with `taxAmountOverride` parameter to respect manual tax entry and persist the exact tax amount in the `orders.tax_amount` column.
   - Persisted tax appears in POS order completion receipt, order detail drawer, invoice, and PDF exports.

---

## 2. Modified Files & Architecture Summary

| File | Subsystem | Modifications |
| :--- | :--- | :--- |
| `backend/app/Services/Order/OrderCalculationService.php` | Backend Domain | Added `?float $taxAmountOverride = null` parameter; sets `tax_amount` directly and updates `total_amount` when override is supplied. |
| `backend/app/Services/Order/AdminPosSaleService.php` | Backend Domain | Accepts `tax_amount` in `calculatePreview` and `executeSale`; passes to `OrderCalculationService` and stores in `orders.tax_amount`. |
| `backend/app/Http/Controllers/Api/V1/Admin/PosController.php` | Backend API | Added validation rule `'tax_amount' => ['nullable', 'numeric', 'min:0']` for `calculate` and `store` endpoints. |
| `backend/app/Http/Controllers/Api/V1/Admin/InventoryController.php` | Backend API | Added candidate inventory verification against `product_id`/`variant_id`; added stock balance reconciliation between `products.stock` and `inventories.quantity`. |
| `src/app/ayc/products/stock/page.tsx` | Admin UI | Added stepper increment/decrement controls, quick step pills, non-negative sanitization, and eliminated `product.id` as `inventory_id`. |
| `src/app/ayc/products/page.tsx` | Admin UI | Cleaned bulk inventory adjustment payload to stop passing `product.id` as `inventory_id`. |
| `src/components/admin/inventory/StockAdjustmentModal.tsx` | Admin UI | Added stepper increment/decrement buttons (`btn-modal-qty-decrement`, `btn-modal-qty-increment`), quick step pills, and sanitization. |
| `src/app/ayc/pos/page.tsx` | Admin POS | Added `btn-add-to-cart-${product.id}` button to catalog cards; added `handleCardAddToCart`; added editable `input-pos-tax` field; dynamic recalculation of `grandTotal`. |
| `src/services/admin/pos.service.ts` | Frontend Service | Added `tax_amount?: number \| null` to `PosSalePayload` and `calculatePreview`. |
| `src/lib/mock-data/mock-store.ts` | Testing/Mocks | Ensured `adjustInventory` prioritizes `product_id` matching over raw `inventory_id`. |
| `tests/inventory-stock-and-pos.test.ts` | Test Suite | Comprehensive automated test suite with 13 unit, integration, and contract tests (100% passing). |

---

## 3. Empirical Test & Verification Results

### 3.1 Dedicated Prompt 2 Test Suite
Executed: `npx tsx tests/inventory-stock-and-pos.test.ts`
```
▶ Prompt 2 Suite: Inventory Stock Adjustment & POS Functional Repairs
  ✔ 1.1 Stepper increment/decrement logic and boundary guards (0.227334ms)
  ✔ 1.2 Manual quantity sanitization prevents negative and non-numeric inputs (0.070333ms)
  ✔ 1.3 Quick step pill values set delta accurately (0.094833ms)
  ✔ 1.4 Live preview calculation for Add and Deduct operations (0.078083ms)
  ✔ 2.1 Backend reconciliation logic fixes 'Cannot reduce stock below zero. Current stock is 0' (0.04625ms)
  ✔ 2.2 Unmatched inventory_id mismatch guard prevents selecting unrelated records (0.034458ms)
  ✔ 2.3 Excessive deduction is correctly rejected with descriptive error (0.035583ms)
  ✔ 3.1 Adding variantless product adds correct MOQ and line items (0.048125ms)
  ✔ 3.2 Merging matching variants vs creating distinct lines for different variants (0.116334ms)
  ✔ 4.1 POS Tax defaults to 0 and recalculates Grand Total dynamically (0.079583ms)
  ✔ 4.2 Non-negative and 2-decimal formatting of POS Tax (0.047959ms)
  ✔ 5.1 Static verification: InventoryController, Stock Page, and POS Page (0.962292ms)
▶ Prompt 2 Suite: Inventory Stock Adjustment & POS Functional Repairs (2.56125ms)
ℹ tests 13
ℹ suites 0
ℹ pass 13
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 11.1535
```

### 3.2 Full Regression & Platform Invariant Gates
- `npx tsx tests/product-serial-number-and-position-sorting.test.ts`: **20/20 PASS**
- `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts`: **7/7 PASS**
- `npx tsx tests/storefront-featured-products-ordering-cases.test.ts`: **10/10 PASS**
- `npx tsx tests/admin-drag-drop-reorder.test.ts`: **14/14 PASS**
- `node --test tests/deploy-production-script.test.mjs`: **75/75 PASS**
- `npx tsc --noEmit`: **0 ERRORS**
- `npm run build`: **70/70 ROUTES COMPILED CLEANLY** (Next.js 16.3.2 Turbopack in 1,332ms)

---

## 4. Git Strategy & Safety Boundaries

1. **Branch**: `fix/prompt2-inventory-stock-and-pos`
2. **Parent Baseline**: Commit `5e81a75` (`feat(order-lifecycle): establish first-class returned status, reopen cancelled orders & refund management (prompt 1/4)`)
3. **Operational Boundary Strictly Maintained**:
   - Zero production migrations executed on `ayaan_production`.
   - Zero real POS orders or live stock adjustments executed on `ayaanclothing.com`.
   - Zero deployment executed on Hostinger VPS `200.97.169.230`. Deployment is deferred until final validation in Prompt 4.
