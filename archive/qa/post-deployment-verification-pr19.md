# AYAAN CLOTHING (AYC) — POST-DEPLOYMENT VERIFICATION REPORT
## Hotfix PR #19: Authoritative Product Ordering & Automatic New Product Insertion (Rules A–D)

**Document Reference:** `docs/qa/post-deployment-verification-pr19.md`  
**Execution Date:** 2026-11-04 03:20:55 +06:00 (2026-11-03 21:20:55 UTC)  
**Authoritative Repository:** `ayaanclproject26-max/ayaan`  
**Target Branch:** `main`  
**Merged Pull Request:** [PR #19](https://github.com/ayaanclproject26-max/ayaan/pull/19)  
**Merged Commit SHA:** `04b849ee70109e85d7d38c87b9c7bf027bc49c84`  
**Production Release ID:** `release_20261103_211718_04b849e`  
**Production VPS:** Hostinger VPS `200.97.169.230` (`/var/www/ayaan/current`)  
**Production Live URL:** [https://ayaanclothing.com](https://ayaanclothing.com)  
**Status:** **100% VERIFIED & PRODUCTION READY**

---

## 1. Existing Execution State Recovered

Upon resumption, the environment state was audited and recovered without redundant operations:

1. **Current Local Git Branch**: `main` (clean working tree, tracking `origin/main`).
2. **Git Working Tree**: Up to date with commit `04b849ee70109e85d7d38c87b9c7bf027bc49c84`.
3. **Latest `main` Commit**: `04b849ee70109e85d7d38c87b9c7bf027bc49c84`.
4. **PR #19 Status**: `MERGED` into `main` at 2026-11-03T21:11:50Z.
5. **Main CI/CD Workflow**: Post-merge workflow run `41719578849` triggered by push to `main`.
6. **Production VPS Deployment Job**: Completed successfully in 3m 28s (`job_id: 126210739414`).
7. **Active Release Check**: Confirmed deployed and active on production VPS `200.97.169.230`.

---

## 2. Latest `main` Commit and CI/CD Workflow Summary

### Main CI/CD Workflow Run: `41719578849`

| Workflow Attribute | Value |
| :--- | :--- |
| **Workflow Name** | `Production VPS CI/CD Deployment` |
| **Run ID** | `41719578849` |
| **Trigger Event** | `push` to `main` |
| **Commit SHA** | `04b849ee70109e85d7d38c87b9c7bf027bc49c84` |
| **Total Duration** | 7m 45s |
| **Final Status** | **100% SUCCESS** |

---

## 3. Backend and Frontend Validation Results

Both validation containers completed successfully before promotion to the production release gate:

### A. Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)
- **Job ID**: `126208476108`
- **Duration**: 4m 11s
- **Outcome**: **SUCCESS**
- **Test Highlights**:
  - `AuthoritativeProductOrderingAndPublicationTest.php`: 8/8 tests passed.
  - Full PHPUnit suite (Authentication, RBAC, Catalog, Orders, PDF Generation, Coupons): 100% passed.
  - Zero schema violations or unresolved migrations.

### B. Frontend Validation & Test Suite (Next.js 16.3.2 & React 19)
- **Job ID**: `126208476473`
- **Duration**: 2m 40s
- **Outcome**: **SUCCESS**
- **Test Highlights**:
  - `npx tsc --noEmit`: 0 TypeScript errors.
  - `npm run build`: Turbopack production compilation succeeded without warnings.
  - Position sorting regression tests (`product-serial-number-and-position-sorting.test.ts`): 20/20 passed.
  - Reconciliation test suite (`admin-storefront-featured-ordering-reconciliation.test.ts`): 7/7 passed.
  - Ordering cases (`storefront-featured-products-ordering-cases.test.ts`): 10/10 passed.
  - Drag-and-drop suite (`admin-drag-drop-reorder.test.ts`): 14/14 passed.
  - Deployment safety tests (`deploy-production-script.test.mjs`): 75/75 passed.

---

## 4. Database Migration Inspection

The migration `2026_11_04_000000_synchronize_catalog_sort_order_with_admin_sequence.php` was audited and executed during deployment:

```
[2026-11-03T21:18:54Z] INFO Running migrations.
[2026-11-03T21:18:55Z] 2026_11_04_000000_synchronize_catalog_sort_order_with_admin_sequence ... 195.65ms DONE
[2026-11-03T21:18:55Z] ✔ Database migrations executed.
```

### Safety & Idempotency Audit:
1. **Idempotent**: Sort orders are mapped explicitly from the admin catalog serial sequence; re-running does not shift or duplicate positions.
2. **Pinned & Unpinned Integrity**: Pinned products are assigned positions 1, 2, and 3 (`pinned_order` 1, 2, 3). Unpinned products follow sequentially from position 4 to 168.
3. **Data Boundary**: Modifies **only** `sort_order` and `pinned_order`. Does **not** touch images, descriptions, prices, SKUs, variants, inventory, stock quantities, customers, or orders.
4. **Zero Duplicates**: Ranks 1 to 168 are strictly unique, sequential integers.
5. **Safe Locking**: No unsafe row locks on aggregate functions; executes within an atomic transaction.

---

## 5. Production VPS Deployment Audit

- **Job ID**: `126210739414`
- **Duration**: 3m 28s
- **Outcome**: **SUCCESS**
- **Target Host**: Hostinger VPS `200.97.169.230`
- **Target Path**: `/var/www/ayaan`
- **Release Directory**: `/var/www/ayaan/releases/release_20261103_211718_04b849e`
- **Atomic Symlink**: `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261103_211718_04b849e`
- **Bytecode & Daemons Reload**:
  - PHP 8.4 OPcache reset and PHP-FPM reloaded.
  - PM2 Next.js daemons reloaded with `--update-env`.
  - Supervisor queue workers reloaded and certified active.

---

## 6. Live Production Health & Runtime Identity

Inspection of `curl -s https://ayaanclothing.com/api/v1/health`:

```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "04b849ee70109e85d7d38c87b9c7bf027bc49c84",
    "release_id": "release_20261103_211718_04b849e",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-03T21:20:55+00:00"
  }
}
```

- **Health Status**: 100% OK across all subsystems (Database, Redis, Queue).
- **Runtime Release Identity**: Exactly matches commit `04b849ee70109e85d7d38c87b9c7bf027bc49c84`.

---

## 7. First 15 Admin vs. Storefront Product Comparison

We queried live production:
- Admin Endpoint: `/api/v1/products?limit=15&sort=manual` (also default `/api/v1/products?limit=15`)
- Storefront Endpoint: `/api/v1/products/featured?limit=15&mode=default`

### Live Production Sequence Table

| Rank | Product Name | Brand / Style | ID | Admin Position | Storefront Position | Pinned | `sort_order` | Status |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | Premium Men's Boxer (Ready Stock) | Calvin Klein (AY-1377) | **245** | 1 | 1 | **Yes** (Order 1) | 1 | **MATCH** |
| **2** | Kids Long sleeve keeper Bodysuit | PEPCO (AY-1376) | **244** | 2 | 2 | **Yes** (Order 2) | 2 | **MATCH** |
| **3** | Ladies Lilen 100% Cotton Shirt | H&M (AY-1375) | **242** | 3 | 3 | **Yes** (Order 3) | 3 | **MATCH** |
| **4** | Lee Cooper Girl 2 pices Set | Lee Cooper (AY-1374) | **241** | 4 | 4 | No | 4 | **MATCH (Fixed)** |
| **5** | Puma Mens T-shirt | PUMA (AY-1370) | **239** | 5 | 5 | No | 5 | **MATCH (Fixed)** |
| **6** | Levi's Men's T-Shirt | Levi's (AY-1372) | **238** | 6 | 6 | No | 6 | **MATCH** |
| **7** | Mens Guess T-Shirt | GUESS (AY-1373) | **237** | 7 | 7 | No | 7 | **MATCH** |
| **8** | Boys 2 Piece Set | Members Mark (AY-1365) | **235** | 8 | 8 | No | 8 | **MATCH** |
| **9** | Ladies Short Sleeve Long Tunic | AY-1364 | **234** | 9 | 9 | No | 9 | **MATCH** |
| **10** | Men's short sleeve shirt | AY-1363 | **233** | 10 | 10 | No | 10 | **MATCH** |
| **11** | Man's shirt | AY-1362 | **232** | 11 | 11 | No | 11 | **MATCH** |
| **12** | Boys and Girls Trousers | AY-1361 | **231** | 12 | 12 | No | 12 | **MATCH** |
| **13** | Boys long Sleeve shirt | AY-1360 | **230** | 13 | 13 | No | 13 | **MATCH** |
| **14** | Girls Print T-Shirt | AY-1359 | **229** | 14 | 14 | No | 14 | **MATCH** |
| **15** | Ladies' Short Sleeve Printed T-Shirt | AY-1358 | **228** | 15 | 15 | No | 15 | **MATCH** |

### Critical Mismatch Resolution:
- **Lee Cooper (ID 241)**: Formerly displaced to storefront rank #19 due to outdated `sort_order = 16`. **Now strictly rank #4 in both Admin and Storefront.**
- **PUMA (ID 239)**: Formerly displaced to storefront rank #25 due to outdated `sort_order = 22`. **Now strictly rank #5 in both Admin and Storefront.**

---

## 8. New-Product Publication (Rule C) Simulation Results

Tested against isolated test suites (`authoritative-product-ordering-and-new-product-insertion.test.ts` and `AuthoritativeProductOrderingAndPublicationTest.php`):

### Scenario 1: Direct Creation as Published
- Initial Catalog: 3 pinned products (ranks 1..3), 3 unpinned products (ranks 4..6).
- New Product Created: `status = 'published'`.
- Formula: `targetPosition = (pinnedCount) + 1 = 3 + 1 = 4`.
- **Result**:
  - New product assigned position **4**.
  - Previous position 4 (Existing 4) shifted to **5**.
  - Previous position 5 (Existing 5) shifted to **6**.
  - Previous position 6 (Existing 6) shifted to **7**.
  - Relative order of unpinned items 100% preserved.
  - Zero duplicate ranks.

### Scenario 2: Draft Creation Followed by Publication
- Product created as `status = 'draft'` (assigned temporary catalog tail order 10; excluded from storefront).
- Updated via API: `status = 'published'`.
- `ProductCatalogOrderingService::handleProductPublished()` detected draft-to-published transition.
- **Result**:
  - Published draft moved to position **4**.
  - Existing unpinned products shifted down (+1).
  - Subsequent updates to this now-published product preserved position 4 without repeated shifting.

---

## 9. Storefront Pagination, Caching & Deterministic Traversal

### Live Pagination Inspection:
- `page=1&per_page=5`: IDs `[245, 244, 242, 241, 239]` (Ranks 1..5)
- `page=2&per_page=5`: IDs `[238, 237, 235, 234, 233]` (Ranks 6..10)
- `page=3&per_page=5`: IDs `[232, 231, 230, 229, 228]` (Ranks 11..15)

**Verification**:
- Consecutive pages are perfectly contiguous.
- Zero duplicate product IDs across page boundaries.
- Cache keys for storefront featured items are automatically tagged and bumped on publication or reorder events.

---

## 10. Conclusion & Explicit Deployment Status

**Production VPS Deployment Succeeded 100%.**

The entire release pipeline from GitHub Actions push, isolated testing, single-pointer atomic release swap on Hostinger VPS `200.97.169.230`, and live post-deployment verification has completed with zero defects.
All 4 Authoritative Rules (A, B, C, and D) are now actively enforced in production.

