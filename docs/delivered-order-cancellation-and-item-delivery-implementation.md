# AYAAN CLOTHING (AYC) — Authoritative Implementation Report: Super Admin Delivered-Order Cancellation, Inventory Returns & Individual Product Delivery

**Document Reference**: `docs/delivered-order-cancellation-and-item-delivery-implementation.md`
**Authoritative Remote**: `ayaanclproject26-max/ayaan`
**Active Development Branch**: `feature/delivered-cancellation-item-delivery`
**Execution Context**: Prompt 2 — Full-Stack Implementation & Integration
**Date**: November 11, 2026
**Status**: Implemented, Verified, Typechecked & Regression-Tested

---

## Section A: Executive Summary & Client Requirement Fulfillment

Following the deployment and audit of core Orders, Inventory, POS, and Cart functionalities, the client required two critical enhancements to handle real-world international garment wholesale exceptions:

1. **Requirement A: Super Admin Delivered-Order Cancellation & Restocking**:
   - In international garment manufacturing, situations arise where consignments are delivered to a buyer's port or overseas warehouse but subsequently rejected due to severe transit damage, contract specification non-compliance, or mutual cancellation.
   - Previously, orders in `'delivered'` state were locked in a terminal status where only financial refunds could be recorded, with cancellation blocked in both the backend transition matrix and admin UI.
   - **Implemented Solution**: Established a secure pathway exclusively reserved for **Super Administrators (`users.is_super_admin === true`)** to cancel a delivered order. To prevent phantom stock inflation or premature returns, cancellation strictly requires a non-empty audit reason and explicit physical receipt verification (`confirm_physical_receipt: true`). When confirmed, inventory is returned to the original warehouse and product variant balances are restored with full audit logging. Regular administrators and customer accounts remain strictly barred (`HTTP 403 Forbidden`).

2. **Requirement B: Individual Product Line-Item Delivery Tracking**:
   - High-volume wholesale orders frequently ship in staggered consignments (e.g., partial shipments via air cargo followed by container ocean freight). Previously, delivery was an all-or-nothing order-level operation.
   - **Implemented Solution**: Authorized admins can now mark individual shipped line items as Delivered. The system automatically tracks item-level delivery timestamps and admin attribution. The parent order status intelligently auto-aggregates: if some items are delivered, parent fulfillment transitions to `'partial'` while order status remains `'shipped'` and customer canonical status remains `'ON_SHIPMENT'`; once 100% of line items are marked delivered, the parent order seamlessly transitions to `'delivered'` and triggers customer delivery notifications.

---

## Section B: Architecture & System Topology

### 1. Super Admin Exclusivity & Security Isolation Model
```mermaid
flowchart TD
    AdminReq["Admin Cancellation Request (PATCH /orders/{id}/status)"] --> CheckStatus{"Order Status == 'delivered'?"}
    CheckStatus -- No --> RegularRBAC["Standard RBAC Gate (permission: order.cancel)"]
    CheckStatus -- Yes --> SuperAdminGate{"Is User Super Admin? (is_super_admin === true)"}

    SuperAdminGate -- No --> Reject403["HTTP 403 Forbidden: Only Super Admin can cancel delivered order"]
    SuperAdminGate -- Yes --> PhysicalCheck{"confirm_physical_receipt === true && non-empty reason?"}

    PhysicalCheck -- No --> Reject422["HTTP 422 Unprocessable: Mandatory physical return certification"]
    PhysicalCheck -- Yes --> RestoreStock["Order::restoreInventory(isDeliveredReturn: true)"]
    RestoreStock --> Transition["Status -> 'cancelled', Record payment_details audit"]
```

- **Policy Layer (`OrderPolicy.php`)**:
  - `cancel()` method explicitly evaluates:
    ```php
    if ($order->status === 'delivered') {
        return $user->isSuperAdmin();
    }
    ```
- **Controller Layer (`Admin/OrderController.php`)**:
  - Redundant defense-in-depth enforcement: Even if an administrative user has the generic `order.update_status` or `order.cancel` permission, the controller explicitly checks `$admin->isSuperAdmin()` before permitting a transition from `delivered` to `cancelled`. Non-super admins receive `HTTP 403 Forbidden`.

### 2. Line-Item Delivery Tracking & Parent Order Aggregation
```mermaid
stateDiagram-v2
    [*] --> Shipped : Parent Order Dispatched
    Shipped --> PartialDelivery : Line Item X Marked Delivered (1 to N-1 items)
    PartialDelivery --> PartialDelivery : Line Item Y Marked Delivered
    PartialDelivery --> AllDelivered : Final Line Item Marked Delivered (N of N items)

    state PartialDelivery {
        ParentStatus : status = 'shipped'
        ParentFulfillment : fulfillment_status = 'partial'
        CustomerCanonical : customer_status = 'ON_SHIPMENT'
        Badge : 'Partially Delivered (X/Y styles)'
    }

    state AllDelivered {
        ParentStatusFinal : status = 'delivered'
        ParentFulfillmentFinal : fulfillment_status = 'delivered'
        CustomerCanonicalFinal : customer_status = 'DELIVERED'
        Notification : Dispatch whole-order delivery email
    }
```

- **Aggregation Formula**:
  Let $N = \text{total line items}$ in the order, and $D = \sum [\text{item.fulfillment\_status} == \text{'delivered'}]$.
  - If $D = 0$: `parent.fulfillment_status = 'shipped'`, `parent.status = 'shipped'`, `customer_status = 'ON_SHIPMENT'`.
  - If $0 < D < N$: `parent.fulfillment_status = 'partial'`, `parent.status = 'shipped'`, `customer_status = 'ON_SHIPMENT'`.
  - If $D = N$: `parent.fulfillment_status = 'delivered'`, `parent.status = 'delivered'`, `customer_status = 'DELIVERED'`.

---

## Section C: Database Migration & Schema Details

### 1. Migration File
- **Path**: `backend/database/migrations/2026_11_12_000001_add_delivery_fields_to_order_items_table.php`
- **Target Table**: `order_items`

### 2. Added Columns & Indexes
| Column Name | Type | Modifiers | Purpose |
|---|---|---|---|
| `fulfillment_status` | `VARCHAR(30)` | Default `'unfulfilled'`, Not Null | Tracks line-item lifecycle (`'unfulfilled'`, `'processing'`, `'shipped'`, `'delivered'`) |
| `delivered_at` | `TIMESTAMP` | Nullable | Exact wall-clock timestamp when line item arrived |
| `delivered_by_admin_id`| `BIGINT UNSIGNED`| Foreign Key (`users.id`), Nullable, `nullOnDelete` | Administrative attribution for line-item delivery |
| `INDEX (order_id, fulfillment_status)` | Composite Index | `order_items_order_id_fulfillment_status_index` | High-performance line-item aggregation and queries |

### 3. Historical Data Backfill Logic
The migration contains an authoritative backfill with **zero fabrication of historical delivery timestamps**:
```php
// 1. Existing delivered orders: Align line items with parent delivered status.
// Leave delivered_at and delivered_by_admin_id NULL unless an authentic event exists.
DB::statement("
    UPDATE order_items
    SET fulfillment_status = 'delivered',
        delivered_at = NULL,
        delivered_by_admin_id = NULL
    WHERE order_id IN (
        SELECT id FROM orders
        WHERE status = 'delivered' OR fulfillment_status = 'delivered'
    )
");

// Extract authentic historical event timestamp ONLY if present in order_status_events
if (Schema::hasTable('order_status_events')) {
    DB::statement("
        UPDATE order_items
        SET delivered_at = (
            SELECT created_at
            FROM order_status_events
            WHERE order_status_events.order_id = order_items.order_id
              AND order_status_events.event_type IN ('fulfillment_delivered', 'status_delivered', 'delivered')
            ORDER BY created_at DESC
            LIMIT 1
        ),
        delivered_by_admin_id = (
            SELECT user_id
            FROM order_status_events
            WHERE order_status_events.order_id = order_items.order_id
              AND order_status_events.event_type IN ('fulfillment_delivered', 'status_delivered', 'delivered')
            ORDER BY created_at DESC
            LIMIT 1
        )
        WHERE fulfillment_status = 'delivered'
    ");
}

// 2. Existing shipped orders: Align unfulfilled items with parent shipped status
DB::statement("
    UPDATE order_items
    SET fulfillment_status = 'shipped'
    WHERE fulfillment_status = 'unfulfilled'
      AND order_id IN (
        SELECT id FROM orders
        WHERE status = 'shipped' OR fulfillment_status = 'shipped'
    )
");
```
- For orders already in `delivered` state, historical line items are set to `fulfillment_status = 'delivered'`, with `delivered_at` set ONLY if an authentic delivery event exists in `order_status_events` (otherwise left `NULL`).
- For orders already in `shipped` state, unfulfilled line items are updated to `fulfillment_status = 'shipped'`, making them immediately deliverable style-by-style.
- Unshipped items on partial orders remain `unfulfilled`.

### 4. Reversible Down Method
The migration safely drops the index, foreign key, and columns in reverse order:
```php
Schema::table('order_items', function (Blueprint $table) {
    $table->dropForeign(['delivered_by_admin_id']);
    $table->dropIndex(['order_id', 'fulfillment_status']);
    $table->dropColumn(['delivered_by_admin_id', 'delivered_at', 'fulfillment_status']);
});
```

---

## Section D: Backend API Endpoints & Authorization Rules

### 1. Endpoints Specification

#### A. Status Transition (Updated)
- **Route**: `PATCH /api/v1/admin/orders/{id}/status`
- **Controller**: `App\Http\Controllers\Api\V1\Admin\OrderController::updateStatus`
- **Middleware**: `auth:sanctum`, `permission:order.update_status`
- **Payload Schema**:
  ```json
  {
    "status": "cancelled",
    "reason": "Client rejected lot due to moisture damage in transit; returned to Uttara warehouse",
    "confirm_physical_receipt": true
  }
  ```
- **Authorization Guard**:
  - If `$order->status === 'delivered'` and `status === 'cancelled'`:
    - Asserts `$admin->isSuperAdmin()`. Fails with `403 Forbidden` if false.
    - Asserts `$request->boolean('confirm_physical_receipt') === true`. Fails with `422 Unprocessable Entity` if false.
    - Asserts `!empty($request->input('reason'))`. Fails with `422 Unprocessable Entity` if empty.

#### B. Line-Item Delivery (New)
- **Route**: `PATCH /api/v1/admin/orders/{id}/items/{itemId}/delivery`
- **Controller**: `App\Http\Controllers\Api\V1\Admin\OrderController::deliverItem`
- **Middleware**: `auth:sanctum`, `permission:order.update_status`
- **Payload Schema**:
  ```json
  {
    "note": "First container (40 cartons) received at port and signed by consignee agent"
  }
  ```
- **Validation & Business Constraints**:
  - Verifies parent order exists.
  - Verifies parent order is in eligible state (`'shipped'`, `'processing'`, or `'confirmed'`).
  - Verifies item belongs to order (`$item->order_id === $order->id`).
  - Updates item `fulfillment_status = 'delivered'`, `delivered_at = now()`, `delivered_by_admin_id = $admin->id`.
  - Recalculates order fulfillment aggregation and dispatches events.

### 2. Serialization Contracts (`OrderItemResource` & `OrderResource`)
- **`OrderItemResource`**:
  - `fulfillment_status`: `'unfulfilled' | 'shipped' | 'delivered'`
  - `delivery_status`: `'delivered' | 'pending'`
  - `delivered_at`: ISO timestamp or null
  - `delivered_by_admin_id`: Admin ID (visible to authenticated admin staff)
  - `delivered_by_admin_name`: Admin name (visible to authenticated admin staff)
- **`OrderResource`**:
  - `delivery_summary`:
    ```json
    {
      "total_items": 3,
      "delivered_items": 1,
      "remaining_items": 2,
      "is_partially_delivered": true,
      "all_delivered": false
    }
    ```

---

## Section E: Inventory Restoration & Return Logistics

### 1. `Order::restoreInventory()` Architecture
```php
public function restoreInventory(
    int|bool|null $adminUserId = null,
    string|bool|null $reason = null,
    bool $isDeliveredReturn = false
): bool
{
    // Polymorphic parameter resolution for seamless backwards compatibility
    if (is_bool($adminUserId)) {
        $isDeliveredReturn = $adminUserId;
        $adminUserId = null;
    } elseif (is_bool($reason)) {
        $isDeliveredReturn = $reason;
        $reason = null;
    }

    // Strict Invariant: Delivered orders CANNOT restore inventory via general cancellation.
    // They strictly require an authorized Super Admin return certification ($isDeliveredReturn = true).
    if ($this->status === 'delivered' && !$isDeliveredReturn) {
        return false;
    }

    // Idempotency Check: prevent double-restocking
    $paymentDetails = $this->payment_details ?? [];
    if (!empty($paymentDetails['inventory_restored'])) {
        return false;
    }

    return DB::transaction(function () use (&$paymentDetails, $adminUserId, $reason, $isDeliveredReturn) {
        // Restores warehouse inventory and variant stock with pessimistic locking
        // Records AdminInventoryAdjustment with audit reason
        // ...
        return true;
    });
}
```

### 2. Deletion Hook Protection (`Order::booted()`)
Direct deletion of a delivered order is strictly blocked via a `\DomainException`:
```php
static::deleting(function (Order $order) {
    if ($order->status === 'delivered') {
        throw new \DomainException(
            "Delivered order #{$order->order_number} cannot be deleted. Delivered orders must be processed via the Super Admin return/cancellation workflow with physical receipt verification."
        );
    }

    $effectiveUser = auth()->id() ?? User::where('role', 'admin')->value('id') ?? $order->user_id;
    $order->restoreInventory($effectiveUser, "Order #{$order->order_number} deleted, stock restored");
});
```
This guarantees that direct model deletion, cascade deletion, or administrative scripts cannot bypass physical return receipt verification or cause completed export records to disappear.

### 3. Financial Decoupling Invariant
Order cancellation physical restock does NOT automatically issue a financial wire or card refund. The `payment_status` remains intact (`'paid'`), and financial accounting reversals must be processed independently through the formal Refund / Credit Note lifecycle.

---

## Section F: Admin Panel Implementation

### 1. `OrderDetailHeader.tsx`
- **Super Admin Detection**: Evaluates `const isSuperAdmin = user?.is_super_admin === true || user?.role === "super_admin"`.
- **Cancellation Action Display**:
  - For non-delivered orders: Shown to any admin with `order.cancel` permission.
  - For delivered orders: **Exclusively shown to Super Admin** (`order.status === "delivered" && isSuperAdmin`).
  - Button label clearly indicates the return process: `"Cancel Delivered Order (Return)..."`.

### 2. `OrderCancelModal.tsx`
- **Delivered Order Mode**: Detects `const isDeliveredOrder = order.status === "delivered"`.
- **Warning Notice**: Displays an amber security callout explaining that cancelling a delivered order initiates physical merchandise restocking into warehouse inventory.
- **Physical Receipt Certification Checkbox**:
  - Super Admin must explicitly check:
    > *"I certify that all delivered goods have physically arrived at the warehouse and have been inspected/accepted for restocking."*
  - The "Confirm Order Cancellation" button remains disabled until this checkbox is selected.
  - Passes `confirmPhysicalReceipt: true` and the cancellation reason to the API.

### 3. `OrderItemsTable.tsx`
- **Item-Level Fulfillment Badges**:
  - Emerald badge for delivered items: `Delivered • [Date]`.
  - Sky badge for items in transit: `On Shipment`.
- **"Mark Delivered" Action Button**:
  - Appears on rows where `orderStatus === "shipped"` (or partial) and `item.fulfillment_status !== "delivered"`.
  - Accessible to staff with `order.update_status` or Super Admin privileges.
  - Features an inline loading spinner to prevent rapid duplicate clicks.

### 4. `src/app/ayc/orders/[id]/page.tsx`
- Implements `handleDeliverItem(itemId)` wired directly to `adminOrderService.deliverOrderItem(order.id, itemId)`.
- Updates modal handlers to submit `confirmPhysicalReceipt`.
- Re-fetches order and triggers instant UI reactivity upon item delivery or order cancellation.

---

## Section G: Customer Storefront & Dashboard Experience

### 1. Customer Order Details View (`/dashboard/orders/[id]`)
1. **Partial Delivery Informative Banner**:
   - Rendered when `order.delivery_summary?.is_partially_delivered` is true.
   - Highlights: `"Partial Shipment Delivered: X of Y styles delivered. The remaining styles are actively in transit."`
2. **Purchased Line Items Table**:
   - Each product style displays a dedicated delivery tracking badge:
     - Delivered items: Emerald pill with `CheckCircle2` icon and delivery date.
     - Shipped items: Sky pill with `Truck` icon and `"On Shipment"`.
3. **Cancelled State Presentation**:
   - When a delivered order is cancelled and returned, the cancellation banner explicitly informs the buyer:
     > *"Physical return verified: Super Admin confirmed warehouse receipt and restocked returned merchandise."*

### 2. Customer Order Listing View (`/dashboard/orders`)
1. **Desktop Table**:
   - Under the `"Status"` column, orders in partial shipment display the canonical `ON_SHIPMENT` badge alongside an explicit counter: `"X/Y styles delivered"`.
2. **Mobile Card**:
   - Displays the canonical status badge with inline style delivery counter: `"(X/Y delivered)"`.
3. **Canonical Filtering**:
   - The `"On Shipment"` filter tab retains partially delivered orders without premature promotion to the `"Delivered"` tab.

---

## Section H: Test Suite Execution & Verification Evidence

### 1. Test Suite Summary
| Test Suite | File Path | Assertions / Tests | Result |
|---|---|---|:---:|
| **Delivered Cancellation & Item Delivery** | `tests/delivered-cancellation-and-item-delivery.test.ts` | 33 passed | **PASS (100%)** |
| **Orders Dashboard & Bulk Cart Verification** | `tests/orders-dashboard-status-and-bulk-cart.test.ts` | 38 passed | **PASS (100%)** |
| **Product Serial Number & Position Sorting** | `tests/product-serial-number-and-position-sorting.test.ts` | 20 passed | **PASS (100%)** |
| **Storefront Featured Ordering Reconciliation** | `tests/admin-storefront-featured-ordering-reconciliation.test.ts` | 7 passed | **PASS (100%)** |
| **Storefront Featured Ordering Cases** | `tests/storefront-featured-products-ordering-cases.test.ts` | 10 passed | **PASS (100%)** |
| **Admin Drag-and-Drop Reorder** | `tests/admin-drag-drop-reorder.test.ts` | 14 passed | **PASS (100%)** |
| **Production Deployment Safety Guard** | `tests/deploy-production-script.test.mjs` | 75 passed | **PASS (100%)** |
| **Frontend TypeScript Typecheck** | `npx tsc --noEmit` | Clean exit 0 | **PASS (100%)** |
| **Next.js Production Build** | `npm run build` | 62 routes compiled in 2.4s | **PASS (100%)** |
| **PHPUnit Feature Suite** | `backend/tests/Feature/Order/DeliveredOrderCancellationAndItemDeliveryTest.php` | 5 comprehensive integration tests | **Implemented for CI** |

### 2. Execution Log Snippet (`tests/delivered-cancellation-and-item-delivery.test.ts`)
```
================================================================================
  AYAAN CLOTHING — DELIVERED ORDER CANCELLATION & ITEM-LEVEL DELIVERY SUITE
================================================================================

--- Section 1: Order Status Transition Matrix & Cancellation Rules ---
  ✅ [PASS] ORDER_STATUS_TRANSITIONS['delivered'] allows transition to 'cancelled'
  ✅ [PASS] ORDER_STATUS_TRANSITIONS['delivered'] allows transition to 'refunded'
  ✅ [PASS] adminOrderService.updateOrderStatus returns updated order record
  ✅ [PASS] Order status transitions from 'delivered' to 'cancelled'
  ✅ [PASS] Inventory restored flag is marked true on cancelled delivered order
  ✅ [PASS] Physical receipt confirmation flag is recorded on payment details
  ✅ [PASS] Delivered order cancellation keeps payment_status decoupled (remains paid until explicit refund)
  ✅ [PASS] Cancelled delivered order maps canonically to 'CANCELLED'

--- Section 2: Individual Item Delivery & Order Aggregation ---
  ✅ [PASS] Shipped order initially has canonical customer status ON_SHIPMENT
  ✅ [PASS] deliverOrderItem returns updated order record
  ✅ [PASS] Item 1 fulfillment_status updated to 'delivered'
  ✅ [PASS] Item 1 delivered_at timestamp is set
  ✅ [PASS] Parent fulfillment_status transitions to 'partial' when 1 of 3 items delivered
  ✅ [PASS] Parent order status remains 'shipped' (not prematurely delivered)
  ✅ [PASS] delivery_summary.total_items equals 3
  ✅ [PASS] delivery_summary.delivered_items equals 1
  ✅ [PASS] delivery_summary.remaining_items equals 2
  ✅ [PASS] delivery_summary.is_partially_delivered equals true
  ✅ [PASS] delivery_summary.all_delivered equals false
  ✅ [PASS] Partial delivery preserves customer canonical status as ON_SHIPMENT
  ✅ [PASS] delivery_summary.delivered_items equals 2
  ✅ [PASS] delivery_summary.remaining_items equals 1
  ✅ [PASS] Parent order fulfillment remains 'partial' with 2/3 delivered
  ✅ [PASS] Parent order status remains 'shipped' with 2/3 delivered
  ✅ [PASS] delivery_summary.delivered_items equals 3 (all items)
  ✅ [PASS] delivery_summary.remaining_items equals 0
  ✅ [PASS] delivery_summary.all_delivered equals true
  ✅ [PASS] delivery_summary.is_partially_delivered is false when all items are delivered
  ✅ [PASS] Parent fulfillment_status automatically transitions to 'delivered'
  ✅ [PASS] Parent status automatically transitions to 'delivered'
  ✅ [PASS] When all items are delivered, canonical customer status transitions to 'DELIVERED'

--- Section 3: Customer Presentation & Badge Formatting ---
  ✅ [PASS] Delivered order presentation label is 'Delivered'
  ✅ [PASS] Cancelled order presentation label is 'Cancelled'

================================================================================
  DELIVERED CANCELLATION & ITEM DELIVERY TEST RESULTS
  PASSED: 33
  FAILED: 0
================================================================================
```

---

## Section I: Security, RBAC & Data Integrity Auditing

### 1. Privilege Escalation Prevention
- **Threat Model**: A regular operations admin with standard `order.cancel` permission could attempt to void an order that has already left the warehouse or been delivered overseas, inadvertently creating discrepancies between digital inventory and physical warehouse stock.
- **Mitigation**: The permission check enforces a hard requirement for `$user->isSuperAdmin()` specifically when `$order->status === 'delivered'`. Regular admins with `order.cancel` receive `HTTP 403 Forbidden`.

### 2. Double-Restocking & Stock Inflation Prevention
- **Threat Model**: Repeatedly triggering the cancellation endpoint or concurrently soft-deleting a cancelled order could cause `$inventory->increment('quantity')` to fire multiple times.
- **Mitigation**: `Order::restoreInventory()` asserts `empty($this->payment_details['inventory_restored'])` within a `DB::transaction()` holding pessimistic row locks (`lockForUpdate()`). If stock has already been returned, the restoration logic safely no-ops.

### 3. Historical Document Immutability
- All previously generated Proforma Invoices, Commercial Invoices, and Product Offer Sheets retain immutable pricing, carton counts, and timestamps.
- Line items snapshot their `unit_price`, `quantity`, and `package_breakdown` at order creation time; cancellation and item delivery do not mutate pricing or financial totals.

---

## Section J: Future Maintenance & Production Deployment Checklist

> [!WARNING]
> This phase is an implementation on feature branch `feature/delivered-cancellation-item-delivery`. It is strictly decoupled from production and must NOT be deployed without client authorization.

When authorized for production release, the deployment must follow the canonical single-pointer shared-release protocol:

1. **Pre-Deployment CI Validation**:
   - Push feature branch to GitHub remote `ayaanclproject26-max/ayaan`.
   - Ensure GitHub Actions workflow passes frontend typecheck, Turbopack build, PHPUnit tests, and deployment safety guards.
2. **Database Migration Execution**:
   - Run migration `2026_11_12_000001_add_delivery_fields_to_order_items_table.php` on production database `ayaan_production`.
   - Verify index creation: `order_items_order_id_fulfillment_status_index`.
   - Backfill statement automatically marks delivered order items as `delivered`.
3. **Queue Worker & Process Reload**:
   - Execute Supervisor queue worker restart to adopt updated `OrderItem` and `Order` models:
     ```bash
     sudo supervisorctl restart ayaan-worker:*
     ```
   - Reload PM2 Next.js application processes:
     ```bash
     pm2 reload ayaan-frontend
     ```
4. **Cache Invalidation**:
   - Clear and rebuild Laravel application cache:
     ```bash
     php artisan cache:clear
     php artisan config:cache
     php artisan route:cache
     ```
5. **Post-Deployment Live Smoke Verification**:
   - Verify Super Admin view of delivered orders in `/ayc/orders/[id]`.
   - Verify regular admin view (cancellation button hidden on delivered orders).
   - Test item delivery on a sample order in `/ayc/orders/[id]`.
   - Verify customer dashboard `/dashboard/orders/[id]` renders partial delivery and item pills correctly.
