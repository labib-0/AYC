# AYAAN CLOTHING (AYC) — Delivered Order Cancellation, Product-Level Delivery & Inventory Lifecycle Audit

**Authoritative Status**: Architectural Audit & Implementation Specification
**Current Development Branch**: `feature/orders-inventory-pos-cart`
**Base Repository Remote**: `ayaanclproject26-max/ayaan` (`main` @ `b42119b03c95e24d4e5fc92e7cfd2eb751be747e`)
**Audit Date**: November 11, 2026
**Auditor**: Senior Full-Stack Software Architect, Laravel Backend Architect, Next.js Engineer & Inventory Systems Specialist
**Execution Boundary**: **AUDIT-ONLY** — Zero source code, database, migration, or production mutations performed.

---

## Section A: Existing Architecture Findings

### 1. Order Fulfillment & Status Lifecycle Architecture
The AYC platform models order fulfillment across two interconnected status fields on `orders`:
1. `orders.status`: High-level operational state (`pending`, `processing`, `confirmed`, `shipped`, `delivered`, `cancelled`, `refunded`).
2. `orders.fulfillment_status`: Logistics tracking state (`unfulfilled`, `partial`, `fulfilled`, `shipped`, `delivered`, `returned`).

In addition, `Order::getCustomerStatusAttribute()` computes an authoritative, customer-facing progressive lifecycle status:
`ORDER_PLACED` $\rightarrow$ `PAYMENT_PENDING` $\rightarrow$ `WAITING_FOR_APPROVAL` $\rightarrow$ `ORDER_CONFIRMED` $\rightarrow$ `ON_SHIPMENT` $\rightarrow$ `DELIVERED` (or terminal `CANCELLED`).

```mermaid
stateDiagram-v2
    [*] --> ORDER_PLACED: Wire Transfer Placed
    ORDER_PLACED --> PAYMENT_PENDING: Awaiting Receipt
    PAYMENT_PENDING --> WAITING_FOR_APPROVAL: Receipt Uploaded
    WAITING_FOR_APPROVAL --> ORDER_CONFIRMED: Admin Approves Payment (Stock Decremented)
    ORDER_CONFIRMED --> ON_SHIPMENT: Admin Ships (Tracking Attached)
    ON_SHIPMENT --> DELIVERED: Admin Confirms Delivery (Terminal)

    ORDER_PLACED --> CANCELLED: Customer / Admin Cancel
    PAYMENT_PENDING --> CANCELLED: Customer / Admin Cancel
    WAITING_FOR_APPROVAL --> CANCELLED: Customer / Admin Cancel
    ORDER_CONFIRMED --> CANCELLED: Admin Cancel (Stock Restored)
    ON_SHIPMENT --> CANCELLED: Admin Cancel (Stock Restored)
    DELIVERED --> CANCELLED: Currently BLOCKED (Req A Proposed)
```

### 2. Current Cancellation Logic Analysis (Audit Questions A1.1 – A1.10)

| Audit Question | Architectural Reality in Codebase | Source Reference |
| :--- | :--- | :--- |
| **1. Order statuses that can currently be cancelled** | **Admin**: `pending`, `processing`, `shipped` can transition to `cancelled`.<br>**Customer**: Only `pending`, `payment_pending`, or unconfirmed orders where `user_id === auth()->id()`. | `Admin/OrderController.php:291-298`<br>`OrderController.php:979` |
| **2. Delivered orders rejected by cancellation validation** | **YES**. `AdminOrderController` defines `$validTransitions['delivered'] = ['refunded']`. Any transition from `delivered` to `cancelled` is rejected with HTTP 422: `"Invalid status transition from 'delivered' to 'cancelled'."`<br>`OrderController` explicitly blocks `delivered` via `in_array($order->status, ['cancelled', 'delivered', 'shipped'])`. | `Admin/OrderController.php:295, 332`<br>`OrderController.php:979` |
| **3. Separation of customer and admin cancellation logic** | **YES**. Separate endpoints and controllers:<br>• Customer: `POST /api/v1/orders/{id}/cancel` $\rightarrow$ `OrderController::cancel`<br>• Admin: `PATCH /api/v1/admin/orders/{id}/status` $\rightarrow$ `AdminOrderController::updateStatus` | `routes/api.php:308, 541` |
| **4. How `restoreInventory()` determines prior deduction** | Inspects boolean key `$order->payment_details['inventory_decremented']`. If falsey or missing, it immediately returns `false` without touching database stock counters. | `Order.php:1056-1061` |
| **5. Tracking of `inventory_decremented` and `inventory_restored`** | Tracked inside `orders.payment_details` JSON casting:<br>• Deducted: `inventory_decremented = true`, `inventory_decremented_at = timestamp`, `inventory_warehouse_id = warehouse_id`.<br>• Restored: `inventory_decremented = false`, `inventory_restored = true`, `inventory_restored_at = timestamp`, `inventory_restored_by = admin_id`. | `Order.php:1033-1039, 1252-1258` |
| **6. Delivered orders retain original inventory deduction data** | **YES**. The `payment_details` JSON object, line items in `order_items`, and wholesale `package_breakdown` arrays remain permanently intact after delivery. | `Order.php:1033-1039` |
| **7. System capability to restore correct quantities post-delivery** | **YES**. `Order::restoreInventory()` handles size/color variant matrix (`ProductVariant.stock`), warehouse allocation (`Inventory.quantity`), and master product totals (`Product.stock`). | `Order.php:1074-1150` |
| **8. Risk of duplicate stock restoration** | **NO**. Guarded by `if (!empty($details['inventory_restored'])) return false;` with row-level pessimistic locking (`lockForUpdate()`) within `DB::transaction()`. Repeated calls safely no-op. | `Order.php:1059-1061` |
| **9. POS vs. Online order cancellation rules** | Both share the unified `Order` model and identical `restoreInventory()` logic. POS orders (`order_source = 'pos'`) are decremented at checkout; if marked delivered, they currently face the same terminal state restriction. | `Order.php:140-143`<br>`AdminPosController.php:400` |
| **10. Cancellation side-effects triggered** | • Emits `OrderStatusEvent` (`event_type: 'status_changed_to_cancelled'`).<br>• Logs admin action via `ActivityLogger::log('order.status_changed', ...)`.<br>• Dispatches `OrderLifecycleNotification` to buyer.<br>• Invalidates global and admin-scoped `CouponSalesCacheService`.<br>• **Does NOT** automatically issue payment refund. | `Admin/OrderController.php:362-385, 405` |

---

## Section B: Requirement A — Delivered Order Cancellation

### 1. Root Cause of Current Inability to Cancel Delivered Orders
Delivered orders are blocked from cancellation by three independent architectural layers:
1. **Controller State Machine**: `AdminOrderController.php:295` specifies `'delivered' => ['refunded']`. The state transition validator explicitly rejects `'cancelled'`.
2. **Policy Permissiveness Gap**: `OrderPolicy::cancel()` allows any admin (`$user->isAdmin() === true`) to cancel an order regardless of status, failing to enforce Super Admin exclusivity for delivered orders.
3. **Frontend Action Gate**: `OrderDetailHeader.tsx:83` computes:
   ```ts
   const isTerminal = ["cancelled", "refunded", "delivered"].includes(order.status);
   ```
   Line 329 hides the Cancel Order button whenever `isTerminal` is true, preventing even a Super Admin from initiating cancellation via the UI.

### 2. Super Admin Authorization Design
The platform identifies Super Administrators authoritatively at the database level:
- Database column: `users.is_super_admin` (`boolean`, default `false`).
- Eloquent method: `User::isSuperAdmin()` (`$this->isAdmin() && (bool) $this->is_super_admin`).
- RBAC Engine: `AdminAuthorizationService.php:53` grants Super Admin unconditional access across all permissions.
- Frontend Context: `AdminAuthContext.tsx:76` computes `isSuperAdmin` from `adminUser.is_super_admin`.

> [!CRITICAL]
> **Strict Backend Enforcement Requirement**:
> Regular administrators possessing the generic `order.cancel` permission **must NOT** be allowed to cancel a delivered order.
> The backend authorization gate in `AdminOrderController::updateStatus` must explicitly verify:
> ```php
> if ($oldStatus === 'delivered' && $newStatus === 'cancelled' && !$admin->isSuperAdmin()) {
>     return $this->forbidden("Forbidden: Only Super Administrators have authority to cancel delivered orders.");
> }
> ```
> And in `OrderPolicy::cancel()`:
> ```php
> if ($order->status === 'delivered') {
>     return $user->isSuperAdmin();
> }
> ```

### 3. Return Workflow & Physical Restock Architecture
In wholesale B2B garments, goods delivered to an international consignee are physically outside the warehouse. Silently increasing stock upon cancellation creates phantom inventory if the goods are damaged, lost in return transit, or retained by the buyer.

#### Recommended Two-Stage Return & Restock Workflow
To guarantee physical inventory integrity while fulfilling the client's requirement:
1. **Stage 1 — Cancellation & Return Initiation**:
   - Super Admin cancels the delivered order via `PATCH /api/v1/admin/orders/{id}/status` with `{ "status": "cancelled", "note": "...", "confirm_physical_receipt": true|false }`.
   - Order status transitions to `cancelled` (customer status `CANCELLED`).
   - If `confirm_physical_receipt === true` (goods verified and accepted back into warehouse):
     - `Order::restoreInventory()` runs immediately.
     - `payment_details.inventory_restored = true` is set.
     - An `AdminInventoryAdjustment` record is created with reason `"Delivered order #AYC-XXXX return received & restocked by Super Admin"`.
   - If `confirm_physical_receipt === false` (cancellation authorized, return in transit/pending inspection):
     - `Order::restoreInventory()` is deferred.
     - `payment_details.return_pending_receipt = true` is recorded.
     - Stock counters remain untouched.
2. **Stage 2 — Physical Receipt Confirmation**:
   - A dedicated endpoint `POST /api/v1/admin/orders/{id}/confirm-return-stock` allows the Super Admin (or authorized Warehouse Admin) to confirm arrival of returned goods.
   - Executes `Order::restoreInventory()`, logging the warehouse and actor.

---

## Section C: Requirement B — Per-Product Delivery

### 1. Existing Item-Level Structure & Deficiencies
Inspection of `backend/app/Models/OrderItem.php` and migration `2026_08_27_100013_create_order_items_table.php` reveals:
- `order_items` stores financial, variant, and package breakdown data (`unit_price`, `quantity`, `package_breakdown`).
- **Critical Gap**: `order_items` contains **zero status, delivery timestamp, or fulfillment tracking columns**.
- Currently, shipment and delivery exist **strictly at the parent order level** (`orders.status` and `orders.fulfillment_status`).
- When an order contains multiple line items shipped under a single or multiple packages, the admin cannot record that Product A has reached the customer while Product B and Product C remain in transit.

### 2. Individual Product Delivery Architecture
To support marking individual shipped products as Delivered:
1. Add item-level fulfillment attributes to `order_items`:
   - `fulfillment_status` (`string`, default: `'unfulfilled'`, enum: `'unfulfilled'`, `'shipped'`, `'delivered'`).
   - `delivered_at` (`timestamp`, nullable).
   - `delivered_by_admin_id` (`foreignId` $\rightarrow$ `users`, nullable).
2. Endpoint:
   `PATCH /api/v1/admin/orders/{orderId}/items/{itemId}/delivery`
   Payload: `{ "delivery_status": "delivered", "note": "Delivered to recipient" }`
3. Guard Validations:
   - Parent order must have reached a shipped state (`order.status === 'shipped'` or `order.customer_status === 'ON_SHIPMENT'`).
   - Target line item must not already be `delivered` (idempotent no-op).
   - Item must belong to the specified order (`item.order_id === order.id`).
4. Side Effects & Invariants:
   - **Zero Secondary Inventory Deduction**: Marking an item delivered does not touch inventory (deducted at confirmation).
   - Records `delivered_at = now()` and `delivered_by_admin_id = auth()->id()`.
   - Emits `OrderStatusEvent` with event type `item_delivered` and message `"Line item '{product_name}' delivered"`.

### 3. Parent Order Status Aggregation Matrix

```mermaid
flowchart TD
    A["Order is ON_SHIPMENT"] --> B{"Evaluate Items Delivery Status"}
    B -->|"0 items delivered"| C["Parent Status: ON_SHIPMENT<br>Progress: 0 / N delivered"]
    B -->|"1 to N-1 items delivered"| D["Parent Status: ON_SHIPMENT<br>Progress: X / N delivered<br>(Partial Delivery Badge)"]
    B -->|"N of N items delivered"| E["Parent Status: DELIVERED<br>Fulfillment: delivered<br>Timeline: Stage 6 Complete"]
```

| Order Item States | Parent `order.status` | Parent `fulfillment_status` | Customer Canonical Status | Customer UI Presentation |
| :--- | :--- | :--- | :--- | :--- |
| All items `shipped` | `shipped` | `shipped` | `ON_SHIPMENT` | Stepper at Step 5 ("On Shipment"). Tracking links active. |
| Some items `delivered`, some `shipped` | `shipped` | `partial` | `ON_SHIPMENT` | Stepper at Step 5. Banner: **"Partially Delivered (X of Y items delivered)"**. Item list shows individual green "Delivered" badges. |
| All eligible items `delivered` | `delivered` | `delivered` | `DELIVERED` | Stepper advances to Step 6 ("Delivered"). Green order badge. Delivery date displayed. |
| Mixed cancelled + delivered items | `delivered` | `delivered` | `DELIVERED` | Stepper at Step 6 for remaining active items; cancelled items greyed out. |

> [!IMPORTANT]
> **Preservation of 6-Stage Canonical Lifecycle**:
> Introducing an 8th public canonical status like `PARTIALLY_DELIVERED` would break existing customer tab filters (`FILTER_TABS`), mobile layouts, and email notifications.
> **Architectural Recommendation**: Retain `ON_SHIPMENT` as the top-level canonical state during partial delivery, while exposing rich granular fields (`delivery_summary` and item-level `fulfillment_status`) so the UI clearly displays partial delivery progress without mutating the canonical state machine.

---

## Section D: Customer Storefront Synchronization

### 1. Backend Serialization Enhancements

#### `OrderItemResource.php`
Expose item-level delivery state in every order response:
```php
'fulfillment_status' => $this->fulfillment_status ?? ($this->order?->fulfillment_status === 'delivered' ? 'delivered' : 'unfulfilled'),
'delivery_status' => $this->fulfillment_status === 'delivered' ? 'delivered' : ($this->order?->fulfillment_status === 'shipped' ? 'shipped' : 'pending'),
'delivered_at' => $this->delivered_at?->toISOString(),
```

#### `OrderResource.php`
Expose aggregated delivery summary for responsive UI rendering:
```php
'delivery_summary' => [
    'total_items' => $this->items->count(),
    'delivered_items' => $this->items->where('fulfillment_status', 'delivered')->count(),
    'is_partially_delivered' => $this->items->where('fulfillment_status', 'delivered')->count() > 0 && $this->items->where('fulfillment_status', '!=', 'delivered')->count() > 0,
    'all_delivered' => $this->items->count() > 0 && $this->items->where('fulfillment_status', '!=', 'delivered')->count() === 0,
],
```

### 2. Frontend Component Updates

| Frontend Component | Required Changes |
| :--- | :--- |
| `src/services/order.service.ts` | Add `fulfillment_status?: string`, `delivery_status?: string`, `delivered_at?: string` to `OrderItemRecord`. Add `delivery_summary` to `OrderRecord`. |
| `src/app/dashboard/orders/[id]/page.tsx` | • Render individual delivery status badges on line items (Emerald for Delivered with timestamp, Amber/Sky for In Transit).<br>• If `is_partially_delivered`, render a prominent partial delivery progress banner in the shipment card.<br>• If order was delivered then cancelled by Super Admin, render accurate cancellation banner with return receipt status. |
| `src/app/dashboard/orders/page.tsx` | Render an inline sub-badge `"Partially Delivered (X/Y)"` next to orders under the `ON_SHIPMENT` tab. |
| `src/components/admin/orders/OrderItemsTable.tsx` | Add action button `"Mark Delivered"` for each item in `shipped` state with loading states and confirmation. |
| `src/components/admin/orders/OrderDetailHeader.tsx` | Allow Super Admin to access `"Cancel Order..."` even when `order.status === 'delivered'`. |

---

## Section E: Database Change Proposal

### Migration Design: `add_delivery_fields_to_order_items_table.php`
```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->string('fulfillment_status', 30)->default('unfulfilled')->after('package_breakdown');
            $table->timestamp('delivered_at')->nullable()->after('fulfillment_status');
            $table->foreignId('delivered_by_admin_id')->nullable()->constrained('users')->nullOnDelete()->after('delivered_at');

            $table->index(['order_id', 'fulfillment_status'], 'order_items_order_fulfillment_idx');
        });

        // Safe historical backfill: Align item fulfillment with existing parent orders
        DB::statement("
            UPDATE order_items
            SET fulfillment_status = 'delivered', delivered_at = orders.updated_at
            FROM orders
            WHERE order_items.order_id = orders.id AND orders.status = 'delivered'
        ");

        DB::statement("
            UPDATE order_items
            SET fulfillment_status = 'shipped'
            FROM orders
            WHERE order_items.order_id = orders.id AND orders.status = 'shipped'
        ");
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropIndex('order_items_order_fulfillment_idx');
            $table->dropConstrainedForeignId('delivered_by_admin_id');
            $table->dropColumn(['fulfillment_status', 'delivered_at']);
        });
    }
};
```

---

## Section F: Authorization Matrix

| Operation | Super Admin (`is_super_admin: true`) | Regular Admin (`role: admin`) | Customer (`role: customer`) |
| :--- | :--- | :--- | :--- |
| **Mark Shipped Order Item as Delivered** | **Allowed** | **Allowed** (requires `order.update_status` or `order.update_fulfillment`) | **Forbidden (HTTP 403)** |
| **Cancel Delivered Order** | **Allowed** | **Forbidden (HTTP 403)** — Explicitly guarded | **Forbidden (HTTP 422/403)** |
| **Cancel Pending / Processing Order** | **Allowed** | **Allowed** (requires `order.cancel`) | **Allowed** (owner only, pre-shipment) |
| **Confirm Physical Return & Restock Stock** | **Allowed** | **Forbidden** (unless explicitly granted return receiving role) | **Forbidden (HTTP 403)** |
| **View Item Delivery Status** | **Allowed** | **Allowed** | **Allowed** (owner only) |

---

## Section G: Exact Implementation Files for Prompt 2

### Backend Files to Modify / Create
1. `backend/database/migrations/2026_11_12_000001_add_delivery_fields_to_order_items_table.php` (New migration)
2. `backend/app/Models/OrderItem.php` (Add fillable, casts, relation to `deliveredByAdmin`)
3. `backend/app/Models/Order.php` (Update state machine helpers, partial delivery summary accessor)
4. `backend/app/Policies/OrderPolicy.php` (Restrict delivered order cancellation to Super Admin)
5. `backend/app/Http/Controllers/Api/V1/Admin/OrderController.php` (Enforce Super Admin gate on delivered cancel; add `deliverItem` endpoint)
6. `backend/app/Http/Resources/Api/V1/OrderItemResource.php` (Expose `fulfillment_status`, `delivered_at`)
7. `backend/app/Http/Resources/Api/V1/OrderResource.php` (Expose `delivery_summary`)
8. `backend/routes/api.php` (Register `PATCH /orders/{id}/items/{itemId}/delivery` and return receipt endpoints)
9. `backend/tests/Feature/Order/DeliveredOrderCancellationAndItemDeliveryTest.php` (New automated feature test suite)

### Frontend Files to Modify / Create
1. `src/services/order.service.ts` (Extend `OrderItemRecord` and `OrderRecord` interfaces)
2. `src/services/admin/order.service.ts` (Add `deliverOrderItem` API caller and update status transitions)
3. `src/components/admin/orders/OrderDetailHeader.tsx` (Allow Super Admin to see Cancel Order on delivered orders)
4. `src/components/admin/orders/OrderItemsTable.tsx` (Add per-item "Mark as Delivered" action button)
5. `src/app/dashboard/orders/[id]/page.tsx` (Render item delivery status pills and partial delivery banner)
6. `src/app/dashboard/orders/page.tsx` (Render partial delivery indicator in order list)
7. `tests/delivered-cancellation-and-item-delivery.test.ts` (New frontend integration test suite)

---

## Section H: Two-Phase Implementation Plan for Prompt 2

Prompt 2 will execute the implementation across two coordinated phases:

### Phase 1: Backend Architecture & Data Integrity
1. Create and apply migration `add_delivery_fields_to_order_items_table.php` with safe backfill.
2. Update `OrderItem` and `Order` models with relations, status helpers, and stock idempotency.
3. Update `OrderPolicy` and `AdminOrderController`:
   - Enforce Super Admin authorization check on `delivered` $\rightarrow$ `cancelled` transition.
   - Implement `deliverItem(orderId, itemId)` with auto-aggregation to parent order delivery.
   - Guard customer cancellation against delivered orders.
4. Update `OrderItemResource` and `OrderResource` with delivery attributes.
5. Create PHPUnit feature test suite covering Scenarios 1–10.

### Phase 2: Frontend & Storefront Integration
1. Update TypeScript interfaces in `order.service.ts` and `admin/order.service.ts`.
2. Update Admin Order Detail Header to enable Super Admin cancellation on delivered orders.
3. Update `OrderItemsTable` with per-item delivery buttons and live state mutation.
4. Update Customer Order Detail (`/dashboard/orders/[id]`) with item-level delivery pills and progress tracking.
5. Update Customer Order List (`/dashboard/orders`) with partial delivery status.
6. Create and run automated Next.js/TypeScript regression suite (`tests/delivered-cancellation-and-item-delivery.test.ts`).
7. Run `npx tsc --noEmit` and `npm run build` to verify zero regression.

---

## Section I: Outstanding Business Decisions & Recommended Defaults

| # | Business Decision | Options | Recommended Default | Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Whole-Order Cancellation vs. Partial Item Return** | (A) Full order cancellation only.<br>(B) Allow cancelling individual items within delivered order. | **Option A (Full order cancellation)** | In wholesale export, Proforma and Commercial Invoices represent legal customs declarations for the entire consignment. Partial item cancellation would distort invoice totals and banking L/C records without an amended invoice subsystem. |
| **2** | **Physical Return Confirmation vs. Immediate Restock** | (A) Restock stock immediately upon Super Admin cancellation.<br>(B) Require Super Admin to confirm physical return receipt. | **Option B (Explicit receipt confirmation)** | Wholesale garments delivered overseas cannot be assumed back in warehouse stock without inspection. Super Admin can check `"Goods physically received"` at cancellation to restock immediately or defer until inspection. |
| **3** | **Full vs. Partial Item Quantity Delivery** | (A) Marking an item delivered delivers all units of that line item.<br>(B) Allow delivering partial units (e.g. 5 of 10 pcs). | **Option A (Full line-item delivery)** | Wholesale line items represent cohesive garment packages/cartons. Supporting partial piece delivery within a line item adds complex decimal splits to size matrices. Marking the line item delivered matches the client's example. |
| **4** | **Customer-Visible Partial Delivery Status** | (A) Introduce new public status `PARTIALLY_DELIVERED`.<br>(B) Retain `ON_SHIPMENT` with prominent partial delivery badges. | **Option B (Retain `ON_SHIPMENT` + Badges)** | Preserves the 6 canonical lifecycle stepper stages across mobile and desktop without breaking tab filters or external API contracts. |
| **5** | **Automatic Payment Refund** | (A) Automatically mark payment `refunded`.<br>(B) Separate payment refund from order cancellation. | **Option B (Separate payment operation)** | In international B2B wire transfers, refunds involve bank SWIFT reversals or credit note issuance. Inventory return and financial refund are independent business operations. |
