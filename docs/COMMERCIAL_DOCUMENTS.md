# AYAAN CLOTHING (AYC) — Commercial Export Trade Documents

**Document Purpose**: Comprehensive architectural specification for official B2B international export trade documents (Offer Sheets, Proforma Invoices, Commercial Invoices, Packing Lists), document lifecycles, and layout standards.
**Audience**: International Trade Specialists, Backend Developers, Financial Auditors, Legal Compliance Officers, and Technical Architects.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Trade Documents Matrix & Lifecycle

AYAAN CLOTHING issues four authoritative commercial trade documents complying with international apparel export standards and banking requirements:

| Document Type | Code Identifier | Target Scope | Availability Stage | Gating / Authorization Rule | Primary Service | Storage Location |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Product Offer Sheet** | `OFFER_SHEET` | Individual Product & Merged Order | Instant (Pre-generated) | Public (Catalog) / Owner (Order) | `ProductOfferSheetService` | `/var/www/ayaan/shared/storage/app/product_offer_sheets/` |
| **Proforma Invoice** | `PROFORMA_INVOICE` | Specific Placed Order | Upon Order Placement | Customer Owner or Admin | `ProformaInvoiceService` | `/var/www/ayaan/shared/storage/app/documents_cache/` |
| **Commercial Invoice** | `COMMERCIAL_INVOICE` | Specific Placed Order | After Payment Confirmation | **Gated**: Requires `payment_status = 'paid'` | `CommercialInvoiceService` | `/var/www/ayaan/shared/storage/app/documents_cache/` |
| **Export Packing List**| `PACKING_LIST` | Specific Placed Order | After Payment Confirmation | **Gated**: Requires `payment_status = 'paid'` | `CommercialInvoiceService` | `/var/www/ayaan/shared/storage/app/documents_cache/` |

```mermaid
stateDiagram-v2
    [*] --> OFFER_SHEET: Catalog Published (Pre-generated & Cached)
    OFFER_SHEET --> PROFORMA_INVOICE: Customer Completes Checkout (Order Created)
    PROFORMA_INVOICE --> COMMERCIAL_INVOICE: Finance Verifies Wire Transfer (payment_status = 'paid')
    PROFORMA_INVOICE --> PACKING_LIST: Warehouse Packs Cargo (fulfillment_status = 'fulfilled')
```

---

## 2. Document Purpose & Data Elements

### A. Product Offer Sheet (`OFFER_SHEET`)
* **Purpose**: Comprehensive commercial presentation of garments for buyer review and purchase approval prior to order commitment.
* **Core Elements**: Product title, commercial product ID (`AYC-2026-XXXX`), SKU, brand logo, multi-angle photography, fabric composition, GSM, wash care instructions, packaging ratios, MOQ, 3-tier wholesale pricing table, exporter contact details, and standard commercial export terms.
* **Lifecycle**: Pre-generated and cached per product ($\le 1.5$ MB target, 2.0 MB hard limit); dynamically merged in order item sequence for multi-product orders.

### B. Proforma Invoice (`PROFORMA_INVOICE`)
* **Purpose**: Preliminary commercial bill used by international buyers to obtain import permits, open Letters of Credit (L/C), or initiate SWIFT telegraphic transfers (T/T).
* **Core Elements**: Unique PI number (`AYC_PI_{number}.pdf`), order creation date, consignee name/company, destination port, transport mode (Air/Sea/Manual), itemized unit pricing, shipping freight, discounts, grand total, and exporter banking remittance coordinates.

### C. Commercial Invoice (`COMMERCIAL_INVOICE`)
* **Purpose**: Authoritative legal customs document accompanying the physical shipment for international customs clearance, duty assessment, and foreign exchange reporting.
* **Core Elements**: Commercial Invoice number (`AYC_CI_{number}.pdf`), Harmonized System (HS) export tariff codes, country of origin (Bangladesh), confirmed payment reference, and port of lading / discharge.
* **Gating**: Strictly gated. If an unverified or unpaid order requests a Commercial Invoice, the API returns HTTP 403.

### D. Export Packing List (`PACKING_LIST`)
* **Purpose**: Physical cargo breakdown for freight forwarders, shipping lines, and port customs inspectors.
* **Core Elements**: Carton-by-carton breakdown, size ratio breakdown per carton, total carton count, gross weight (kg), net weight (kg), and total cubic meters (CBM).

---

## 3. Architecture & Service Hierarchy

Document processing is divided into dedicated specialized services:

```mermaid
graph TD
    API["OrderController / ProductController"]

    subgraph Services ["Document Service Architecture"]
        ProductOfferSheetSvc["ProductOfferSheetService<br/>Pre-generation, size enforcement, order merge"]
        PdfMergerSvc["PdfMergerService<br/>Pure PHP multi-product PDF combining"]
        PISvc["ProformaInvoiceService<br/>Order-specific PI generation"]
        CISvc["CommercialInvoiceService<br/>Customs CI & Packing Lists"]
        ArtifactSvc["CommercialPdfArtifactService<br/>Order-level disk caching & byte parity"]
        Helper["DocumentHelper<br/>Company profile, bank coordinates, Dompdf config"]
    end

    API --> ProductOfferSheetSvc
    API --> PISvc
    API --> CISvc

    ProductOfferSheetSvc --> PdfMergerSvc
    PISvc --> ArtifactSvc
    CISvc --> ArtifactSvc
    ProductOfferSheetSvc --> Helper
    PISvc --> Helper
    CISvc --> Helper
```

---

## 4. PDF Layout & Formatting Standards

PDF rendering is powered by **Dompdf 3.1.6** on the backend, built to strictly match the approved AYAAN CLOTHING visual standards:

1. **Page Geometry**: Standard ISO A4 format (`210mm x 297mm`, `595.28pt x 841.89pt`) in portrait orientation with consistent 12mm–14mm margins and a subtle outer border outline.
2. **Typography**: Clean, professional system fonts (`Helvetica`, `Arial`, `sans-serif`) with strict line-height and font-size hierarchies.
3. **Image Fitting**: Garment photos are processed via Intervention Image with WebP/JPEG transcoding, maintaining native aspect ratios without stretching or distortion.
4. **Byte Parity Guarantee**: All generated PDF artifacts are written atomically to shared persistent storage (`/var/www/ayaan/shared/storage/app/`) using `tempnam` and `rename`. When a customer downloads a document in the browser, the exact byte-for-byte artifact is served that is also attached to their transactional confirmation email.

---

## 5. Related Architecture Documents

* **[`PRODUCT_OFFER_SHEETS.md`](PRODUCT_OFFER_SHEETS.md)**: Product Offer Sheet pre-generation, compression, and pure PHP merger.
* **[`PROFORMA_INVOICES.md`](PROFORMA_INVOICES.md)**: Order-specific Proforma Invoice generation and banking details.
* **[`DOCUMENT_STORAGE_AND_DELIVERY.md`](DOCUMENT_STORAGE_AND_DELIVERY.md)**: Persistent storage paths, atomic file writes, and SHA-256 byte parity.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: Checkout pipeline and order states.
