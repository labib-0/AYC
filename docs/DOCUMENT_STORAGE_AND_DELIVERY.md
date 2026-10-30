# AYAAN CLOTHING (AYC) — Document Storage & Delivery Architecture

**Document Purpose**: Detailed technical specification for persistent shared filesystem layout, atomic file writes, fast-path cache validation, delivery mechanisms, and the 100% SHA-256 byte parity guarantee between web downloads and transactional email attachments.
**Audience**: DevOps Engineers, Storage Administrators, Backend Engineers, Security Auditors, and Site Reliability Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Physical Shared Storage Hierarchy

In the single-pointer shared-release architecture, all persistent media, PDFs, and uploaded customer receipts reside in the persistent directory `/var/www/ayaan/shared/storage/app/`, which is symlinked into each versioned release directory:

```text
/var/www/ayaan/shared/storage/app/
├── product_offer_sheets/         # Pre-generated canonical product Offer Sheets
│   └── {product_id}/             # Directory per product
│       └── AYC_Offer_Sheet_{SKU}_{fingerprint}.pdf  # Compressed PDFs (<=1.5 MB)
├── documents_cache/              # Order-specific commercial document artifacts
│   └── order_{id}/               # Isolated per order ID
│       ├── COMBINED_OFFER_SHEET_{order_num}_{fingerprint}.pdf # Merged order Offer Sheet
│       ├── PROFORMA_INVOICE_{order_num}_{fingerprint}.pdf     # Order Proforma Invoice (PI)
│       ├── COMMERCIAL_INVOICE_{order_num}_{fingerprint}.pdf   # Confirmed Commercial Invoice (CI)
│       └── PACKING_LIST_{order_num}_{fingerprint}.pdf         # Export Packing List (PL)
├── public/                       # Publicly accessible via Nginx /storage/ alias
│   ├── products/                 # High-resolution & optimized WebP garment imagery
│   ├── brands/                   # Brand logos and vector graphics
│   └── order-receipts/           # Scanned customer wire transfer receipts (WebP / JPG)
└── temp/                         # Temporary working directory for atomic PDF writes
```

### Directory Ownership & Permission Standards
* **Ownership**: `ayaan:ayaan` (or `www-data:ayaan` for web-writable directories).
* **Permissions**:
  - Directories: `chmod 775`
  - PDF & Image Files: `chmod 664`
* **Nginx Static Alias**:
  ```nginx
  location /storage/ {
      alias /var/www/ayaan/shared/storage/app/public/;
      expires 30d;
      add_header Cache-Control "public, no-transform";
      try_files $uri =404;
  }
  ```

---

## 2. Atomic File Persistence Pattern

To prevent partial reads, race conditions, or corrupted PDF downloads when multiple requests hit the server concurrently, all document services write files **atomically**:

```mermaid
graph LR
    Generate["Generate PDF Binary in Memory"] --> TempFile["Write to unique temp file<br/>temp/artifact_XXXXXX.tmp"]
    TempFile --> Validate["Header/Footer Sanity Check<br/>str_starts_with(%PDF-) && str_contains(%%EOF)"]
    Validate -- Valid --> AtomicRename["Atomic Rename (rename())<br/>Moves directly to final destination"]
    Validate -- Invalid --> Abort["Delete temp file & throw exception"]
    AtomicRename --> FinalFile["documents_cache/order_{id}/{docType}_{hash}.pdf"]
```

### Implementation Pattern ([`CommercialPdfArtifactService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialPdfArtifactService.php)):
```php
$tempDir = storage_path('app/temp');
if (!is_dir($tempDir)) {
    mkdir($tempDir, 0775, true);
}

$tempPath = tempnam($tempDir, 'ayc_art_');
file_put_contents($tempPath, $pdfContent);

// Sanity validation: must be valid PDF format
if (!str_starts_with($pdfContent, '%PDF-') || !str_contains($pdfContent, '%%EOF')) {
    @unlink($tempPath);
    throw new RuntimeException("Generated PDF failed standard header/footer integrity validation.");
}

$destinationPath = storage_path("app/{$finalRelativePath}");
$destinationDir = dirname($destinationPath);
if (!is_dir($destinationDir)) {
    mkdir($destinationDir, 0775, true);
}

// Atomic filesystem rename guarantees zero partially-written files
rename($tempPath, $destinationPath);
chmod($destinationPath, 0664);
```

---

## 3. Fast-Path Cache Verification & Streaming

When a document download endpoint is invoked:
1. The service calculates the deterministic content fingerprint from the order/product state.
2. Checks whether `$destinationPath` exists on disk.
3. If present:
   - Validates that file size $> 0$.
   - Validates that header starts with `%PDF-` and trailer contains `%%EOF`.
   - Returns cached binary immediately with header `X-PDF-Cache: HIT`.
4. If missing:
   - Triggers Dompdf rendering or `PdfMergerService` assembly.
   - Atomically persists the artifact to disk.
   - Returns binary with header `X-PDF-Cache: MISS`.
5. **Performance Metric**: Cached retrievals stream in **~20 ms – 50 ms**, eliminating server rendering load during peak traffic.

---

## 4. The 100% SHA-256 Byte Parity Guarantee

A non-negotiable architectural invariant is that a customer downloading a document from the web portal receives the **exact same byte sequence** that is attached to their transactional confirmation email:

```mermaid
graph TD
    OrderCreated["Customer Checkout Completed"] --> CreateArtifact["Generate & Atomically Cache Artifact<br/>documents_cache/order_{id}/PROFORMA_INVOICE_{hash}.pdf"]

    CreateArtifact --> WebStream["Browser Download<br/>GET /orders/{id}/documents/proforma-invoice/pdf<br/>Streams exact disk file"]
    CreateArtifact --> EmailJob["SendOrderConfirmationEmailJob<br/>Queue Worker reads exact disk file<br/>Attaches to outgoing email"]

    WebStream --> ByteCheck["Cryptographic Verification: SHA-256 (Web) === SHA-256 (Email)"]
    EmailJob --> ByteCheck
    ByteCheck --> Verified["100% SHA-256 Byte Parity Verified!"]
```

### Verification Test Suite:
The feature test `tests/Feature/Documents/CommercialDocumentParityTest.php` asserts:
```php
$diskBytes = file_get_contents($cachedPdfPath);
$webDownloadBytes = $response->getContent();
$emailAttachmentBytes = $mailable->rawAttachments[0]['data'];

$this->assertEquals(hash('sha256', $diskBytes), hash('sha256', $webDownloadBytes));
$this->assertEquals(hash('sha256', $diskBytes), hash('sha256', $emailAttachmentBytes));
```

---

## 5. Related Architecture Documents

* **[`COMMERCIAL_DOCUMENTS.md`](COMMERCIAL_DOCUMENTS.md)**: International trade documents overview and legal lifecycles.
* **[`PRODUCT_OFFER_SHEETS.md`](PRODUCT_OFFER_SHEETS.md)**: Canonical Offer Sheet pre-generation and merging architecture.
* **[`PROFORMA_INVOICES.md`](PROFORMA_INVOICES.md)**: Order-specific Proforma Invoice generation and banking details.
* **[`BACKUP_AND_RECOVERY.md`](BACKUP_AND_RECOVERY.md)**: Persistent storage backup and disaster recovery procedures.
