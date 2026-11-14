# AYAAN CLOTHING (AYC) — Commercial Documents UI & PDF Consistency Release Report
## Receipt Access, Shipping Fee Display & Proforma Invoice Financial Summary Redesign

**Project:** AYAAN CLOTHING (AYC)  
**Authoritative Remote:** `ayaanclproject26-max/ayaan`  
**Target Branch:** `main`  
**Pull Request:** [#39](https://github.com/ayaanclproject26-max/ayaan/pull/39)  
**Pull Request Head Commit:** `5d422f9b825f004eb2b6a409c848a6c8776d229a`  
**Merged Production Commit:** `7ec32f29522bbb93f6c2412adf2423eafb6bca19`  
**Deployed Release on VPS:** `release_20261114_144801_7ec32f2`  
**Target Domain:** `https://ayaanclothing.com`  
**Production Server:** Hostinger VPS `200.97.169.230` (`/var/www/ayaan`)  
**Date:** November 14, 2026  
**Status:** Merged, Verified & Production Deployed  

---

## 1. Executive Summary

This targeted production release implements and verifies three essential consistency enhancements to the customer order management interface and official commercial documents on `https://ayaanclothing.com`:

1. **Change A — Commercial Invoice Tile Receipt Access**:
   Provided direct, friction-free access to payment receipts within the **Commercial Invoice** document tile on the customer order details page (`/dashboard/orders/[id]`). Positioned alongside the "Download Commercial Invoice (PDF)" action, this secondary button allows customers to view proof of payment across desktop, tablet, and mobile layouts without text clipping or UI overflow. Redundant duplicate action buttons in Section 6.1 (Payment & Settlement Details) were eliminated in favor of an authoritative settlement status badge.

2. **Change B — Commercial Invoice Zero Shipping Fee Display**:
   Standardized commercial document presentation by updating the Commercial Invoice (both Laravel Blade/Dompdf and client-side jsPDF) to display:
   $$\text{Shipping Fee: Excluded}$$
   (in bold slate `#475569`) instead of `Shipping Fee: $0.00` when no shipping fee is applied or charged, matching the Proforma Invoice convention. When a positive shipping fee is confirmed, the exact formatted currency amount is rendered. The underlying financial formula remains invariant:
   $$\text{Grand Total} = \text{Net Merchandise} + \text{Tax} + \text{Shipping}$$

3. **Change C — Proforma Invoice Financial Summary Redesign**:
   Upgraded the Proforma Invoice (PI) financial summary card hierarchy to match the visual prominence and professional layout of the Commercial Invoice:
   - Added uppercase heading: **`FINANCIAL SUMMARY`** with a subtle border-bottom (`#e2e8f0`) and slate `#64748b` typography.
   - Scaled totals typography for improved legibility: `.totals-line` at ~8.8pt, `.totals-num` at ~10.0pt monospace bold, `.totals-grand` at ~9.5pt bold, and `.totals-grand-num` at ~11.5pt bold `#1e3a8a`.
   - Balanced the grid to 50% left column (shipping terms) and 50% right column (totals card).
   - Removed the restrictive legacy `height: 58.1pt` fixed pixel box to accommodate content dynamically while preserving `page-break-inside: avoid` and maintaining single-page A4 compliance.
   - Bumped layout cache version to `'v13.0_ci_shipping_excluded_pi_financial_summary'` to invalidate stale cached PDF artifacts on disk.

---

## 2. Comprehensive Implementation Matrix

| Area | Component / File | Changes Implemented | Verification Evidence |
|---|---|---|---|
| **UI** | `src/app/dashboard/orders/[id]/page.tsx` | • Added secondary outlined `View Receipt` link (`#btn-view-receipt-ci-tile`) in Section 7 Commercial Invoice tile.<br>• Wrapped with flexbox container (`flex flex-col sm:flex-col xl:flex-row items-stretch gap-2 pt-1`).<br>• Opens verified receipt in new tab (`target="_blank" rel="noopener noreferrer"`).<br>• Replaced unused icon import `<Truck />` with `<PackageCheck />`.<br>• Cleaned duplicate button in Section 6.1 to render settlement badge. | Passed 40/40 tests in `customer-order-details-payment-receipt-upload.test.ts` |
| **PDF Backend** | `backend/resources/views/pdf/commercial-invoice.blade.php` | • Conditional display: `@if ($shipping > 0) ... @else Excluded @endif`.<br>• Slate `#475569` bold font for `Excluded` state. | Passed 27/27 tests in `commercial-invoice-redesign-and-shipping-fee.test.ts` |
| **Backend Service** | `backend/app/Services/Documents/CommercialInvoiceService.php` | • Exposed `shipping_fee_formatted`, `shipping_display`, and `is_shipping_excluded` attributes in calculation payloads. | Integrated with Dompdf rendering engine |
| **PDF Backend** | `backend/resources/views/pdf/proforma-invoice.blade.php` | • Added `.card-header` uppercase `FINANCIAL SUMMARY` header.<br>• Scaled typography (`.totals-line`, `.totals-num`, `.totals-grand`, `.totals-grand-num`).<br>• Changed fixed `height: 58.1pt` to dynamic `padding: 8px 12px;` with `page-break-inside: avoid;`.<br>• Maintained 50/50 split with shipping terms. | Passed 22/22 tests in `proforma-invoice-final-cleanup.test.ts` |
| **PDF Frontend** | `src/lib/pdf-generator.ts` | • Updated client-side jsPDF generator to display `Excluded` when shipping $\le 0$.<br>• Added `FINANCIAL SUMMARY` heading to client-side PI generation. | Passed 15/15 tests in `commercial-and-proforma-documents-visual-regression.test.ts` |
| **Cache Version** | `backend/app/Services/Documents/CommercialPdfArtifactService.php` | • Bumped `LAYOUT_VERSION` to `'v13.0_ci_shipping_excluded_pi_financial_summary'`. | Guaranteed cache invalidation across all releases |
| **Regression Harness** | `scripts/pi-visual-regression-compare.py` & `scripts/run-pi-visual-regression.sh` | • Added `--canonical-card-height=262` and `--dynamic-card-height` support.<br>• Added `--preserve-case-financials` to maintain genuine multi-line totals across test fixtures (Case C discount preservation). | 100% CI pass rate in GitHub Actions CI run `43605935940` |

---

## 3. Automated Test Verification Summary

All test suites were executed and verified locally and in GitHub Actions CI prior to production merge:

```bash
# 1. Commercial Documents & UI Test Suites
npx tsx tests/customer-order-details-payment-receipt-upload.test.ts (40/40 passed)
npx tsx tests/commercial-invoice-redesign-and-shipping-fee.test.ts (27/27 passed)
npx tsx tests/proforma-invoice-final-cleanup.test.ts (22/22 passed)
npx tsx tests/commercial-and-proforma-documents-visual-regression.test.ts (15/15 passed)

# 2. Python Visual Regression Comparator Unit Tests
python3 -m unittest tests/test_pi_visual_regression_comparator.py (13/13 passed)

# 3. Product Catalog & Sorting Verification
npx tsx tests/product-serial-number-and-position-sorting.test.ts (20/20 passed)
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts (7/7 passed)
npx tsx tests/storefront-featured-products-ordering-cases.test.ts (10/10 passed)
npx tsx tests/admin-drag-drop-reorder.test.ts (14/14 passed)

# 4. Deployment Safety Guard
node --test tests/deploy-production-script.test.mjs (75/75 passed)

# 5. Typecheck & Build
npx tsc --noEmit (0 errors)
npm run build (65/65 static pages compiled successfully)
```

---

## 4. Visual Inspection & Dompdf Rendering Artifacts

The visual regression suite was evaluated across four canonical wholesale order fixtures:

- **Case A (Baseline Export, No Shipping Fee)**:
  - Subtotal: \$4,873.12
  - Shipping Fee: **Excluded**
  - Grand Total: \$4,873.12
  - Single-page A4 layout verified at 150 DPI (signatory block ends at Y=1409px with >340px margin to page bottom).
- **Case B (Confirmed Freight Air Shipment)**:
  - Subtotal: \$4,873.12
  - Shipping Fee: **\$125.00**
  - Grand Total: \$4,998.12
  - Exact currency rendering verified in both CI and PI documents.
- **Case C (Multi-Item Order with Applied Wholesale Coupon)**:
  - Subtotal: \$7,450.00
  - Coupon Discount: -\$500.00
  - Tax (5%): \$347.50
  - Shipping Fee: **Excluded**
  - Grand Total: \$7,297.50
  - Dynamic 4-line financial card height (296px) cleanly accommodated without clipping or overflow.
- **Case D (Large Scale Wholesale Order with Complex CBM)**:
  - Single-page A4 page budget preserved across all tables and signatory blocks.

---

## 5. Deployment & Release Integrity

- **Pre-Deployment Backup**:
  Snapshot taken on Hostinger VPS: `/var/www/ayaan/shared/backups/pre_deploy_backup_20261114_144722.sql.gz` (399 KB).
- **Deployment Script**:
  Executed via `/var/www/ayaan/scripts/deploy-production.sh --execute --commit 7ec32f29522bbb93f6c2412adf2423eafb6bca19 --branch main`.
- **Atomic Symlink**:
  `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261114_144801_7ec32f2`
- **Release Continuity**:
  Nginx, PM2 Next.js (`ayaan-next`), and Supervisor PHP worker daemons reloaded with zero downtime and asset continuity preserved.
