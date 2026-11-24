# AYAAN CLOTHING (AYC) — Initial Stock Input in Product Creation, Warehouse Binding & Comprehensive Product RBAC Permission Audit Report

**Authoritative Status**: Active Repository Directive & Production Verification Record  
**Target Environment**: Production VPS (`200.97.169.230`) — `https://ayaanclothing.com`  
**Active Release**: `release_20261124_072404_b16052d`  
**Git Commit**: [`b16052d`](https://github.com/ayaanclproject26-max/ayaan/commit/b16052d)  
**Date**: 2026-11-24  

---

## 1. Executive Summary & Problem Resolution

### 1.1 The Actual Problem Identified
In the previous product form restructuring work:
1. In `src/components/admin/products/form/ProductPricingSection.tsx`, the Full Stock tier row rendered a strictly read-only badge `Available Stock: 0 PCS`. When creating a new product (`/ayc/products/new`), an administrator was unable to enter an initial stock quantity.
2. In `src/components/admin/products/form/ProductForm.tsx`, product creation payloads unconditionally passed:
   ```typescript
   stock: isEdit ? (initialData?.stock ?? 0) : 0,
   initialStock: undefined,
   initial_stock: undefined,
   warehouseId: undefined,
   warehouse_id: undefined,
   ```
   Consequently, even if a user entered stock in memory, it was erased from the submission payload. Products were created with 0 stock, no warehouse inventory row was created, Full Stock wholesale pricing could never be purchased, and administrators were forced to navigate to the separate Inventory module to manually initialize inventory.
3. In `backend/app/Http/Controllers/Api/V1/ProductController.php`:
   - Setting initial stock lacked granular RBAC enforcement: users lacking `inventory.adjust` could set non-zero stock, or conversely, legitimate creation without stock was blocked by blanket warehouse checks.
   - Initial stock was distributed to variants using an asymmetric remainder algorithm (`$baseStock + ($i === 0 ? $remainder : 0)`), which caused variant 0 to absorb the entire remainder while other variants lagged.
   - When variants were created, `$product->stock` was never updated to the sum of variant stock, causing a desynchronization where `$product->stock` was 0 while variants had stock.
   - Inline brand creation in `ProductBasicInfoSection.tsx` lacked a permission gate checking `brand.create`.

### 1.2 The Implemented Architecture & Solutions
1. **Interactive Initial Stock Input in Create Mode (`ProductPricingSection.tsx`)**:
   - Replaced the read-only display with an interactive numeric input (`id="pricing-full-stock-initial-stock-input"`) with `min="0"`, `step="1"`, mouse-wheel guard (`handleNumberInputWheel`), live `Available Stock: {N} PCS` summary pill, and responsive label `INITIAL STOCK / AVAILABLE STOCK`.
   - In edit mode (`isEdit = true`), strictly preserved the authoritative read-only display (`Available Stock: {N} PCS` with notice `"Managed via dedicated Inventory module"`), preventing accidental stock overwrites during product editing.
2. **Authoritative Warehouse Selector (`ProductPricingSection.tsx`)**:
   - Added a responsive warehouse dropdown (`id="pricing-warehouse-select"`) dynamically populated from active warehouses via `adminInventoryService.getWarehouses()`.
   - Pre-selects the warehouse automatically when exactly one active warehouse is available (e.g. Uttara Warehouse, `WH-UTTARA-01`).
   - If initial stock $> 0$, warehouse selection is enforced with inline validation (`errors.warehouse_id`).
3. **Payload Separation in ProductForm (`ProductForm.tsx`)**:
   - In create mode (`!isEdit`), passes authoritative `stock`, `initialStock`, `initial_stock`, `warehouseId`, `warehouse_id`, and `initial_inventory`.
   - In edit mode (`isEdit`), explicitly passes `initialStock: undefined` and `warehouseId: undefined` to prevent destructive overwriting of physical inventory.
4. **Backend RBAC & Exact Remainder Distribution (`ProductController.php`)**:
   - Non-zero initial stock ($> 0$) requires the `inventory.adjust` permission; unauthorized attempts are rejected with HTTP 403 `Forbidden: you do not have permission to adjust inventory or set initial stock.`.
   - Products with 0 stock can be created by any user with `product.create` and appropriate status permissions (`product.save_draft` or `product.publish`) without requiring warehouse selection.
   - Exact variant remainder distribution algorithm: `$distributedStock[$i] = $baseStock + ($i < $remainder ? 1 : 0);` ensures 100% exact integer conservation without floor losses.
   - Synchronizes product-level stock: `$product->stock = (int) ProductVariant::where('product_id', $product->id)->sum('stock'); $product->save();`.
   - Links `product_id` on all variant `Inventory` records and logs authoritative audit rows in `admin_inventory_adjustments`.
5. **Inline Brand Creation Gate (`ProductBasicInfoSection.tsx`)**:
   - Gated the `+ Add Brand` button with `canCreateBrand` (`brand.create`).

---

## 2. RBAC Audit & Permission Enforcement Matrix

| Administrative Role | `product.create` | `product.publish` | `inventory.adjust` | `inventory.view_warehouse` | `brand.create` | Initial Stock Permission Result | Inline Brand Creation |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: |
| **Super Admin** | YES | YES | YES | YES | YES | **Allowed** ($> 0$ stock with warehouse, or 0 stock) | Allowed |
| **Product Publisher** | YES | YES | NO | NO | NO | **0 Stock Allowed**; Non-zero stock returns **HTTP 403** | Hidden |
| **Product Draft Editor** | YES | NO (Draft only) | NO | NO | NO | **0 Stock Allowed**; Non-zero stock returns **HTTP 403** | Hidden |
| **Inventory Manager** | NO | NO | YES | YES | NO | Cannot create products (HTTP 403 on `product.create`) | Hidden |
| **Merchandising Manager** | NO | NO | NO | NO | NO | Cannot create products | Hidden |
| **Custom Admin (Catalog + Inventory)** | YES | YES | YES | YES | YES | **Allowed** ($> 0$ stock with warehouse) | Allowed |

> [!NOTE]
> When an administrator lacks `inventory.adjust`, the frontend renders a clear informative banner:
> `"Initial stock setup requires the Inventory Adjust permission."`
> The product can still be created with 0 stock and configured with Full Stock pricing. Physical inventory can subsequently be received by an authorized inventory manager.

---

## 3. Real Browser Acceptance & Screenshot Verification

Headless Chrome browser acceptance tests were executed directly against the live production deployment on `https://ayaanclothing.com`.

| Viewport | Mode / Action | Artifact Screenshot Link | Verification Notes |
| :--- | :--- | :--- | :--- |
| **Desktop (1440×1100)** | Initial Load (Add Product) | [01_add_product_desktop_pricing_initial_stock.png](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/01_add_product_desktop_pricing_initial_stock.png) | Pricing card at top of right column; editable initial stock input with `PCS` unit; warehouse selector preselected to Uttara Warehouse. |
| **Desktop (1440×1100)** | Interactive Stock Entered | [02_add_product_interactive_initial_stock_entered.png](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/02_add_product_interactive_initial_stock_entered.png) | Entered 500 PCS initial stock and \$4.75 Full Stock price; live `Available Stock: 500 PCS` indicator updated immediately. |
| **Tablet (768×1024)** | Responsive Tablet Layout | [03_add_product_tablet_pricing.png](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/03_add_product_tablet_pricing.png) | Clean grid layout; initial stock and unit price inputs properly aligned; warehouse selector stacked cleanly. |
| **Mobile (390×844)** | Responsive Mobile Layout | [04_add_product_mobile_pricing.png](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/04_add_product_mobile_pricing.png) | Mobile-optimized inputs with touch-friendly touch targets; accessible labels; full responsiveness without horizontal overflow. |
| **Desktop (1440×1100)** | Basic Info RBAC Gates | [05_add_product_rbac_gated_brand_button.png](file:///Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81/05_add_product_rbac_gated_brand_button.png) | Brand select and Category select render permission-gated `+ Add Brand` and `+ Add Category` buttons. |

---

## 4. Automated Test Suite Verification

### 4.1 Backend PHPUnit Feature Tests
Executed in `backend/`:
```bash
php artisan test --filter=ProductInitialStockAndRbacTest
```
**Results: 9 tests passed, 39 assertions passed (2.24s)**:
1. `test_publisher_can_create_zero_stock_product_without_warehouse`: PASSED (creates 0-stock product without warehouse requirement).
2. `test_setting_nonzero_initial_stock_without_inventory_adjust_returns_403`: PASSED (HTTP 403 returned when user lacks `inventory.adjust`).
3. `test_setting_initial_stock_without_warehouse_returns_422`: PASSED (HTTP 422 returned when warehouse omitted with stock $> 0$).
4. `test_setting_initial_stock_with_inactive_warehouse_returns_422`: PASSED (HTTP 422 returned when warehouse is inactive).
5. `test_negative_initial_stock_returns_422`: PASSED (HTTP 422 returned for negative stock).
6. `test_authorized_user_creates_initial_stock_for_simple_product`: PASSED (creates Product, Inventory record with product_id & warehouse_id, and AdminInventoryAdjustment audit row).
7. `test_variant_initial_stock_remainder_distribution`: PASSED (100 stock across 3 variants distributes as 34, 33, 33; product stock = 100).
8. `test_explicit_variant_stock_creation`: PASSED (explicit variant stocks summed to 400; inventory rows created).
9. `test_updating_product_preserves_warehouse_inventory`: PASSED (product editing does not alter warehouse physical stock).

Regression check:
```bash
php artisan test --filter=ProductFormRestructureInventorySeparationTest
```
**Results: 5 tests passed, 40 assertions passed (1.38s)**.

### 4.2 Frontend Unit Tests & Single-Pointer Deployment Guard Tests
Executed in root:
```bash
npx tsx tests/product-form-restructure-and-pricing-configuration.test.ts
npx tsc --noEmit
node --test tests/deploy-production-script.test.mjs
```
**Results**:
- `product-form-restructure-and-pricing-configuration.test.ts`: **22/22 tests passed (100%)**.
- `npx tsc --noEmit`: **0 type errors**.
- `deploy-production-script.test.mjs`: **75/75 release gate tests passed (100%)**.
- `npm run build`: **Compiled 71/71 static and dynamic pages with 0 errors**.

---

## 5. Production VPS Live Deployment Verification

Deployment was performed via atomic single-pointer script:
```bash
/var/www/ayaan/current/scripts/deploy-production.sh --execute --branch main --commit b16052d
```

### 5.1 Deployment Telemetry
- **Timestamp**: 2026-11-24 07:24:00 UTC
- **Candidate Release Dir**: `/var/www/ayaan/releases/release_20261124_072404_b16052d`
- **Active Symlink**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261124_072404_b16052d`
- **Git Commit**: `b16052d`
- **PM2 Clusters**: Both `ayaan-customer` (PID 0) and `ayaan-admin` (PID 1) reloaded cleanly.
- **Supervisor Queue Worker**: Prior PID 2487737 drained and exited cleanly; new PID 2490289 verified running on SHA `b16052d`.
- **PHP-FPM 8.4**: Opcode cache reloaded without downtime.
- **Release Gates**: All 5 mandatory release gates passed with 100% OK.
- **Static Assets**: 41/41 static chunks returned HTTP 200 OK.

### 5.2 Live API End-to-End Product Creation Verification
A live verification product was created and verified against the live PostgreSQL database via API:
- **Product ID**: `AY-VERIFY-999` (ID: 264)
- **Initial Stock Set**: 250 PCS
- **Target Warehouse**: ID 1 (`Uttara Warehouse`, `WH-UTTARA-01`)
- **Full Stock Price**: \$5.75
- **Verified Response**:
  - `stock`: 250
  - `initial_stock`: 250
  - `on_hand_stock`: 250
  - `available_stock`: 250
  - `fullStockQuantity`: 250
  - `full_stock_total`: \$1,437.50
  - `isFullStockEligible`: true
  - `warehouse_breakdown`: `[{"warehouse_id": 1, "warehouse_name": "Uttara Warehouse", "warehouse_code": "WH-UTTARA-01", "on_hand_quantity": 250, "available_quantity": 250, "inventory_id": 296}]`
- **Cleaned Up**: The verification product was subsequently deleted, leaving production data 100% clean.

---

## 6. 20-Point Operational Compliance Checklist

- [x] **Check 1: Editable Initial Stock in Create Mode** — Numeric input with `min="0"`, `step="1"`, and wheel guard present in `ProductPricingSection.tsx`.
- [x] **Check 2: Read-Only Stock in Edit Mode** — Authoritative read-only available stock display preserved when `isEdit = true`.
- [x] **Check 3: Active Warehouse Resolution** — `adminInventoryService.getWarehouses()` dynamically fetches active warehouses from backend.
- [x] **Check 4: Warehouse Pre-selection** — Auto-selects warehouse when exactly 1 active warehouse is registered.
- [x] **Check 5: Mandatory Warehouse on Stock > 0** — Frontend and backend validate and require warehouse if initial stock $> 0$.
- [x] **Check 6: Zero-Stock Warehouse Exemption** — Product creation with 0 stock permitted without selecting a warehouse.
- [x] **Check 7: Submission Payload Separation** — Create mode submits `initial_stock`, `stock`, `warehouse_id`, `initial_inventory`; Edit mode strictly passes `initialStock: undefined`, `warehouseId: undefined`.
- [x] **Check 8: Draft Save Payload Separation** — Draft saving adheres to the same create vs. edit separation.
- [x] **Check 9: Backend Initial Stock Permission Gate** — Setting initial stock $> 0$ strictly enforces `inventory.adjust` (HTTP 403 if missing).
- [x] **Check 10: Warehouse Visibility Permission Gate** — Resolving warehouse checks `inventory.view_warehouse` or `inventory.adjust`.
- [x] **Check 11: Exact Variant Remainder Distribution** — `$baseStock + ($i < $remainder ? 1 : 0)` distributes remainder units evenly across variants.
- [x] **Check 12: Product Stock Synchronization with Variants** — Product stock updated to variant sum when variants exist.
- [x] **Check 13: Inventory Record Integrity** — Variant inventory records populated with `product_id`, `product_variant_id`, `warehouse_id`, and `quantity`.
- [x] **Check 14: Audit Adjustment Logging** — `admin_inventory_adjustments` records created for each positive stock initialization with admin user ID and reason.
- [x] **Check 15: Inline Brand Creation Gate** — `+ Add Brand` button gated with `canCreateBrand` (`brand.create`).
- [x] **Check 16: Catalog Cache Invalidation** — `CatalogCacheService::invalidateProduct` called following initial stock creation.
- [x] **Check 17: Negative Stock Rejection** — Negative stock inputs rejected by validation (HTTP 422).
- [x] **Check 18: Inactive Warehouse Rejection** — Inactive or nonexistent warehouses rejected by validation (HTTP 422).
- [x] **Check 19: Full Suite Test Passing** — 9 backend feature tests, 5 regression tests, 22 frontend tests, 75 deployment tests all pass 100%.
- [x] **Check 20: Production VPS Release Verification** — Deployed release `release_20261124_072404_b16052d` verified live with clean health checks and real browser acceptance.
