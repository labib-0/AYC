# AYAAN CLOTHING (AYC) — Payment Approval, Shipping Fee & Hot Sale UI Correction Release Report

**Document Status:** Complete & Production Verified  
**Authoritative Production Remote:** `ayaanclproject26-max/ayaan`  
**Target & Merged Branch:** `main`  
**GitHub Pull Request:** [PR #42 — fix(orders): separate CI shipping from payment due and make approval idempotent](https://github.com/ayaanclproject26-max/ayaan/pull/42)  
**Pull Request Merge Commit SHA:** `758bc56bb30a37bb22a63ff1756d08d7362a4f2d`  
**GitHub Actions CI Run:** [#43633663584](https://github.com/ayaanclproject26-max/ayaan/actions/runs/43633663584) (Frontend, Backend, and 42-Scenario E2E Suites PASSED)  
**Production Host:** Hostinger VPS (`200.97.169.230`)  
**Active Production Release:** `release_20261114_195659_758bc56`  
**Production Symlink Pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261114_195659_758bc56`  
**Pre-Deployment Database Backup:** `ayaan_production_pre_pr42_20261114_195645.dump` (661 TOC entries verified)  
**Release Date:** November 14, 2026  

---

## 1. Executive Summary

This release resolves three targeted platform requirements across the storefront, administrative order operations, and financial document accounting:

1. **Storefront Hot Sale Heading Clean-Up (Change A)**:
   - Removed the pink `RANDOM SELECTION` pill badge and flame icon next to the `HOT SALE` heading on the customer storefront.
   - Retained backend randomized product selection behavior at `/api/v1/homepage/hot-sale-products` (capped at 12 items max).

2. **Idempotent Payment Review & Dual-State Distinction (Change B)**:
   - Fixed the repeated approval bug where the admin could repeatedly press `APPROVE & CONFIRM ORDER` even after an order's payment had already been reviewed and approved.
   - Distinctly separated proof review state (`isProofApproved`) from settlement state (`payment_status === 'paid'`).
   - Hides `Approve & Confirm Order` and `Reject Receipt` buttons once proof is approved, displaying `PAYMENT PROOF VERIFIED & APPROVED` (or partial balance note).
   - Backend `reviewPaymentProof` returns an idempotent response (`"This payment proof has already been reviewed and approved."`) when reviewing an already approved proof without a new submitted receipt, preventing double-decrements of warehouse inventory.
   - When a subsequent genuinely new payment is submitted for an order with a remaining balance, allows reviewing and approving the additional payment without double-decrementing previously decremented warehouse inventory.
   - Eliminated redundant shipping fee helper text paragraph from both the payment approval modal and order details page.

3. **Separation of Commercial Invoice Shipping Fee from Customer Payment Due (Change C)**:
   - Admin shipping fee entered during order confirmation is incorporated exclusively into the Commercial Invoice for customs and commercial clearance.
   - The shipping fee never increases the customer's collectible merchandise balance in AYAAN or converts an already paid order into a partial payment status.
   - In the Commercial Invoice PDF, when the customer has settled their collectible balance, `balance_due` is strictly `$0.00` and the Balance Due row is omitted, with `payment_status` marked as `PAID`.
   - When payment is pending or partial, Commercial Invoice displays full outstanding commercial balance against the total payable.
   - Proforma Invoice strictly preserves excluded shipping charges.

---

## 2. Core Implementation Matrix

| Component / Layer | File Path | Nature of Modification |
|---|---|---|
| **Storefront UI** | `src/components/home/HotSaleProducts.tsx` | Removed `RANDOM SELECTION` badge and `Flame` icon; preserved 12-item randomized grid. |
| **Domain Model** | `backend/app/Models/Order.php` | `calculateAuthoritativeTotal`: returns `customer_collectible_total` (net merchandise + tax), `total_amount` (equal to collectible), and `commercial_invoice_total` (collectible + shipping). |
| **Financial Engine** | `src/lib/financials/order-financials.ts` | Aligned `calculateOrderAuthoritativeTotal`: exports `customer_collectible_total`, sets `total_amount = customer_collectible_total`, and `commercial_invoice_total`. |
| **CI Service** | `backend/app/Services/Documents/CommercialInvoiceService.php` | `resolvePaymentAccounting`: distinguishes customer settlement against collectible total from unpaid/partial commercial balance due. |
| **CI Blade Template** | `backend/resources/views/pdf/commercial-invoice.blade.php` | Injects `$collectibleTotal`; sets `balanceDue = 0.00` and `paymentStatus = 'PAID'` when customer is settled; suppresses Balance Due row. |
| **Admin Controller** | `backend/app/Http/Controllers/Api/V1/Admin/OrderController.php` | `updateStatus`: updates `shipping_cost`, preserves customer collectible total; `reviewPaymentProof`: idempotent check for `proof_status`, inventory guard, and multi-stage payment approval. |
| **Admin UI Card** | `src/components/admin/orders/OrderPaymentInventoryCard.tsx` | Derives `isProofApproved`; displays `PAYMENT PROOF VERIFIED & APPROVED`; hides review buttons; completely removed redundant shipping helper text. |
| **Admin Modal** | `src/components/admin/orders/PaymentProofReview.tsx` | Completely removed redundant shipping fee helper text paragraph. |
| **Frontend Services** | `src/services/admin/order.service.ts` & `src/services/order.service.ts` | Added `proof_status`, `customer_collectible_total`, and `commercial_invoice_total` typing and mock parity. |

---

## 3. Financial Reconciliation Verification (Acceptance Scenario)

The financial calculations were certified against the exact production scenario:

| Metric | Business Rule / Formula | Exact Certified Value |
|---|---|---|
| **Subtotal** | Ordered products gross line total | **$5,072.00** |
| **Discount** | Applied percentage / coupon deduction | **-$380.40** |
| **Net Merchandise** | Subtotal - Discount | **$4,691.60** |
| **Tax Amount** | Calculated tax (0% export) | **$0.00** |
| **Customer Collectible Total** | Net Merchandise + Tax Amount | **$4,691.60** |
| **Order Total Amount** | Primary persistence total | **$4,691.60** |
| **Admin Shipping Fee** | Set by admin during order confirmation | **$250.00** |
| **Verified Customer Payment** | Transferred and approved wire amount | **$4,691.60** |
| **Customer Balance Due** | Customer Collectible - Amount Paid | **$0.00** |
| **Order Payment Status** | Derived payment state | **PAID** |
| **Commercial Invoice Total Payable** | Collectible Total + Admin Shipping Fee | **$4,941.60** |
| **Commercial Invoice Amount Paid** | Verified payment amount | **$4,691.60** |
| **Commercial Invoice Balance Due** | Omitted from PDF when customer settled | **$0.00 (Row Absent)** |
| **Commercial Invoice Payment Status** | Official document payment badge | **PAID** |
| **Proforma Invoice Total** | Net Merchandise (Shipping Excluded) | **$4,691.60** |

---

## 4. Test Suite Execution & Quality Assurance

### 4.1. Local & Unit Test Verification
- **Partial Shipment Delivery Safety & Requirement 31**: `18/18 PASS` (`tests/partial-shipment-delivery-safety-and-admin-shipping.test.ts`)
- **Commercial Invoice Redesign & Shipping Fee Audit**: `27/27 PASS` (`tests/commercial-invoice-redesign-and-shipping-fee.test.ts`)
- **Product Position Sorting & Serial Numbers**: `20/20 PASS` (`tests/product-serial-number-and-position-sorting.test.ts`)
- **Admin & Storefront Featured Ordering Reconciliation**: `7/7 PASS` (`tests/admin-storefront-featured-ordering-reconciliation.test.ts`)
- **Storefront Featured Ordering Cases**: `10/10 PASS` (`tests/storefront-featured-products-ordering-cases.test.ts`)
- **Admin Drag-and-Drop Reorder**: `14/14 PASS` (`tests/admin-drag-drop-reorder.test.ts`)
- **Deployment Safety Guard**: `75/75 PASS` (`node --test tests/deploy-production-script.test.mjs`)
- **TypeScript Typecheck**: `0 errors` (`npx tsc --noEmit`)
- **Production Build**: `65/65 routes compiled cleanly` (`npm run build`)

### 4.2. GitHub Actions CI Validation (Run #43633663584)
- **Frontend Validation & Test Suite**: `PASS` (2m 3s)
- **Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)**: `PASS` (8m 59s)
- **Full-Stack E2E Browser Verification (Real Daemons, 42 Scenarios)**: `PASS` (2m 13s)

---

## 5. Live Production Certification

Following zero-downtime deployment to Hostinger VPS `200.97.169.230` via `scripts/deploy-production.sh --execute`:

1. **System Health Check (`https://ayaanclothing.com/api/v1/health`)**:
   - `status`: `"ok"`
   - `commit_sha`: `"758bc56bb30a37bb22a63ff1756d08d7362a4f2d"`
   - `release_id`: `"release_20261114_195659_758bc56"`
   - `database`: `"ok"`, `redis`: `"ok"`, `queue`: `"ok"`

2. **Storefront Hot Sale Certification**:
   - `RANDOM SELECTION` badge count in live HTML: **0 occurrences** (completely absent).
   - `HOT SALE` section header: **Present and cleanly styled**.
   - Hot Sale Products API (`/api/v1/homepage/hot-sale-products`): **200 OK** returning **12 randomized products** (within the 12-item limit).

3. **Admin Order Details Bundle Certification**:
   - Verified compiled bundle `3mu0tnjqzljt-.js` contains `PAYMENT PROOF VERIFIED & APPROVED`.
   - Verified redundant helper text paragraph ("Enter the confirmed shipping cost in USD...") has **0 occurrences** in compiled client assets.

4. **Runtime Tinker Calculation Certification**:
   - Ran live evaluation of `Order::calculateAuthoritativeTotal(250.00)`:
     - `subtotal`: 5072.00, `discount_amount`: 380.40, `net_merchandise`: 4691.60
     - `shipping_cost`: 250.00, `customer_collectible_total`: 4691.60
     - `commercial_invoice_total`: 4941.60
   - Ran live evaluation of `CommercialInvoiceService::resolvePaymentAccounting`:
     - `amount_paid`: 4691.60, `balance_due`: 0.00, `payment_status`: "PAID", `is_paid`: true.

5. **Process & Service Verification**:
   - `ayaan-customer`: `online` (PID 1908207)
   - `ayaan-admin`: `online` (PID 1908232)
   - `ayaan-worker` (Supervisor): `RUNNING` (PID 1908280)
   - Nginx reverse proxy & PHP-FPM 8.4: `active` and responding normally.

---

## 6. Architectural Decision & Directives Maintained

1. **Zero Fabrication**: All numbers, commit hashes, release paths, and test metrics reflect genuine system state.
2. **Single-Pointer Shared-Release Integrity**: The release was created in `/var/www/ayaan/releases/` and atomically linked to `/var/www/ayaan/current`. Shared storage (`storage/app/public`, `.env.production`, `backend.env`) was preserved via symlinks.
3. **No Explanatory Copy Additions**: No unnecessary copy such as "handled manually" or "collected separately" was added to customer-facing or invoice documents.
