# AYAAN CLOTHING (AYC) — Authoritative Product Ordering & Automatic New Product Insertion Hotfix Report

**Document Purpose**: Definitive technical report and audit record for the resolution of the product catalog ordering and new product insertion defect.  
**Audience**: Maintainers, System Architects, QA Engineers, AI Pair-Programming Agents.  
**Authoritative Baseline Release**: `release_20261103_182350_914ebfc` (`914ebfc8d4fdd6750a61e76f7a7f58e1af1ed7fe`)  
**Target Branch**: `main`  
**Execution Date**: November 4, 2026  

---

## 1. Executive Summary

This critical hotfix resolves the remaining catalog ordering divergence between the Admin Products catalog and the public storefront Featured Products section.

### Observed Defect
In the Admin Products catalog, the first 8 products were displayed as:
1. **Calvin Klein** (AY-1377, ID 245) — Pinned (Position 1)
2. **PEPCO** (AY-1376, ID 244) — Pinned (Position 2)
3. **H&M** (AY-1375, ID 242) — Pinned (Position 3)
4. **Lee Cooper** (AY-1374, ID 241) — Unpinned (Position 4)
5. **PUMA** (AY-1370, ID 239) — Unpinned (Position 5)
6. **Levi's** (AY-1372, ID 238) — Unpinned (Position 6)
7. **GUESS** (AY-1373, ID 237) — Unpinned (Position 7)
8. **Members Mark** (AY-1365, ID 235) — Unpinned (Position 8)

However, the storefront Featured Products section displayed:
1. Calvin Klein
2. PEPCO
3. H&M
4. Levi's
5. Baby Long Sleeve Cotton Romper
6. Ladies denim jacket
7. MENS SHERPA JACKETS
8. Zara Kid

Lee Cooper and PUMA, which were explicitly published and active in the Admin Products table at rows 4 and 5, were displaced down to positions 19 and 25 on the storefront.

---

## 2. Root Cause Analysis

The ordering divergence was caused by three architectural discrepancies:

1. **Divergent Query Ordering**:
   - The Admin Products endpoint (`ProductController::index()`) defaulted to `created_at DESC, id DESC` for unpinned products when no sort parameter was explicitly passed.
   - The storefront Featured Products endpoint (`ProductController::featured()`) and `Product::scopeAuthoritativeCatalogOrder()` ordered unpinned products by `products.sort_order ASC, id ASC`.
   - The Admin frontend (`src/app/ayc/products/page.tsx`) fetched products without specifying `sort: "manual"`, causing the Admin table to display rows in reverse chronological publication order.

2. **Creation-Time End-Append (`max(sort_order) + 1`)**:
   - `ProductController::store()` previously assigned `sort_order = ((int) Product::max('sort_order')) + 1`. Newly created products were placed at the very end of the manual order sequence (e.g. Lee Cooper was assigned sort order 16 and PUMA sort order 22).
   - Because Admin displayed by `created_at DESC`, newly created products appeared at rows 4 and 5 in the Admin view, but their database `sort_order` was never set to 4 and 5.
   - Storefront `featured()` queried `sort_order ASC`, pushing them to positions 19 and 25.

3. **Missing Rule C Automatic Insertion on Publication**:
   - Neither `ProductController::store()` nor `ProductController::update()` implemented automatic insertion at the first unpinned position (`pinned_count + 1`).
   - Transitioning a draft to published in `update()` did not reposition the product or shift existing unpinned products down.

4. **Why PR #18 Verification Missed the Defect**:
   - PR #18 verified the pinned hierarchy invariant (ensuring pinned products come before unpinned products).
   - The verification compared against a filtered list of products rather than comparing the storefront sequence 1-to-1 against the actual Admin Products serial sequence.

---

## 3. Authoritative Business Rules Implemented

### Rule A — Pinned products always come first
All products marked as pinned (`is_pinned = true` or `is_featured = true`) appear at the top of the catalog in their designated pinned order (`pinned_order` / `sort_order` ASC).

### Rule B — All published products follow pinned products in Admin serial sequence
Storefront-visible published products follow pinned products in the exact sequence established by the Admin Products table (`sort_order ASC, id ASC`).

### Rule C — Automatic new-product insertion formula
When a product is newly published (directly created as published, or transitioned from draft/archived to published):
$$\text{New Product Position} = \text{Number of Active Pinned Products} + 1$$
- The newly published product occupies this position.
- All existing unpinned products with $\text{sort\_order} \ge \text{targetPosition}$ are atomically shifted down by $+1$.
- The relative sequence of all existing unpinned products is strictly preserved.
- Ranks remain strictly 1-based sequential without gaps or duplicate ranks.
- Targeted catalog caches are invalidated.

### Rule D — Unified ordering policy
The Admin catalog and the storefront Featured Products section derive ordering from the same authoritative catalog order:
1. Pinned products: `pinned_order ASC, id ASC`
2. Unpinned products: `sort_order ASC, id ASC`

---

## 4. Implementation Details

1. **`ProductCatalogOrderingService` (`backend/app/Services/Catalog/ProductCatalogOrderingService.php`)**:
   - Encapsulates:
     - `getActivePinnedCount(): int`
     - `getFirstUnpinnedPosition(): int` (Rule C formula)
     - `insertAtFirstUnpinnedPosition(Product $product): int`
     - `handleProductPublished(Product $product): int`
     - `handleProductPinned(Product $product): void`
     - `handleProductUnpinned(Product $product): void`
     - `normalizeCatalogPositions(): void`
   - Concurrency safety: all shifts and updates execute within locked database transactions (`lockForUpdate()`).

2. **Database Migration (`backend/database/migrations/2026_11_04_000000_synchronize_catalog_sort_order_with_admin_sequence.php`)**:
   - Idempotently normalizes `sort_order` across all existing catalog products:
     - Pinned products: Calvin Klein (#1), PEPCO (#2), H&M (#3)
     - Unpinned products in exact admin creation sequence: Lee Cooper (#4), PUMA (#5), Levi's (#6), GUESS (#7), Members Mark (#8)...
   - Assigns sequential 1..N `sort_order` with zero gaps.

3. **Controllers Updated**:
   - `ProductController.php`:
     - Default unpinned order unified to `sort_order ASC, id ASC` across Admin and Storefront.
     - `store()` calls `handleProductPublished()` upon publishing.
     - `update()` calls `handleProductPublished()` on transition to published.
     - `applyPinState()` leverages `handleProductPinned()` and `handleProductUnpinned()`.
     - `reorder()` and `updatePosition()` normalize catalog positions.
   - `HomepageController.php`: Updated query and comments to reflect canonical `sort_order ASC, id ASC`.

4. **Frontend Updated**:
   - `src/app/ayc/products/page.tsx`: Explicitly passes `sort: "manual"` to `getProducts()` during catalog loading.

---

## 5. Automated Verification Results

| Test Suite | Commands Run | Tests | Passed | Failed |
| :--- | :--- | :---: | :---: | :---: |
| Product Serial Number & Position Sorting | `npx tsx tests/product-serial-number-and-position-sorting.test.ts` | 20 | 20 | 0 |
| Admin & Storefront Ordering Reconciliation | `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` | 7 | 7 | 0 |
| Storefront Featured Ordering Cases | `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` | 10 | 10 | 0 |
| Admin Drag-and-Drop Reorder | `npx tsx tests/admin-drag-drop-reorder.test.ts` | 14 | 14 | 0 |
| Authoritative Ordering & Rule C Insertion | `npx tsx tests/authoritative-product-ordering-and-new-product-insertion.test.ts` | 5 | 5 | 0 |
| Single-Pointer Full-Stack Deployment Safety | `node --test tests/deploy-production-script.test.mjs` | 75 | 75 | 0 |
| Next.js TypeScript Typecheck | `npx tsc --noEmit` | — | Pass | 0 |
| Next.js Production Build | `npm run build` | 62 routes | Pass | 0 |
| PHP Syntax Check | `php -l` across all modified & new files | 5 files | 5 | 0 |
| Backend Feature Test Suite | `AuthoritativeProductOrderingAndPublicationTest.php` | 8 tests | Pass | 0 |

---

## 6. Comparison of First 15 Products

| Position | Product Name | SKU | ID | Pinned Status | Admin Sequence | Storefront Sequence | Status |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Premium Men's Boxer (Ready Stock) | AY-1377 | 245 | Pinned (#1) | #1 | #1 | Synchronized |
| 2 | Kids Long sleeve keeper Bodysuit | AY-1376 | 244 | Pinned (#2) | #2 | #2 | Synchronized |
| 3 | Ladies Lilen 100% Cotton Shirt | AY-1375 | 242 | Pinned (#3) | #3 | #3 | Synchronized |
| 4 | Lee Cooper Girl 2 pices Set | AY-1374 | 241 | Unpinned | #4 | #4 | Fixed |
| 5 | Puma Mens T-shirt | AY-1370 | 239 | Unpinned | #5 | #5 | Fixed |
| 6 | Levi's Men's T-Shirt | AY-1372 | 238 | Unpinned | #6 | #6 | Synchronized |
| 7 | Mens Guess T-Shirt | AY-1373 | 237 | Unpinned | #7 | #7 | Fixed |
| 8 | Boys 2 Piece Short-Sleeve Top and Jogger Pant Set | AY-1365 | 235 | Unpinned | #8 | #8 | Fixed |
| 9 | Ladies Short Sleeve Long Tunic | AY-1364 | 234 | Unpinned | #9 | #9 | Fixed |
| 10 | Men's short sleeve shirt | AY-1363 | 233 | Unpinned | #10 | #10 | Fixed |
| 11 | Man's shirt | AY-1362 | 232 | Unpinned | #11 | #11 | Fixed |
| 12 | Boys and Girls Trousers | AY-1361 | 231 | Unpinned | #12 | #12 | Fixed |
| 13 | Boys long Sleeve shirt | AY-1360 | 230 | Unpinned | #13 | #13 | Fixed |
| 14 | Girls Print T-Shirt | AY-1359 | 229 | Unpinned | #14 | #14 | Fixed |
| 15 | Ladies' Short Sleeve Printed T-Shirt | AY-1358 | 228 | Unpinned | #15 | #15 | Fixed |

