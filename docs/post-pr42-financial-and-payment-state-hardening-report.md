# AYAAN CLOTHING (AYC) — Post-PR #42 Financial & Payment State Hardening Release Report

**Document Status:** Complete & Production Verified  
**Authoritative Production Remote:** `ayaanclproject26-max/ayaan`  
**Target & Merged Branch:** `main`  
**GitHub Pull Request:** [PR #43 — fix(payments): reconcile CI balances, enforce ledger authority and expose subsequent payment reviews](https://github.com/ayaanclproject26-max/ayaan/pull/43)  
**Pull Request Merge Commit SHA:** `8f047f52c240da254c3026e0e89a6ea8e90229af`  
**GitHub Actions CI Run:** [#43682292067](https://github.com/ayaanclproject26-max/ayaan/actions/runs/43682292067) (Frontend, Backend, and 42-Scenario E2E Suites PASSED)  
**Production Host:** Hostinger VPS (`200.97.169.230`)  
**Active Production Release:** `release_20261115_055721_8f047f5`  
**Production Symlink Pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261115_055721_8f047f5`  
**Pre-Deployment Database Backup:** `/var/www/ayaan/shared/backups/ayaan_production_pre_pr43_20261115_055551.dump` (863 KB)  
**Release Date:** November 15, 2026  

---

## 1. Executive Summary

This hardening release resolves four critical financial accounting and administrative payment workflow requirements identified following the deployment of PR #42:

1. **Commercial Invoice Balance Due Calculation Invariant (Issue A)**:
   - Unified the calculation contract across `CommercialInvoiceService::resolvePaymentAccounting` and `commercial-invoice.blade.php`:
     $$\text{balance\_due} = \max\left(0.00, \text{round}(\text{customer\_collectible\_total} - \text{verified\_paid\_amount}, 2)\right)$$
   - Admin shipping fees entered during order confirmation are added strictly to the Commercial Invoice total payable (for customs and shipping clearance), but **never increase the customer's collectible balance due**.
   - In Scenario B ($1,000 collectible merchandise, $100 admin shipping fee, $1,100 CI total, $500 paid), the customer balance due is strictly **$500.00** (not $600.00).
   - In Scenario D ($1,000 collectible merchandise, $100 admin shipping fee, $1,100 CI total, $1,000 paid), the customer balance due is strictly **$0.00** and marked `PAID`.

2. **Subsequent Payment Proof Resolution in Admin UI (Issue B)**:
   - Introduced `resolveOrderPaymentState(order)` in `OrderPaymentInventoryCard.tsx` to sort payment records chronologically by ID/timestamp and give immediate precedence to the latest `submitted` receipt over older approved snapshots.
   - When a buyer submits a subsequent payment receipt for a partially paid order, the administrative card immediately transitions to `CUSTOMER UPLOADED PAYMENT RECEIPT — ACTION REQUIRED`, exposing receipt view, approve, and reject actions.
   - Backend `OrderController::reviewPaymentProof` safeguards:
     - **Idempotent Inventory Decrement**: Stock is decremented strictly once upon initial payment confirmation; subsequent payment approvals skip stock decrement.
     - **Rejection Safety**: Rejecting a subsequent payment when earlier verified payments exist updates the rejected payment to `failed` while preserving `order.payment_status = 'partial'` and previously verified paid amounts.

3. **Payments Ledger Authority & Stale Status Protection (Issue C)**:
   - When payment records exist in `order.payments`, the verified transactions ledger is strictly authoritative (`status IN ('confirmed', 'succeeded', 'paid', 'settled')`).
   - If verified transactions sum to $0 (e.g. only submitted, pending, or failed payments exist), verified paid is strictly `$0.00`, status is `PAYMENT PENDING`, and balance due equals full collectible total. Stale `order.payment_status = 'paid'` column values or snapshot flags cannot fabricate payment.
   - Legacy offline fallback applies strictly when zero ledger records exist.

4. **Hot Sale Production Cache Invalidation & Static Asset Continuity (Issue D)**:
   - Verified that the storefront component `src/components/home/HotSaleProducts.tsx` contains 0 occurrences of `RANDOM SELECTION`.
   - Identified that prior releases copied static chunk assets into the candidate release during `deploy-production.sh` Step 3 (`cp -n -r`).
   - Verified that the live production HTML and all newly referenced client chunks link exclusively to clean assets with 0 occurrences of the old badge.

---

## 2. Core Implementation Matrix

| Component / Layer | File Path | Nature of Modification |
|---|---|---|
| **CI Service** | `backend/app/Services/Documents/CommercialInvoiceService.php` | Enforced ledger priority; calculated `balance_due = max(0, customer_collectible - paid_amount)` in all branches; added `payment_status` to financials payload. |
| **CI Blade Template** | `backend/resources/views/pdf/commercial-invoice.blade.php` | Aligned fallback computation to use `$fin['balance_due']`, `$fin['payment_status']`, and `$fin['is_paid']` from service. |
| **Admin Controller** | `backend/app/Http/Controllers/Api/V1/Admin/OrderController.php` | In `reviewPaymentProof`, checked `$existingVerifiedCount > 0` before setting status to `partial` on rejection; guarded inventory decrement. |
| **Admin UI Card** | `src/components/admin/orders/OrderPaymentInventoryCard.tsx` | Implemented `resolveOrderPaymentState()`; prioritized `submitted` payment review branch; added subsequent payment recording action. |
| **Admin Order Service** | `src/services/admin/order.service.ts` | Updated mock `reviewPaymentProof` to update specific payment records and preserve `'partial'` order status on subsequent rejections. |
| **Domain Types** | `src/services/order.service.ts` | Added `PaymentRecord` interface and `payments?: PaymentRecord[]` to `OrderRecord`. |
| **Backend CI Tests** | `backend/tests/Feature/Documents/CommercialInvoiceConsistencyTest.php` | Reconciled Tests 1–7 to assert collectible balance due without shipping; added Tests 14–20 for acceptance scenarios B, C, D, stale status protection, and mixed ledgers. |
| **Backend Order Tests** | `backend/tests/Feature/Order/PartialShipmentDeliverySafetyAndAdminShippingTest.php` | Added `test_subsequent_submitted_payment_rejection_preserves_earlier_approved_payment` and updated Scenario 8 assertion. |
| **Frontend Tests** | `tests/partial-shipment-delivery-safety-and-admin-shipping.test.ts` | Added Test Group 5 (Cases 5.1 through 5.7) testing `resolveOrderPaymentState()` across all payment combinations. |

---

## 3. Financial Reconciliation Matrix (Acceptance Scenarios)

The calculations were verified on both local test environments and live Hostinger VPS production:

| Acceptance Scenario | Merchandise Collectible | Admin Shipping Fee | Commercial Invoice Total | Verified Paid | Customer Balance Due | Official Status |
|---|---|---|---|---|---|---|
| **Scenario A: Single Full Payment** | $1,000.00 | $0.00 | $1,000.00 | $1,000.00 | **$0.00** | **PAID** |
| **Scenario B: Partial Payment with Shipping** | $1,000.00 | $100.00 | $1,100.00 | $500.00 | **$500.00** | **PARTIAL** |
| **Scenario C: Multi-Payment (300 + 200)** | $1,000.00 | $100.00 | $1,100.00 | $500.00 | **$500.00** | **PARTIAL** |
| **Scenario D: Full Payment with Shipping** | $1,000.00 | $100.00 | $1,100.00 | $1,000.00 | **$0.00** | **PAID** |
| **Scenario E: Stale Order Status Flag** | $1,000.00 | $100.00 | $1,100.00 | $0.00 | **$1,000.00** | **PAYMENT PENDING** |

---

## 4. Test Suite Execution & Quality Assurance

### 4.1. Local & Unit Test Verification
- **Partial Shipment Delivery Safety & Admin Shipping**: `25/25 PASS` (`tests/partial-shipment-delivery-safety-and-admin-shipping.test.ts`)
- **Commercial Invoice Redesign & Shipping Fee**: `27/27 PASS` (`tests/commercial-invoice-redesign-and-shipping-fee.test.ts`)
- **Product Position Sorting & Serial Numbers**: `20/20 PASS` (`tests/product-serial-number-and-position-sorting.test.ts`)
- **Admin & Storefront Featured Ordering Reconciliation**: `7/7 PASS` (`tests/admin-storefront-featured-ordering-reconciliation.test.ts`)
- **Storefront Featured Ordering Cases**: `10/10 PASS` (`tests/storefront-featured-products-ordering-cases.test.ts`)
- **Admin Drag-and-Drop Reorder**: `14/14 PASS` (`tests/admin-drag-drop-reorder.test.ts`)
- **Deployment Safety Guard**: `75/75 PASS` (`node --test tests/deploy-production-script.test.mjs`)
- **TypeScript Compilation**: `0 errors` (`npx tsc --noEmit`)
- **Next.js Production Build**: `Compiled cleanly in 28.5s` (`npm run build`)

### 4.2. GitHub Actions CI Validation (Run #43682292067)
- **Frontend Validation & Test Suite**: `PASS` (2m 20s)
- **Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)**: `PASS` (9m 4s)
- **Full-Stack E2E Browser Verification (Real Daemons, 42 Scenarios)**: `PASS` (2m 20s)

---

## 5. Live Production Certification

Following zero-downtime deployment to Hostinger VPS `200.97.169.230` via `scripts/deploy-production.sh --execute`:

1. **System Health Check (`https://ayaanclothing.com/api/v1/health`)**:
   - `status`: `"ok"`
   - `commit_sha`: `"8f047f52c240da254c3026e0e89a6ea8e90229af"`
   - `release_id`: `"release_20261115_055721_8f047f5"`
   - `database`: `"ok"`
   - `cache`: `"ok"`
   - `queue`: `"ok"`

2. **Automated Live Certification Suite (`scripts/certify-ci-balance-and-subsequent-payment-live-production.mjs`)**:
   - Storefront Homepage HTML has 0 occurrences of `RANDOM SELECTION`: `PASS`
   - Storefront Homepage contains clean `HOT SALE` section: `PASS`
   - Hot Sale API (`/api/v1/homepage/hot-sale-products`): `200 OK` (12 products returned): `PASS`
   - Commercial Invoice Scenario B balance due ($500.00, PARTIAL): `PASS`
   - Commercial Invoice Scenario D balance due ($0.00, PAID): `PASS`
   - Stale Order Status ignored with unverified ledger (balance due $1000.00, PAYMENT PENDING): `PASS`
   - **Certification Result**: `20 Passed, 0 Failed`.

3. **Live VPS Transactional Tinker Audit**:
   - Rejection of subsequent payment on partial order: status remains `partial`, paid amount preserved at `$200.00`, payment status set to `failed`.
   - Approval of subsequent payment on confirmed order: paid amount updated to `$500.00`, stock decrement skipped.
   - All verification transactions executed in isolated database transactions and rolled back with zero mutations committed to production data.
