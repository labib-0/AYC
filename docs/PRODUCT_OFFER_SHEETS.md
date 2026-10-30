# AYAAN CLOTHING (AYC) — Product Offer Sheet Architecture

**Document Purpose**: Definitive technical specification for the canonical Product Offer Sheet system: pre-generation lifecycle, compression thresholds ($\le 1.5$ MB target, 2.0 MB maximum), fingerprint invalidation, pure PHP PDF merging, persistent shared storage, and download entry points.
**Audience**: Backend Engineers, DevOps Engineers, Catalog Managers, QA Automation Engineers, and Technical Architects.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Architectural Motivation & Strategy

Historical implementations rendered product Offer Sheets on-demand during customer requests or order placement. This caused three severe production bottlenecks:
1. High CPU and memory spikes on PHP-FPM when multiple buyers requested PDFs simultaneously.
2. Uncompressed image payloads resulting in 5–15 MB PDFs that failed transactional email delivery.
3. Layout discrepancies between client-side `jsPDF` renderers and backend templates.

The current production architecture resolves these challenges through **asynchronous pre-generation, rigorous image compression, deterministic artifact caching in shared storage, and pure PHP PDF merging**:

```mermaid
graph TD
    CatalogPublish["Product Published / Updated"] --> DispatchJob["Dispatch GenerateProductOfferSheetJob<br/>Queue: default (Supervisor ayaan-worker)"]

    subgraph PreGeneration ["Pre-Generation Pipeline"]
        DispatchJob --> Fingerprint["Compute Deterministic Fingerprint<br/>(Specs, Pricing, Brand Logo, Gallery Checksums)"]
        Fingerprint --> Render["Dompdf 3.1.6 Rendering<br/>RGB JPEG Transcoded Images (Max 1200px)"]
        Render --> ValidateSize{"Validate File Size<br/>Target <= 1.5 MB, Hard Limit <= 2.0 MB"}
        ValidateSize -- Pass --> Persist["Persist to /var/www/ayaan/shared/storage/app/product_offer_sheets/<br/>Update product_offer_sheets (status: ready)"]
        ValidateSize -- Fail --> CompressRetry["Aggressive image re-compression & retry"]
    end

    subgraph ServingLayer ["Serving & Assembly Tier"]
        SingleReq["Single Product Download<br/>GET /products/{id}/offer-sheet/pdf"] --> DirectServe["Serve Pre-Generated PDF Binary<br/>(Cache Hit: ~20-50 ms)"]

        OrderReq["Order Download / Email Attachment<br/>GET /orders/{id}/documents/offer-sheet/pdf"] --> OrderMerge["ProductOfferSheetService::getOrGenerateForOrder()<br/>Fetch pre-generated PDF for each order item"]
        OrderMerge --> PurePhpMerger["PdfMergerService::merge()<br/>Pure PHP recombining in order sequence"]
        PurePhpMerger --> CacheOrderDoc["Cache order merged PDF in documents_cache/"]
        CacheOrderDoc --> StreamResp["Stream to Browser / Attach to Email<br/>(100% SHA-256 Byte Parity)"]
    end

    Persist --> DirectServe
    Persist --> OrderMerge
```

---

## 2. Pre-Generation & Publication Lifecycle

Individual product Offer Sheets are generated and cached once when a product is published or modified:

### A. Database Registry (`product_offer_sheets` table)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | `bigint PK` | Primary key |
| `product_id` | `bigint FK -> products.id` | Foreign key referencing the parent product |
| `sku` | `varchar` | Authoritative product SKU |
| `status` | `varchar` | Generation status: `pending`, `processing`, `ready`, `failed` |
| `fingerprint` | `varchar` | Deterministic SHA-256 data fingerprint |
| `file_path` | `varchar` | Relative disk storage path (`product_offer_sheets/...`) |
| `filename` | `varchar` | Canonical download filename (`AYC_Offer_Sheet_{SKU}.pdf`) |
| `filesize_bytes` | `integer` | Exact file size in bytes |
| `checksum_sha256` | `varchar` | Cryptographic SHA-256 hash of PDF binary |
| `page_count` | `integer` | Number of rendered pages (typically 2 or 3 pages) |
| `generated_at` | `timestamp`| Timestamp of generation completion |

### B. Background Execution (`GenerateProductOfferSheetJob`)
* **Queue**: `default` processed by Supervisor daemon `ayaan-worker`.
* **Retry Strategy**: 3 attempts with exponential backoff (`[30, 90, 180]` seconds).
* **Execution Boundary**: Dispatched inside `DB::afterCommit()` to guarantee that all product attributes and media uploads are committed before rendering begins.

### C. Artisan CLI Command
To warm or regenerate the entire catalog via terminal:
```bash
# Pre-generate all published products
php artisan ayaan:pregenerate-offer-sheets

# Force regeneration of a specific product by SKU or ID
php artisan ayaan:pregenerate-offer-sheets --product=AYC-2026-0101 --force
```

---

## 3. Strict Compression Engine ($\le 1.5$ MB Target, 2.0 MB Hard Limit)

To guarantee deliverability via SMTP attachments across corporate email gateways (e.g. Outlook, Gmail, corporate firewalls), product Offer Sheets must strictly comply with size caps:

1. **Resolution Downsampling**: High-resolution catalog imagery (often 4000x3000px raw uploads) is downsampled via Intervention Image to a maximum width of 1200px at 72 DPI.
2. **Quality Tuning**: Images are converted to RGB JPEG format with an initial quality factor of 82%.
3. **Automated Re-Compression Loop**:
   - If the compiled PDF exceeds 1.5 MB, the generator automatically re-compresses images at quality 70% and scales maximum dimensions to 960px.
   - If the binary still exceeds 2.0 MB, it scales to 800px at quality 60%.
   - In production, over 98% of generated Offer Sheets achieve sizes between 450 KB and 1.2 MB.

---

## 4. Pure PHP PDF Merger Engine (`PdfMergerService`)

When an order contains multiple products, their pre-generated Offer Sheets must be merged into a single download document:

* **Implementation**: [`App\Services\Documents\PdfMergerService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/PdfMergerService.php).
* **Zero External Binary Dependencies**: Operates entirely within PHP userland without requiring `pdftk`, `ghostscript`, or `qpdf` command-line binaries.
* **Resource Isolation**: Reads the PDF object dictionary, renumbers object IDs sequentially, and preserves independent `/Resources` subtrees for each document. This prevents font, XObject, and image identifier collisions across pages.
* **Deterministic Sequencing**: Order items are merged in the exact order specified by the buyer in the cart, guaranteeing that item 1 appears on pages 1–2, item 2 appears on pages 3–4, etc.

---

## 5. Storage Hierarchy & SHA-256 Byte Parity

All generated PDFs reside in the persistent shared storage directory:
```text
/var/www/ayaan/shared/storage/app/
├── product_offer_sheets/
│   └── {product_id}/
│       └── AYC_Offer_Sheet_{SKU}_{fingerprint}.pdf
└── documents_cache/
    └── order_{order_id}/
        └── COMBINED_OFFER_SHEET_AYC-ORD-2026-0482_{fingerprint}.pdf
```

### 100% SHA-256 Byte Parity Guarantee
When an order is created, the merged Offer Sheet is saved into `documents_cache/order_{id}/`. Both the direct customer browser download stream (`GET /api/v1/orders/{id}/documents/offer-sheet/pdf`) and the attachment in `SendOrderConfirmationEmailJob` read from this **exact same disk file**, guaranteeing 100% SHA-256 cryptographic parity between browser and email copies.

---

## 6. Related Documentation

* **[`COMMERCIAL_DOCUMENTS.md`](COMMERCIAL_DOCUMENTS.md)**: International trade documents overview and legal lifecycles.
* **[`PROFORMA_INVOICES.md`](PROFORMA_INVOICES.md)**: Order-specific Proforma Invoice generation and banking details.
* **[`DOCUMENT_STORAGE_AND_DELIVERY.md`](DOCUMENT_STORAGE_AND_DELIVERY.md)**: Persistent storage paths, atomic file writes, and SHA-256 byte parity.
