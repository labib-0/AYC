# 09 — Commercial Export Document Engine & Byte Parity

- **Document Purpose**: Authoritative specification of the commercial export document engine (Proforma Invoice, Commercial Invoice, Packing List, and Product Offer Sheet), covering payload schemas, Dompdf Blade templates, disk caching, and the SHA-256 byte-parity delivery guarantee.
- **Audience**: Backend Engineers, Document Designers, Logistics Coordinators, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: Dompdf 2.0.x rendering pipeline, CSS print stylesheets (`@page`), PDF binary hashing, and FPDI/TCPDF merging.

---

## 1. Document Suite Overview & Export Roles

AYAAN CLOTHING produces four standardized commercial export PDF artifacts:

1. **Proforma Invoice (PI)**: Issued immediately upon order placement or quote acceptance. Serves as the buyer's formal contract to initiate international wire transfers (T/T Advance) or Letters of Credit (L/C). Contains factory banking coordinates, declared Incoterms, and net merchandise pricing.
2. **Commercial Invoice (CI)**: Official customs clearance document generated upon payment verification and shipping dispatch. Records settled freight charges and export tax assessments.
3. **Packing List**: Physical freight document detailing carton numbers, carton dimensions, gross/net weights per consignment, and total CBM volume for shipping lines and air forwarders.
4. **Product Offer Sheet**: Canonical 2–3-page product specification brochure containing technical sketches, fabric weave, GSM, carton packaging allocations, and FOB price tiers.

---

## 2. SHA-256 Byte-Parity Delivery Guarantee

To eliminate discrepancies between documents downloaded in browser portals and artifacts transmitted to international customs or attached to transactional emails:

```
                            Document Milestone Event
                       (Payment Approved / Order Created)
                                       |
                                       v
                        +------------------------------+
                        | CommercialPdfService Engine  |
                        | (Dompdf 2.0.x / PHP 8.4)     |
                        +------------------------------+
                                       |
                     Renders & saves immutable PDF to disk
                                       v
            +------------------------------------------------------+
            | Disk Storage: storage/app/documents/{order_id}/      |
            | Canonical Name: AYC-CI-202611-0042.pdf               |
            | Computes: SHA-256 Checksum                           |
            +------------------------------------------------------+
                          /                          \
                         /                            \
            Streamed to Browser             Attached to Transactional Email
       (Same exact file on disk)                (Same exact file on disk)
       SHA-256: 4a8f9c...                      SHA-256: 4a8f9c...
```

### 2.1 Non-Negotiable Invariants
1. **Zero On-The-Fly Dynamic Regeneration**: Once generated at an order milestone, the PDF file is persisted in `storage/app/documents/{order_id}/` and indexed in `order_email_dispatches`.
2. **Byte Parity Verification**: Automated test suites assert that `hash_file('sha256', $downloadedPdf) === hash_file('sha256', $emailedPdf)`.

---

## 3. Commercial Invoice Accounting & Dual-Ledger Settlement

Governed by `CommercialInvoiceService::resolvePaymentAccounting()`.

### 3.1 Financial Accounting Principles
1. **Actual Customer Collectible Balance (AYAAN Internal Ledger)**:
   - Governs `orders.total_amount` and customer portal balance due.
   - **Rule**: Shipping fee is strictly **excluded** from customer collectible balance due in all branches.
   - $\text{Customer Balance Due} = \max(0.00, \text{NMV} + \text{Tax} - \text{Verified Customer Payments})$.
2. **Commercial Invoice Document Settlement (Customs & Accounting Presentation)**:
   - When an administrator confirms a shipping fee, that amount is treated as settled for customs clearance:
   - $\text{CI Total} = \text{NMV} + \text{Tax} + \text{Confirmed Shipping Fee}$.
   - $\text{CI Amount Paid} = \min(\text{CI Total}, \text{Verified Customer Payments} + \text{Confirmed Shipping Fee})$.
   - $\text{CI Balance Due} = \max(0.00, \text{CI Total} - \text{CI Amount Paid})$.
   - **Suppression Rule**: If $\text{CI Balance Due} \le 0.0001$, the Balance Due row is strictly **suppressed** from the rendered PDF and UI.

---

## 4. Dompdf Engine & Print Typography Specification

### 4.1 Page Layout & Margins (`@page`)
All commercial documents render on standard ISO A4 portrait format:
```css
@page {
    margin: 10mm 12mm 12mm 12mm;
    size: a4 portrait;
}
* {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
}
body {
    font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
    font-size: 8pt;
    color: #1e293b;
    line-height: 1.35;
    background: #ffffff;
}
```

### 4.2 Dompdf Operational Settings (`config/dompdf.php`)
- `isRemoteEnabled`: `false` (All embedded images, logos, and QR codes must use absolute local disk paths `file:///...` or base64 data URIs).
- `defaultFont`: `'Helvetica'` or `'DejaVu Sans'`.
- `dpi`: `96` or `150`.
- `isHtml5ParserEnabled`: `true`.

### 4.3 Visual Structure & Layout Components
- **Navy Corporate Header (`.header-banner`)**: `#0f172a` background, `#ffffff` company title (`15pt bold`), `#10b981` document title badge (`13pt bold`).
- **Party Cards (`.parties-grid`)**: Two-column layout (50% Shipper / Factory, 50% Consignee / Buyer).
- **Line Items Table (`.items-table`)**: Striped rows (`#f8fafc`), `#0f172a` table header text, mono-spaced font for SKUs and currency values.
- **Financial Summary Grid (`.summary-section`)**: Two columns: Left (58% Beneficiary Wire Instructions and Amount in Words), Right (42% Goods Value, Discounts, Shipping, Tax, Total Payable, Amount Paid, and Balance Due).

---

## 5. Document Data Contract (JSON Payload Structure)

The Blade templates consume a structured dictionary `$doc` passed from the respective service:

```json
{
  "title": "COMMERCIAL INVOICE",
  "doc_number": "AYC-CI-202611-0042",
  "date": "2026-11-15",
  "order_number": "AYC-ORD-202611-0042",
  "currency": "USD",
  "shipper": {
    "company_name": "Ayaan Clothing Ltd.",
    "factory_address": "House #12, Road #4, Sector #3, Uttara, Dhaka-1230, Bangladesh",
    "phone": "+880 1620-853502",
    "email": "orders@ayaanclothing.com",
    "tin": "123456789012",
    "bin": "001234567-0101",
    "bgmea_reg": "BGMEA-9876"
  },
  "consignee": {
    "company_name": "Global Apparel Wholesale LLC",
    "contact_person": "Alexander Vance",
    "address": "742 Evergreen Terrace, Suite 400, Springfield, OR 97477, United States",
    "phone": "+1 (555) 438-9921",
    "email": "alex.vance@globalapparel.com",
    "tax_id": "US-849201923"
  },
  "shipment": {
    "port_of_loading": "Chattogram (Chittagong) Seaport / DAC Airport",
    "port_of_discharge": "Los Angeles Port, USA",
    "carrier": "Buyer Arranged Forwarder",
    "incoterms": "FOB Dhaka",
    "total_cartons": 20,
    "gross_weight_kg": 290.0,
    "net_weight_kg": 270.0,
    "total_cbm": 1.6800,
    "total_cbm_formatted": "1.6800 m³"
  },
  "items": [
    {
      "item_number": 1,
      "style_name": "Men's Premium Cotton Pique Polo Shirt",
      "sku": "AYC-POLO-NVY-XL",
      "color": "Navy Blue",
      "size": "XL",
      "quantity": 1000,
      "unit_price": 4.8655,
      "total_price": 4865.50
    }
  ],
  "financials": {
    "subtotal": 4865.50,
    "discount_amount": 0.00,
    "shipping_charge": 180.00,
    "tax_amount": 0.00,
    "grand_total": 5045.50,
    "paid_amount": 5045.50,
    "balance_due": 0.00,
    "amount_in_words": "US Dollars Five Thousand Forty-Five and 50/100 Only"
  },
  "payment_details": {
    "payment_method": "Bank Wire Transfer (T/T Advance)",
    "payment_status": "PAID",
    "transaction_id": "TT-DAC-998821"
  },
  "bank_details": {
    "bank_name": "Eastern Bank PLC",
    "branch": "Uttara Branch, Dhaka, Bangladesh",
    "account_name": "Ayaan Clothing Ltd.",
    "account_number": "1041060000000",
    "swift_code": "EBLBLBDDXXX",
    "routing_number": "090264173"
  }
}
```

---

## Source files
- `/tmp/ayc-deployed/backend/app/Services/Documents/ProformaInvoiceService.php`
- `/tmp/ayc-deployed/backend/app/Services/Documents/CommercialInvoiceService.php`
- `/tmp/ayc-deployed/backend/app/Services/Documents/PackingListService.php`
- `/tmp/ayc-deployed/backend/resources/views/pdf/layouts/document.blade.php`
- `/tmp/ayc-deployed/backend/resources/views/pdf/commercial-invoice.blade.php`

## Evidence
- Inspected `CommercialInvoiceService::resolvePaymentAccounting()` verifying dual-ledger settlement and balance due suppression.
- Inspected Blade layout `resources/views/pdf/layouts/document.blade.php` verifying ISO A4 print CSS.
