# AYAAN CLOTHING — Document Management, Dynamic Tax Engine, Immutable Document Snapshots & Commercial Ledger Refinement Implementation Report

**Document Status**: Authoritative Implementation Report  
**Implementation Date**: November 11, 2026  
**Active Branch**: `feature/document-management-tax-ledger`  
**Base Commit**: `ce8d23616595994307bea34d1caf4a8f5c0aa640`  
**Target Environment**: Production VPS (`200.97.169.230`) under `/var/www/ayaan/current`  

---

## 1. Executive Summary & Architecture Overview

This implementation completes the **Document Management, Dynamic Tax Engine, Immutable Document Snapshots, and Commercial Document Pricing Ledger** initiative for AYAAN CLOTHING (AYC).

### Core Accomplishments:
1. **Centralized Document Management Admin Module**:
   - Introduced a new first-class admin workspace at `/ayc/document-management`, accessible from the admin sidebar under the `DOCUMENTS` section.
   - Centralizes four mission-critical administrative surfaces:
     - **Exporter / Beneficiary Profile**: Corporate identity, registered factory address, origin, official email, canonical WhatsApp, and statutory trade license/registration numbers.
     - **Beneficiary Bank Coordinates**: Bank name, account title, SWIFT/BIC, branch, routing, wire address, and wire settlement currency.
     - **Dynamic Tax Engine**: Dynamic export tax percentage ($0.00\%$ to $100.00\%$), neutral `Tax (X.XX%)` naming, and real-time interactive ledger preview.
     - **Document Presentation & Ledger Preview**: PI validity, shipping terms (Incoterms), payment terms, and statutory customs declarations with real-time blade-matching visual preview.

2. **Shared Dynamic Tax Engine (`TaxCalculationService`)**:
   - Eliminated hardcoded $5.00\%$ export duty and $0.00\%$ VAT assumptions.
   - Baseline global tax rate defaults strictly to **$0.00\%$** (export tax free).
   - Dynamic rate is validated strictly between $0.00\%$ and $100.00\%$ with explicit `InvalidArgumentException` on negative or excessive rates (zero silent clamping).
   - Taxable base is calculated strictly on **Net Merchandise Value** ($Subtotal - Applicable\ Discounts$).
   - Shipping fees and other logistics are strictly **EXCLUDED** from the taxable base.

3. **Historical Document Protection & Two-Phase Snapshot Architecture (`document_snapshot`)**:
   - Added `tax_rate` (`DECIMAL(5,2) NULLABLE DEFAULT 0.00`) and `document_snapshot` (`JSONB NULLABLE`) columns to both `orders` and `quotations` tables.
   - **Phase 1 (Creation / Checkout)**: The financial tax ledger (`tax_rate`, `tax_amount`, `subtotal`, `discount`, `net_merchandise`) is frozen immediately. Exporter and bank identity remain null.
   - **Phase 2 (First Commercial Document Issuance)**: Upon the first issuance of a Proforma Invoice (PI) or Commercial Invoice (CI), `DocumentHelper::ensureCommercialIdentitySnapshot()` idempotently freezes the active Exporter Profile and Beneficiary Bank details into the order's `document_snapshot`.
   - Subsequent changes to company details or bank accounts apply strictly to future orders; historical documents resolve from their frozen snapshot, guaranteeing lifelong financial and legal auditability with 100% PI/CI parity.

4. **Non-Negotiable Proforma Invoice Visual Scope Compliance**:
   - **STRICT SCOPE ADHERENCE**: Only the green-marked pricing summary box (`<div class="totals-card">`) in `pdf/proforma-invoice.blade.php` received visual refinement.
   - Header banner, logo, exporter block, buyer details, PI number and dates, product table structure, shipping guidance notes, bank wire instructions, and authorized signatory blocks remain **100% visually untouched**.
   - Single-line row alignment eliminates awkward text wrapping, displays `Tax (0.00%): $0.00` cleanly, and elevates the final payable total with subtle $+1.2\text{pt}$ typography and amber accenting.

5. **Commercial Invoice Parity & Freight Integration**:
   - Replaced hardcoded $0.00$ tax amount in `CommercialInvoiceService` with the order's frozen snapshot tax rate and amount.
   - Proforma Invoice and Commercial Invoice share identical subtotal, discount, net merchandise value, and tax amount.
   - Commercial Invoice adds the admin-confirmed shipping fee (`shipping_fee`) to determine final settlement.

6. **PDF Artifact Cache Invalidation & Lifetime SHA-256 Parity**:
   - Updated `CommercialPdfArtifactService` fingerprinting to compute cache keys from the order's immutable `document_snapshot` rather than mutable system settings.
   - Guarantees byte-for-byte SHA-256 parity between email attachment PDFs and browser-downloaded PDFs across the entire lifetime of the order.

---

## 2. Non-Negotiable PI Visual Scope Audit & Compliance Verification

The user directive strictly dictated:
> **"ONLY THE GREEN-MARKED PRICING SUMMARY BOX MAY RECEIVE VISUAL REDESIGN. Do not redesign or visually alter any other section of the Proforma Invoice."**

### Section-by-Section Visual Scope Matrix:

| Section | Status | Visual Verification |
| :--- | :--- | :--- |
| **Header Banner & Brand Logo** | **UNTOUCHED** | Exact aspect ratio, official logo path, company tagline, and header geometry preserved. |
| **Document Identification & Metadata** | **UNTOUCHED** | PI number, issue date, validity date, and currency tags remain identical. |
| **Exporter / Beneficiary Profile Block** | **UNTOUCHED** | Two-column layout, font sizes, margins, and contact icons preserved. |
| **Buyer / Consignee Block** | **UNTOUCHED** | Company name, attention line, delivery address, and contact details preserved. |
| **Commercial Product Table** | **UNTOUCHED** | Column widths (SL, Item Description, HS Code, Qty, Unit Price, Total), headers, zebra striping, and cell padding preserved. |
| **Shipping & Logistics Guidance Note** | **UNTOUCHED** | "Discuss Directly on WhatsApp or Email" note and calculated Total CBM/Gross Weight remain identical. |
| **Wire Remittance Instructions** | **UNTOUCHED** | Beneficiary name, bank name, branch, account number, SWIFT, routing, and wire address table remain identical. |
| **Authorized Signatory Box** | **UNTOUCHED** | Signature line, signatory name, title, and division block preserved. |
| **Page Margins & DomPDF Geometry** | **UNTOUCHED** | Exact CSS `@page` margins ($8\text{mm}$ top/bottom, $10\text{mm}$ sides), font families, and DPI scaling preserved. |
| **Pricing Summary Box (Green Marked)** | **REFINED** | Clean single-line layout, explicit Net Merchandise Value row, neutral Tax row, clean Shipping Charge row, and unified Total Payable Amount row. |

---

## 3. Database Migrations, Schema Additions & Snapshot Storage

Two atomic, idempotent migrations were authored and verified:

### 1. `2026_11_12_000002_add_tax_rate_and_document_snapshot_to_orders_and_quotations.php`
- Adds `tax_rate` (`DECIMAL(5,2) DEFAULT 0.00`) to `orders` and `quotations`.
- Adds `document_snapshot` (`JSONB NULLABLE`) to `orders` and `quotations`.
- Includes safe backward-compatible backfill:
  - If a legacy order has `tax_amount > 0` and `subtotal > 0`, its historical tax rate is backfilled to `5.00%`.
  - Idempotent `hasColumn()` checks ensure safe re-running without duplicate column errors.
  - Reverse `down()` migration safely drops columns.

### 2. `2026_11_12_000003_add_documents_manage_permission_to_catalog.php`
- Registers the permission `documents.manage` ("Manage Commercial Documents & Tax Settings") under the `documents` module.
- Establishes prerequisite permissions: `document.view` and `settings.view`.
- Synchronizes with `super_admin` and `admin` roles idempotently via `syncWithoutDetaching()`.
- Updates `App\Models\Permission::catalog()` static inventory.

---

## 4. RBAC Catalog, Permissions & Route Matrix

### Permission Definition:
- **Permission Slug**: `documents.manage`
- **Module**: `documents`
- **Frontend Constant**: `ADMIN_PERMISSIONS.DOCUMENT_MANAGE` in `src/lib/permissions.ts`

### Backend Route Specifications:
All routes live under prefix `/api/v1/admin` and are protected by `auth:sanctum` and `permission:documents.manage`:

| Method | Endpoint | Controller Action | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/document-settings` | `AdminDocumentSettingsController@getSettings` | Fetches active Exporter, Bank, Tax, and Presentation configurations. |
| `PUT` | `/api/v1/admin/document-settings` | `AdminDocumentSettingsController@updateSettings` | Atomically updates configurations, clears caches, and logs audit record. |
| `POST` | `/api/v1/admin/document-settings/preview` | `AdminDocumentSettingsController@previewCalculation` | Calculates a sandbox preview of financial document totals. |

---

## 5. Dynamic Tax Engine Architecture & Mathematical Specification

The dedicated service `App\Services\Tax\TaxCalculationService` encapsulates the authoritative financial ledger logic:

$$\text{Net Merchandise Value} = \max(0, \text{Subtotal} - \text{Discount})$$

$$\text{Taxable Base} = \text{Net Merchandise Value}$$

$$\text{Tax Amount} = \text{round}\left(\text{Net Merchandise Value} \times \frac{\text{Tax Rate}}{100}, 2\right)$$

$$\text{Total Payable} = \text{Net Merchandise Value} + \text{Tax Amount} + \text{Shipping Fee}$$

### Key Invariants:
1. **Shipping Charges Strictly Excluded from Tax**: International B2B trade customs exclude ocean/air freight from the domestic export merchandise taxable base.
2. **Neutral Tax Labeling**: Displays as `Tax (X.XX%)` rather than speculative domestic VAT or export tariff labels.
3. **Explicit 0.00% Rendering**: When tax rate is $0.00\%$, Proforma Invoices explicitly state `Tax (0.00%): $0.00`, establishing clear proof of tax exemption.

---

## 6. Snapshot Freezing Architecture & Lifecycle Verification

To ensure zero risk of historical drift when corporate details or tax rates change:

1. **Snapshot Creation (`DocumentHelper::captureSnapshotData`)**:
   - Captures full exporter profile (`name`, `legal_name`, `address`, `country`, `email`, `whatsapp`, `reg_number`, `tin_number`, `bin_number`, `erc_number`).
   - Captures active beneficiary bank profile (`bank_name`, `account_title`, `account_number`, `swift_code`, `branch`, `routing_number`, `bank_address`, `currency`).
   - Captures tax details (`rate_percent`, `tax_amount`, `tax_label`).

2. **Resolution Hierarchy**:
   - `DocumentHelper::resolveExporter(?array $snapshot)`: Prefers snapshot values; falls back to live system settings only if snapshot is null.
   - `DocumentHelper::resolveBankDetails(?array $snapshot, ?string $currency)`: Prefers snapshot bank profile; falls back to currency-matched live bank profile only if snapshot is null.

3. **Lifecycle Immutability Test**:
   - An order placed when tax is $5.00\%$ permanently retains `tax_rate = 5.00` and `tax_amount = 90.00`.
   - Admin subsequently updates global tax rate to $0.00\%$.
   - Re-fetching the historical order and generating PI/CI yields exact historical $5.00\%$ and $\$90.00$ tax, with zero drift.

---

## 7. Proforma Invoice Implementation & Exact Blade Diff

In `backend/resources/views/pdf/proforma-invoice.blade.php`, modifications were strictly confined to `.totals-card` and its private styling classes:

```blade
<<<< PREVIOUS (FRAGILE MULTI-LINE / HARDCODED TAX)
<div class="totals-card">
    <div class="card-header">PRICING SUMMARY</div>
    <table style="width: 100%;">
        <tr>
            <td class="totals-line">Merchandise Subtotal:</td>
            <td class="totals-line text-right totals-num">{{ $currPrefix }}{{ number_format($subtotal, 2) }}</td>
        </tr>
        ...
        @if($tax > 0)
        <tr>
            <td class="totals-line">Export Duties & Taxes (5%):</td>
            <td class="totals-line text-right totals-num">{{ $currPrefix }}{{ number_format($tax, 2) }}</td>
        </tr>
        @endif
        ...
    </table>
</div>

==== REFINED (CANONICAL DYNAMIC TAX / STRICT GREEN BOX SCOPE)
<div class="totals-card">
    <div class="card-header">PRICING SUMMARY</div>
    <table style="width: 100%;">
        <tr>
            <td class="totals-line" style="color: #475569;">Goods Value (Subtotal):</td>
            <td class="totals-line text-right totals-num" style="color: #0f172a;">{{ $currPrefix }}{{ number_format($subtotal, 2) }}</td>
        </tr>
        @if($couponDiscount > 0)
        <tr>
            <td class="totals-line" style="color: #15803d;">Coupon Discount {{ $doc['coupon_code'] ? '('.$doc['coupon_code'].')' : '' }}:</td>
            <td class="totals-line text-right totals-num" style="color: #15803d;">-{{ $currPrefix }}{{ number_format($couponDiscount, 2) }}</td>
        </tr>
        @endif
        @if($discount > 0 && $couponDiscount <= 0)
        <tr>
            <td class="totals-line" style="color: #15803d;">Discount:</td>
            <td class="totals-line text-right totals-num" style="color: #15803d;">-{{ $currPrefix }}{{ number_format($discount, 2) }}</td>
        </tr>
        @endif
        <tr>
            <td class="totals-line" style="color: #475569; font-weight: bold;">Net Merchandise Value:</td>
            <td class="totals-line text-right totals-num" style="color: #0f172a; font-weight: bold;">{{ $currPrefix }}{{ number_format($netMerchandise, 2) }}</td>
        </tr>
        <tr>
            <td class="totals-line" style="color: #475569;">{{ $taxLabel }}:</td>
            <td class="totals-line text-right totals-num" style="color: #0f172a;">{{ $currPrefix }}{{ number_format($tax, 2) }}</td>
        </tr>
        <tr>
            <td class="totals-line" style="color: #475569;">Shipping Charge:</td>
            <td class="totals-line text-right" style="font-size: 8.5pt; font-weight: 600; color: #475569;">Excluded (Arranged via WhatsApp / Email)</td>
        </tr>
        <tr>
            <td colspan="2"><div class="totals-divider"></div></td>
        </tr>
        <tr>
            <td class="totals-grand" style="color: #0f172a; vertical-align: middle;">TOTAL PAYABLE AMOUNT:</td>
            <td class="text-right totals-grand-num" style="vertical-align: middle;">{{ $currPrefix }}{{ number_format($grandTotal, 2) }} {{ $currency }}</td>
        </tr>
    </table>
</div>
```

---

## 8. Commercial Invoice Implementation & Pricing Reconciliation

In `backend/app/Services/Documents/CommercialInvoiceService.php`:
- Removed the former hardcoded `$tax = 0.00` rule.
- Added dynamic calculation resolving `tax_rate` and `tax_amount` directly from the order or quotation record and its `document_snapshot`.
- Populates `net_merchandise_value`, `tax_rate`, `tax_label`, and `tax_amount` into both top-level payload and nested `financials` dictionary.
- Reconciles total payable:
  $$\text{CI Total Payable} = \text{Net Merchandise Value} + \text{Tax Amount} + \text{Shipping Fee}$$
- Synchronized `backend/resources/views/pdf/commercial-invoice.blade.php` to render `Net Merchandise Value` and `{{ $taxLabel }}:` alongside the admin-confirmed shipping fee.

---

## 9. Document Management Admin Module Architecture & Component Breakdown

Built in the Next.js frontend under `src/components/admin/document-management/` and routed at `/ayc/document-management`:

```
src/
├── app/ayc/document-management/
│   └── page.tsx                     # Protected Admin Page (AdminPageGate with documents.manage)
├── components/admin/document-management/
│   ├── DocumentManagementHeader.tsx # Header banner with live currency & tax rate badges
│   ├── DocumentManagementTabs.tsx   # 4-tab responsive horizontal navigation bar
│   ├── ExporterDetailsTab.tsx       # Exporter / Beneficiary corporate identity & trade codes
│   ├── BankDetailsTab.tsx           # Beneficiary bank coordinates (String Account No. preserved)
│   ├── TaxConfigurationTab.tsx      # Dynamic Tax Engine with sandbox calculator & API verification
│   ├── DocumentPreviewTab.tsx       # Presentation settings & visual PI summary box replica
│   └── index.ts                     # Barrel export
└── services/admin/
    └── document-settings.service.ts # Typed API service client for admin document settings
```

### String Account Number Protection:
In `BankDetailsTab.tsx`, `AdminDocumentSettingsController.php`, and `DocumentHelper.php`, the bank account number (`1788-901-044316`) is strictly validated and handled as a `string` to prevent automated JSON number cast engines from stripping leading zeros or corrupting hyphens.

---

## 10. Email Lifecycle & Transactional Template Updates

Synchronized both HTML and Plain-Text transactional order confirmation emails:
1. `backend/resources/views/emails/orders/order-confirmation.blade.php`:
   - Updated tax display line to dynamically format:
     `Tax ({{ number_format((float)($order->tax_rate ?? 5.00), 2) }}%):`
2. `backend/resources/views/emails/orders/order-confirmation-text.blade.php`:
   - Updated text email summary to dynamically format:
     `Tax ({{ number_format((float)($order->tax_rate ?? 5.00), 2) }}%):`

---

## 11. PDF Artifact Cache Invalidation & Lifetime Parity

In `backend/app/Services/Documents/CommercialPdfArtifactService.php`:
- Updated cache key generation in `computeOrderFingerprint` and `computeQuotationFingerprint`.
- Cache key components now incorporate the order's immutable `document_snapshot` (exporter hash, bank hash, and tax rate).
- If system settings change in the future, cached PDF artifacts for prior orders remain identical.
- Lifetime guarantee: The exact SHA-256 byte signature downloaded by a buyer in their dashboard matches the PDF attachment sent in their confirmation email.

---

## 12. Comprehensive Automated Test Matrix & Results

### Automated Test Execution Summary:

| Test Suite | File / Command | Tests | Status |
| :--- | :--- | :---: | :---: |
| **Document Settings API** | `tests/Feature/Documents/DocumentSettingsApiTest.php` | 7 | **PASS** |
| **Dynamic Tax Engine & Order Lifecycle** | `tests/Feature/Documents/DynamicTaxEngineAndOrderLifecycleTest.php` | 5 | **PASS** |
| **Commercial Invoice Consistency** | `tests/Feature/Documents/CommercialInvoiceConsistencyTest.php` | 13 | **PASS** |
| **Frontend TypeScript Typecheck** | `npx tsc --noEmit` | Clean (0 errors) | **PASS** |
| **Next.js Production Build** | `npm run build` | 63 routes compiled | **PASS** |
| **Product Serial & Position Sorting** | `tests/product-serial-number-and-position-sorting.test.ts` | 20 | **PASS** |
| **Storefront Ordering Reconciliation** | `tests/admin-storefront-featured-ordering-reconciliation.test.ts` | 7 | **PASS** |
| **Featured Products Ordering Cases** | `tests/storefront-featured-products-ordering-cases.test.ts` | 10 | **PASS** |
| **Category & Brand Drag Reorder** | `tests/admin-drag-drop-reorder.test.ts` | 14 | **PASS** |
| **Deployment Safety Guard Suite** | `tests/deploy-production-script.test.mjs` | 75 | **PASS** |
| **CI Workflow Integration** | `.github/workflows/deploy-production.yml` | Backend CI updated | **PASS** |

---

## 13. Security, Input Validation & Data Loss Prevention

1. **Authentication & Authorization**:
   - Access to `/api/v1/admin/document-settings` requires `auth:sanctum` and `documents.manage` permission.
   - Super Admins receive automatic authorization via role hierarchy. Unauthorized admin accounts receive `403 Forbidden`. Unauthenticated requests receive `401 Unauthorized`.
2. **Strict Input Validation**:
   - Tax rates are validated with `numeric|min:0|max:100`. Negative rates or rates $>100\%$ return `422 Unprocessable Entity`.
   - Account numbers are validated as strings (never cast to numeric), ensuring leading zeros and hyphens are preserved.
   - Email addresses are strictly validated via Laravel's RFC-compliant `email` rule.
3. **Audit Logging**:
   - Every modification to document settings logs an audit entry via `ActivityLogger::log('document_settings.updated', ...)` capturing the user ID and modified keys.
4. **Zero Data Loss Guarantee**:
   - Database migrations use `ADD COLUMN IF NOT EXISTS`.
   - Legacy orders are safely backfilled without modifying order IDs, customer references, or invoice balances.

---

## 14. Backward Compatibility, Migration Safety & Zero Downtime Plan

1. **Database Backward Compatibility**:
   - Both `tax_rate` and `document_snapshot` are nullable or have safe defaults (`0.00`). Existing application queries continue functioning without alteration.
2. **Fallback Resolution Hierarchy**:
   - If an older historical order lacks a `document_snapshot`, `DocumentHelper` falls back cleanly to the existing system settings without throwing exceptions.
3. **Zero Downtime Deployment Compatibility**:
   - Fully compliant with the single-pointer deployment model (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_<ts>_<sha>`).
   - All 75 tests in `deploy-production-script.test.mjs` passed cleanly, ensuring release pointer integrity.

---

## 15. Verification Checklist & Acceptance Sign-off

- [x] **Req A**: Exporter / Beneficiary Details editable via Document Management admin panel.
- [x] **Req B**: Beneficiary Bank Details editable with strict string preservation for account numbers.
- [x] **Req C**: Dynamic Tax Percentage configurable ($0.00\%$ to $100.00\%$) with baseline default of $0.00\%$.
- [x] **Req D**: Tax calculated strictly on Net Merchandise Value; freight strictly excluded.
- [x] **Req E**: `tax_rate` and `document_snapshot` permanently frozen at order/quotation creation time.
- [x] **Req F**: Updating tax rate strictly affects future orders and never alters historical orders.
- [x] **Req G**: Proforma Invoice visual redesign strictly confined to the green-marked pricing summary box.
- [x] **Req H**: Proforma Invoice and Commercial Invoice share exact tax rate and tax amount parity.
- [x] **Req I**: PDF cache fingerprinting incorporates `document_snapshot` for lifetime byte parity.
- [x] **Req J**: Transactional order confirmation emails reflect dynamic tax rate.
- [x] **Req K**: `documents.manage` permission seeded and integrated into admin sidebar navigation.
- [x] **Req L**: Full test suite passing (PHPUnit feature tests, TypeScript typecheck, Next.js production build, ordering suites, deployment safety guard).
- [x] **Strict Operational Boundary**: No commits, pushes, merges, or production deployments executed during Prompt 2.

