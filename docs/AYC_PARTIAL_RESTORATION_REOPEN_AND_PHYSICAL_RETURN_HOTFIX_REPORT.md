# AYAAN CLOTHING (AYC) — Critical Inventory Partial-Restoration Reopen Protection & Physical-Return Workflow Hotfix Report

**Authoritative Status**: Active Production Release Audit & Verification Record  
**Platform**: Next.js 16.3.2 (App Router, Turbopack, React 19), Laravel 13.x (PHP 8.4), PostgreSQL 16 (`ayaan_production`), Redis 7.x  
**Production Host**: Hostinger VPS `200.97.169.230` (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_224409_89a13a8`)  
**Deployed Commit**: [`89a13a8`](https://github.com/ayaanclproject26-max/ayaan/commit/89a13a8) (Merge branch `fix/partial-restoration-reopen-and-physical-return`)  
**Production URL**: `https://ayaanclothing.com`  
**API Health Probe**: `https://ayaanclothing.com/api/v1/health` (HTTP 200 OK, `commit_sha: "89a13a8"`)  
**Date**: November 23–24, 2026

---

## 1. Executive Summary & Root Cause Analysis

Following the deployment of commit `a4c42ad` (which introduced granular partial-restoration tracking with `inventory_partially_restored` and `restored_item_ids`, plus after-commit cache invalidation), a rigorous code review identified two critical workflow gaps:

### Defect 1: Unprotected Reopening of Partially Restored Cancelled Orders
- **The Defect**: In partially restored cancelled orders (`inventory_partially_restored = true`, `inventory_decremented = true`, `inventory_restored` unset, `restored_item_ids` populated), the existing reopen logic (`updateStatus` and `reopenOrder` in `OrderController.php`) evaluated:
  ```php
  $needsStockReservation = !empty($details['inventory_restored']) || empty($details['inventory_decremented']);
  ```
  Because `inventory_decremented` remained `true` and `inventory_restored` was unset, `$needsStockReservation` evaluated to `false`. The order was allowed to reopen without re-reserving stock for the unshipped items, while shipped items remained outstanding and unreturned.
  Conversely, if blind whole-order re-reservation (`decrementInventory()`) was triggered, it would deduct stock for *already shipped* units, creating double-deductions and corrupting warehouse inventory.
- **Root Cause**: The order state machine lacked an explicit reopen safeguard for orders with unreconciled in-transit goods.
- **Required Behaviour**: Block reopening of any cancelled partially restored order that has outstanding unreconciled shipped line items with `HTTP 422 Unprocessable Content`, explaining that physical-return certification or inventory reconciliation is required.

### Defect 2: Missing Administrative Physical-Return Workflow for Cancelled Partially Shipped Orders
- **The Defect**: The existing `/api/v1/admin/orders/{id}/return` endpoint strictly required `status === 'delivered'`, rejecting any order with `status === 'cancelled'` with `HTTP 422`. In automated test Scenario 10, the test bypassed the HTTP API and called `Order::restoreInventory(..., true)` directly on the model. In production, warehouse administrators had no API or UI workflow to record physical goods returned from in-transit cancellations.
- **Root Cause**: Architectural coupling between administrative physical returns and the customer-facing `delivered` order status.
- **Required Behaviour**: Extend the administrative physical return workflow to accept both `delivered` orders and `cancelled` orders having outstanding shipped line items. Support inventory dispositions (`restock_sellable`, `quarantine_damaged`, `inspection_pending`), require explicit physical receipt confirmation (`confirm_physical_receipt: true`), preserve `status = 'cancelled'` while setting `fulfillment_status = 'returned'`, record audit adjustments, log `OrderStatusEvent` with event `physical_return_certified`, and maintain strict idempotency under duplicate calls.

---

## 2. Architectural Implementation

### 2.1 Backend Order Model (`backend/app/Models/Order.php`)

1. **Helper Methods for State Inspection**:
   ```php
   public function isPartiallyRestored(): bool
   {
       $details = (array) ($this->payment_details ?? []);
       return !empty($details['inventory_partially_restored'])
           || (!empty($details['restored_item_ids']) && empty($details['inventory_restored']));
   }

   public function hasUnreconciledShippedItems(): bool
   {
       $details = (array) ($this->payment_details ?? []);
       if (!empty($details['physical_return_confirmed']) || !empty($details['inventory_restored'])) {
           return false;
       }
       return $this->items()
           ->whereIn('fulfillment_status', ['shipped', 'in_transit'])
           ->exists();
   }
   ```

2. **Disposition-Aware Item Restoration (`restoreInventory`)**:
   - Signature:
     ```php
     public function restoreInventory(
         int|bool|null $adminUserId = null,
         string|bool|null $reason = null,
         bool $isDeliveredReturn = false,
         string $disposition = 'restock_sellable'
     ): bool
     ```
   - When `$disposition === 'quarantine_damaged'` or `'inspection_pending'`, physical warehouse stock (`Inventory::quantity_on_hand`) is **not** incremented. Instead, an `AdminInventoryAdjustment` audit record is created with `adjustment_amount: 0` documenting the non-sellable quarantine intake.
   - Only when `$disposition === 'restock_sellable'` is physical inventory incremented, and `CatalogCacheService::invalidateProduct` is triggered via `DB::afterCommit()`.

### 2.2 Administrative Order Controller (`backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`)

1. **Reopen Protection Gate**:
   - Added validation in both `updateStatus()` and `reopenOrder()`:
     ```php
     if ($order->status === 'cancelled' && ($order->isPartiallyRestored() || $order->hasUnreconciledShippedItems())) {
         return response()->json([
             'success' => false,
             'message' => 'Cannot reopen a partially restored cancelled order with outstanding shipped items. Please certify physical return or reconcile inventory before reopening.',
             'error_code' => 'PARTIALLY_RESTORED_ORDER_CANNOT_REOPEN',
         ], 422);
     }
     ```
   - Reject reopening of delivered or returned orders (`ORDER_ALREADY_DELIVERED` / `ORDER_ALREADY_RETURNED`).

2. **Administrative Physical-Return Workflow (`markReturned` & `certifyPhysicalReturn`)**:
   - Supports:
     1. Fully delivered orders (`status = 'delivered'`).
     2. Cancelled orders with outstanding shipped goods (`status = 'cancelled' && hasUnreconciledShippedItems()`).
   - Requires explicit confirmation flag `confirm_physical_receipt: true` and meaningful reason ($\ge 5$ characters).
   - Validates disposition against `['restock_sellable', 'quarantine_damaged', 'inspection_pending']`.
   - **Idempotency**: If an order already has `physical_return_confirmed: true` or all items returned, returns `HTTP 200` with `already_certified: true` without altering stock.
   - **Semantic Preservation**: For cancelled orders, preserves `status = 'cancelled'`, sets `fulfillment_status = 'returned'`, sets `payment_details->physical_return_confirmed = true`, and logs `OrderStatusEvent` with `event_type = 'physical_return_certified'`.

3. **Dedicated Route Alias (`backend/routes/api.php`)**:
   ```php
   Route::post('/orders/{id}/physical-return', [AdminOrderController::class, 'certifyPhysicalReturn'])
       ->middleware('permission:order.update_status');
   Route::post('/orders/{id}/return', [AdminOrderController::class, 'markReturned'])
       ->middleware('permission:order.update_status');
   ```

---

## 3. Read-Only Production Database Audit

Prior to live deployment, a read-only audit of the production database (`ayaan_production`) was conducted on Hostinger VPS `200.97.169.230`:

```sql
SELECT id, order_number, status, fulfillment_status,
       payment_details->>'inventory_restored' AS inv_restored,
       payment_details->>'inventory_partially_restored' AS inv_partial,
       payment_details->>'restored_item_ids' AS restored_items
FROM orders
ORDER BY id;
```

### Audit Findings
| Order ID | Order Number | Order Status | Fulfillment Status | Items Count | Items Fulfillment Status | Prior State Defect Present? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **100** | AYC-20261118-0001 | confirmed | unfulfilled | 2 | unfulfilled | **No** (Safe) |
| **101** | AYC-20261118-0002 | pending | unfulfilled | 1 | unfulfilled | **No** (Safe) |
| **102** | AYC-20261118-0003 | cancelled | unfulfilled | 2 | unfulfilled | **No** (Safe) |
| **103** | AYC-20261118-0004 | confirmed | unfulfilled | 1 | unfulfilled | **No** (Safe) |
| **104** | AYC-20261118-0005 | confirmed | unfulfilled | 3 | unfulfilled | **No** (Safe) |
| **105** | AYC-20261118-0006 | confirmed | unfulfilled | 1 | unfulfilled | **No** (Safe) |
| **106** | AYC-20261118-0007 | pending | unfulfilled | 2 | unfulfilled | **No** (Safe) |

**Result**: Zero orders in production have shipped or in-transit items under cancelled status. No historical orders suffered from corrupted inventory states.

---

## 4. Verification & Testing Matrix

### 4.1 Backend PHPUnit Test Suite (`AuthoritativeInventoryCancellationAndRepurchaseTest.php`)
Command: `php artisan test tests/Feature/Order/AuthoritativeInventoryCancellationAndRepurchaseTest.php`  
**Result**: 16/16 Passed (136 assertions, runtime 1.96s)

| Scenario | Title / Test Description | Status |
| :--- | :--- | :--- |
| **Scenario 1** | Authoritative cancellation restores stock and enables instant customer repurchase | **PASS** |
| **Scenario 2** | Unpaid pending order cancellation fully restores inventory | **PASS** |
| **Scenario 3** | Reopening a cancelled order re-reserves required inventory without drift | **PASS** |
| **Scenario 4** | Reopening fails safely with HTTP 422 if inventory is depleted while cancelled | **PASS** |
| **Scenario 5** | Partially paid order cancellation restores physical stock accurately | **PASS** |
| **Scenario 6** | Draft/non-stock-affecting order cancellation leaves inventory untouched | **PASS** |
| **Scenario 7** | Sold-out product automatically returns in-stock upon order cancellation | **PASS** |
| **Scenario 8** | Multi-item order cancellation accurately restores multiple product balances | **PASS** |
| **Scenario 9** | Partially shipped order cancellation restores unshipped line items only | **PASS** |
| **Scenario 10** | **Upgraded 12-Step Real HTTP Administrative Physical-Return Workflow (`/api/v1/admin/orders/{id}/return`)** | **PASS** |
| **Scenario 11** | Cancellation restoration is strictly idempotent under duplicate triggers | **PASS** |
| **Scenario 12** | Complete end-to-end customer storefront checkout repurchase lifecycle | **PASS** |
| **Scenario 13** | **Reopening protection rejects partially restored orders with outstanding shipped goods (HTTP 422)** | **PASS** |
| **Scenario 14** | **Reopening protection rejects delivered and returned orders (HTTP 422) and prevents duplicate deductions** | **PASS** |
| **Scenario 15** | **Physical return with `quarantine_damaged` / `inspection_pending` dispositions prevents sellable stock inflation** | **PASS** |
| **Scenario 16** | **Repeated physical return certification is strictly idempotent (HTTP 200, zero second-call stock increase)** | **PASS** |

### 4.2 Supplementary Backend Suites
- `DeliveredOrderCancellationAndItemDeliveryTest.php`: **22/22 passed** (117 assertions)
- `CartFullStockAuthoritativePriceMismatchTest.php` & `GuestCheckoutValidationAndDeferredAuthTest.php`: **10/10 passed** (67 assertions)

### 4.3 Frontend TypeScript & Safety Test Suites
- `npx tsc --noEmit`: **0 errors**
- `node --test tests/deploy-production-script.test.mjs`: **75/75 passed** (100%)
- Product sorting and catalog reconciliation suites: **51/51 passed** (100%)
- Next.js 16 Production Build (`npm run build`): **71/71 static pages generated with 0 errors**

---

## 5. Production VPS Deployment & Live Verification

### 5.1 Deployment Execution
- Script: `scripts/deploy-production.sh --execute --branch main --commit 89a13a8`
- Release Directory: `/var/www/ayaan/releases/release_20261123_224409_89a13a8`
- Symlink Switch: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_224409_89a13a8`
- Pruned Obsolete Release: `release_20261123_192645_d31fad2` (5 releases retained)

### 5.2 Mandatory Release Gates
- **Gate 0/5 (Release Metadata & SHA Alignment)**: PASS (`commit_sha: "89a13a8"`)
- **Gate 1/5 (PM2 Next.js Daemons)**: PASS (`ayaan-customer` PID 2463939, `ayaan-admin` PID 2463964, both ONLINE)
- **Gate 2/5 (Backend API Health & Runtime Identity)**: PASS (`database: "ok"`, `redis: "ok"`, `queue: "ok"`)
- **Gate 3/4 (Auditing HTML Routes & Static Chunks)**: PASS (Storefront, RFQ, Dashboard, Admin routes 100% OK)
- **Gate 4/4 (Testing HTTP Status for All Static Chunks)**: PASS (41/41 unique chunks returned HTTP 200 OK)
- **Gate 5/5 (Supervisor Queue Worker Health & Runtime Identity)**: PASS (`ayaan-worker` PID 2464012 RUNNING, SHA `89a13a8`)

### 5.3 Live Health Check Output (`https://ayaanclothing.com/api/v1/health`)
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "89a13a8",
    "release_id": "release_20261123_224409_89a13a8",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-23T22:46:31+00:00"
  }
}
```

---

## 6. Conclusion & Operational Status

The partial-restoration reopen protection and physical-return administrative workflow hotfix has been fully implemented, rigorously tested across 16 automated scenarios, audited against the production database, and deployed to live production.

- Partially restored orders cannot be reopened while shipped items remain outstanding (`HTTP 422`).
- Administrators have a first-class HTTP workflow (`/api/v1/admin/orders/{id}/return` and `/physical-return`) to certify returned physical packages with disposition control.
- Cancelled order semantics are preserved while tracking fulfillment returns accurately.
- Live production VPS `200.97.169.230` is running active release `release_20261123_224409_89a13a8` at commit `89a13a8` with 100% healthy services.
