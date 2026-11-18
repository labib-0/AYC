# AYAAN CLOTHING (AYC) — B2B Wholesale Platform
## Engineering Verification & Implementation Report: Prompt 1 of 4
### Order Lifecycle, Returned Orders, Cancelled Order Reopening & Refund Management

**Date**: November 18, 2026  
**Repository**: `ayaanclproject26-max/ayaan`  
**Working Branch**: `fix/prompt1-order-lifecycle-return-refund`  
**Production Baseline**: `release_20261117_183658_f1470ef` (commit `f1470ef`)  
**Production URL**: `https://ayaanclothing.com` (VPS `200.97.169.230`)  
**Operational Status**: **Development & Verification Complete — NOT DEPLOYED TO PRODUCTION (Prompt 1/4 Boundary Respected)**

---

## 1. Executive Summary

This report documents the architectural implementation and test verification of **Prompt 1 of 4** for the AYAAN CLOTHING B2B export platform. The scope is strictly focused on order lifecycle management, correcting erroneous customer/admin status presentation for returned goods, establishing a controlled workflow for delivered returns with physical receipt certification, allowing eligible cancelled orders to be reopened with stock re-reservation, and implementing comprehensive administrative refund tracking with private proof storage and buyer data masking.

---

## 2. Root Cause Analysis: The Returned Order Status Bug

### The Defect
When a delivered order was previously returned by a buyer or consignee, administrative handlers previously recorded:
```php
$updateData['status'] = 'cancelled';
$updateData['fulfillment_status'] = 'returned';
```
Because the order's primary database `status` column was overwritten with `cancelled`:
1. The backend model attribute `$order->customer_status` mapped directly to `Order::CUSTOMER_STATUS_CANCELLED`.
2. The customer dashboard and details page rendered a red `Wholesale Order Cancelled` banner with `Your order has been cancelled. This order is no longer active.`
3. Delivery confirmations, AWB tracking, and commercial shipping milestones were obscured by the cancellation view.
4. Business reporting erroneously lumped post-delivery returns into cancelled orders.

### The Remediation
Implemented a first-class `Returned` status across database state machines, backend models, API resources, administrative interfaces, and buyer customer portals:
- State distinction: `Pending`, `Confirmed`, `Processing`, `Shipped`, `Delivered`, `Cancelled`, `Returned`.
- Returned orders display a distinct purple badge and an informative "Wholesale Order Returned" portal banner explaining that warehouse physical inspection and restocking took place, while retaining full delivery and invoice history.

---

## 3. Detailed Architectural Implementation

### 3.1 First-Class `Returned` Status
- **Backend Model (`backend/app/Models/Order.php`)**:
  - Added `CUSTOMER_STATUS_RETURNED = 'RETURNED'`.
  - Updated `getCustomerStatusAttribute()` to return `CUSTOMER_STATUS_RETURNED` whenever `status === 'returned'`, `fulfillment_status === 'returned'`, or `payment_details['delivered_return_confirmed'] === true`.
  - Added canonical customer notification message for returns: *"Your returned merchandise has been received, inspected, and restocked at our warehouse facility."*
  - Excluded returned orders from `scopeQualifyingSales()`, `isQualifyingSale()`, and `canCreateAramexShipment()`.
- **Frontend Presentation (`src/lib/order-status.ts`)**:
  - Added `RETURNED` to `CanonicalCustomerStatus` and `OrderStatusKey`.
  - Registered `RETURNED` in `CANONICAL_STATUS_MAP` with `RotateCcw` icon, purple styling, and clear description.
  - Added `getCanonicalStepIndex("RETURNED") = -2` to distinguish from cancellation (`-1`).
  - Added `RETURNED` tab filter to the customer orders list (`src/app/dashboard/orders/page.tsx`).

### 3.2 Controlled Return Action for Administrators
- **Backend Route & Controller (`backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`)**:
  - Route: `POST /api/v1/admin/orders/{id}/return`
  - Prerequisites enforced:
    - Order status must be `delivered`.
    - Mandatory reason string (validated: minimum 5 characters).
    - Mandatory `confirm_physical_receipt` boolean flag (must be `true`).
  - Idempotent stock restoration: calls `$order->restoreInventory(...)` only if stock was previously decremented and not yet restored.
  - Transactional logging: records `delivered_order_returned` in `order_status_events`.
- **Administrative UI (`src/components/admin/orders/OrderReturnModal.tsx`)**:
  - Interactive modal with return justification reason and mandatory checkbox: *"I certify that the returned export merchandise has arrived at our warehouse, passed physical inspection, and is confirmed for stock restocking."*

### 3.3 Reopen Eligible Cancelled Orders
- **Backend Route & Controller (`backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`)**:
  - Route: `POST /api/v1/admin/orders/{id}/reopen`
  - Prerequisites enforced:
    - Order status must be `cancelled`.
    - Order must NOT have any refunds recorded (`total_refunded == 0`).
    - Order must NOT be a post-delivery return (`delivered_return_confirmed` must be falsy).
    - Inventory check: verifies each variant has sufficient available stock before re-opening.
  - Transactional re-reservation: calls `$order->decrementInventory(...)` and clears `inventory_restored` flag.
  - Lifecycle transition: status updated to `pending`, customer status updated to `ORDER_PLACED`, logs `order_reopened` event in timeline.
- **Administrative UI (`src/components/admin/orders/OrderReopenModal.tsx`)**:
  - Interactive modal displaying current eligibility and stock re-reservation implications.

### 3.4 Administrative Refund Management & Private Proof Security
- **Database Architecture (`backend/database/migrations/2026_11_18_140000_create_order_refunds_table.php`)**:
  - Table: `order_refunds`
  - Columns:
    - `id` (bigint, PK)
    - `order_id` (bigint, FK orders)
    - `payment_id` (bigint, nullable FK payments)
    - `admin_user_id` (bigint, nullable FK users)
    - `amount` (decimal 12,2)
    - `currency` (varchar 3, default 'USD')
    - `refund_method` (varchar 50)
    - `transaction_id` (varchar 100, nullable)
    - `refund_date` (date, nullable)
    - `reason` (text)
    - `status` (varchar 30: `completed`, `manual_recorded`, `pending`, `failed`)
    - `proof_path` (varchar 255, nullable)
    - `proof_filename` (varchar 255, nullable)
    - `proof_mime_type` (varchar 100, nullable)
    - `proof_size` (bigint, nullable)
    - `admin_notes` (text, nullable, strictly private)
    - `customer_notes` (text, nullable, customer-facing)
    - `timestamps`
- **Refund Storage Isolation & Private Access**:
  - Proof documents uploaded via `processRefund()` are stored exclusively on `Storage::disk('local')` under `private/refund-proofs/{orderId}/`.
  - Documents are never stored in the publicly accessible `public/` web directory.
  - Download route: `GET /api/v1/admin/orders/{id}/refunds/{refundId}/proof`
  - Served via `Storage::disk('local')->download(...)` with strict security headers:
    - `Cache-Control: private, no-store, no-cache, must-revalidate`
    - `Pragma: no-cache`
    - `X-Content-Type-Options: nosniff`
- **Customer Privacy & Data Masking**:
  - In `OrderResource.php`, customer views receive masked refund arrays:
    - Included: `id`, `amount`, `currency`, `refund_method`, `transaction_id`, `refund_date`, `reason`, `status`, `customer_notes`, `created_at`.
    - Excluded / Hidden: `admin_notes`, `proof_path`, `admin_user_id`.
- **Administrative Refund UI (`src/components/admin/orders/OrderRefundModal.tsx`)**:
  - Interactive modal with real-time balance calculations: Grand Total, Total Refunded, and Remaining Refundable Limit.
  - Prevents over-refunding (amount cannot exceed remaining refundable balance).
  - Presets: "Full Remaining" and "50%".
  - Method selector, status selector, transaction ID, customer notes, admin notes, and file attachment (up to 10MB).
- **Financial Cards (`OrderFinancialSummary.tsx`)**:
  - Displays Total Refunded (`-$X.XX`), Net Collected, and refund history log with proof download link for administrators.

---

## 4. Test Verification & Evidence

### 4.1 Order Lifecycle Test Suite
Executed test suite: `tests/order-lifecycle-return-and-refund.test.ts`
- **Results**: 12/12 tests passed (14.8ms duration)
  1. Delivered orders marked as returned resolve to `RETURNED`, never `CANCELLED`.
  2. Legacy orders with `delivered_return_confirmed` flag resolve to `RETURNED`.
  3. Cancelled orders without return flags still resolve to `CANCELLED`.
  4. `getCanonicalStepIndex` returns distinct terminal indicators for cancelled vs returned (`-1` vs `-2`).
  5. `ORDER_STATUS_TRANSITIONS` permits `delivered -> returned`.
  6. `ORDER_STATUS_TRANSITIONS` permits `cancelled -> pending` for reopening.
  7. `ORDER_STATUS_TRANSITIONS` permits `returned -> refunded`.
  8. `ORDER_STATUS_TRANSITIONS` prohibits `pending/confirmed/processing -> returned`.
  9. `markOrderReturned` marks order as returned, certifies physical receipt, and logs event.
  10. `reopenCancelledOrder` transitions cancelled order to pending and re-reserves stock.
  11. `recordRefund` records partial and full refunds with remaining refundable limits.
  12. Admin notes and internal storage paths are strictly excluded from customer visibility.

### 4.2 Full Regression Test Suite
- **TypeScript Typecheck**: `npx tsc --noEmit` $\rightarrow$ 0 errors.
- **Product Sorting & Reconciliation**:
  - `tests/product-serial-number-and-position-sorting.test.ts` $\rightarrow$ 20/20 passed.
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts` $\rightarrow$ 7/7 passed.
  - `tests/storefront-featured-products-ordering-cases.test.ts` $\rightarrow$ 10/10 passed.
  - `tests/admin-drag-drop-reorder.test.ts` $\rightarrow$ 14/14 passed.
- **Deployment Safety Guard**: `tests/deploy-production-script.test.mjs` $\rightarrow$ 75/75 passed.
- **Next.js Production Build**: `npm run build` $\rightarrow$ 70/70 pages built cleanly using Turbopack.
- **Backend Syntax Linter**: 8/8 PHP files verified on remote PHP 8.4 engine without errors.

---

## 5. Deployment Boundary Compliance

As mandated by Prompt 1 instructions:
- **No production deployment has occurred.**
- The VPS at `200.97.169.230` remains strictly on baseline commit `f1470ef`.
- All changes are committed and contained within dedicated branch `fix/prompt1-order-lifecycle-return-refund`.
- Deployment and combined cross-feature regression will be handled exclusively in Prompt 4.
