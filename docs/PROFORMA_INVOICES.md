# AYAAN CLOTHING (AYC) — Proforma Invoice (PI) Architecture

**Document Purpose**: Detailed technical specification for order-specific Proforma Invoice (PI) generation, export banking remittance coordinates, commercial calculation rules, disk persistence, and transactional email attachment parity.
**Audience**: Financial Accountants, Backend Engineers, Export Operations Officers, Billing Developers, and QA Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Domain Scope & Separation from Product Offer Sheets

A fundamental architectural distinction exists between **Product Offer Sheets** and **Proforma Invoices (PI)**:

| Architectural Attribute | Product Offer Sheet (`OFFER_SHEET`) | Proforma Invoice (`PROFORMA_INVOICE`) |
| :--- | :--- | :--- |
| **Domain Scope** | Generic product presentation & catalog specifications | Order-specific legal billing & commercial export contract |
| **Target Entity** | Catalog Product (Shared across all buyers) | Specific Customer Order (`orders` table) |
| **Buyer Personalization**| Shared catalog content (Not personalized) | Contains buyer company name, destination port, consignee tax ID |
| **Financial Details** | Base price & wholesale volume tier curves | Exact quantities, snapshot prices, discounts, freight, grand total |
| **Banking Coordinates** | General company contacts only | Authoritative international SWIFT / IBAN remittance coordinates |
| **Generation Lifecycle**| Pre-generated once upon product publishing | Generated upon order placement; updated only if order changes |
| **Canonical Service** | [`ProductOfferSheetService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProductOfferSheetService.php) | [`ProformaInvoiceService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/ProformaInvoiceService.php) |
| **Storage Location** | `/var/www/ayaan/shared/storage/app/product_offer_sheets/` | `/var/www/ayaan/shared/storage/app/documents_cache/order_{id}/` |

> [!IMPORTANT]
> **Maintainer Rule**: Never replace the Proforma Invoice with a generic product Offer Sheet or merge PI generation into the product-level Offer Sheet generator. The PI is an order-specific financial document required by international customs and banking authorities.

---

## 2. Proforma Invoice Generation Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Customer / Email Worker
    participant API as OrderController / Job
    participant PISvc as ProformaInvoiceService
    participant ArtifactSvc as CommercialPdfArtifactService
    participant Helper as DocumentHelper
    participant Disk as /shared/storage/app/documents_cache/order_{id}/

    Buyer->>API: Request PI (Download or Email Attachment)
    API->>PISvc: generateForOrder($order)
    PISvc->>PISvc: Extract consignee, items, quantities, pricing snapshot & banking details
    PISvc-->>API: Returns $docPayload (structured JSON data)

    API->>ArtifactSvc: getOrGenerateForOrder($order, 'PROFORMA_INVOICE', $docPayload)
    ArtifactSvc->>ArtifactSvc: Compute order fingerprint (order_id, updated_at, total, items)

    alt Valid Cached Artifact Exists on Disk
        ArtifactSvc->>Disk: Check PROFORMA_INVOICE_{fingerprint}.pdf
        Disk-->>ArtifactSvc: Return cached binary (is_hit: true)
    else Missing or Stale Artifact
        ArtifactSvc->>Helper: Render PI Blade Template via Dompdf 3.1.6
        Helper-->>ArtifactSvc: Raw PDF Binary
        ArtifactSvc->>Disk: Persist atomically to PROFORMA_INVOICE_{fingerprint}.pdf
    end

    ArtifactSvc-->>API: array{content, filename, is_hit, hash}
    API-->>Buyer: Stream PDF Binary / Attach to Outgoing Email (100% Byte Parity)
```

---

## 3. Core Data Elements & Calculation Rules

The Proforma Invoice payload is constructed by `ProformaInvoiceService::generateForOrder($order)`:

### A. Document Header & Identification
* **Document Title**: `PROFORMA INVOICE`
* **Invoice Number**: Formatted as `AYC_PI_{order_number}.pdf` (e.g. `AYC_PI_AYC-ORD-2026-0482.pdf`).
* **Issue Date**: Date of order placement (`orders.created_at`).
* **Payment Terms**: 100% T/T Advance wire transfer or confirmed Letter of Credit (L/C).

### B. Consignee & Shipping Profile
* **Consignee Information**: Company name, contact person, street address, city, country, contact email, and telephone.
* **Consignee Tax / VAT ID**: Export tax identifier (e.g. European VAT number or US EIN).
* **Destination Port**: International port code (e.g. `DEHAM` for Hamburg, `USLAX` for Los Angeles, `JPOSA` for Osaka).
* **Mode of Transport**: Air Freight, Sea Cargo, or Ex-Factory handover.

### C. Financial Table & Price Curves
1. **Line Items**:
   - Itemized table detailing SKU, Product Title, Package Assortment Curve, Quantity Ordered (units and cartons), Unit Price, and Line Total.
2. **Subtotal**: Exact sum of line item totals.
3. **Volume Discount**: Coupon or volume deduction (if applicable).
4. **Estimated Freight / Shipping**: Carrier quote or freight arrangement fees.
5. **Grand Total**: Net payable balance in USD (`$`).

### D. Authoritative International Banking Coordinates
The footer of every Proforma Invoice contains official bank coordinates for SWIFT wire remittance:
* **Beneficiary Name**: `AYAAN CLOTHING`
* **Bank Name**: `Eastern Bank PLC`
* **Branch**: `Uttara Branch, Sector 3, Dhaka, Bangladesh`
* **Account Number**: `104XXXXXXXXXX`
* **SWIFT Code**: `EBLBBDDH`
* **Routing Number**: `09026XXXX`
* **Currency**: `USD ($)`

---

## 4. Download Entry Points & SHA-256 Byte Parity

### A. Immediate Post-Checkout Access
Upon successful checkout submission, [`OrderPlacedModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/OrderPlacedModal.tsx) displays instant download buttons:
- **Download Proforma Invoice (PI)**: Triggers `GET /api/v1/orders/{orderId}/documents/proforma-invoice/pdf`.
- **Download Combined Offer Sheet**: Triggers `GET /api/v1/orders/{orderId}/documents/offer-sheet/pdf`.

### B. Customer Dashboard Access
In [`src/app/dashboard/orders/[id]/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/dashboard/orders/[id]/page.tsx) and the Document Center, buyers can retrieve invoices at any time.

### C. 100% SHA-256 Byte Parity Guarantee
All generated PDF artifacts are written atomically to `/var/www/ayaan/shared/storage/app/documents_cache/order_{id}/` using `tempnam` and `rename`. Both the direct browser stream and the transactional confirmation email attachment read from this exact same file, guaranteeing 100% cryptographic SHA-256 parity.

---

## 5. Related Architecture Documents

* **[`COMMERCIAL_DOCUMENTS.md`](COMMERCIAL_DOCUMENTS.md)**: International trade documents overview and legal lifecycles.
* **[`PRODUCT_OFFER_SHEETS.md`](PRODUCT_OFFER_SHEETS.md)**: Canonical Offer Sheet pre-generation and merging architecture.
* **[`DOCUMENT_STORAGE_AND_DELIVERY.md`](DOCUMENT_STORAGE_AND_DELIVERY.md)**: Persistent storage paths, atomic file writes, and SHA-256 byte parity.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: Checkout pipeline and order states.
