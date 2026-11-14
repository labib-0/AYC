# AYAAN CLOTHING (AYC) — Order Shipment & Delivery Stage Separation Release Report
## Separation of Consignment Creation from Manual Delivery Confirmation

**Project:** AYAAN CLOTHING (AYC)  
**Authoritative Remote:** `ayaanclproject26-max/ayaan`  
**Target Branch:** `main`  
**Pull Request:** [#38](https://github.com/ayaanclproject26-max/ayaan/pull/38)  
**Pull Request Title:** `fix(orders): separate consignment dispatch from manual delivery confirmation`  
**PR Head Commit:** `2339fa45759efc79dd701c37b3b3a3bc9dfca68d`  
**Merged Production Commit:** `53956caab70306c09a5ec357ee99dd1a00d9191f`  
**Active Production Release on VPS:** `release_20261114_144801_7ec32f2` (includes commits `53956ca` and `7ec32f2`)  
**Production Domain:** `https://ayaanclothing.com`  
**Hostinger VPS:** `200.97.169.230`  
**Status:** Merged, Verified & Production Deployed  

---

## 1. Executive Summary & Change Rationale

In international garment export and wholesale commerce, creating a carrier consignment (e.g. Aramex Express Air AWB or ocean Bill of Lading) indicates that cargo has been packed, labeled, and dispatched from the export facility—**not** that the consignee in New York, London, or Dubai has received the goods. 

Previously, certain paths in the order lifecycle conflated consignment creation or carrier tracking updates with full order delivery, or offered an automatic "Confirm Consignee Delivery" action prematurely after payment verification, allowing Stage 06 (`DELIVERED`) to be marked concurrently with or before Stage 05 (`ON_SHIPMENT`).

This targeted release enforces strict separation between:
1. **Stage 05 — ON SHIPMENT**: Triggered when an administrator dispatches an export consignment or creates carrier shipping documents.
2. **Stage 06 — DELIVERED**: Triggered **only** when an authorized administrator explicitly and manually confirms actual consignee receipt through an audited confirmation dialog.

---

## 2. Six-Stage Order Lifecycle Workflow

| Stage | Status | Trigger Event | Post-Condition & Invariants |
|---|---|---|---|
| **01** | **Order Placed** | Customer places wholesale order | Order recorded, stock untouched, Proforma Invoice available. |
| **02** | **Payment Pending** | Awaiting payment transfer | Customer receives bank wire instructions; order pending. |
| **03** | **Waiting for Approval** | Customer submits wire receipt / slip | Finance review queued; inventory stock holds prior level. |
| **04** | **Order Confirmed** | Admin verifies & approves payment | Payment marked `paid`; warehouse stock safely decremented; order in production. |
| **05** | **On Shipment** | Admin creates/dispatches consignment | Carrier AWB recorded; fulfillment is `shipped`; customer status is `ON_SHIPMENT`. **Stage 06 remains strictly incomplete.** |
| **06** | **Delivered** | Admin manually confirms delivery | Order is `delivered`; `delivered_at` & `delivered_by_admin_id` recorded; customer notification dispatched. |

---

## 3. Key Implementation Architectural Details

### 3.1 Backend Controller & Transition Gates (`OrderController.php`)
- **Direct Transition Guard**: `updateStatus()` and `updateFulfillment()` strictly enforce:
  $$\text{Old Status} \neq \text{shipped} \implies \text{Transition to 'delivered' returns HTTP 422}$$
  Orders cannot jump directly from `pending`, `confirmed`, or `processing` directly to `delivered` without prior shipment.
- **Transactional Audit Logging**: Transitioning to `delivered` executes within a database transaction, locking the order record (`lockForUpdate()`), updating remaining eligible shipped items, recording `delivered_at` and `delivered_by_admin_id`, generating an `OrderStatusEvent`, and logging with `ActivityLogger`.
- **Role-Based Access Control**: Delivery confirmation strictly requires the `order.mark_delivered` permission or Super Admin status.

### 3.2 Aramex Carrier Tracking Service (`AramexShippingService.php`)
- **Decoupled Carrier Updates**: When the Aramex Tracking API returns a status of `Delivered`, `trackShipment()` updates `carrier_status = 'Delivered'` and `last_carrier_update = now()`, but **does not** advance `order.status` or `order.fulfillment_status` to `delivered`.
- The customer canonical status remains `ON_SHIPMENT` until manual administrative confirmation occurs.

### 3.3 Customer Status Accessor (`Order.php`)
- `getCustomerStatusAttribute()` verifies:
  - `status === 'delivered' || fulfillment_status === 'delivered'` $\implies$ `CUSTOMER_STATUS_DELIVERED`.
  - Consignment creation with tracking and carrier status $\implies$ `CUSTOMER_STATUS_ON_SHIPMENT`.
  - Carrier updates without administrative delivery confirmation never yield `DELIVERED`.

### 3.4 Admin Order Detail Header (`OrderDetailHeader.tsx`)
- Replaced misleading "Confirm Consignee Delivery" action after payment approval.
- Post-approval primary action is now: **`Mark as Dispatched (ON SHIPMENT)`** (Stage 05).
- Once on shipment, primary action becomes: **`Mark Order as Delivered`** (`#btn-primary-confirm-delivery`).
- Actions dropdown similarly protects "Mark as Delivered" (`#btn-actions-mark-delivered`), rendering it only when `canDeliver && isOnShipment && !isDelivered`.

### 3.5 Delivery Confirmation Modal (`OrderDeliveryConfirmModal.tsx`)
- Clicking "Mark Order as Delivered" opens a modal dialog requiring explicit confirmation.
- **Dialog Prompt**:
  > *"Are you sure this order has actually been delivered to the consignee? Confirming this action will complete the order delivery stage."*
- Actions: **Cancel** (`#btn-cancel-delivery`) and **Confirm Delivery** (`#btn-confirm-delivery`).

### 3.6 Partial Line-Item Delivery Workflow (`OrderItemsTable.tsx`)
- Line-item delivery endpoint (`PATCH /api/v1/admin/orders/{id}/items/{itemId}/delivery`) remains active for shipped line items.
- An item can only be marked delivered if its fulfillment status is `shipped`.
- Partial deliveries update parent order fulfillment to `partial`, while keeping parent order status at `shipped` and customer canonical status at `ON_SHIPMENT`.
- Parent order automatically transitions to `DELIVERED` only when 100% of line items are confirmed delivered.

---

## 4. Test Verification Matrix

All 9 mandatory test scenarios are covered across backend PHPUnit and frontend TypeScript test suites:

1. **Test 1 — Payment Approval**:
   - Order transitions to `ORDER_CONFIRMED`; Stage 04 completes; Stage 05 & Stage 06 remain incomplete.
2. **Test 2 — Consignment Creation**:
   - AWB saved; order transitions to `ON_SHIPMENT`; Stage 05 completes; Stage 06 remains incomplete; no delivery timestamps.
3. **Test 3 — Carrier Reports Delivered**:
   - Carrier status updated; canonical customer status strictly remains `ON_SHIPMENT`; Stage 06 remains incomplete.
4. **Test 4 — Manual Delivery Confirmation**:
   - Admin opens confirmation dialog and confirms; order transitions to `DELIVERED`; Stage 06 completes; `delivered_at` & `delivered_by_admin_id` saved; customer notification dispatched once.
5. **Test 5 — Invalid Direct Transition**:
   - Attempting to transition from `confirmed` or `processing` directly to `delivered` returns HTTP 422.
6. **Test 6 — Unauthorized Delivery**:
   - Unauthenticated receives 401; customers and unauthorized admins receive 403; authorized admins succeed.
7. **Test 7 — Partial Delivery**:
   - Delivering 1 of $N$ items updates item to `delivered`; parent remains `shipped` (`fulfillment_status: 'partial'`); customer status remains `ON_SHIPMENT`; parent becomes `DELIVERED` only when all items are delivered.
8. **Test 8 — Duplicate Confirmation**:
   - Re-delivering or re-confirming safely no-ops without double-decrementing, duplicate events, or duplicate notifications.
9. **Test 9 — UI Behavior**:
   - Payment approval does not display delivery action; consignment moves to On Shipment; delivery confirmation appears only after shipment; confirmation modal is required.

---

## 5. Deployment & Production Verification

- **PR Merge**: Merged into `main` via PR #38 (`commit 53956ca`).
- **VPS Deployment**: Active release `release_20261114_144801_7ec32f2` on Hostinger VPS `200.97.169.230` contains all changes.
- **Production Health**: `https://ayaanclothing.com/api/v1/health` verified 200 OK.
