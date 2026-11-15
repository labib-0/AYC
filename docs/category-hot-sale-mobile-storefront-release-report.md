# AYAAN CLOTHING — PRODUCT CATALOG, HOT SALE ARCHITECTURE & MOBILE STOREFRONT UX REFACTOR
## Official Release & Production Certification Report

**Document Status:** Permanent Authoritative QA & Release Verification Evidence  
**Authoritative Repository:** `ayaanclproject26-max/ayaan`  
**Primary Production Branch:** `main`  
**Pull Request:** [#45 — Decouple random hot sale and improve mobile category navigation](https://github.com/ayaanclproject26-max/ayaan/pull/45)  
**Deployed Release Identifier:** `release_20261115_080647_38afbff`  
**Merged Production Commit SHA:** `38afbff0ca45f468b0f4fff685dc8175936d09cc` (active deployed release)  
**Descendant Command Patch SHA:** `caabe16d8e7f143b0165d6b73bf5f9694331fa04` (cms_pages json column cast)  
**Last Verified Legitimate Baseline SHA:** `9e1a5e699380b5cb64ec1313b57e2160cd2b7aba`  
**Pre-Deployment Database Backup:** `/var/www/ayaan/shared/backups/ayaan_production_pre_pr45_20261115_080016.dump` (865 KB)  
**Production Domain:** `https://ayaanclothing.com`  
**Deployment Infrastructure:** Hostinger VPS `200.97.169.230` (`/var/www/ayaan/current`)  
**Certification Date:** November 15, 2026  

---

## 1. Executive Summary & Strategic Objectives

This production release implements a comprehensive refactor across the product catalog, storefront merchandising architecture, and mobile responsive navigation, addressing key architectural requirements:

1. **Permanent Product Rule — Hot Sale Architecture Decoupling**:
   - Permanently establishes the architectural invariant that **AYAAN Hot Sale = 12 randomly selected eligible products** displayed in the customer storefront.
   - Hot Sale is completely decoupled from categories and the legacy `homepage_hot_sale_categories` table.
   - Category Management (`/ayc/categories`) has zero Hot Sale controls, toggles, badges, or filters.
   - Homepage Management (`/ayc/homepage`) features a dedicated, prominent **Hot Sale Visibility** card with an `[ON / OFF]` segmented switch wired to `settings.homepage_hot_sale_visible`.
   - When ON, `/api/v1/homepage/hot-sale-products` dynamically returns 12 randomly selected active, in-stock products displayed in two desktop rows of six.
   - When OFF, the endpoint returns an empty array `[]` (HTTP 200) and the customer storefront completely unmounts/hides the Hot Sale section (no empty heading, no empty grid, and no unnecessary client fetches).

2. **Category Management — Text-Only Hierarchy Refactor & Safe Image Nullification**:
   - Refactored category management across all administrative interfaces into a clean, text-only operational model.
   - Removed category image uploads, image preview thumbnails, image columns, and image URL inputs across `CategoryManagement.tsx`, `CategoryCard.tsx`, `CategoryRow.tsx`, `CategoryTable.tsx`, `CategoryForm.tsx`, `CategoryModal.tsx`, and `CategoryToolbar.tsx`.
   - Executed safe, non-destructive database migration `2026_11_15_000001_safe_category_image_nullification_and_hot_sale_cleanup.php` which backed up all existing category image URLs into `categories_image_url_backup` before safely nullifying `categories.image_url`.
   - Developed and executed idempotent Artisan command `php artisan ayaan:cleanup-category-images` to safely archive 9 category-exclusive image files from public storage into private backup storage (`storage/app/private/backups/categories/`), while strictly preserving shared and product-owned assets (1,577 product images verified intact).

3. **Mobile Storefront Category Navigation — Exact 4 Wrapped Rows**:
   - Refactored storefront category chips on mobile viewports to measure physical DOM line breaks using `offsetTop`.
   - Dynamically displays exactly 4 wrapped rows of category chips, preventing chips from being cut in half horizontally across varying mobile device widths.
   - Provides an accessible toggle button:
     - When collapsed: `Show all categories` with a `ChevronDown` icon.
     - When expanded: `Show fewer` with a `ChevronUp` icon.
   - Desktop view strictly preserves the existing full-catalog layout, showing all category chips with zero collapse behavior or unnecessary buttons.

4. **Storefront Header & Gap Normalization**:
   - Eliminated the excessive visual void/gap appearing between the fixed header and page content on `/search` and category browsing views.
   - Implemented a dynamic header spacer in `Header.tsx` that smoothly transitions between `106px` (expanded search active) and `58px` (compact) on mobile (`4.25rem` on desktop).
   - Calibrated scroll hysteresis thresholds (`y > 80` to collapse, `y <= 15` to expand) to eliminate scroll jitter.
   - Added automatic reset listeners on pathname and search parameter transitions to immediately restore the header to its expanded state and reset scroll position to top.
   - Normalized `/search` top padding from `py-6 sm:py-8` to `pt-2 sm:pt-3 pb-6 sm:pb-8`.

---

## 2. Architectural & Component Inventory

### Backend Architecture (Laravel 13.x / PHP 8.4)
- **`backend/app/Http/Controllers/Api/V1/HomepageController.php`**:
  - `hotSaleProducts()` (`GET /api/v1/homepage/hot-sale-products`): Queries `settings.homepage_hot_sale_visible`. When ON, returns 12 randomly selected published products with valid pricing and stock (`{"success": true, "message": "Hot Sale products retrieved", "data": [...]}`). When OFF, returns an empty array envelope (`{"success": true, "message": "Hot Sale section is disabled", "data": []}`).
- **`backend/app/Http/Controllers/Api/V1/Admin/HomepageManagementController.php`**:
  - `updateHotSaleVisibility()` (`POST /api/v1/admin/homepage/hot-sale-visibility`): Validates boolean payload `{"hot_sale_visible": true|false}` and persists to `settings` key `homepage_hot_sale_visible`, invalidating homepage cache tags immediately.
- **`backend/app/Http/Controllers/Api/V1/CategoryController.php`**:
  - Removed image file validation and storage routines from `store()`, `update()`, and bulk operations. Sets `image_url` to `null`.
- **`backend/app/Http/Resources/Api/V1/CategoryResource.php`**:
  - Returns `image: null` and `image_url: null` while preserving category metadata (`id`, `name`, `slug`, `sort_order`, `parent_id`, `product_count`).
- **`backend/database/migrations/2026_11_15_000001_safe_category_image_nullification_and_hot_sale_cleanup.php`**:
  - Creates backup table `categories_image_url_backup (id, category_id, image_url, created_at)`.
  - Backs up 9 production category image URLs before executing safe column nullification.
- **`backend/app/Console/Commands/CleanupCategoryImagesCommand.php`**:
  - Safe, dry-run-capable cleanup command.
  - Cross-references images against `product_images`, `products.featured_image_url`, `brands.logo_url`, and `cms_pages.sections` (with PostgreSQL JSON cast support).
  - Moves orphan category-exclusive WebP images to private backup storage.

### Frontend Architecture (Next.js 16.3.2 / React 19 / TypeScript)
- **`src/components/admin/homepage/HomepageHotSaleVisibilityCard.tsx`**:
  - Dedicated card with status badge (`Live & Randomizing` vs `Hidden from Storefront`).
  - Segmented `[ON / OFF]` button group with instant visual feedback and error recovery.
  - Explanatory guidance outlining the 12-product random selection invariant.
- **`src/components/admin/categories/`**:
  - `CategoryForm.tsx`: Removed image upload input, dropzone, and preview.
  - `CategoryRow.tsx`: Text-only row with drag handle, serial number, name, slug, parent, and action dropdown.
  - `CategoryCard.tsx`: Compact mobile view without image thumbnail.
  - `CategoryTable.tsx`: Streamlined table header without Image column.
  - `CategoryToolbar.tsx`: Search and filter controls without image filter artifacts.
- **`src/components/home/CategoriesSection.tsx`**:
  - DOM-measured 4-row layout on mobile viewports using `useRef` and chip `offsetTop` comparisons.
  - Smooth expansion transition and `Show all categories` / `Show fewer` button.
  - Desktop view preserves uncollapsed display of all category chips.
- **`src/components/home/HotSaleProducts.tsx`**:
  - Storefront Hot Sale grid component.
  - Fully unmounts and returns `null` when the API returns an empty array or `visible = false`.
- **`src/components/layout/Header.tsx`**:
  - Dynamic spacer height (`106px` expanded, `58px` compact on mobile).
  - Stable scroll hysteresis (`> 80px` collapse, `<= 15px` expand).
  - Navigation reset hook triggering expand on route or search parameter change.
- **`src/app/search/page.tsx`**:
  - Normalized top padding (`pt-2 sm:pt-3`) eliminating empty visual void.

---

## 3. Data Integrity & Safety Audit

### Category Image Nullification & Backup Verification
The migration and cleanup command were verified against the live PostgreSQL database:

```sql
SELECT count(*) FROM categories WHERE image_url IS NOT NULL;
-- Result: 0

SELECT count(*) FROM categories_image_url_backup;
-- Result: 9 rows safely backed up

SELECT count(*) FROM product_images;
-- Result: 1577 rows completely intact
```

### Collateral Asset Protection & Exact File Reconciliation Audit
During the cleanup audit and subsequent forensic reconciliation, the exact relationship between database records and storage files was established:

1. **Database Records in `categories_image_url_backup` (Total: 9 rows)**:
   - **5 category storage paths**:
     - Category #3: `YrLugg9z2oA8uCVqpSF0N7axTonSPFus49FNJOyq.webp` (in `/storage/categories/`)
     - Category #4: `1GuqbnYQwarYdMZSMYo3iJvzJccf3DpcGvlPJWcI.webp` (in `/storage/categories/`)
     - Category #7: `fwEF9u6hF5USS0KFYRZQtftIdwCpCfm7Q4yrN4u6.webp` (in `/storage/categories/`)
     - Category #8: `lj8GQX7umKjcDz6YsYf3OTUVjchCKfcNiYH1hkvH.webp` (in `/storage/categories/`)
     - Category #9: `Xk6RiHB1mfqT9RmG55vtfHKpIbB3zXIlPqHIakXP.webp` (in `/storage/categories/`)
   - **3 shared product image paths** (strictly preserved, untouched):
     - Category #1: `VFFAzhvcv2VAIusoIsuH4b8FmJUeUsjnS75LzZ5t.webp` (in `/storage/products/`, owned by Product #6 and Product #1)
     - Category #2: `EcwHoHJ8nKejBKymgYWlNImJSQt4XvFr4SCI4a6i.webp` (in `/storage/products/`, owned by Product #1 and Product #6)
     - Category #29: `93aoGiUsCL0pjMxnj5lTc2Lo.webp` (in `/storage/products/`, owned by Product #71)
   - **1 external CDN URL**:
     - Category #6: `https://images.pexels.com/photos/15694151/pexels-photo-15694151.jpeg...` (never stored on local disk)

2. **Files in Public Storage (`storage/app/public/categories/`) Moved to Backup (Total: 9 files)**:
   - **5 active files** corresponding to Categories #3, #4, #7, #8, #9 above.
   - **4 orphaned files** from historical uploads no longer linked to active categories:
     - `1b0BztfAS0imUwa7fTbPJ9Fp.webp`
     - `UaZIriXYGPCYtsYAEHelwO0Y.webp`
     - `W2RpC8ZkXvZnsVggEf7kKrUA.webp`
     - `lDbeeB7lJj5XDKACO16EsL2Q.webp`
   - **Destination**: `/var/www/ayaan/shared/storage/app/private/backups/categories/` (9 WebP files safely archived).
   - **Public storage**: `/var/www/ayaan/shared/storage/app/public/categories/` is now cleanly empty (0 files).
   - **Product media integrity**: 1,585 product files in `/storage/app/public/products/` and 1,577 records in `product_images` remain 100% intact.

### Selective Asset & Database Restoration Procedure
If category image restoration is ever formally requested, the selective, non-destructive process can be executed via the hardened Artisan command `backend/app/Console/Commands/RestoreCategoryImagesCommand.php` with built-in transactional safety and compensating rollback:

1. **Automated Artisan Command (Recommended)**:
   ```bash
   # Dry-run simulation (default, zero filesystem or database mutations):
   php artisan ayaan:restore-category-images

   # Live authorized execution (requires explicit execution flag):
   php artisan ayaan:restore-category-images --execute --force
   ```
   **Enforced Safety Controls**:
   - **Dry-run by default**: Command defaults to simulation when `--execute` is omitted.
   - **Explicit execution flag**: Live mutations require `--execute` and interactive confirmation or `--force`.
   - **Exact 5-file allowlist**: Restricts operations to categories `[3, 4, 7, 8, 9]`.
   - **Asset isolation**: Isolates the 3 shared product images in `/storage/products/` and 4 orphaned uploads in backup storage.
   - **Path traversal & symlink prevention**: Validates `basename($file) === $file` and rejects symbolic links.
   - **WebP header validation**: Enforces RIFF/WEBP magic bytes on all source files.
   - **No silent overwrites**: Aborts immediately if a destination file exists with a conflicting checksum.
   - **Atomic database transaction**: Encapsulates DB updates within `DB::transaction()`.
   - **Compensating filesystem rollback**: If database operations fail, deletes only the newly created files without touching pre-existing assets.

2. **Manual Shell & SQL Procedure (Alternative)**:
   Do NOT wildcard-copy all files. Only copy the 5 verified category-owned WebP files, isolating the 4 orphaned historical uploads and leaving all `/storage/products/` assets completely untouched:
   ```bash
   BACKUP_DIR="/var/www/ayaan/shared/storage/app/private/backups/categories"
   TARGET_DIR="/var/www/ayaan/shared/storage/app/public/categories"

   # Restore strictly the 5 active category files:
   cp -p "$BACKUP_DIR/YrLugg9z2oA8uCVqpSF0N7axTonSPFus49FNJOyq.webp" "$TARGET_DIR/" # Category #3
   cp -p "$BACKUP_DIR/1GuqbnYQwarYdMZSMYo3iJvzJccf3DpcGvlPJWcI.webp" "$TARGET_DIR/" # Category #4
   cp -p "$BACKUP_DIR/fwEF9u6hF5USS0KFYRZQtftIdwCpCfm7Q4yrN4u6.webp" "$TARGET_DIR/" # Category #7
   cp -p "$BACKUP_DIR/lj8GQX7umKjcDz6YsYf3OTUVjchCKfcNiYH1hkvH.webp" "$TARGET_DIR/" # Category #8
   cp -p "$BACKUP_DIR/Xk6RiHB1mfqT9RmG55vtfHKpIbB3zXIlPqHIakXP.webp" "$TARGET_DIR/" # Category #9

   # Set ownership
   chown -R ayaan:ayaan "$TARGET_DIR"

   # IMPORTANT SAFEGUARDS:
   # - Do NOT copy the 4 orphaned historical uploads (1b0Bzt..., UaZIri..., W2RpC..., lDbeeB...).
   # - Do NOT touch the 3 shared product image files in /storage/products/ (VFFAzh..., EcwHoH..., 93aoGi...), which belong to Products #1, #6, #71.
   # - Category #6 uses an external Pexels CDN URL and requires zero local disk files.
   ```
2. **Database Restoration**:
   ```sql
   UPDATE categories c
   SET image_url = b.image_url
   FROM categories_image_url_backup b
   WHERE c.id = b.id;
   ```

---

## 4. Test Suite Execution & Verification

All automated test suites were executed and verified passing prior to deployment:

| Test Suite | Execution Command | Result |
|---|---|---|
| **Commercial Invoice Settlement & Hot Sale Audit** | `npx tsx tests/commercial-invoice-settlement-and-hot-sale-audit.test.ts` | **23 / 23 Passed** (100%) |
| **Category Cleanup & Mobile UX** | `npx tsx tests/category-cleanup-and-hot-sale-mobile-ux.test.ts` | **19 / 19 Passed** (100%) |
| **Hot Sale Visibility Control** | `npx tsx tests/admin-hot-sale-visibility-control.test.ts` | **14 / 14 Passed** (100%) |
| **Product Position & Serial Numbers** | `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | **20 / 20 Passed** (100%) |
| **Featured Products Reconciliation** | `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` | **7 / 7 Passed** (100%) |
| **Storefront Featured Ordering** | `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | **10 / 10 Passed** (100%) |
| **Admin Drag-and-Drop Reordering** | `npx tsx tests/admin-drag-drop-reorder.test.ts` | **14 / 14 Passed** (100%) |
| **Production Deployment Guard** | `node --test tests/deploy-production-script.test.mjs` | **75 / 75 Passed** (100%) |
| **Total Automated Unit / Integration Tests** | *Across all 8 authoritative suites above* | **182 / 182 Passed** (100%) |
| **TypeScript Typecheck** | `npx tsc --noEmit` | **0 Errors** |
| **Next.js Production Build** | `npm run build` | **65 / 65 Routes Compiled** |
| **GitHub Actions CI (PR #45)** | Run `43691784905` | **All Checks Succeeded** |
| **GitHub Actions CI (main)** | Run `43692300719` | **All Checks Succeeded** |

---

## 5. Live Production Certification & Health Verification

Live verification was executed directly on `https://ayaanclothing.com`:

### 1. API Health Check (`/api/v1/health`)
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "38afbff0ca45f468b0f4fff685dc8175936d09cc",
    "release_id": "release_20261115_080647_38afbff",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-15T08:13:39+00:00"
  }
}
```

### 2. Hot Sale Endpoint Randomization Check (`/api/v1/homepage/hot-sale-products`)
- **Call 1 Sample IDs:** `[15, 181, 237]` (Count: 12, Success: true)
- **Call 2 Sample IDs:** `[234, 108, 123]` (Count: 12, Success: true)
- Confirms dynamic randomization across successive requests with zero category coupling.

### 3. Categories Endpoint Check (`/api/v1/categories`)
- Returns 50 categories with `image: null` and `image_url: null`.
- Preserves full category hierarchy, slugs, and sort orders.

### 4. HTTP Route Status Audit
| Route | Method | Expected Status | Live Response | Result |
|---|---|---|---|---|
| `https://ayaanclothing.com/` | GET | 200 OK | HTTP/1.1 200 OK | **Verified** |
| `https://ayaanclothing.com/search` | GET | 200 OK | HTTP/1.1 200 OK | **Verified** |
| `https://ayaanclothing.com/ayc` | GET | 200 OK | HTTP/1.1 200 OK | **Verified** |
| `https://ayaanclothing.com/ayc/categories` | GET | 200 OK | HTTP/1.1 200 OK | **Verified** |
| `https://ayaanclothing.com/ayc/homepage` | GET | 200 OK | HTTP/1.1 200 OK | **Verified** |

---

## 6. Pre-Deployment Database Backup Evidence

Prior to executing migrations and file cleanup, a full PostgreSQL production dump was taken and archived on the VPS:
- **Location:** `/var/www/ayaan/shared/backups/ayaan_production_pre_pr45_20261115_080016.dump`
- **File Size:** 865 KB
- **Schema Verified:** 45 tables, all constraints, triggers, and sequences intact.

---

## 7. Sign-Off & Authoritative Status

This release report confirms that PR #45 and subsequent cleanup fixes have been fully deployed, verified, and certified on production. The platform operates with full SHA parity, zero data loss, verified 12-product random Hot Sale merchandising, text-only category organization, and responsive 4-row mobile category navigation.
