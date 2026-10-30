# AYAAN CLOTHING (AYC) — Product Catalog & Inventory Specification

**Document Purpose**: Deep technical reference for apparel catalog specifications, SKU identifier conventions, supplier confidentiality boundaries, carton assortment allocations, inventory tracking, and warehouse stock deduction mechanics.
**Audience**: Catalog Merchandisers, Inventory Managers, Backend Engineers, and Database Administrators.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, PostgreSQL 16 (`ayaan_production`), 165 active catalog products.
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Product Identifier Conventions & Semantics

Managing export garment stock lots and OEM production styles requires precision across physical specifications, volume pricing structures, and inventory tracking:

```mermaid
flowchart LR
    Draft["Admin Drafts Product"] --> Specs["Enter Authentic Garment Specs (Fabric, GSM)"]
    Specs --> Pricing["Configure 3-Tier Volume Pricing (MOQ, Mid, Container)"]
    Pricing --> Carton["Define Carton Size-Curve Assortment (S:M:L:XL)"]
    Carton --> Inventory["Assign Warehouse Inventory Balance"]
    Inventory --> Sequence["Set Manual Catalog Position & Serial No."]
    Sequence --> Publish["Publish to Storefront & Trigger Offer Sheet Pre-Gen"]
```

### A. Non-Unique Product Names
* **Business Rule**: Product display names (`products.name`) are **not** required to be unique.
* **Rationale**: An export manufacturer frequently produces repeat runs of popular styles (e.g. *"Heavyweight Fleece Hoodie"* or *"Classic Crewneck Sweatshirt"*) differentiated by color, fabric weight, or production season. Forcing unique titles would require artificial, unappealing suffixes on buyer-facing storefronts.

### B. Strictly Unique Identifiers
To guarantee relational integrity, logistics tracking, and URL routing, three identifiers must be globally unique:
1. **Master SKU (`products.sku`)**: Unique alphanumeric code (e.g. `AYN-MHOOD-BLK-01`).
2. **Visible Product ID (`products.product_id`)**: Commercial trade reference displayed on Offer Sheets and invoices (e.g. `AYC-2026-0101`).
3. **URL Slug (`products.slug`)**: Canonical URL path segment (e.g. `heavyweight-fleece-hoodie-black-101`).

### C. Slug Recycling for Soft-Deleted Products
When a product is soft-deleted or archived:
- The deleted record's slug is transformed to `{slug}-deleted-{timestamp}`.
- This immediately frees the clean, human-readable slug for assignment to a new product without constraint violations.

---

## 2. Supplier Privacy & Cost Confidentiality

To protect factory sourcing relationships, subcontractor contracts, and profit margins:
* **Internal Cost Fields**: `products.cost_price`, `products.cost_per_carton`, and `order_items.cost_price_at_sale`.
* **Internal Sourcing Fields**: `products.supplier_id` and `products.supplier_notes`.
* **Strict API Masking Boundary**: The Laravel API resource layer (`ProductResource.php`) strictly filters out all supplier and cost fields from public responses. These attributes are never transmitted to storefront clients or exposed in public JSON responses. Only authenticated administrators with `catalog.manage` or `reports.view` permissions can view cost structures.

---

## 3. Garment Specifications & Fabric Integrity

Product specifications are stored in PostgreSQL JSONB (`products.specifications`):

1. **Zero Specification Fabrication**: Only attributes explicitly verified by the merchandiser (Fabric Composition, GSM, Fit, Weave, Care Instructions) are saved.
2. **Elimination of Generic GSM Claims**: Garments without measured weight data omit the GSM field entirely. Universal boilerplate claims (e.g. *"Premium 200+ GSM"*) are strictly prohibited across all product descriptions and metadata generators.
3. **Country of Origin**: Standardized as `Bangladesh (Export Certified)` across all catalog items.

---

## 4. Carton Assortment Breakdown & Sizing Curves

Export wholesale apparel is fulfilled in sealed cartons containing pre-determined size curves:

```text
Example 50-Piece Export Carton:
┌───────────┬───────────┬───────────┬───────────┐
│  Size S   │  Size M   │  Size L   │  Size XL  │
│  10 pcs   │  20 pcs   │  15 pcs   │  5 pcs    │
└───────────┴───────────┴───────────┴───────────┘
Total: 50 pieces per carton in balanced export colorways.
```

* **Carton Multiplier Enforcement**: Storefront cart quantity controls increment strictly in steps of the carton allocation (e.g. 50, 100, 150 units).
* **Assortment Snapshot**: When an order is placed, the exact carton ratio is frozen into `order_items.package_breakdown` to ensure historical fulfillment accuracy regardless of future catalog changes.

---

## 5. Warehouse Inventory Management & Tracking

* **Warehouse Stock Balances**: Managed on `products.stock` and itemized across `inventories` by warehouse location.
* **Low-Stock Alerting**: The administrative dashboard highlights products whose available balance is less than 2x the product's Minimum Order Quantity (MOQ).
* **Deduction Invariant**: Storefront orders do **not** decrement inventory upon checkout placement; physical stock is decremented only upon administrative bank payment confirmation (`confirmed` status) or immediate in-person POS counter sale (`AdminPosSaleService`).

---

## 6. Related Documentation

* **[`PRODUCTS_AND_CATALOG.md`](PRODUCTS_AND_CATALOG.md)**: Product catalog lifecycle, 3-tier pricing, serial numbers, and position sorting.
* **[`PAYMENTS_AND_INVENTORY.md`](PAYMENTS_AND_INVENTORY.md)**: Payment verification workflows, inventory reservations, and restorations.
* **[`ADMIN_POS_AND_PERMISSIONS.md`](ADMIN_POS_AND_PERMISSIONS.md)**: Showroom POS terminal inventory deduction rules.
