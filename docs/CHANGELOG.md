# AYAAN CLOTHING (AYC) — Architectural Changelog

**Document Purpose**: Chronological record of major architectural transformations, feature releases, database migrations, security hardening, and production baselines.
**Audience**: All Engineering and Product Stakeholders.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`), Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## [Release 20261030_114500_33758b2] — 2026-10-30 (Current Baseline)

### Automated GitHub Actions Deployment & CI Reliability Hardening
* **Tri-Tier CI/CD Pipeline & Gating**: Hardened `.github/workflows/deploy-production.yml` with tri-tier separation: parallel frontend and backend validation jobs run on pushes to `main`, `backend-development`, and pull requests. Full-stack Hostinger VPS deployment executes on `main` **only** when both validation jobs pass AND the repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true` is set. If unset or false, deployment is safely skipped.
* **Secondary Branch Guard**: Configured `backend-development` and pull requests to strictly execute validation checks only with zero production deployment capability.
* **Manual Dispatch Authorization**: Manual redeployment via `workflow_dispatch` requires explicit parameter authorization (`enable_deployment: true`) targeting branch `main`.
* **Backend Test Isolation**: Fixed PostgreSQL test fixture contamination in `CatalogPersistentReorderingTest.php` by strictly enforcing transaction rollbacks and resetting manual positions.
* **Zero Discrepancy Verification**: Verified clean, green CI runs (`41050497682` and `41050497471`) and live production deployment smoke tests.

---

## [Release 20261030_091500] — 2026-10-30

### Storefront Featured Products Ordering Synchronization
* **Storefront Ordering Alignment**: Resolved production ordering discrepancy by aligning public storefront Featured Products queries (`HomepageController.php`, `ProductController.php`, `products.ts`) to strictly follow admin manual sequence (`sort_order ASC`).
* **Pinned Priority Invariant**: Pinned products maintain top display priority while strictly preserving their relative manual sort order.
* **Automated Cache Invalidation**: Configured `CatalogCacheService::invalidateCatalog()` to automatically purge cached homepage featured product listings upon saving order positions in the admin portal.

---

## [Release 20261030_071000] — 2026-10-30

### Product Serial Number Column & Three-Dot Menu Position Sorting
* **Dedicated Serial No. Column**: Added `Serial No.` column immediately following checkboxes in `ProductTable.tsx` and `ProductTableRow.tsx`. Displays natural numbers (`1, 2, 3...`) reflecting complete catalog manual order.
* **Filter & Search Resilience**: Serial numbers remain stable and continuous during live searches, brand filters, status filters, and page refreshes.
* **Three-Dot Menu Sort Action**: Position sorting UI is exclusively accessible via the row action menu item **"Sort"**, opening `ProductSortModal.tsx`.
* **Backend Reordering API**: Deployed `POST /api/v1/admin/products/reorder` supporting atomic batch position updates without modifying business metadata.

---

## [Release 20261030_020000] — 2026-10-30

### Single-Pointer Shared-Release Infrastructure Migration
* **Infrastructure Re-Architecture**: Executed `scripts/migrate-to-shared-release.sh` on production host `srv2010990`.
* **Unified Single Pointer**: Migrated production from legacy in-place paths to `/var/www/ayaan/current -> releases/<release-id>`.
* **Persistent Shared State**: Created `/var/www/ayaan/shared/` hosting `.env.production`, `.env.local`, `backend.env`, and permanent storage (`storage/app/public/order-receipts`, `storage/app/public/documents`, `storage/logs`).
* **Daemon Reconfiguration**: Reconfigured Nginx FastCGI root to `/var/www/ayaan/current/backend/public`, PM2 working directory to `/var/www/ayaan/current`, and Supervisor queue worker to `/var/www/ayaan/current/backend/artisan`.
* **55-Test Safety Suite**: Verified deployment script mechanics with 55 passing tests in `tests/deploy-production-script.test.mjs`.

---

## [Release 20261020_052638_a8d2fef] — 2026-10-20

### Canonical Product Offer Sheet Architecture & Modal Hardening
* **Order Placed Modal Canonical Integration**: Hardened `handleDownloadOfferSheets` in `src/components/cart/CheckoutModal.tsx` to strictly consume `orderServiceClient.downloadOrderCommercialDocumentPdf(order.id, 'OFFER_SHEET')`.
* **Client-Side Fallback Elimination**: Completely eradicated legacy client-side `jsPDF` loops and uncompressed fallbacks from the checkout modal, guaranteeing zero visual divergence.
* **Pure PHP PDF Merger (`PdfMergerService`)**: Deployed native pure PHP PDF object merger that combines multiple product Offer Sheets in exact order item sequence without external binary dependencies (`gs` or `qpdf`).
* **100% SHA-256 Byte Parity**: Verified that browser downloads and transactional email attachments consume the identical disk cache artifact (`documents_cache/order_{id}/`).
* **Strict Size Enforcements**: Verified that all representative 2- and 3-page product Offer Sheets reside well below the 1.5 MB target (0.15 MB – 0.47 MB observed on live catalog).

### Mandatory Verified-Only Ordering Enforcement
* **Universal Security Rule**: Enforced mandatory rule that no customer can place an order or calculate checkouts until their email address is verified via AYAAN CLOTHING's cryptographic link.
* **Dual-Layer Gate**: Implemented at route level via `EnsureEmailIsVerified` (`verified`) middleware and within `OrderController::store` / `calculateCheckout` returning HTTP 403 `EMAIL_VERIFICATION_REQUIRED`.
* **Google OAuth Boundary**: Enforced that customer accounts created via Google Sign-In have `email_verified_at = null` and must complete AYC's branded verification challenge before ordering.
* **Admin Privilege Isolation**: Strictly blocked administrative accounts from authenticating or linking via Google OAuth.

---

## [Release 20261020_050000] — 2026-10-20

### Product-Level Offer Sheet Pre-Generation Pipeline
* **Database Registry**: Added `product_offer_sheets` migration (`2026_10_20_050000_create_product_offer_sheets_table.php`).
* **Background Worker Job**: Deployed `GenerateProductOfferSheetJob` with 3 retries, exponential backoffs, and `afterCommit()` semantics.
* **CLI Command**: Deployed `php artisan ayaan:pregenerate-offer-sheets {--product=} {--force}` for catalog warming.
* **Deterministic Fingerprints**: Implemented composite hashing covering specifications, primary image, ordered gallery images, brand logo, and exporter company details.

---

## [Release 20261020_030000] — 2026-10-20

### Order Idempotency & Concurrency Protection
* **Migration**: Added `order_idempotency_keys` table (`2026_10_20_030000_create_order_idempotency_keys_table.php`).
* **Double-Click Defense**: Protects checkout submissions against rapid double-clicks and network retry duplicates.

---

## [Release 20261018_090000] — 2026-10-18

### Transactional Email Architecture & Dispatch Tracking
* **Migration**: Added `order_email_dispatches` table to track recipient addresses, dispatch status, error messages, and attached document summaries.
* **Attachment Size Guard**: Enforced 20 MB maximum attachment payload limit on outgoing SMTP messages.
* **Synthetic Walk-In Suppression**: Automatically suppresses email dispatch for showroom POS `@ayaan.local` walk-in accounts.

---

## [Release 20261005_150000] — 2026-10-05

### Factory Showroom Point-of-Sale (POS) Module
* **High-Speed Terminal**: Launched `/ayc/pos` terminal supporting hardware barcode scanners.
* **Sales Operator Service**: Deployed `AdminPosSaleService` managing atomic inventory deductions, walk-in customer creation, and receipt printing.
* **Sales Bindings**: Added `coupon_admin_bindings` to record staff commission attribution.

---

## [Release 20260930_080000] — 2026-09-30

### B2B 3-Tier Volume Pricing & Package Assortments
* **Tiered Wholesale Curves**: Deployed volume discount pricing matrix (Tier 1 MOQ, Tier 2 Volume, Tier 3 Container).
* **Package Assortment Profiles**: Configured carton size distribution ratios (e.g. `S:1, M:2, L:2, XL:1`) and gross weight/CBM profiles.

---

## [Release 20260925_100000] — 2026-09-25

### Custom Manufacturing RFQ Negotiation Pipeline
* **Tech-Pack Uploads**: Enabled customer tech-pack uploads up to 20 MB.
* **Multi-Round Negotiations**: Added `rfq_messages` and formal supplier `quotations` tables.
* **Quote Conversion**: Allows buyers to convert accepted quotations directly into confirmed commercial orders.

---

## [Release 20260831_100000] — 2026-08-31

### Zero-Downtime Atomic Deployment Pipeline
* **Pipeline Script**: Implemented `/var/www/ayaan/scripts/deploy-production.sh`.
* **Atomic Symlink**: Replaced live in-place compilation with isolated release folders and atomic symlink swaps.
* **Chunk Continuity**: Mirrored previous static chunks into new releases to eliminate client `ChunkLoadError` 404s.
* **Mandatory Release Gate**: Implemented automated post-deployment probes verifying 100% of compiled static chunks return HTTP 200 OK before release activation.
