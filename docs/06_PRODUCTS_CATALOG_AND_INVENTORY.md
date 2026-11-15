# 06 — Products, Catalog & Inventory

## 1. Wholesale Catalog Architecture

The AYAAN CLOTHING catalog is engineered specifically for export-oriented, high-volume B2B wholesale transactions. Rather than individual retail items, products are modeled as **commercial styles** with complex multi-variant SKU combinations, package assortment ratios, master shipping carton specifications, and volume pricing tiers.

```mermaid
graph TD
    subgraph ProductCore["Product Master (products)"]
        StyleCore["Core Style: Name, Slug, Style ID, Brand, Category"]
        SpecCore["Technical Specs: GSM, Composition, Weave, Shrinkage"]
        PackCore["Package Assortment: Pack Ratios, Carton CBM, Gross KG"]
    end

    subgraph VariantTier["SKU Variants (product_variants)"]
        Variant1["Variant 1: Navy / S (SKU-NAV-S, Barcode)"]
        Variant2["Variant 2: Navy / M (SKU-NAV-M, Barcode)"]
        Variant3["Variant 3: Navy / L (SKU-NAV-L, Barcode)"]
    end

    subgraph InventoryTier["Warehouse Stock (inventories)"]
        Warehouse1["Warehouse A: On Hand (Physical Count)"]
        AdjustmentLog["Admin Adjustments Audit (admin_inventory_adjustments)"]
    end

    subgraph PricingTier["Wholesale Pricing Tiers (product_pricing_tiers)"]
        Tier1["Wholesale Base Tier: 1 - 99 pcs ($12.50)"]
        Tier2["MOQ Volume Tier: 100 - 499 pcs ($11.00)"]
        Tier3["Bulk Container Tier: 500+ pcs ($9.50)"]
    end

    ProductCore --> VariantTier
    VariantTier --> InventoryTier
    InventoryTier --> AdjustmentLog
    ProductCore --> PricingTier
```

---

## 2. Product Lifecycle & Master Data Specification

### 2.1 Lifecycle State Machine
Products traverse three primary lifecycle states in `products.status`:
- **`draft`**: Incomplete style record. Draft fields are nullable, allowing merchandisers to progressively input fabric specifications, upload tech packs, and configure carton dimensions before publishing. Invisible on storefront.
- **`published`**: Active commercial style available on the public catalog and wholesale search.
- **`archived`**: Discontinued style. Retained for historical order reference and Proforma Invoice auditing, but removed from active storefront catalog queries.

### 2.2 Technical Apparel Specifications
Export apparel buyers require precise textile metrics before issuing orders. The `specifications` JSONB column stores structured technical properties:
- **`gsm`**: Grams per Square Meter (fabric weight, e.g., `180 GSM`, `240 GSM heavy jersey`).
- **`yarn_count`**: Thread thickness specification (e.g., `26s/1 combed cotton`, `30s/1 ring-spun`).
- **`composition`**: Fabric blend breakdown (e.g., `95% Organic Cotton, 5% Elastane`).
- **`weave`**: Textile construction (`'single_jersey'`, `'interlock'`, `'french_terry'`, `'twill'`).
- **`shrinkage`**: Pre-shrunk tolerance standards (e.g., `< 3% length, < 2% width`).

---

## 3. Product Ordering & Serial Number Invariants

The catalog enforces strict ordering invariants across both the administrative dashboard and the public storefront to maintain merchandiser control over product prominence.

### 3.1 Pinned Hierarchy Invariant
> [!IMPORTANT]
> Products flagged `is_pinned = true` must strictly remain at the top of the catalog (`sort_order` preceding all unpinned products).

When an administrator pins a style:
1. `products.is_pinned` is set to `true` and `products.pinned_at = NOW()`.
2. The product's `sort_order` is repositioned to precede all unpinned styles.
3. Multiple pinned styles maintain relative order based on their pinned timestamps or manual sorting.

### 3.2 Storefront Featured Ordering Parity
The storefront Featured Products section must strictly follow the admin catalog sequence (`sort_order ASC`), without pinned items artificially displacing earlier manual catalog entries.

### 3.3 Serial Number Continuity & Drag-and-Drop
- The admin products table displays an explicit `Serial No.` column (`1, 2, 3...`) reflecting `sort_order + 1`.
- Drag-and-drop reordering (`POST /api/v1/admin/products/reorder`) and the three-dot Sort modal recalculate sequential ranks atomically using `ProductCatalogOrderingService`, preventing duplicate ranks or gaps.

### 3.4 Hot Sale Merchandising Invariant
> [!IMPORTANT]
> **AYAAN Hot Sale = 12 randomly selected eligible products**, completely independent of categories.
> - Eligibility criteria: `status = 'published'`, `is_hidden_from_storefront = false`, `is_sold_out = false`, `stock > 0` (or untracked null), valid commercial pricing, and zero duplicate items.
> - Controlled by `settings.homepage_hot_sale_visible` in Homepage Management (`/ayc/homepage`).
> - When enabled, returns 12 dynamically randomized products in two desktop rows of six. When disabled, returns empty array and unmounts completely from the DOM.

### 3.5 Text-Only Category Architecture
- Category management operates on a streamlined text-only organizational model (`id`, `name`, `slug`, `parent_id`, `sort_order`, `is_active`).
- Category image uploads, thumbnails, and table columns have been permanently removed from administrative interfaces.
- Safe database migration and artisan cleanup backed up legacy category image URLs to `categories_image_url_backup` and moved 9 category-exclusive WebP files to private backup storage without touching any product media (1,577 product images verified intact).

---

## 4. Wholesale Pricing Tiers & Volume Breaks

Wholesale styles support dynamic pricing based on purchased unit volume:

| Pricing Tier | Trigger Threshold | Calculation Formula | Commercial Purpose |
|---|---|---|---|
| **Wholesale Tier 1** | Quantity $\ge 1$ (or MOQ) | `products.wholesale_price` | Standard wholesale price for introductory orders. |
| **MOQ Tier 2** | Quantity $\ge$ Tier 2 Minimum | Defined in `product_pricing_tiers` | First volume break for orders meeting style MOQ. |
| **Bulk Tier 3** | Quantity $\ge$ Tier 3 Minimum | Defined in `product_pricing_tiers` | Container / high-volume export discount pricing. |
| **Full Stock Clearance** | Quantity == `total_stock` | Configured full stock clearance rate | Special incentive to clear entire remaining warehouse lot. |

- **Effective Price Resolution**: `ProductController::getEffectivePriceSql()` dynamically resolves the applicable price tier in SQL queries, guaranteeing that storefront sorting (`price_asc`, `price_desc`) sorts by the actual effective wholesale price rather than retail placeholders.

---

## 5. Package Assortment & Export Carton Geometry

Wholesale transactions are fulfilled in pre-packs and master export cartons.

### 5.1 Package Assortment Ratios
A style's size/color assortment is defined in `product_package_allocations`:
- Example: A 12-piece pre-pack ratio of `Black (2S, 4M, 4L, 2XL)`.
- When a buyer orders cartons, `PackageCalculatorService` calculates the total pieces, cartons, and remaining loose units.

### 5.2 Carton Volume (CBM) & Gross Weight
Each style links to a `product_shipping_package_profiles` record:
- **Carton Dimensions**: Length, Width, Height in centimeters.
- **Gross Weight**: Kilograms per master carton.
- **CBM Formula**:
  $$\text{Carton CBM} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{1,000,000}$$
- Total order CBM is dynamically summed during checkout to compute ocean and air freight quotes.

---

## 6. Inventory Tracking & Warehouse Deductions

### 6.1 Dual Inventory Mode
The platform supports two inventory tracking models:
1. **Variant-Backed Inventory**: Stock tracked per discrete size/color variant in `inventories` table (`warehouse_id`, `product_variant_id`, `quantity`).
2. **Variantless Inventory**: For one-size accessories or raw fabrics, inventory is tracked directly against `products.total_stock`.

### 6.2 Transactional Stock Deduction (`SELECT FOR UPDATE`)
To prevent overselling during simultaneous wholesale checkouts:
```sql
SELECT quantity FROM inventories 
WHERE product_variant_id = :variant_id AND warehouse_id = :warehouse_id 
FOR UPDATE;
```
1. Stock is locked within the database transaction.
2. Available quantity is verified against requested pieces.
3. Inventory is decremented immediately upon order placement (`status = 'pending_payment'`).
4. If an order is cancelled or expires, stock is restored via an automated background task.

### 6.3 Low-Stock Warnings & Sold-Out Overrides
- **Low-Stock Alert**: Highlighted on the admin dashboard when total pieces fall below the configured style alert threshold (default: 50 pieces).
- **Manual Sold-Out Flag (`is_sold_out`)**: Merchandisers can immediately mark a style as sold out on the public storefront, even if remaining sample units exist in warehouse physical inventory.

---

## 7. Media Pipeline & Responsive 4:5 Aspect Ratio

Product images undergo automated optimization via `ProductImagePipelineService`:
- **Aspect Ratio Invariant**: All catalog cards, product galleries, and lightboxes enforce a strict **4:5 vertical aspect ratio** (`aspect-[4/5]`) to prevent image letterboxing or stretched product photography.
- **Format Conversion**: Uploaded JPEGs, PNGs, and WebPs are compressed and formatted into responsive WebP srcset widths (`320px`, `640px`, `1024px`, `1440px`).
- **Primary Image**: Tracked by `product_images.is_primary = true` and `sort_order = 0`.
