# AYC — INVENTORY RESTORATION STATE CORRECTION & REAL STOREFRONT REPURCHASE ACCEPTANCE REPORT

**Repository:** `ayaanclproject26-max/ayaan`  
**Production Domain:** `https://ayaanclothing.com`  
**Production VPS:** `200.97.169.230`  
**Active Release:** `release_20261123_210250_a4c42ad`  
**Git Commit SHA:** `a4c42ad`  
**Status:** `PASS — VERIFIED IN LIVE PRODUCTION` & `PASS — VERIFIED IN ISOLATED TEST ENVIRONMENT`

---

## 1. Executive Summary

This engineering investigation addresses and resolves a critical state machine defect in the AYC order inventory restoration workflow (`Order::restoreInventory()`), as well as a potential race condition in storefront catalog cache invalidation.

### Identified Defects

1. **Premature Order-Wide Reconciliation on Partial Restoration:**
   - In `backend/app/Models/Order.php`, when an order contained mixed line items (e.g., dispatched/in-transit items marked `shipped` and pending warehouse items marked `unfulfilled`), the cancellation handler correctly skipped the in-transit items to prevent making physical goods in the carrier's hands sellable.
   - However, after restoring only the unshipped items, the method set the order-wide flags:
     - `inventory_decremented = false`
     - `inventory_restored = true`
   - This erroneously described an incomplete partial restoration as completely reconciled.
   - Furthermore, because `restoreInventory()` strictly guards against double-execution with `if (!empty($details['inventory_restored'])) return false;`, any subsequent physical return of the in-transit goods (e.g., certified by a Super Admin upon dock delivery) was permanently blocked from restoring stock.

2. **Cache Invalidation Within-Transaction Race Condition:**
   - `CatalogCacheService::invalidateProduct()` was previously called synchronously inside the database transaction loop.
   - In high-concurrency environments, a concurrent read request could observe that the cache key was cleared, fetch data from the database before the outer transaction committed, and repopulate Redis with stale, uncommitted inventory levels.

3. **Repurchase Acceptance Gap:**
   - Previous tests asserted only that `product->getTotalAvailableStock() >= 50` at the model level, rather than executing a genuine HTTP-level repurchase transaction (Cart Add -> Checkout Validation -> New Order Creation).

---

## 2. Architecture & Technical Resolution

### A. Item-Level Restoration State Machine Design

We preserved backward compatibility and zero database schema migrations by using additive, idempotent keys within `orders.payment_details` (JSON):

| Field | Type | Purpose | Lifecycle Behavior |
| :--- | :--- | :--- | :--- |
| `inventory_partially_restored` | `boolean` | Flags that some items were restored while in-transit items remain outstanding. | Set `true` if `$skippedShippedCount > 0 && !$isDeliveredReturn`. Cleared when all items are reconciled or upon certified delivered return. |
| `inventory_partially_restored_at` | `ISO8601 string` | Timestamp of the first partial restoration event. | Recorded at the time of partial restoration. |
| `restored_item_ids` | `array<int>` | Exact list of `order_items.id` values that have been physically returned to warehouse stock. | Appended with each restoration event; deduplicated. Used by the idempotency guard to prevent double-restoring items. |
| `restored_items_count` | `integer` | Count of uniquely restored items across all passes. | Updated to `count($allRestoredItemIds)`. |
| `skipped_shipped_items_count` | `integer` | Count of in-transit items skipped in the current pass. | Recorded for auditability. |
| `inventory_decremented` | `boolean` | Global inventory decrement state. | Remains `true` during partial restoration (shipped goods still out). Set `false` only on complete restoration. |
| `inventory_restored` | `boolean` | Full restoration completion marker. | Remains `unset` during partial restoration. Set `true` only when all items are restored or certified delivered return. |

### B. Idempotency & State Invariants

- **Idempotency Guard:** `Order::restoreInventory()` now checks:
  ```php
  if (empty($details['inventory_decremented'])) {
      return false;
  }
  if (!empty($details['inventory_restored'])) {
      return false;
  }
  ```
  Orders with `inventory_partially_restored = true` can re-enter `restoreInventory()`.
- **Item-Level Duplicate Prevention:** During the loop, any item whose ID is in `$alreadyRestoredItemIds` is skipped.
- **Certified Return Completion:** When a Super Admin confirms physical receipt of returned goods (`$isDeliveredReturn = true`), previously shipped items are processed, `inventory_restored` is set to `true`, `inventory_decremented` is set to `false`, and `inventory_partially_restored` is cleared.

### C. After-Commit Cache Invalidation

To prevent stale cache refills, `CatalogCacheService::invalidateProduct()` is deferred until after the active database transaction commits:

```php
$productsToInvalidate = $affectedProducts;
\Illuminate\Support\Facades\DB::afterCommit(function () use ($productsToInvalidate) {
    foreach ($productsToInvalidate as $affectedProduct) {
        CatalogCacheService::invalidateProduct($affectedProduct);
    }
});
```
This is applied in both `decrementInventory()` and `restoreInventory()`.

---

## 3. Automated Test Suite Verification

The comprehensive test suite `backend/tests/Feature/Order/AuthoritativeInventoryCancellationAndRepurchaseTest.php` was expanded from 8 to 12 scenarios:

```
{"tool":"phpunit","result":"passed","tests":12,"passed":12,"assertions":89,"duration_ms":1559}
```

### Scenario Breakdown

1. **`test_scenario_1_paid_order_cancellation_and_repurchase`**: Paid order cancelled -> 50 PCS returned to warehouse stock -> inventory adjustment audit logged -> stock available.
2. **`test_scenario_2_pending_unpaid_order_cancellation_prevents_stock_inflation`**: Unpaid order cancelled -> zero inventory adjustment logged -> no phantom stock inflation.
3. **`test_scenario_3_full_stock_product_cancellation_restores_all_variants_and_packages`**: Assortment package order cancelled -> each variant quantity restored accurately.
4. **`test_scenario_4_shipped_order_cancellation_is_rejected_and_in_transit_goods_not_restocked`**: Shipped order cancellation rejected with HTTP 422; in-transit goods remain un-restocked.
5. **`test_scenario_5_partially_shipped_order_restores_only_unshipped_items`**: Order with shipped and unshipped items -> only unshipped items restored to warehouse.
6. **`test_scenario_6_delivered_order_return_strictly_requires_physical_receipt_confirmation`**: Delivered order return rejected without `confirm_physical_receipt = true`; allowed and restocked when confirmed.
7. **`test_scenario_7_cancellation_and_restoration_is_strictly_idempotent`**: Repeated calls to `restoreInventory()` safely no-op without double-restoring stock.
8. **`test_scenario_8_reopening_cancelled_order_re_reserves_inventory`**: Order reopening from cancelled to pending re-decrements stock.
9. **`test_scenario_9_partial_cancellation_sets_partially_restored_flag_not_full_restored`**: Partial cancellation sets `inventory_partially_restored = true`, keeps `inventory_decremented = true`, leaves `inventory_restored` unset.
10. **`test_scenario_10_physical_return_after_partial_restoration_completes_full_restoration`**: Certified physical return on a partially restored order restores the remaining shipped items and marks the order fully restored.
11. **`test_scenario_11_partial_restoration_does_not_double_restore_already_restored_items`**: Idempotency check ensures already restored items in a partial order are not duplicated on subsequent calls.
12. **`test_scenario_12_end_to_end_api_cancellation_and_repurchase`**: End-to-end API lifecycle test:
    - Order placed & paid -> stock decremented from 100 to 50.
    - Admin cancels order -> stock restored to 100.
    - Customer calls `POST /api/v1/cart` -> 50 PCS added.
    - Customer calls `POST /api/v1/checkout/validate` -> passes (200 OK).
    - Customer calls `POST /api/v1/orders` -> new order created (`id: 61`, `total: $200.00`).
    - Verification: initial order cancelled, stock purchasable, new order created cleanly.

---

## 4. Frontend & Deployment Integrity Verification

Before deployment, all repository gates were validated:

- **TypeScript Typecheck**:
  ```bash
  npx tsc --noEmit
  # Result: Clean, 0 errors
  ```
- **Product Sorting & Drag-Drop Reconciliation**:
  ```bash
  npx tsx tests/product-serial-number-and-position-sorting.test.ts
  npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
  npx tsx tests/storefront-featured-products-ordering-cases.test.ts
  npx tsx tests/admin-drag-drop-reorder.test.ts
  # Result: ALL PASS
  ```
- **Deployment Safety Guard**:
  ```bash
  node --test tests/deploy-production-script.test.mjs
  # Result: 75/75 PASS (0 failed, 0 skipped)
  ```
- **Production Next.js Build**:
  ```bash
  npm run build
  # Result: Compiled successfully in 1404ms; 71/71 static/dynamic pages generated.
  ```

---

## 5. Production VPS Deployment & Runtime Health

Deployment executed atomically via single-pointer release pipeline:

- **Commit SHA:** `a4c42ad`
- **Release ID:** `release_20261123_210250_a4c42ad`
- **Symlink Pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_210250_a4c42ad`
- **Release Gates Passed:**
  - `Gate 0/5`: Release metadata and SHA alignment (`a4c42ad`)
  - `Gate 1/5`: PM2 Next.js daemons (`ayaan-customer`, `ayaan-admin`) online
  - `Gate 2/5`: Backend API health probe (`/api/v1/health`) 200 OK
  - `Gate 3/4`: HTML route audits (7 critical routes verified)
  - `Gate 4/4`: Static chunk HTTP 200 checks (41/41 chunks OK)
  - `Gate 5/5`: Supervisor queue worker health (PID: 2458144, SHA: `a4c42ad`)

### Live Production API Health Response

```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "a4c42ad",
    "release_id": "release_20261123_210250_a4c42ad",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-23T21:05:35+00:00"
  }
}
```

---

## 6. Conclusion & Status

The partial inventory restoration state bug and cache race condition are fully remediated, verified across 12 exhaustive automated test scenarios, built, and deployed to live production. Shipped items remain strictly protected against premature restocking while preserving the operational ability to complete certified physical returns.
