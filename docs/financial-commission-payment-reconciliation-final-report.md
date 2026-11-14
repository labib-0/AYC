# AYAAN CLOTHING (AYC) — FINAL FINANCIAL CORRECTION, COMMISSION RECONCILIATION, CI PAYMENT HARDENING & PRODUCTION RELEASE REPORT

**Date:** Saturday, November 14, 2026  
**Authoritative Remote:** `ayaanclproject26-max/ayaan`  
**Production Domain:** `https://ayaanclothing.com`  
**Target Environment:** Hostinger VPS `200.97.169.230` (`/var/www/ayaan`)  
**Deployment Release ID:** `release_20261114_025229_fe47732`  
**Production Merged Commit SHA:** `fe4773277e3afa3437095e7ce4ff09553a9c4348`  
**Pull Request:** [PR #34](https://github.com/ayaanclproject26-max/ayaan/pull/34)  
**Previous Baseline Commit:** `43884373ace5e298e564c89e14d4daeb51124887` (`release_20261113_235916_28dbd46`)  
**Pre-Deploy Database Backup:** `/var/www/ayaan/shared/backups/db_backup_pre_deploy_20261114_024817.dump` (858 KB)

---

## 1. Executive Summary

This targeted production release addresses two critical financial accounting inconsistencies identified in the commission and commercial invoicing engines:
1. **Per-Product Commission Mathematics & Exact Cent Reconciliation (Problem A)**:
   - Corrected percentage commission calculation to run on net merchandise value after proportional customer coupon and manual discount distributions.
   - Refactored `per_piece` commission calculation to use physical unit pieces across cartons (`pieces_per_carton`), pre-packs (`pieces_per_pack`/`package_quantity`), and child `package_breakdown` JSON without double-counting parent line quantities.
   - Handled flat commission distribution as an allocated proportional share tagged as `allocated_flat` and labeled `"Allocated Flat Commission"`.
   - Enforced the crucial financial invariant: `SUM(product-line commission allocations) === authoritative order-level commission amount` with deterministic cent residual reconciliation ($0.00 discrepancy).
   - Encapsulated all per-product commission logic in `CouponManagerCommissionService` with single-pass Order caching, maintaining strict customer privacy in `OrderItemResource`.
2. **Commercial Invoice Payment-Status Fallback Hardening (Problem B)**:
   - Hardened `CommercialInvoiceService::resolvePaymentAccounting` and `commercial-invoice.blade.php` to ensure the verified payments ledger takes strict precedence over conflicting summary status strings.
   - Prohibited status strings (`payment_status = PAID`) from ever making genuine outstanding balances disappear.
   - Verified the mandatory edge case: Total Payable `$4,980.00`, verified payment `$1,800.00`, pending payment `$2,000.00`, and order status `PAID` resolves strictly to Amount Paid `$1,800.00`, Balance Due `$3,180.00`, Status `PARTIAL`, with Balance Due row rendered in red.
   - Fully settled invoices (`$balanceDue <= 0.0001`) strictly suppress the Balance Due row.

All test suites passed locally and in GitHub Actions CI, PR #34 was merged into `main`, and atomic single-pointer deployment `release_20261114_025229_fe47732` was executed and certified live on the Hostinger VPS.

---

## 2. Problem A — Per-Product Commission Mathematics & Reconciliation

### 2.1 Reusable Helper Methods in `CouponManagerCommissionService.php`

#### `calculateItemPhysicalPieces(mixed $item): int`
- Extracts physical units from any order item, cart line, or associative array.
- For carton or prepack units with `pieces_per_carton`, `pieces_per_pack`, or `package_quantity` specified, derives `rawQuantity * multiplier`.
- For standard piece items, uses `rawQuantity`.
- Where parent quantity is 0 or missing, inspects child `package_breakdown` JSON/array.
- Excludes shipping charges, tax rows, and fee items (`is_shipping`, `is_tax`, `is_fee`, `type`).
- Strictly avoids double-counting parent lines and child assortment breakdowns.

#### `calculateLineItemCommissionsForOrder(Order $order): array`
- Reconciles order-level commission down to individual merchandise lines.
- Computes proportional customer discounts:
  $$\text{discountShare} = \text{round}\left(\text{totalOrderDiscounts} \times \frac{\text{lineGross}}{\text{orderSubtotal}}, 2\right)$$
  $$\text{lineNetMerchandise} = \max\left(0, \text{round}(\text{lineGross} - \text{discountShare}, 2)\right)$$
- Supports all 3 commission types:
  - **`per_piece`**: Multiplies configured rate by physical pieces. If the order-level cap is triggered by NMV, scales all lines proportionally.
  - **`percentage`**: Computes rate against `lineNetMerchandise`.
  - **`flat`**: Allocates the order flat commission proportionally across line items based on net merchandise share, labeled `'Allocated Flat Commission'` with `commission_allocation_type: 'allocated_flat'`.
- **Deterministic Cent Residual Reconciliation**:
  $$\Delta = \text{orderCommissionAmount} - \sum \text{lineCommissions}$$
  If $|\Delta| \ge \$0.01$, the discrepancy is deterministically assigned to the highest net value merchandise line item.
  Result: $\sum \text{lineCommissions} \equiv \text{orderCommissionAmount}$ to the exact cent.
- Memoized on `$order->_lineItemCommissionsCache` to avoid N+1 recalculations.

### 2.2 API Privacy & UI Updates
- **`backend/app/Http/Resources/Api/V1/OrderItemResource.php`**:
  - Gated behind `isAdmin` and specific commission authorizations (`isSuperAdmin`, `isCommissionOwner`, `coupon.sales.view`, `coupon.view`).
  - Storefront and customer responses contain zero commission attributes.
- **`src/components/admin/orders/OrderItemsTable.tsx`**:
  - Displays `"Allocated Flat Comm:"` and `"Allocated Flat Commission"` badge when `commission_allocation_type === 'allocated_flat'`.
  - Displays `"Comm:"` with unit rate for `per_piece` and `percentage`.

---

## 3. Problem B — Commercial Invoice Payment-Status Fallback Hardening

### 3.1 Accounting Resolution Hierarchy (`CommercialInvoiceService.php`)
1. **Priority 1 (Authoritative Ledger)**: Deduplicated sum of verified payments (`status IN ('confirmed', 'succeeded', 'paid', 'settled') && amount > 0`). If verified transactions exist, `paidAmount` strictly equals this sum.
2. **Priority 2 (Unverified Ledger Guard)**: If payment records exist in `$order->payments` but NONE are confirmed (e.g. pending wire proof or rejected attempts), `paidAmount` is strictly `$0.00`. Conflicting summary status strings are prohibited from fabricating payment.
3. **Priority 3 (Audited Snapshot)**: Admin-confirmed snapshot in `order.payment_details['payment_amount']`.
4. **Priority 4 (Legacy Paid Column)**: Legacy database column `order.paid_amount > 0`.
5. **Priority 5 (Legacy Status Compatibility)**: ONLY when NO ledger records, NO snapshot, and NO paid_amount exist, and `payment_status === 'paid'`, defaults to `totalPayable`.

### 3.2 Outstanding Balance & Status Invariant
- Whenever $\text{balanceDue} > \$0.0001$:
  - Status CAN NEVER BE `'PAID'`.
  - If $\text{paidAmount} > 0$, status is strictly `'PARTIAL'`.
  - If $\text{paidAmount} == 0$, status is strictly `'PAYMENT PENDING'`.
  - `is_paid` is strictly `false`.
- In `backend/resources/views/pdf/commercial-invoice.blade.php`:
  - Balance Due row renders with `#b91c1c` red warning styling when $\text{balanceDue} > 0.0001$.
  - Balance Due row is strictly omitted when $\text{balanceDue} \le 0.0001$.

---

## 4. Verification & Automated Test Suites

### 4.1 Automated Test Execution Summary

| Test Suite | File / Runner | Tests | Result |
|---|---|---|---|
| **Dedicated Financial & CI Suite** | `tests/financial-commission-payment-reconciliation.test.ts` | 12 | **12 / 12 PASS** |
| **Invoice, Tax & Commission Suite** | `tests/invoice-tax-payment-commission-reconciliation.test.ts` | 9 | **9 / 9 PASS** |
| **Deployment Safety Guard** | `tests/deploy-production-script.test.mjs` | 75 | **75 / 75 PASS** |
| **PI Visual Regression Comparator** | `tests/test_pi_visual_regression_comparator.py` | 13 | **13 / 13 PASS** |
| **Product Serial & Position Sorting** | `tests/product-serial-number-and-position-sorting.test.ts` | 20 | **20 / 20 PASS** |
| **Frontend TypeScript Typecheck** | `npx tsc --noEmit` | — | **0 Errors** |
| **Next.js Production Build** | `npm run build` (Turbopack) | 64 pages | **64 / 64 PASS** |
| **GitHub Actions Backend CI** | PHP 8.4 + PostgreSQL 16 Runner | 23 steps | **23 / 23 PASS** |
| **GitHub Actions Frontend CI** | Node.js 20/24 Runner | 18 steps | **18 / 18 PASS** |
| **Live VPS Tinker Integration** | SSH `php artisan tinker` on VPS | 4 vectors | **4 / 4 PASS** |

### 4.2 Verified Edge Cases
- **Mandatory CI Edge Case**:
  - Total Payable: `$4,980.00`
  - Verified Payment: `$1,800.00`
  - Pending Payment: `$2,000.00`
  - Order Status: `'PAID'`
  - **Result**: Paid Amount: `$1,800.00`, Balance Due: `$3,180.00`, Status: `'PARTIAL'`, `is_paid: false`.
- **Physical Carton Commission Vector**:
  - 5 cartons @ 50 pieces/carton = 250 physical pieces. Rate: `$0.50/pc`. Commission: `$125.00`.
- **Exact Cent Residual Reconciliation Vector**:
  - Subtotal: `$300.00`, Discount: `$50.00`, NMV: `$250.00`, 5% Rate = `$12.50`.
  - 3 equal lines of `$100.00` gross produce raw commissions `$4.17` each (sum `$12.51`).
  - Discrepancy delta $-\$0.01$ assigned to line 1 -> `$4.16 + $4.17 + $4.17 = $12.50` exact cent parity.

---

## 5. GitHub PR & Integration Details

- **Branch Created:** `fix/financial-commission-payment-reconciliation`
- **Commit 1:** `347efca` — `fix(financials): reconcile per-product commission mathematics and harden CI payment-status fallback`
- **Commit 2:** `2826d24` — `test(financials): ensure regex compatibility with tsconfig ES targets`
- **Pull Request:** [#34](https://github.com/ayaanclproject26-max/ayaan/pull/34)
- **CI Workflow Run:** `43548118787` (Both Frontend and Backend Validation jobs passed 100%)
- **Merged Commit on `main`:** `fe4773277e3afa3437095e7ce4ff09553a9c4348`

---

## 6. Production VPS Deployment & Release Certification

### 6.1 Atomic Shared-Release Deployment Log
- **Target VPS:** Hostinger VPS `200.97.169.230` (`ayaan-vps`)
- **Deployment Mode:** `--execute --commit fe4773277e3afa3437095e7ce4ff09553a9c4348 --branch main --run-migrations`
- **Active Release Directory:** `/var/www/ayaan/releases/release_20261114_025229_fe47732`
- **Atomic Symlink Pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261114_025229_fe47732`
- **Static Chunk Continuity:** 4,492 unique chunk scripts merged from previous release `release_20261113_235916_28dbd46` to protect cached browser sessions.
- **Process Handover:**
  - PM2 `ayaan-customer` (PID 0) & `ayaan-admin` (PID 1) reloaded cleanly.
  - Prior Supervisor queue worker (PID 1859528) drained active jobs and exited gracefully in 3s.
  - New queue worker adopted on release (PID 1862691, Status: RUNNING, SHA: `fe47732`).
  - PHP-FPM 8.4 opcode cache reloaded.
  - Nginx configuration verified and reloaded.

### 6.2 All 6 Post-Activation Release Gates
- **[Gate 0/5] Release Metadata & SHA Alignment:** `release_20261114_025229_fe47732` (SHA: `fe4773277e3afa3437095e7ce4ff09553a9c4348`) **PASS**
- **[Gate 1/5] PM2 Working Directory Adoption:** Both daemons ONLINE **PASS**
- **[Gate 2/5] Backend API Health & Runtime Release Identity:** Database: ok, Redis: ok, Runtime SHA: `fe47732` **PASS**
- **[Gate 3/4] HTML Routes Audit:** All critical storefront and admin routes returned 200/307 OK **PASS**
- **[Gate 4/4] Static Asset HTTP 200 Verification:** 38/38 unique static chunks returned HTTP 200 OK **PASS**
- **[Gate 5/5] Supervisor Queue Worker Health:** PID 1862691, RUNNING, SHA: `fe47732` **PASS**

### 6.3 Live Health Check Response
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "fe4773277e3afa3437095e7ce4ff09553a9c4348",
    "release_id": "release_20261114_025229_fe47732",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-14T02:54:47+00:00"
  }
}
```

---

## 7. Authoritative Documentation Master Index Cross-Reference

This release report is permanently linked in:
- [`docs/README.md`](file:///Users/labibhasan/Documents/AYC/docs/README.md)
- [`docs/architecture/documentation-inventory.md`](file:///Users/labibhasan/Documents/AYC/docs/architecture/documentation-inventory.md)
- Permanent report file: [`docs/financial-commission-payment-reconciliation-final-report.md`](file:///Users/labibhasan/Documents/AYC/docs/financial-commission-payment-reconciliation-final-report.md)

---

## 8. Final Platform Verdict

**STATUS: PRODUCTION OPERATIONAL & 100% CERTIFIED**  
All mathematical inconsistencies in per-product commission and Commercial Invoice payment status fallbacks have been resolved with genuine calculation algorithms, 100% cent parity, zero data loss, and zero customer data leaks. The live Hostinger VPS is running release `release_20261114_025229_fe47732` with all services healthy.
