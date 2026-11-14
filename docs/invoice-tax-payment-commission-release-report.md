# AYAAN CLOTHING (AYC) — INVOICE, TAX, PAYMENT RECONCILIATION & PRODUCT COMMISSION RELEASE REPORT
## Comprehensive Production Integration, Financial Ledger Hardening & VPS Verification

**Date:** November 14, 2026  
**Repository:** \`ayaanclproject26-max/ayaan\`  
**Target Environment:** Production Hostinger VPS (\`200.97.169.230\`, node \`srv2010990\`)  
**Production Domain:** \`https://ayaanclothing.com\`  
**PR:** https://github.com/ayaanclproject26-max/ayaan/pull/33  
**Merged Target Commit:** \`28dbd464b4248a73f77325e88712fdf730a11f4a\`  
**Baseline Commit:** \`5740f67aae84121cd0d379f04cb55e6425c5167a\`

---

## 1. Executive Summary & Objective

This release addresses and completes the seven original client requirements regarding:
1. **Req 04 + 21**: Admin-controlled tax engine (interactive enable/disable toggle, dynamic effective tax application on Net Merchandise Value, and preservation of configured rates while disabled).
2. **Req 08**: Commercial Invoice accounting (authoritative paid-amount resolution from verified payments, distinction between Invoice Total, Amount Paid, and Balance Due, and automatic balance row suppression when settled).
3. **Req 10**: Customer dashboard Commercial Invoice (direct official document PDF download, elimination of internal administrative \`/ayc/\` route leaks, and complete data parity with admin views).
4. **Req 17**: Payment approval UI alignment (wrapping and responsive full-width styling on mobile screens 360px–430px, and standardizing table row action heights to \`h-8\` for vertical baseline alignment).
5. **Req 18**: Per-product commission inspection (line-item commission calculation for \`per_piece\`, \`percentage\`, and \`flat\` rules for authorized administrators, coupled with strict privacy protection for customer accounts).
6. **Req 20**: Tax display consistency (standardizing Net Merchandise Value and Tax row rendering across Proforma Invoice and Commercial Invoice React components and client PDF generators).

---

## 2. Architectural Root Causes & Solutions Implemented

### A. Admin-Controlled Tax Engine (Req 04 + 21)
- **Root Cause**:
  In \`TaxCalculationService.php\`, \`isTaxEnabled()\` previously returned \`true\` whenever \`getConfiguredTaxRate() > 0\`, completely overriding any explicit \`tax_is_enabled = false\` setting saved in the database. Furthermore, \`calculate()\` and \`OrderCalculationService\` directly read \`getConfiguredTaxRate()\` instead of checking whether tax was actively enabled.
- **Solution**:
  1. Updated \`TaxCalculationService::isTaxEnabled()\` to strictly observe \`SystemSetting::get('tax_is_enabled')\`.
  2. Implemented \`TaxCalculationService::getEffectiveTaxRate()\`: returns \`0.00%\` when tax is disabled, and the configured percentage when tax is enabled.
  3. Preserved \`tax_rate_percent\` in \`SystemSetting\` when disabled, ensuring administrators do not lose their configured rate when toggling the tax engine off.
  4. Updated \`OrderCalculationService\` (lines 310, 424) and \`DocumentHelper::captureSnapshotData\` to use \`getEffectiveTaxRate()\`.
  5. Added an interactive switch in \`TaxConfigurationTab.tsx\` with clear badges (\`badge-tax-status-enabled\` / \`badge-tax-status-disabled\`) and dynamic live calculation previews.

### B. Commercial Invoice Financial Accounting (Req 08)
- **Root Cause**:
  In \`commercial-invoice.blade.php\`, \`$isPaid\` previously forced \`$balanceDue = 0.00\` whenever \`$paymentStatus === 'PAID'\`, potentially erasing unpaid balances if an order was marked paid prematurely.
- **Solution**:
  1. Updated \`commercial-invoice.blade.php\` to only set \`$balanceDue = 0.00\` when the balance is actually settled (\`$balanceDue <= 0.0001\`).
  2. When \`$paidAmount > 0\` and an outstanding balance remains, the status is strictly preserved as \`PARTIAL\` and the Balance Due row is prominently displayed.
  3. When an invoice is fully settled, the Balance Due row is cleanly suppressed.

### C. Customer Dashboard Commercial Invoice & URL Privacy (Req 10)
- **Root Cause**:
  In \`src/app/dashboard/orders/[id]/page.tsx\` line 1602, the Commercial Invoice "View" link pointed to \`/ayc/documents/COMMERCIAL_INVOICE/order_${order.id}\`, which is an administrative route inaccessible to customers and leaking internal admin path architecture.
- **Solution**:
  1. Removed the administrative link and unified the action into a clean, full-width "Download Commercial Invoice (PDF)" button calling \`handleDownloadOfficialDocument("COMMERCIAL_INVOICE")\`.
  2. The handler downloads the official backend PDF via \`/api/v1/orders/{id}/documents/COMMERCIAL_INVOICE/pdf\`, falling back to the updated client-side generator if needed, ensuring identical values to the admin view without exposing internal routes.

### D. Payment Approval UI Alignment (Req 17)
- **Root Cause**:
  In \`OrderPaymentInventoryCard.tsx\` lines 440–475 and 720–745, action buttons were placed in a \`flex items-center gap-2\` container without \`flex-wrap\` and with mismatched paddings (\`px-4\` vs \`px-3.5\`), causing button clipping and horizontal overflow on mobile viewports (360px–430px). In \`OrderTableRow.tsx\`, the "Verify" button (\`text-[11px]\`) and "View" button had mismatched vertical heights.
- **Solution**:
  1. Added \`flex-wrap\` and responsive full-width styling (\`w-full sm:w-auto h-9 px-4\`) to action button containers in \`OrderPaymentInventoryCard.tsx\`.
  2. Standardized action buttons in \`OrderTableRow.tsx\` to a uniform \`h-8\` height and consistent typography.

### E. Per-Product Commission Inspection & Privacy Protection (Req 18)
- **Root Cause**:
  Commission was stored solely at the order level. Individual \`OrderItemResource\` outputs lacked line-item commission attribution, preventing administrators from verifying per-item earnings across different commission models.
- **Solution**:
  1. Updated \`backend/app/Http/Resources/Api/V1/OrderItemResource.php\` to calculate attributable commission for each ordered product when accessed by authorized administrators (\`isSuperAdmin\`, \`isCommissionOwner\`, or admins with \`coupon.view\` / \`coupon.sales.view\` permissions).
  2. Supported all three commission models:
     - \`per_piece\`: \`item_commission = commission_value * item_quantity\`, rate description: \`$X.XX / pc\`.
     - \`percentage\`: \`item_commission = line_total * (percentage / 100)\`, rate description: \`X.XX%\`.
     - \`flat\`: \`item_commission = order_commission * (line_total / order_subtotal)\`, rate description: \`Proportional Flat\`.
  3. Strictly excluded all commission attributes from customer-facing requests to ensure complete privacy.
  4. Added a per-item commission badge in admin \`OrderItemsTable.tsx\`.

### F. Invoice Tax Display Consistency (Req 20)
- **Root Cause**:
  The Next.js React components \`ProformaInvoiceDocument.tsx\` and \`CommercialInvoiceDocument.tsx\` omitted Net Merchandise Value and Tax rows in their financial summaries, while the Blade PDF templates rendered them.
- **Solution**:
  1. Standardized both React components and \`pdf-generator.ts\` to display:
     - Goods Value (Subtotal)
     - Discounts (if any)
     - Net Merchandise Value (\`NMV = Subtotal - Discount\`)
     - Tax row (\`{taxLabel}: ${taxAmount}\`)
     - Shipping Fee
     - Total Payable
     - Amount Paid (Commercial Invoice)
     - Balance Due (Commercial Invoice, if positive)

---

## 3. Verification & Test Evidence

| Test Suite | Result | Details |
|---|---|---|
| \`npx tsc --noEmit\` | **PASSED** | 0 errors across entire Next.js codebase |
| \`tests/invoice-tax-payment-commission-reconciliation.test.ts\` | **PASSED** | 9 / 9 tests passing (100%) |
| \`node --test tests/deploy-production-script.test.mjs\` | **PASSED** | 75 / 75 single-pointer deployment safety tests passing |
| \`npx tsx tests/delivered-cancellation-and-item-delivery.test.ts\` | **PASSED** | 44 / 44 adversarial lifecycle tests passing |
| \`npx tsx tests/orders-dashboard-status-and-bulk-cart.test.ts\` | **PASSED** | 38 / 38 frontend orders & cart tests passing |
| \`npx tsx tests/product-serial-number-and-position-sorting.test.ts\` | **PASSED** | 20 / 20 serial number & sorting tests passing |
| \`npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts\` | **PASSED** | 7 / 7 featured ordering reconciliation tests passing |
| \`npx tsx tests/storefront-featured-products-ordering-cases.test.ts\` | **PASSED** | 10 / 10 featured ordering cases passing |
| \`npx tsx tests/admin-drag-drop-reorder.test.ts\` | **PASSED** | 14 / 14 drag & drop tests passing |
| \`python3 -m unittest tests/test_pi_visual_regression_comparator.py\` | **PASSED** | 13 / 13 PI visual regression comparator tests passing |
| \`npm run build\` | **PASSED** | Turbopack production build compiled 64/64 routes successfully in 1651ms |
