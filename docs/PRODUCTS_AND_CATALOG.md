# AYAAN CLOTHING (AYC) — Products & Catalog Architecture

**Document Purpose**: Detailed technical specification for catalog lifecycle management, manual position-based sorting, sequential serial number indexing, 3-tier wholesale pricing curves, package assortment ratios, media storage, and automated Offer Sheet pre-generation.
**Audience**: Merchandisers, Catalog Engineers, Frontend Developers, Database Administrators, and QA Automation Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`), 165 active catalog products.
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Product Lifecycle & State Progression

Products traverse an explicit lifecycle governed by the `status` column on the `products` table:

```mermaid
stateDiagram-v2
    [*] --> Draft: Created by Merchandiser
    Draft --> Published: All specifications, prices & images validated
    Published --> GeneratePDF: Dispatches GenerateProductOfferSheetJob
    GeneratePDF --> Published: PDF pre-generated & cached (status: ready)
    Published --> Archived: Stock exhausted or seasonal phase-out
    Archived --> Published: Restocked / Re-activated
    Published --> Deleted: Soft-deleted by administrator
    Deleted --> [*]: Historical slug preserved or released
```

### State Definitions:
1. **`draft`**: Incomplete or unapproved item. Hidden from the customer storefront. Does not generate public Offer Sheets.
2. **`published`**: Active catalog item available for customer browsing, MOQ purchase, and RFQ inquiries. Triggers automatic background Offer Sheet pre-generation.
3. **`archived`**: Hidden from public browse queries but accessible directly via historical order lines.
4. **`deleted`**: Soft-deleted record (`deleted_at` timestamped). Preserves historical data integrity.

---

## 2. Catalog Position-Based Sorting & Serial Numbers

The platform implements full manual control over catalog product sequence across both the administrative back-office and the public customer storefront:

```mermaid
graph TD
    Admin["Factory Merchandiser in /ayc/products"] --> Action["Clicks three-dot menu -> Sort"]
    Action --> Modal["ProductSortModal opens with current position K"]
    Modal --> Input["Enter target position N (1 to TotalProducts)"]
    Input --> Shift["Automatic Sequential Shifting<br/>Intervening products shift up/down"]
    Shift --> API["PUT /api/v1/products/reorder<br/>Payload: {orders: [{id, sort_order}, ...]}"]

    API --> Guard{"Check Invariant:<br/>minUnpinnedOrder > maxPinnedOrder?"}
    Guard -- Valid --> DB["Atomic DB Transaction<br/>Update sort_order on products"]
    Guard -- Violated --> Fallback["Server Fallback: Force pinned items first,<br/>re-index sequentially 1 to N"]
    Fallback --> DB

    DB --> Cache["CatalogCacheService::invalidateProducts()<br/>Purge Redis keys & homepage cache"]
    Cache --> Storefront["Storefront Featured Products<br/>GET /homepage/featured-products (sort_order ASC)"]
```

### A. The Serial Number Column (`Serial No.`)
In [`ProductTable.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductTable.tsx):
- The table header and rows render an explicit **Serial No.** column positioned immediately before Image:
  ```text
  Drag Handle | Checkbox | Serial No. | Image | ID | Product | Brand | Categories | Price | Stock | MOQ | Status | Actions
  ```
- **Sequential 1-Based Display**: Renders `1, 2, 3, 4...` matching the complete manual catalog order.
- **Search & Filter Preservation**: When an administrator searches by title or filters by brand/category, the serial number continues to reflect the product's true global position in the full catalog sequence.
- **Pagination Integrity**: On page 2 (with 20 items per page), the first row displays Serial No. 21, maintaining absolute positioning.

### B. The Dedicated Sort Modal ([`ProductSortModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductSortModal.tsx))
- The Sort action is accessible exclusively inside the existing three-dot action menu on each row (no separate header buttons).
- Merchandisers enter the target position. Submitting validates that the number is between `1` and `totalProducts`.
- Intervening products shift automatically:
  - Moving product from position 12 to position 3 shifts products 3–11 down to 4–12.
  - Moving product from position 3 to position 12 shifts products 4–12 up to 3–11.
  - Moving a product to its current position executes a clean no-op without server mutations.

### C. The Pinned Hierarchy Invariant
- Products can be flagged as pinned (`is_pinned = true`).
- Pinned products must always occupy the top of the catalog ahead of all unpinned products.
- In `ProductController::reorder()`, the backend checks `minUnpinnedOrder > maxPinnedOrder`. If an unpinned item is placed ahead of a pinned item, the server automatically shifts all unpinned items below pinned items and re-indexes sequentially.

### D. Storefront Featured Products Sequence Synchronization
- The storefront Featured Products grid ([`FeaturedProducts.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/FeaturedProducts.tsx)) queries `GET /api/v1/homepage/featured-products`, which returns published items ordered strictly by `sort_order ASC`.
- The relative sequence established in the administrative catalog is preserved 1:1 on the storefront.
- Pinned products with lower `sort_order` values appear ahead of unpinned items; unpinned items with earlier manual positions never appear behind unpinned items with later manual positions.

---

## 3. 3-Tier B2B Wholesale Pricing

Unlike B2C retail, AYC implements volume discounting curves to support international wholesale importers:

| Pricing Tier | Volume Range | Calculation Formula | Typical Margin / Discount |
| :--- | :--- | :--- | :--- |
| **Tier 1 (Base Wholesale)** | MOQ to Mid-Tier Threshold (e.g. 50 – 199 pcs) | Baseline wholesale price per unit (`wholesale_price`) | Standard catalog wholesale rate |
| **Tier 2 (Volume Discount)** | Mid-Tier to High-Tier (e.g. 200 – 999 pcs) | Configured in `product_pricing_tiers` | 5% – 12% discount off Tier 1 |
| **Tier 3 (Container Export)** | High-Tier Container Orders (e.g. $\ge$ 1,000 pcs) | Configured in `product_pricing_tiers` | 15% – 25% factory direct export rate |

---

## 4. Carton Assortment Packaging Ratios

Garments in export wholesale are packaged in balanced size and color ratios to facilitate retailer distribution:

* **Package Allocation**: Managed via `product_package_allocations`.
* **Example Carton Curve**:
  - Carton Size: 50 pieces.
  - Size Breakdown: S:10, M:20, L:15, XL:5.
  - Color Breakdown: 25 Navy, 25 Charcoal.
* **Order Multiplier**: Cart and checkout validate that order quantities are exact multiples of the carton ratio (`quantity % carton_size === 0`).

---

## 5. Automated PDF Pre-Generation Trigger

When a product is created or updated in the administrative portal:
1. An Eloquent model observer dispatches `GenerateProductOfferSheetJob` inside `DB::afterCommit()`.
2. The queue worker (`ayaan-worker`) executes `ProductOfferSheetService::generateForProduct($product)`.
3. The generated PDF is compressed ($\le 1.5$ MB target, 2.0 MB hard limit) and persisted to `/var/www/ayaan/shared/storage/app/product_offer_sheets/{productId}/`.
4. The database registry `product_offer_sheets` is updated with file metadata and status `ready`.

---

## 6. Testing & Quality Assurance

```bash
# Product serial number and position sorting unit tests (12 tests)
npx tsx tests/product-serial-number-and-position-sorting.test.ts

# Storefront featured products ordering reconciliation tests (7 tests)
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts

# Storefront featured ordering test cases (10 tests)
npx tsx tests/storefront-featured-products-ordering-cases.test.ts

# Backend catalog persistent reordering PHPUnit tests (PostgreSQL 16)
cd backend && ./vendor/bin/phpunit tests/Feature/Catalog/PinnedProductsManagementTest.php tests/Feature/Catalog/CatalogPersistentReorderingTest.php
```
