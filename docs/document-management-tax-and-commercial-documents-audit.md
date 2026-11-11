# AYAAN CLOTHING — Document Management, Tax Configuration & PI/CI Pricing Ledger Architectural Audit

**Document Status**: Official Architectural Audit & Design Specification  
**Authoritative Focus**: Commercial Document Generation, Centralized Document Management, Tax Engine Architecture, and Proforma/Commercial Invoice Reconciliation  
**Audit Mode**: Strictly READ-ONLY (No code, database, migration, or environment mutations)  
**Applicable Version**: Next.js 16.3.2 App Router | Laravel 13.x (PHP 8.4) | PostgreSQL 16 | Redis 7.x  

---

## Executive Summary

AYAAN CLOTHING requires a centralized **Document Management** module within the Admin Control Center to manage:
1. Exporter / Beneficiary Details (Company legal entity, trade license, registered address, international contact points).
2. Beneficiary Bank Profiles (Account titles, account numbers formatted strictly as text, SWIFT codes, branch addresses).
3. Tax Percentage & Calculation Rules (Configurable rate defaulting to 0.00%, applied strictly to Net Merchandise Value after discounts).
4. Presentation & Validity Settings (Proforma Invoice 7-day validity, Commercial Invoice headers, payment terms, and signatory details).

This audit reveals a **critical pricing ledger discrepancy** in the current production implementation:
- Online order placement (`OrderController.php` line 672, `OrderCalculationService.php` line 309) **hardcodes a 5% tax rate** on Net Merchandise Value (`$taxAmount = round($taxableAmount * 0.05, 2)`).
- Proforma Invoices (`ProformaInvoiceService.php` lines 334–336) incorporate this 5% tax amount into the Proforma Invoice total payable.
- In stark contrast, Commercial Invoices (`CommercialInvoiceService.php` lines 332–338, 381, 405) **explicitly hardcode tax to 0.00** (`'tax_amount' => 0.00`, `'tax' => 0.00`) and omit tax from the Commercial Invoice payable calculation.
- **The Discrepancy**: On a representative order ($2,964.00 goods, $222.30 discount, $2,741.70 net merchandise), the customer receives a Proforma Invoice demanding **$2,878.79 USD** (including $137.09 tax), but subsequently receives a Commercial Invoice stating Total Payable is **$2,741.70 USD** — creating a $137.09 accounting and customs reconciliation mismatch.
- Furthermore, existing PDF artifacts lack immutable database snapshots: updating company address or bank details today alters historical accounting documents upon regeneration.

The following report delivers an exhaustive, 13-section architectural plan to centralize Document Management, resolve PI/CI ledger parity, establish immutable historical snapshots, and modernize PDF presentation.

---

## Section A: Current Document Architecture

The commercial document subsystem converts order and quotation domain entities into standardized PDF artifacts for international trade clearance, bank wire settlements, and customer records.

```mermaid
flowchart TD
    subgraph Triggers ["Document Trigger Points"]
        T1["Customer Checkout / Order Placed\n(OrderController::store)"]
        T2["Quotation Acceptance / Approval\n(QuotationController::approve)"]
        T3["Document Center / API Request\n(GET /orders/{id}/documents/{docType})"]
    end

    subgraph PayloadGenerators ["Payload Generators (DTOs)"]
        PI["ProformaInvoiceService\n(generateForOrder / generateForQuotation)"]
        CI["CommercialInvoiceService\n(generateForOrder / generateForQuotation)"]
        OS["OfferSheetService\n(generateForOrder)"]
        INV["InvoiceService\n(generateForOrder)"]
    end

    subgraph CachingLayer ["Deterministic PDF Artifact Cache"]
        CAS["CommercialPdfArtifactService\n(computeOrderFingerprint)"]
        FINGERPRINT["SHA-256 Fingerprint\n(Order Core + Items + Exporter Info + Layout Version)"]
        STORAGE["Local Disk Storage\n(storage/app/documents_cache/order_{id}/*.pdf)"]
    end

    subgraph RenderingEngine ["Dompdf Rendering Engine"]
        DPS["DocumentPdfService\n(PDF-1.4 Stream Normalizer)"]
        V_PI["pdf.proforma-invoice.blade.php\n(A4 Portrait, Helvetica)"]
        V_CI["pdf.commercial-invoice.blade.php\n(A4 Portrait, Helvetica)"]
    end

    subgraph GatingSecurity ["Access Control & Gating"]
        G1["Sanctum Auth + Customer Owner Check"]
        G2["Admin RBAC (document.view, document.download)"]
        G3["Payment Gating (CI requires paid/terms status)"]
    end

    T3 --> GatingSecurity
    GatingSecurity --> PayloadGenerators
    PayloadGenerators --> CAS
    CAS --> FINGERPRINT
    FINGERPRINT -->|Cache Hit| STORAGE
    FINGERPRINT -->|Cache Miss| DPS
    DPS --> V_PI
    DPS --> V_CI
    DPS --> STORAGE
```

### 1. Payload Generation Layer
When a document is requested, `OrderController::document` ([OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php#L1271-L1352)) dispatches the order to specialized service classes:
- `PROFORMA_INVOICE` or `PI`: [ProformaInvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProformaInvoiceService.php#L268)
- `COMMERCIAL_INVOICE`: [CommercialInvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialInvoiceService.php#L268)
- `OFFER_SHEET` or `ORDER_SHEET`: [OfferSheetService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/OfferSheetService.php)
- `INVOICE` or `SALES_INVOICE`: [InvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/InvoiceService.php)

Each service maps the Eloquent model (`Order` or `Quotation`) into a standardized array payload (DTO) containing `exporter`, `buyer`, `items`, `financials`, `estimated_shipping_data`, and `bank_details`.

### 2. PDF Artifact & Caching Engine
To ensure high throughput and identical byte parity between the preview window and the download action, [CommercialPdfArtifactService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialPdfArtifactService.php#L22-L140) manages an atomic filesystem cache:
- **Cache Location**: `storage/app/documents_cache/order_{order_id}/{normalizedDocType}_{fingerprint}.pdf`
- **Cache Key Fingerprint**: SHA-256 hash incorporating layout version `v12.0_pi_7_day_validity_totals_reconciled`, order core financial fields, line item attributes, gallery images mtime, and exporter profile.
- **Concurrency Control**: Protected by an atomic Redis/file lock (`Cache::lock("pdf_lock_order_{$order->id}_{$normalizedDocType}", 30)`).

### 3. Rendering Engine & Templates
Rendering is executed by [DocumentPdfService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/DocumentPdfService.php#L48-L86) wrapping `barryvdh/laravel-dompdf`:
- **Paper & Orientation**: Standard A4 portrait (`@page { size: a4 portrait; margin: 14mm 14mm 16mm 14mm; }`).
- **Font System**: Default sans-serif (`Helvetica`, `Helvetica-Bold`).
- **Stream Normalization**: Post-processes Dompdf binary streams to ensure strict `%PDF-1.4` header conformity and optional uncompressed stream support for inspection.

### 4. Endpoints & Access Control
- `GET /api/v1/orders/{id}/documents/{docType}`: Standard JSON metadata or raw binary PDF stream (via `?format=pdf`).
- `GET /api/v1/orders/{id}/documents/{docType}/pdf`: Direct attachment download endpoint.
- **Customer Ownership**: Verified via `order->user_id === user->id` or matching guest email.
- **Commercial Invoice Payment Gating**: Non-admin customers cannot view or download Commercial Invoices until `payment_status === 'paid'` or the order enters fulfillment (`processing`, `shipped`, `delivered`, `confirmed` or `net_30/60/terms`). Proforma Invoices and Offer Sheets remain accessible pre-payment.
- **Admin RBAC**: Guarded by `document.view`, `document.download`, `document.proforma.generate`, and `document.commercial_invoice.generate`.

---

## Section B: Current PI Pricing Calculation

The Proforma Invoice (PI) serves as the pre-payment commercial settlement contract against which international wire transfers are executed.

### 1. Calculation Pipeline
In [ProformaInvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProformaInvoiceService.php#L330-L337):
```php
$subtotal = (float) $order->subtotal;
$discount = (float) $order->discount_amount;
$shipping = 0.00; // Confirmed business rule: Shipping is excluded from PI total
$merchandisePayable = max(0, round($subtotal - $discount, 2));
$taxAmount = (float) ($order->tax_amount ?? 0.0);
$totalPayable = (float) ($order->total_amount ?: round($merchandisePayable + $taxAmount, 2));
$grandTotal = $totalPayable;
```

### 2. Sourcing of Values
- **Goods Value / Subtotal**: Sourced directly from `$order->subtotal` (sum of line item quantities multiplied by unit prices).
- **Discounts**: Sourced from `$order->discount_amount` (coupon discounts plus admin manual discounts).
- **Net Merchandise Value**: Computed as `$subtotal - $discount`.
- **Shipping Charge**: **Strictly Excluded ($0.00)**. B2B export shipments are arranged separately with the export team via WhatsApp/email; the PI explicitly displays `Shipping Charge: Excluded`.
- **Export Duties & Taxes**: Sourced from `$order->tax_amount`. In the current database, this amount originates from the hardcoded 5% rate calculated during checkout (`round($taxableAmount * 0.05, 2)`).
- **Total Payable Amount**: Equal to `$merchandisePayable + $taxAmount` (which equals `$order->total_amount` when shipping is excluded).

### 3. Template Presentation
In [proforma-invoice.blade.php](file:///Users/labibhasan/Documents/AYC/backend/resources/views/pdf/proforma-invoice.blade.php#L490-L529):
- Displays `Goods Value / Subtotal: $X,XXX.XX`
- Displays `Discount Applied: -$XXX.XX` (when `$discount > 0`)
- Displays `Shipping Charge: Excluded` (static text)
- Conditionally displays `Export Duties & Taxes: $XXX.XX` (`@if($tax > 0)`)
- If `$tax > 0`: Displays `MERCHANDISE TOTAL: $X,XXX.XX USD` and `TOTAL PAYABLE AMOUNT: $X,XXX.XX USD`
- If `$tax == 0`: Omits `TOTAL PAYABLE AMOUNT` entirely, labeling the final line as `MERCHANDISE TOTAL: $X,XXX.XX USD`

---

## Section C: Current CI Pricing Calculation

The Commercial Invoice (CI) is the official shipping and customs declaration document issued for customs clearance, carrier manifests, and import duties in the destination country.

### 1. Calculation Pipeline
In [CommercialInvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialInvoiceService.php#L332-L338):
```php
// Financial Calculation: B2B Export CI strictly excludes tax:
// CI Total Payable = Merchandise Subtotal - Applicable Discounts + Admin-Confirmed Shipping Fee
$subtotal = (float) $order->subtotal;
$discount = (float) $order->discount_amount;
$shipping = (float) ($order->shipping_cost ?? 0.0);
$totalPayable = max(0.0, round($subtotal - $discount + $shipping, 2));
```
And in lines 381 and 405:
```php
'financials' => [
    ...
    'tax_amount' => 0.00,
    ...
],
'tax' => 0.00,
```

### 2. Sourcing of Values
- **Goods Value / Subtotal**: Sourced from `$order->subtotal`.
- **Discounts**: Sourced from `$order->discount_amount`.
- **Shipping Fee**: Sourced from `$order->shipping_cost` (admin-confirmed carrier freight fee).
- **Tax / Export Duties**: **Hardcoded to 0.00**. The service comment claims "B2B Export CI strictly excludes tax".
- **Total Payable**: Computed as `Subtotal - Discount + Shipping`. Tax is 100% ignored.

### 3. Template Presentation
In [commercial-invoice.blade.php](file:///Users/labibhasan/Documents/AYC/backend/resources/views/pdf/commercial-invoice.blade.php#L518-L565):
- Displays `Goods Value / Subtotal: $X,XXX.XX`
- Displays `Coupon Discount:` / `Admin Discount:` (when applicable)
- Displays `Shipping Fee: $X,XXX.XX`
- **Zero Tax Line**: The template does not have a row for taxes or duties.
- Displays `TOTAL PAYABLE: $X,XXX.XX USD`
- Displays `Amount Paid:` and `Balance Due:` (if balance > 0)

---

## Section D: Root Cause of PI/CI Tax Inconsistency

A severe financial discrepancy exists between customer order totals, Proforma Invoices, and Commercial Invoices.

### 1. Mathematical Analysis of the Reference Example

| Ledger Line Item | Order Record (Database) | Proforma Invoice (PI) | Commercial Invoice (CI) | Discrepancy Analysis |
| :--- | :--- | :--- | :--- | :--- |
| **Goods Subtotal** | \$2,964.00 | \$2,964.00 | \$2,964.00 | Consistent (\$2,964.00) |
| **Discounts Applied** | -\$222.30 | -\$222.30 | -\$222.30 | Consistent (-\$222.30) |
| **Net Merchandise Value** | \$2,741.70 | \$2,741.70 | \$2,741.70 | Consistent (\$2,741.70) |
| **Tax Rate Applied** | 5.00% (Hardcoded) | 5.00% (Inherited) | **0.00% (Hardcoded)** | **Mismatch (5% vs 0%)** |
| **Export Duties & Taxes** | \$137.09 | \$137.09 | **\$0.00 (Omitted)** | **-\$137.09 in CI** |
| **Shipping Charge** | \$0.00 (Excluded) | Excluded | \$0.00 (Excluded) | Consistent (Excluded) |
| **Total Payable Amount** | **\$2,878.79** | **\$2,878.79** | **\$2,741.70** | **CI is \$137.09 LESS than PI!** |

### 2. Root Cause Breakdown

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Checkout as Storefront Checkout
    participant Backend as OrderController / CalculationService
    participant DB as PostgreSQL Database
    participant PI as ProformaInvoiceService
    participant CI as CommercialInvoiceService

    Customer->>Checkout: Places Order ($2,964 goods - $222.30 discount)
    Checkout->>Backend: POST /api/v1/orders (Net: $2,741.70)
    Note over Backend: Hardcoded 5% Tax: round(2741.70 * 0.05) = $137.09<br/>total_amount = $2,878.79
    Backend->>DB: INSERT orders (tax_amount: 137.09, total_amount: 2878.79)
    Backend-->>Customer: Order Confirmation Email ($2,878.79)

    Customer->>PI: Request PI for Bank Wire
    PI->>DB: Read order (tax_amount: 137.09)
    PI-->>Customer: PDF: Total Payable = $2,878.79 (Includes $137.09 Tax)
    Customer->>Backend: Pays $2,878.79 via Bank Wire

    Customer->>CI: Order Shipped -> Request Commercial Invoice
    CI->>DB: Read order
    Note over CI: Lines 332-337: CI strictly excludes tax!<br/>tax_amount = 0.00<br/>totalPayable = 2964 - 222.30 = $2,741.70
    CI-->>Customer: PDF: Total Payable = $2,741.70 (Amount Paid: $2,878.79)
    Note over Customer,CI: Accounting Violation: Paid $2,878.79 against Invoice of $2,741.70!
```

1. **Order Creation Layer** ([OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php#L671-L674) & [OrderCalculationService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Order/OrderCalculationService.php#L309-L313)):
   ```php
   $taxRate = $isPos ? 0.0 : 0.05;
   $taxableAmount = max(0.0, $subtotal - $totalDiscountAmount);
   $taxAmount = round($taxableAmount * $taxRate, 2);
   $totalAmount = round($taxableAmount + $shippingCost + $taxAmount + $cleanOtherCharges, 2);
   ```
   The backend unilaterally imposes a 5% tax surcharge without checking system settings.
2. **Commercial Invoice Service Layer** ([CommercialInvoiceService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialInvoiceService.php#L332-L338)):
   A past developer assumed export customs invoices must never include taxes and hardcoded `'tax_amount' => 0.00`, decoupling the CI from the order's actual ledger.
3. **Template Layer** ([commercial-invoice.blade.php](file:///Users/labibhasan/Documents/AYC/backend/resources/views/pdf/commercial-invoice.blade.php)):
   The CI template has no markup to render tax rows, making it impossible to display tax even if passed.
4. **Email Layer** ([order-confirmation.blade.php](file:///Users/labibhasan/Documents/AYC/backend/resources/views/emails/orders/order-confirmation.blade.php#L75)):
   Hardcodes `Export Duties & Taxes (5%):` in the email body.
5. **Orphaned Test Layer** ([CommercialInvoiceConsistencyTest.php](file:///Users/labibhasan/Documents/AYC/backend/tests/Feature/Documents/CommercialInvoiceConsistencyTest.php#L571)):
   Line 571 asserted `$this->assertEquals(180.00, $payload['tax']);`, but this test file was excluded from `.github/workflows/deploy-production.yml`, preventing CI from alerting the team to the regression.

---

## Section E: Central Document Management Settings Proposal

To eliminate hardcoded values and provide a single source of truth, a dedicated **Document Management** control center must be established in the Admin Panel.

### 1. Exporter / Beneficiary Details
The company identity configured here will populate all generated commercial documents:
- **Company Name**: `AYAAN CLOTHING` (Key: `company_name`)
- **Full Office Address**: `House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh` (Key: `office_address_formatted`)
- **Country of Origin**: `Bangladesh` (Key: `office_country`, ISO Code: `BD`)
- **Contact Email**: `sales@ayaanclothing.com` (Key: `business_email`)
- **WhatsApp Display**: `+880 1620-853502` (Key: `whatsapp_display`)
- **Canonical WhatsApp Number**: `8801620853502` (Key: `whatsapp_number`)
- **Export Trade License / Reg**: `TRAD/DNCC/012458/2022` (Key: `reg_number`)
- **Tax Identification (TIN)**: `124589632514` (Key: `tin_number`)
- **Business Identification (BIN/VAT)**: `002345891-0101` (Key: `bin_number`)
- **ERC (Export Registration Certificate)**: `26-024589` (Key: `erc_number`)

### 2. Beneficiary Bank Details
Commercial wire instructions must support international banking formats:
- **Bank Name**: `Pubali Bank Limited` (Key: `bank_name`)
- **Account Title**: `M/S AYAAN CLOTHING` (Key: `bank_account_title`)
- **Account Number**: `'1788-901-044316'` (Key: `bank_account_number`)  
  > [!IMPORTANT]
  > Account numbers must be validated and stored **strictly as strings** (text), never numeric, to preserve leading zeros, hyphens, and branch routing formatting.
- **SWIFT / BIC Code**: `PUBABDDH210` (Key: `bank_swift_code`)
- **Branch Name**: `Nawabpur Road Branch` (Key: `bank_branch`)
- **Bank Address**: `Nawabpur Road Branch, Dhaka, Bangladesh` (Key: `bank_address`)
- **Routing Number**: `'175271894'` (Key: `bank_routing_number`)
- **Currency**: `USD` (Key: `bank_currency`)
- **Multi-Currency Bank Profiles**: Persisted as a structured JSON array under `bank_profiles` to support USD, EUR, GBP, and BDT settlement accounts.

### 3. Tax Configuration
- **Default Tax Rate**: **`0.00%`** (Mandatory baseline requirement; zero hardcoding of 5%).
- **Configured Percentage Range**: `0.00%` to `100.00%` (stored as decimal with 2 fractional digits).
- **Tax Display Name**: `Export Duties & Taxes` (configurable label, e.g. "VAT", "Export Surcharge").
- **Taxable Base Definition**: `Net Merchandise Value` (`Subtotal - Applicable Discounts`).
- **Shipping Exclusion Rule**: Tax applies strictly to merchandise value; shipping is excluded from taxable base.
- **Rounding Rule**: Standard half-up decimal rounding to 2 decimal places (`round($base * ($rate / 100), 2)`).
- **Audit Metadata**: Stores `tax_rate_updated_by` (admin ID) and `tax_rate_updated_at` (ISO timestamp).

### 4. Document Presentation Settings
- **Proforma Invoice Validity**: Default `7` days (range: 1 to 90 days).
- **Proforma Invoice Default Notes**: `Commercial Proforma Invoice. Please remit payment against provided Beneficiary Bank Details.`
- **Commercial Invoice Default Notes**: `Commercial Invoice issued for customs clearance. Certified that particulars given are true and correct.`
- **Signatory Authority**:
  - Signatory Name: `Authorized Representative`
  - Signatory Title: `Managing Director / Commercial Head`
  - Signatory Division: `Ayaan Clothing Export Division`

---

## Section F: Database & Model Change Proposal

### 1. Storage Architecture: `SystemSetting` vs Dedicated Table
- **Recommendation**: **Reuse `SystemSetting`** with typed keys.
- **Rationale**: The project already utilizes [SystemSetting.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/SystemSetting.php) for company, banking, and contact details with typed casting (`string`, `boolean`, `integer`, `json`). Introducing a redundant `document_settings` table would fracture configuration management and create synchronization hazards.
- **Setting Keys to Register**:
  - `tax_rate_percent` (`decimal:2`, default: `'0.00'`, group: `'document_management'`)
  - `tax_display_name` (`string`, default: `'Export Duties & Taxes'`, group: `'document_management'`)
  - `tax_is_enabled` (`boolean`, default: `false`, group: `'document_management'`)
  - `tax_updated_by` (`integer`, nullable, group: `'document_management'`)
  - `tax_updated_at` (`string`, nullable, group: `'document_management'`)
  - `pi_validity_days` (`integer`, default: `7`, group: `'document_management'`)

### 2. Orders & Quotations Schema Additions
To preserve historical immutability, `orders` and `quotations` must record the exact tax rate applied and an immutable snapshot of commercial terms at creation time:

```php
Schema::table('orders', function (Blueprint $table) {
    $table->decimal('tax_rate', 5, 2)->default(0.00)->after('shipping_cost');
    $table->jsonb('document_snapshot')->nullable()->after('shipping_snapshot');
});

Schema::table('quotations', function (Blueprint $table) {
    $table->decimal('tax_rate', 5, 2)->default(0.00)->after('shipping_fee');
    $table->jsonb('document_snapshot')->nullable()->after('customer_notes');
});
```

### 3. Model Casts & Fillable Updates
In `backend/app/Models/Order.php`:
```php
protected $fillable = [
    ...
    'tax_rate',
    'document_snapshot',
];

protected $casts = [
    ...
    'tax_rate' => 'decimal:2',
    'document_snapshot' => 'array',
];
```

### 4. Backward Compatibility & Migration Safety
- For historical orders where `tax_amount > 0` and `subtotal - discount_amount > 0`: Backfill `tax_rate` using `round(($tax_amount / ($subtotal - $discount_amount)) * 100, 2)` (yielding `5.00` for existing orders).
- For all other orders: Default `tax_rate` to `0.00`.
- Nullable `document_snapshot`: Existing orders without a snapshot gracefully fall back to existing resolution logic, preventing breakage.

---

## Section G: API Contract Proposal

### 1. Retrieve Document Settings
`GET /api/v1/admin/document-settings`  
**Middleware**: `auth:sanctum`, `role:admin`, `permission:documents.manage`

#### Response (200 OK)
```json
{
  "status": "success",
  "data": {
    "exporter": {
      "company_name": "AYAAN CLOTHING",
      "address": "House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh",
      "country": "Bangladesh",
      "country_code": "BD",
      "contact_email": "sales@ayaanclothing.com",
      "whatsapp_display": "+880 1620-853502",
      "whatsapp_number": "8801620853502",
      "reg_number": "TRAD/DNCC/012458/2022",
      "tin_number": "124589632514",
      "bin_number": "002345891-0101",
      "erc_number": "26-024589"
    },
    "banking": {
      "default_profile": {
        "id": "prof_usd_default",
        "name": "Pubali Bank Limited (USD Account)",
        "bank_name": "Pubali Bank Limited",
        "account_title": "M/S AYAAN CLOTHING",
        "account_number": "1788-901-044316",
        "swift_code": "PUBABDDH210",
        "branch": "Nawabpur Road Branch",
        "bank_address": "Nawabpur Road Branch, Dhaka, Bangladesh",
        "routing_number": "175271894",
        "currency": "USD",
        "is_active": true,
        "is_default": true
      },
      "profiles": [ /* full array of currency profiles */ ]
    },
    "tax": {
      "rate_percent": 0.00,
      "display_name": "Export Duties & Taxes",
      "taxable_base": "net_merchandise_after_discount",
      "is_enabled": false,
      "updated_by": 1,
      "updated_at": "2026-11-11T20:00:00Z"
    },
    "presentation": {
      "pi_validity_days": 7,
      "pi_notes": "Commercial Proforma Invoice. Please remit payment against provided Beneficiary Bank Details.",
      "ci_notes": "Commercial Invoice. Wire transfer confirmation required upon receipt.",
      "signatory_name": "Authorized Representative",
      "signatory_title": "Managing Director / Commercial Head",
      "signatory_division": "Ayaan Clothing Export Division"
    }
  }
}
```

### 2. Update Document Settings
`PUT /api/v1/admin/document-settings`  
**Middleware**: `auth:sanctum`, `role:admin`, `permission:documents.manage`

#### Request Body
```json
{
  "exporter": {
    "company_name": "AYAAN CLOTHING",
    "address": "House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh",
    "country": "Bangladesh",
    "contact_email": "sales@ayaanclothing.com",
    "whatsapp_display": "+880 1620-853502",
    "reg_number": "TRAD/DNCC/012458/2022"
  },
  "banking": {
    "bank_name": "Pubali Bank Limited",
    "account_title": "M/S AYAAN CLOTHING",
    "account_number": "1788-901-044316",
    "swift_code": "PUBABDDH210",
    "branch": "Nawabpur Road Branch",
    "bank_address": "Nawabpur Road Branch, Dhaka, Bangladesh",
    "routing_number": "175271894",
    "currency": "USD"
  },
  "tax": {
    "rate_percent": 0.00,
    "display_name": "Export Duties & Taxes"
  },
  "presentation": {
    "pi_validity_days": 7,
    "pi_notes": "Commercial Proforma Invoice. Please remit payment against provided Beneficiary Bank Details.",
    "signatory_name": "Authorized Representative",
    "signatory_title": "Managing Director / Commercial Head",
    "signatory_division": "Ayaan Clothing Export Division"
  }
}
```

#### Validation Rules
- `tax.rate_percent`: `required|numeric|min:0.00|max:100.00|decimal:0,2`
- `banking.account_number`: `required|string|max:50` (strict string rule)
- `banking.swift_code`: `required|string|regex:/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/`
- `exporter.contact_email`: `required|email:rfc,dns|max:255`

---

## Section H: Admin Permission Design

Access to Document Management must be strictly restricted to prevent unauthorized alteration of bank coordinates or tax calculations.

### 1. RBAC Catalog Definition
In `backend/app/Models/Permission.php` under the `Documents` module:
```php
'documents.manage' => [
    'name'        => 'Manage Document Settings',
    'module'      => 'Documents',
    'action'      => 'manage',
    'description' => 'Configure Exporter info, Beneficiary Banking, and Tax settings for commercial documents',
    'requires'    => ['document.view', 'settings.view'],
],
```

### 2. Authorization Rules & Isolation
- **Super Admin Bypass**: Verified automatically via `AdminAuthorizationService::can()`, which evaluates `user->isSuperAdmin() === true` unconditionally.
- **Granular Roles**: Assigned to system roles `Super Admin` and `Managing Director / Commercial Head`.
- **Customer Isolation**: Storefront customer accounts receive HTTP 403 Forbidden. Public/storefront settings endpoints will strictly omit banking coordinates and internal tax configurations.
- **Audit Logging**: Every update writes an immutable entry via `ActivityLogger::log('document_settings.updated', null, [...])` recording admin ID, IP address, and changed key/value pairs.

---

## Section I: Historical Document Snapshot Strategy

### 1. The Historical Mutation Flaw
In the current implementation, [CommercialPdfArtifactService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialPdfArtifactService.php#L344) hashes the live `DocumentHelper::getExporterProfile()` into the cache fingerprint. If an administrator edits the company address or bank account today:
1. Historical orders suffer a cache miss due to fingerprint divergence.
2. The system renders a new PDF using the **latest** company and bank details.
3. This silently mutates legally issued financial documents, violating accounting auditability.

### 2. Immutable Document Snapshot Strategy

```mermaid
stateDiagram-v2
    [*] --> OrderCreated: Customer Checkout / Admin Order
    OrderCreated --> CaptureSnapshot: Serialize Current Document Settings
    CaptureSnapshot --> StoredInPostgres: Save to orders.document_snapshot (JSONB)
    
    state "Document Rendering" as DocGen {
        StoredInPostgres --> CheckSnapshot: Has document_snapshot?
        CheckSnapshot --> UseSnapshot: YES (Historical Orders)
        CheckSnapshot --> UseLiveSettings: NO (Legacy Pre-Migration Orders)
        UseSnapshot --> GeneratePDF: Render with Frozen Exporter & Bank Coordinates
        UseLiveSettings --> GeneratePDF: Fallback to SystemSetting
    }
    
    GeneratePDF --> ComputeFingerprint: SHA-256 (Frozen Snapshot + Items)
    ComputeFingerprint --> DiskCache: Persist Immutable PDF Byte Artifact
    DiskCache --> [*]: 100% Lifetime Byte Parity
```

### 3. Snapshot Data Schema
At the moment of order placement or quotation issuance, the order saves `document_snapshot` containing:
```json
{
  "version": "1.0",
  "snapshot_at": "2026-11-11T20:00:00Z",
  "exporter": {
    "company_name": "AYAAN CLOTHING",
    "address": "House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh",
    "country": "Bangladesh",
    "contact_email": "sales@ayaanclothing.com",
    "whatsapp_display": "+880 1620-853502",
    "reg_number": "TRAD/DNCC/012458/2022"
  },
  "bank": {
    "bank_name": "Pubali Bank Limited",
    "account_title": "M/S AYAAN CLOTHING",
    "account_number": "1788-901-044316",
    "swift_code": "PUBABDDH210",
    "branch": "Nawabpur Road Branch",
    "bank_address": "Nawabpur Road Branch, Dhaka, Bangladesh",
    "routing_number": "175271894",
    "currency": "USD"
  },
  "tax": {
    "rate_percent": 0.00,
    "display_name": "Export Duties & Taxes",
    "taxable_base": "net_merchandise_after_discount",
    "tax_amount": 0.00
  }
}
```

### 4. Resolution Order in Service Classes
1. If `$order->document_snapshot` is present, `ProformaInvoiceService` and `CommercialInvoiceService` populate `$docPayload['exporter']`, `$docPayload['bank_details']`, and `$docPayload['tax']` directly from the snapshot.
2. In `CommercialPdfArtifactService::computeOrderFingerprint`, the fingerprint is calculated using `$order->document_snapshot` instead of live `DocumentHelper` calls.
3. Live settings changes apply **strictly to future orders**, ensuring that previously generated PDFs remain byte-for-byte identical forever.

---

## Section J: PDF Redesign Recommendations

An audit of `pdf.proforma-invoice` and `pdf.commercial-invoice` identified several visual and structural deficiencies:

### 1. Typographic Hierarchy & Font System
- **Current Defect**: While the document body uses Helvetica, `.totals-grand-num` abruptly shifts to `'Courier New', Courier, monospace;`.
- **Recommendation**: Standardize entirely on Helvetica Core 14 PDF fonts (`Helvetica`, `Helvetica-Bold`). Set heading scales to:
  - Document Title: `15.5pt`, Bold
  - Section Headers: `9.2pt`, Bold, Uppercase
  - Line Items & Metadata: `8.8pt`, Regular
  - Totals Values: `11.0pt`, Bold

### 2. Monetary Alignment & Header Inconsistency
- **Current Defect**: In `proforma-invoice.blade.php` (lines 451–452), table headers are centered (`text-align: center;`), but body cells are right-aligned (`text-align: right;`).
- **Recommendation**: Table headers (`<th>`) and table cells (`<td>`) for monetary figures (`Unit Price`, `Line Total`, `Tax`, `Total Payable`) must both be strictly right-aligned (`text-align: right;`) with standard padding (`padding-right: 10px;`) so decimals align cleanly.

### 3. Total Amount Wrapping Prevention
- **Current Defect**: `.totals-grand-num` lacks `white-space: nowrap;`. If a total is large (e.g. `$1,248,590.50 USD`), the currency suffix or decimal fraction can awkwardly wrap to a second line.
- **Recommendation**: Apply `white-space: nowrap;` and `font-variant-numeric: tabular-nums;` to all total labels and monetary values. Set fixed column proportions (`width: 55%;` for labels, `width: 45%;` for amounts).

### 4. Consistent Totals Naming
- **Current Defect**: When tax is 0%, the PI removes `TOTAL PAYABLE AMOUNT:` and labels the final line `MERCHANDISE TOTAL:`. Meanwhile, the CI labels it `TOTAL PAYABLE:`.
- **Recommendation**: Both documents must always prominently display **`TOTAL PAYABLE:`** as the primary bottom line, regardless of whether tax is 0% or positive.

### 5. Page-Break Safety
- **Current Defect**: `commercial-invoice.blade.php` contains zero `page-break-inside: avoid;` directives. A multi-item order can split the totals card or bank details card across page boundaries.
- **Recommendation**: Apply `page-break-inside: avoid;` to:
  - `.totals-card`
  - `.bank-card`
  - `.sig-wrapper`
  - `.meta-strip`
  - `tbody tr` (goods table rows)

---

## Section K: Exact Files Expected to Change

| Layer | File Path | Scope of Required Changes |
| :--- | :--- | :--- |
| **Migrations** | `backend/database/migrations/2026_11_12_000001_add_tax_rate_and_document_snapshot_to_orders_and_quotations.php` | Add `tax_rate` and `document_snapshot` to `orders` and `quotations`. |
| **Models** | `backend/app/Models/Order.php` | Add `tax_rate` and `document_snapshot` to `$fillable` and `$casts`. |
| **Models** | `backend/app/Models/Quotation.php` | Add `tax_rate` and `document_snapshot` to `$fillable` and `$casts`. |
| **Models** | `backend/app/Models/Permission.php` | Register `documents.manage` in `Permission::catalog()`. |
| **Services** | `backend/app/Services/Documents/DocumentHelper.php` | Add helpers for Document Settings and snapshot resolution. |
| **Services** | `backend/app/Services/Documents/ProformaInvoiceService.php` | Consume snapshot/settings; unify tax calculation with CI. |
| **Services** | `backend/app/Services/Documents/CommercialInvoiceService.php` | Remove 0.00 hardcode; apply configured tax rate and render tax row. |
| **Services** | `backend/app/Services/Documents/CommercialPdfArtifactService.php` | Update fingerprint generator to hash `document_snapshot`. |
| **Services** | `backend/app/Services/Order/OrderCalculationService.php` | Replace hardcoded 5% with dynamic `SystemSetting` rate (default 0%). |
| **Controllers** | `backend/app/Http/Controllers/Api/V1/OrderController.php` | Use configured tax rate; store `document_snapshot` during checkout. |
| **Controllers** | `backend/app/Http/Controllers/Api/V1/QuotationController.php` | Replace 0% hardcode with configured tax rate and snapshot. |
| **Controllers** | `backend/app/Http/Controllers/Api/V1/Admin/AdminDocumentSettingsController.php` | New controller for `GET/PUT /api/v1/admin/document-settings`. |
| **Routes** | `backend/routes/api.php` | Register admin document settings routes. |
| **Templates** | `backend/resources/views/pdf/proforma-invoice.blade.php` | Redesign totals card, enforce Helvetica, prevent wrapping. |
| **Templates** | `backend/resources/views/pdf/commercial-invoice.blade.php` | Add tax line, page-break avoidance, right-aligned monetary headers. |
| **Emails** | `backend/resources/views/emails/orders/order-confirmation.blade.php` | Replace hardcoded `(5%)` with dynamic `({$order->tax_rate}%)`. |
| **Emails** | `backend/resources/views/emails/orders/order-confirmation-text.blade.php` | Replace hardcoded `(5%)` with dynamic rate text. |
| **Frontend** | `src/lib/permissions.ts` | Add `DOCUMENT_MANAGE: "documents.manage"`. |
| **Frontend** | `src/components/admin/layout/AdminSidebar.tsx` | Add `Document Management` navigation item under `DOCUMENTS`. |
| **Frontend** | `src/app/ayc/document-management/page.tsx` | New administrative management module page. |
| **CI / CD** | `.github/workflows/deploy-production.yml` | Add document consistency test suites to validation jobs. |

---

## Section L: Testing Matrix

### 1. Arithmetic Unit Tests
- **Zero Tax Default**: Validate `Subtotal: $2,964.00, Discount: $222.30, Tax Rate: 0.00%` $\rightarrow$ `Tax: $0.00, Total Payable: $2,741.70`.
- **Configured 5.00% Tax**: Validate `Subtotal: $2,964.00, Discount: $222.30, Tax Rate: 5.00%` $\rightarrow$ `Tax: $137.09, Total Payable: $2,878.79`.
- **Half-Up Rounding**: Verify odd cent calculations (e.g. `$2,741.71 * 5% = $137.0855` $\rightarrow$ `$137.09`).
- **100% Discount**: Validate `Subtotal: $500.00, Discount: $500.00` $\rightarrow$ `Taxable Base: $0.00, Tax: $0.00, Total: $0.00`.
- **Shipping Exclusion**: Confirm tax does not apply to shipping charges when shipping is added.

### 2. Feature & API Tests
- `GET /api/v1/admin/document-settings`: Verify 200 OK for Super Admin and admins with `documents.manage`.
- `PUT /api/v1/admin/document-settings`: Test validation errors for negative tax rate, tax rate > 100, malformed SWIFT, and numeric account numbers.
- **RBAC Security Guard**: Verify HTTP 403 Forbidden for unauthorized admins and storefront customers.

### 3. PI/CI Consistency & Parity Tests
- Verify that `ProformaInvoiceService` and `CommercialInvoiceService` produce **identical** goods values, discounts, tax amounts, and total payables for the same order.
- Assert that both Blade templates render matching totals lines.

### 4. Historical Snapshot Immutability Tests
- Create an order under Exporter Address A and Bank Account A.
- Mutate `SystemSetting` to Exporter Address B and Bank Account B.
- Regenerate the PDF for Order 1.
- Assert that the regenerated PDF byte stream contains Address A and Account A (0% mutation).

---

## Section M: Remaining Business Decisions

The following policy decisions should be reviewed by the client and financial stakeholders prior to Prompt 2 implementation:

1. **Tax Line Presentation when Rate is 0.00%**:
   - *Option A (Recommended)*: Completely hide the tax line on PI and CI when the configured rate is 0.00% (clean international commercial presentation).
   - *Option B*: Explicitly show `Export Duties & Taxes (0.00%): $0.00` (provides transparent proof of zero-rated export to customs).
2. **Statutory Nomenclature**:
   - Confirm whether the preferred default display label should remain `Export Duties & Taxes`, or be changed to `Value Added Tax (VAT)`, `Commercial Surcharge`, or `Customs Surcharge`.
3. **Grandfathering Historical Orders**:
   - Confirm whether existing orders placed under the legacy 5% code should retain their historical 5% tax amount or be retroactively credited/recalculated. *(Strongly recommend grandfathering historical values via migration backfill)*.
4. **Multi-Currency Bank Account Mapping**:
   - Confirm if orders in EUR, GBP, or BDT should automatically select the corresponding currency bank profile from `bank_profiles`, while defaulting all others to USD.
5. **Shipping Fee Invariant**:
   - Confirm that the Proforma Invoice should continue to strictly exclude shipping charges (arranged separately via WhatsApp), while the Commercial Invoice includes admin-confirmed shipping fees.

---
*End of Audit Report — AYAAN CLOTHING Engineering Team*

