# AYAAN CLOTHING (AYC) — Caching & Performance Architecture

**Document Purpose**: Definitive technical specification for the multi-tier caching architecture, Redis in-memory key-value caching, catalog cache invalidation protocols, disk-based document artifact caching, Nginx edge offloading, and benchmarked performance metrics.
**Audience**: Performance Engineers, Backend Developers, DevOps Operators, Database Administrators.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) running Ubuntu 24.04 LTS, Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Multi-Tier Caching Architecture

To achieve sub-100ms response times for overseas wholesale buyers while minimizing CPU and database utilization on the 8 GB cloud VPS, caching is applied across five distinct layers:

```mermaid
graph TD
    Client["International Buyer Browser"] --> Layer1["Layer 1: Edge & HTTP Reverse Proxy (Nginx 1.24)<br/>- Static chunks: immutable, max-age=31536000<br/>- Uploaded media: max-age=2592000 (30d)<br/>- Gzip compression (level 6)"]

    Layer1 --> Layer2["Layer 2: Next.js 16 Turbopack & App Router<br/>- React Server Component caching<br/>- Static Route Optimization<br/>- Client-side router transition cache"]

    Layer2 --> Layer3["Layer 3: In-Memory Redis 7 (DB 0)<br/>- Catalog listings & category trees<br/>- Store settings & WhatsApp profiles<br/>- Homepage manual product ordering sequence"]

    Layer3 --> Layer4["Layer 4: Filesystem PDF Artifact Cache<br/>- Pre-generated Offer Sheets (/shared/storage/app/public/documents/)<br/>- Order-specific merged PDFs (CommercialPdfArtifactService)"]

    Layer4 --> Layer5[("Layer 5: PostgreSQL 16 Indexed Storage<br/>- B-tree indices on sort_order, status, category_id<br/>- Atomic row-level transaction locks")]
```

---

## 2. In-Memory Redis Caching (`CatalogCacheService`)

All high-frequency read operations are managed through [`CatalogCacheService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Cache/CatalogCacheService.php):

- **Host & Port**: `127.0.0.1:6379` (Database 0)
- **Cache Driver**: PhpRedis extension on PHP 8.4
- **Cached Entities & TTL Windows**:
  - `catalog:categories:tree`: Complete recursive category hierarchy (TTL: 12 hours).
  - `settings:public`: Store contact coordinates, bank routing, and WhatsApp numbers (TTL: 24 hours).
  - `catalog:homepage:featured`: Curated manual sequence of featured products (TTL: 6 hours).
  - `catalog:products:count`: Product count statistics for admin overview (TTL: 1 hour).

### Critical Invalidation Protocol: Catalog Position Reordering
When an administrator modifies manual product positions via the admin Three-Dot Menu (`POST /api/v1/admin/products/reorder`), [`CatalogCacheService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Cache/CatalogCacheService.php) immediately invalidates the entire catalog cache tag:

```php
// In CatalogPersistentReorderController.php
CatalogCacheService::invalidateCatalog();
Cache::forget('catalog:homepage:featured');
```

This guarantees that the public storefront's **Featured Products** section immediately displays the new manual sequence without requiring manual cache flushing or service restarts.

---

## 3. Filesystem Document Artifact Caching

Because generating high-resolution, print-ready PDFs with Dompdf requires 1.5 to 4.0 seconds of CPU processing per document, disk-based artifact caching is employed:

### A. Pre-Generated Product Offer Sheets
- **Storage Path**: `/var/www/ayaan/shared/storage/app/public/documents/{sku}_{fingerprint}.pdf`
- **Pre-Generation Event**: Executed asynchronously upon product publishing via `GenerateProductOfferSheetJob`.
- **Cache Hit Latency**: **~25 ms** (Streams existing file directly via binary read).
- **Performance Gain**: **$\sim 98\%$ reduction in response latency**.

### B. Merged Multi-Product Order PDFs
- **Service**: [`CommercialPdfArtifactService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Documents/CommercialPdfArtifactService.php)
- **Atomic File Writing**: PDFs are written using POSIX atomic rename (`tempnam()` followed by `rename()`), ensuring that concurrent download requests never receive partially rendered files.
- **Pure PHP PDF Merger**: Combines pre-generated product sheets into a single order offer sheet without executing shell binaries or external Ghostscript processes.

---

## 4. Edge HTTP & Nginx Offloading

Nginx 1.24 handles static asset delivery directly from the filesystem, bypassing Node.js and PHP entirely:

```nginx
# Immutable Next.js Compiled Chunks
location /_next/static/ {
    alias /var/www/ayaan/current/.next/static/;
    expires 365d;
    access_log off;
    add_header Cache-Control "public, max-age=31536000, immutable";
}

# Uploaded Media & Documents
location /storage/ {
    alias /var/www/ayaan/shared/storage/app/public/;
    expires 30d;
    access_log off;
    add_header Cache-Control "public, max-age=2592000";
}
```

---

## 5. Benchmarked Production Response Times

*Verified on Hostinger VPS `srv2010990` under live production load:*

| Endpoint / Operation | Cold / Uncached Latency | Warm / Cached Latency | Optimization Mechanism |
| :--- | :---: | :---: | :--- |
| `GET /api/v1/products` (Catalog listing) | ~220 ms | **~38 ms** | Redis key-value cache + B-tree `sort_order` index |
| `GET /api/v1/homepage` | ~280 ms | **~42 ms** | Pre-sorted featured product cache |
| `GET /api/v1/categories` | ~160 ms | **~18 ms** | In-memory recursive tree cache |
| Offer Sheet PDF Download (Single Product) | ~2,800 ms (Dompdf) | **~26 ms** | Pre-generated binary stream |
| Merged Order Offer Sheet (5 Products) | ~8,400 ms (Regen) | **~74 ms** | Pre-generated pure PHP merge |
| Static Chunk Delivery (`/_next/static/*`) | — | **~4 ms** | Nginx kernel `sendfile` |

---

## 6. Cross-Reference Index

- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
- **Product Offer Sheets**: [docs/PRODUCT_OFFER_SHEETS.md](PRODUCT_OFFER_SHEETS.md)
- **Commercial Documents**: [docs/COMMERCIAL_DOCUMENTS.md](COMMERCIAL_DOCUMENTS.md)
- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
