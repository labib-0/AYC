# AYAAN CLOTHING (AYC) — Final Production Hardening & Release Certification Report

**Authoritative Production Remote:** `ayaanclproject26-max/ayaan`  
**Primary Production Branch:** `main`  
**Active Production Release:** `release_20261114_120808_b35be90`  
**Active Production Pointer:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261114_120808_b35be90`  
**Verified Production Commit SHA:** `b35be903c9d5f5d0ad1600dca3ed09bead19fa5f` (`b35be90`)  
**Production Host:** Hostinger VPS `200.97.169.230` (`srv2010990`)  
**Pull Request:** [PR #36](https://github.com/ayaanclproject26-max/ayaan/pull/36) — Merged into `main`  
**Certification Date:** November 14, 2026  
**Final Release Status:** **CERTIFIED & DEPLOYED (100% PASS)**

---

## 1. Executive Summary

Following the full-stack feature implementations of PR #34 (Financial Commission and Commercial Invoice Reconciliation) and PR #35 (Product Management, Storefront & Marketing), this release delivers comprehensive production hardening, granular Role-Based Access Control (RBAC) consistency, database-backed PHPUnit integration testing, strictly reversible database migrations, dynamic deployment certification, and production VPS deployment.

All verification steps, pre-deployment database and media backups, GitHub Actions CI validation workflows, single-pointer VPS release gates, and post-deployment live certification tests completed with zero defects.

---

## 2. Hardening Problem Areas & Architectural Solutions

### 2.1 Marketing RBAC Consistency & Canonical Domain Validation
- **Middleware & Route Hardening**:
  - `GET /api/v1/admin/marketing/overview`: Protected by middleware `permission:marketing.view`.
  - `GET /api/v1/admin/marketing/seo`: Protected by middleware `permission:marketing.view`.
  - `PUT /api/v1/admin/marketing/seo`: Protected by middleware `permission:marketing.manage`.
- **Controller Authorization**:
  - In `MarketingController.php`, broad `$user->isAdmin()` bypasses and unrelated fallback checks (`settings.view`, `settings.edit`) were completely eliminated.
  - Authorization now strictly calls `$this->authorization->can($user, 'marketing.view')` for read actions and `$this->authorization->can($user, 'marketing.manage')` for write actions. The RBAC engine automatically evaluates Super Admin privileges and dependency expansion (`marketing.manage` encompasses `marketing.view`).
- **URL Scheme Validation**:
  - `updateSeoSettings()` enforces that `seo_canonical_domain` must be a valid HTTP or HTTPS URL, rejecting malformed schemes (e.g. `javascript:`, `data:`, `ftp:`) with HTTP 422 Unprocessable Entity.
- **Frontend Permission Alignment**:
  - `AdminSidebar.tsx`: The `Marketing & SEO` navigation item strictly specifies `permission: ADMIN_PERMISSIONS.MARKETING_VIEW` with zero unrelated fallbacks (such as `COUPON_VIEW` or `SETTINGS_VIEW`).
  - `/ayc/marketing/page.tsx`: Guarded by `<AdminPageGate permission={ADMIN_PERMISSIONS.MARKETING_VIEW} moduleName="Marketing & SEO">`. When a user holds `marketing.view` but lacks `marketing.manage`, a persistent read-only banner is displayed, all form inputs are disabled, and the save button is enclosed in `<PermissionGate permission={ADMIN_PERMISSIONS.MARKETING_MANAGE}>`.

### 2.2 Real Database-Backed PHPUnit Feature Tests
Four new comprehensive PostgreSQL feature test suites were created in `backend/tests/Feature/` to replace structural-only checks:
1. `Admin/MarketingRbacAndSeoTest.php`:
   - 401 Unauthorized for unauthenticated requests.
   - 403 Forbidden for customer accounts attempting admin access.
   - 403 Forbidden for administrators lacking marketing permissions.
   - 200 OK for Super Admin accounts (read and write).
   - 200 OK read / 403 Forbidden write for accounts with `marketing.view`.
   - 200 OK read / 200 OK write for accounts with `marketing.manage`.
   - 422 Unprocessable Entity for invalid canonical domain schemes.
2. `Catalog/ProductRestorationAndConflictTest.php`:
   - Soft-deleted product exclusion from public listings.
   - Soft-deleted product inclusion in trashed listings.
   - Non-destructive restoration preserving original ID, variants, and brand/category associations.
   - 409 Conflict rejection on active SKU collisions.
   - 409 Conflict rejection on active slug collisions.
   - Route precedence ensuring `/products/trashed` is not intercepted by wildcard slug matching `/products/{slug}`.
3. `Catalog/HotSaleAndDateSortingTest.php`:
   - Selection of exactly 12 storefront-eligible products in randomized order.
   - Exclusion of soft-deleted, draft, and hidden products.
   - Verification of `no-cache, no-store, must-revalidate` HTTP cache headers.
   - Deterministic newest sorting (`created_at DESC, id DESC`).
   - Deterministic oldest sorting (`created_at ASC, id ASC`).
4. `Catalog/CatalogUniquenessAndRollbackTest.php`:
   - PostgreSQL functional index uniqueness on brands (`LOWER(TRIM(name))`) rejecting exact, case-different, and whitespace duplicates.
   - Hierarchy-scoped category uniqueness (`COALESCE(parent_id, 0), LOWER(TRIM(name))`).
   - Optional category image creation with null image/URL.
   - Reversible migration rollback preserving pre-existing SEO configurations.

### 2.3 Safe SEO Migration Rollback
- The migration `2026_11_14_000001_harden_catalog_uniqueness_and_seo.php` was modified to record only newly inserted keys into `system_settings` under tracking key `_migration_2026_11_14_000001_created_keys`.
- In `down()`, the migration queries `_migration_2026_11_14_000001_created_keys` and deletes **only** the keys created by this migration.
- Pre-existing custom SEO settings are preserved 100% byte-for-byte during rollbacks without destructive data loss.

### 2.4 Dynamic Release Certification Tool
- `scripts/certify-product-storefront-marketing-production-live.mjs` was refactored from a static script with hardcoded commit SHAs into a dynamic production certification tool.
- Supports CLI arguments (`--url`, `--commit`, `--release-id`) and environment variables (`BASE_URL`, `EXPECTED_COMMIT_SHA`, `EXPECTED_RELEASE_ID`).
- Performs dynamic commit format validation, `/api/v1/health` verification, 12-item Hot Sale assertions, HTML DOM ordering checks, date sorting determinism, robots/sitemap XML validation, and 401 unauthenticated protection checks.

### 2.5 Vercel Check Failure Diagnosis
- **Investigation**: Inspected GitHub status checks for PR #35 and PR #36.
- **Root Cause**: `@labib-0 is attempting to deploy a commit to the AYAANCLOTHING team on Vercel, but is not a member of this team.`
- **Architectural Clarification**: The repository operates on a decoupled architecture. Hostinger VPS (`200.97.169.230`) is the sole production runtime and authoritative deployment target. Vercel preview deployments are strictly optional preview builds and do not affect Hostinger production stability.

---

## 3. Production Backup Evidence

Prior to executing the release deployment, complete database and persistent media backup archives were created and verified on the VPS:

| Backup Type | Backup File Path on VPS | File Size | Integrity Check |
|---|---|---|---|
| **PostgreSQL Database** | `/var/www/ayaan/shared/backups/pre_deploy_backup_20261114_113526.sql.gz` | **389 KB** | `gzip -t` passed (100% OK) |
| **Persistent Storage & Media** | `/var/www/ayaan/shared/backups/media_backup_20261114_113534.tar.gz` | **639 MB** | `gzip -t` passed (100% OK) |

Both archives reside safely in persistent shared storage (`/var/www/ayaan/shared/backups/`).

---

## 4. Verification & CI/CD Pipeline Audit

### 4.1 Local Test Suite Executions
- **TypeScript Compilation**: `npx tsc --noEmit` — **0 ERRORS**.
- **Product Storefront & Marketing Test**: `npx tsx tests/product-storefront-marketing.test.ts` — **25/25 PASSED**.
- **Product Serial & Position Sorting**: `npx tsx tests/product-serial-number-and-position-sorting.test.ts` — **20/20 PASSED**.
- **Reconciliation Regression Test**: `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` — **7/7 PASSED**.
- **Storefront Featured Ordering Cases**: `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` — **10/10 PASSED**.
- **Drag-and-Drop Reorder Suite**: `npx tsx tests/admin-drag-drop-reorder.test.ts` — **14/14 PASSED**.
- **Deployment Safety Guard Tests**: `node --test tests/deploy-production-script.test.mjs` — **75/75 PASSED**.
- **Next.js Production Build**: `npm run build` — **65/65 routes compiled cleanly**.

### 4.2 GitHub Actions CI Workflow (Run #43592296668)
The GitHub Actions workflow executed on the feature branch across three parallel validation jobs:
- `Frontend Validation & Test Suite`: **PASSED (2m 49s)**
- `Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)`: **PASSED (8m 20s)**
  - Included step: *Run Marketing RBAC, Product Restoration & Catalog Uniqueness Backend Tests* (21 tests, 111 assertions)
- `Full-Stack E2E Browser Verification (Real Daemons)`: **PASSED (2m 9s)**
  - All 42 browser scenarios passed with real background application daemons.

---

## 5. Production VPS Deployment & Single-Pointer Activation

The deployment pipeline was executed on the production Hostinger VPS:
```bash
/var/www/ayaan/scripts/deploy-production.sh \
  --execute \
  --commit b35be903c9d5f5d0ad1600dca3ed09bead19fa5f \
  --branch main \
  --run-migrations
```

### Release Pipeline Progression:
1. **Concurrency Lock**: Mutex acquired.
2. **Architecture Compatibility Gate**: Verified single-pointer shared release topology.
3. **Environment Integrity**: `.env` and `.env.local` verified 100% unaltered.
4. **Git Source & Commit Lineage**: Verified target commit `b35be90` on `main`.
5. **Candidate Release Build**: Extracted into `/var/www/ayaan/releases/release_20261114_120808_b35be90`.
6. **Backend Dependencies**: `composer install` executed cleanly.
7. **Frontend Compilation**: `npm ci` and `next build` compiled all 65 routes into static and dynamic bundles.
8. **Static Asset Continuity**: 4,867 unique chunk scripts from previous release merged to prevent client-side 404 errors.
9. **Single-Pointer Atomic Swap**: Symlink `/var/www/ayaan/current` pointed atomically to `release_20261114_120808_b35be90`.
10. **Service Handover**:
    - PM2 `ayaan-customer` (PID 0) and `ayaan-admin` (PID 1) reloaded with `--update-env`.
    - Redis queue restart signal broadcasted (`illuminate:queue:restart`). Prior worker PID 1884763 drained and exited cleanly; new worker PID 1885955 spawned and confirmed running.
    - PHP-FPM 8.4 opcode cache reloaded.
    - Nginx reverse proxy reloaded.
11. **Mandatory Post-Deployment Release Gates (Gates 0 through 5)**:
    - Gate 0: Release metadata and commit SHA alignment verified (`b35be90`).
    - Gate 1: PM2 daemons verified online.
    - Gate 2: Backend API health verified (`/api/v1/health` returned HTTP 200).
    - Gate 3: HTML routes audited across customer and admin portals.
    - Gate 4: 100% of static asset chunks (38/38) returned HTTP 200 OK.
    - Gate 5: Supervisor queue worker heartbeat verified active (PID 1885955).
12. **Release Retention**: Enforced retention of last 5 releases, safely pruning `release_20261113_231236_5740f67`.

---

## 6. Live Production Certification Results

The dynamic certification suite was executed directly against live production:
```bash
node /var/www/ayaan/current/scripts/certify-product-storefront-marketing-production-live.mjs \
  --commit b35be903c9d5f5d0ad1600dca3ed09bead19fa5f \
  --release-id release_20261114_120808_b35be90
```

### Execution Log:
```text
==================================================================
  AYAAN CLOTHING — DYNAMIC PRODUCTION RELEASE CERTIFICATION
  Target URL:           https://ayaanclothing.com
  Expected Commit SHA:  b35be903c9d5f5d0ad1600dca3ed09bead19fa5f
  Expected Release ID:  release_20261114_120808_b35be90
  Execution Timestamp:  2026-11-14T12:11:08.345Z
==================================================================

▶ Testing: Dynamic Release SHA and Health Integrity... ✔ [PASS]
▶ Testing: Req 14: Hot Sale API returns eligible products with no-cache headers... ✔ [PASS]
▶ Testing: Req 14: Hot Sale is rendered above Featured Products in Homepage HTML... ✔ [PASS]
▶ Testing: Req 16: ALL CATEGORIES text rendered with consistent uppercase branding... ✔ [PASS]
▶ Testing: Req 27: Date sorting (newest vs oldest) produces deterministic order... ✔ [PASS]
▶ Testing: Req 29: Sitemap and Robots are accessible with valid structure... ✔ [PASS]
▶ Testing: Req 09: Trashed products endpoint is protected by Sanctum admin auth... ✔ [PASS]
▶ Testing: Req 29: Marketing API endpoints are protected by Sanctum admin auth... ✔ [PASS]
▶ Testing: Req 29: Admin Marketing portal route /ayc/marketing loads HTTP 200... ✔ [PASS]

==================================================================
  RESULT: 9 PASSED, 0 FAILED
==================================================================
```

### Live Health Endpoint Verification (`/api/v1/health`):
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "b35be903c9d5f5d0ad1600dca3ed09bead19fa5f",
    "release_id": "release_20261114_120808_b35be90",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "queue_workers": [
      {
        "pid": 1885955,
        "instance_id": "19b29414c3481c9f",
        "commit_sha": "b35be903c9d5f5d0ad1600dca3ed09bead19fa5f",
        "release_id": "release_20261114_120808_b35be90",
        "status": "idle",
        "active": true
      }
    ]
  }
}
```

---

## 7. Authoritative Verdict

**FINAL STATUS: SUCCESS — ALL HARDENING FIXES TESTED, MERGED AND DEPLOYED**

- **Merged Commit SHA:** `b35be903c9d5f5d0ad1600dca3ed09bead19fa5f`
- **Active VPS Release:** `release_20261114_120808_b35be90`
- **Production Host:** `https://ayaanclothing.com` (Hostinger VPS `200.97.169.230`)
- **System Stability:** Verified 100% operational across database, cache, queues, Next.js storefront, admin portal, and marketing RBAC controls.
