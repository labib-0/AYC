# Orders, Payments & Receipts — Historical Architecture & Evolution Reference

> [!WARNING]
> **Historical Predecessor Document — Explicitly Superseded:**
> This document is maintained for architectural evolution records, audit history, and design rationale tracking. The active, canonical technical specifications for orders, checkout, payments, and inventory are maintained in:
> - **[docs/ORDERS_AND_CHECKOUT.md](ORDERS_AND_CHECKOUT.md)** — Canonical checkout pipeline, multidimensional state machine, and confirmation modal.
> - **[docs/PAYMENTS_AND_INVENTORY.md](PAYMENTS_AND_INVENTORY.md)** — Payment verification workflows, WebP receipt storage, and atomic inventory mutations.
> - **[docs/DATABASE.md](DATABASE.md)** — Authoritative PostgreSQL 16 schema definitions, constraints, and migrations.

---

## 1. Evolution of the Order & Inventory Architecture

During the early development phases of AYAAN CLOTHING (prior to October 2026), several core workflow patterns were designed around standard retail e-commerce conventions. As the platform matured into a specialized B2B international garment export system, four critical architectural shifts were implemented:

```mermaid
timeline
    title AYC Architectural Evolution (Orders & Inventory)
    Initial Phase : Stock deducted at checkout submission
                  : Customer "Reorder Past Order" button
                  : Generic image uploads for receipts
    Production Hardening : Stock deduction deferred to wire payment approval
                         : Reorder button removed due to finite factory surplus lots
                         : Strict WebP transcoding (10MB limit, zero PDF)
                         : Multi-column order states (status, payment_status, fulfillment_status)
    Release Baseline : Automated CI/CD validation
                     : Single-pointer shared release infrastructure
                     : Two-pass atomic stock decrement with row locks
```

### Architectural Shift 1: Stock Deduction Timing
- **Legacy Conception**: Initial drafts deducted physical warehouse stock immediately when a customer submitted the checkout form (`OrderController::store`).
- **Production Vulnerability**: Because B2B apparel exports are settled via international bank telegraphic transfers (T/T or SWIFT wire) requiring 1 to 3 business days to clear, deducting stock at checkout allowed uncommitted buyers to create unpaid orders that locked finite surplus garment inventories.
- **Modern Resolution (Evidence `INV-001`)**: Physical inventory is **NOT** decremented at web checkout. The order is stored with `status: 'pending'` and `payment_status: 'pending'`. Stock availability is verified under lock, but physical deduction across `product_variants`, `inventories`, and `products` is strictly deferred until an authorized merchandiser confirms payment (`AdminOrderController::verifyPayment`). For in-person showroom sales (`/ayc/pos`), stock is decremented immediately at the counter by `AdminPosSaleService`.

### Architectural Shift 2: Customer Reorder Action Removal
- **Legacy Conception**: A "Reorder" action in the customer portal allowed one-click duplication of previously purchased orders.
- **Production Vulnerability**: In wholesale garment export overruns, production batches are strictly finite (e.g. 1,200 jackets produced for a canceled European brand order). Once an overrun lot is sold, factory fabric availability and unit pricing change. Allowing blind reorders caused severe inventory inconsistencies and pricing disputes.
- **Modern Resolution**: The reorder button was permanently removed from both customer and admin interfaces. Repeat purchases must originate from the live catalog or through the OEM Request for Quotation (RFQ) pipeline.

### Architectural Shift 3: Payment Proof Ingestion & Processing
- **Legacy Conception**: Allowed raw image and PDF uploads for wire transfer receipts.
- **Production Vulnerability**: PDF documents could contain embedded malicious scripts, and uncompressed multi-megapixel camera photos caused disk bloat and slow admin rendering.
- **Modern Resolution**: [`ReceiptImageService.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/ReceiptImageService.php) enforces a 10 MB ceiling, strict image MIME validation via GD (`image/jpeg`, `image/png`, `image/webp`), dimension bounding (10px–8000px), and automated transcoding to optimized WebP format (quality 85). PDFs are strictly disallowed.

### Architectural Shift 4: Role-Based Review Permissions
- **Legacy Conception**: Single generic permission `orders.verify_payment`.
- **Modern Resolution**: Granular RBAC permissions in PostgreSQL:
  - `payment.receipt.verify`: Grants authority to inspect bank transfers, match SWIFT transaction references, and trigger `$order->decrementInventory()`.
  - `payment.receipt.reject`: Grants authority to reject invalid receipts with customer notifications and re-upload requests.

---

## 2. Historical vs. Canonical Status Dimensions

The table below reconciles historical design placeholders with the active PostgreSQL 16 schema:

| Dimension | Historical Placeholder | Active Database Column | Active Allowed Values | Modern Operational Meaning |
| :--- | :--- | :--- | :--- | :--- |
| **System Status** | `Pending` | `orders.status` | `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `refunded` | Administrative and fulfillment stage |
| **Payment Status** | `PendingVerification` | `orders.payment_status` | `pending`, `payment_submitted`, `paid`, `failed`, `refunded` | Banking settlement status |
| **Fulfillment Status**| `unfulfilled` | `orders.fulfillment_status`| `unfulfilled`, `processing`, `shipped`, `delivered`, `returned`, `partially_shipped` | Cargo container dispatch status |
| **Customer Status** | *(Implicit)* | Computed Eloquent Accessor (`customer_status`) | `ORDER_PLACED`, `PAYMENT_PENDING`, `WAITING_FOR_APPROVAL`, `ORDER_CONFIRMED`, `ON_SHIPMENT` | Customer dashboard display badge |

---

## 3. Order Item Snapshot Invariant

A foundational invariant introduced early and strictly maintained in production is complete order snapshotting in `order_items`:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ order_items Table Schema (PostgreSQL 16)                              │
├────────────────────────────────────────────────────────────────────────┤
│ - order_id                 (FK -> orders.id)                           │
│ - product_id               (FK -> products.id)                         │
│ - product_variant_id       (FK -> product_variants.id)                 │
│ - product_name             (VARCHAR snapshot: locked title)            │
│ - product_slug             (VARCHAR snapshot: locked URL slug)         │
│ - sku                      (VARCHAR snapshot: locked SKU)              │
│ - unit_price               (DECIMAL snapshot: locked price per pc)     │
│ - buying_price_at_sale     (DECIMAL snapshot: factory sourcing cost)   │
│ - quantity                 (INTEGER: total units ordered)              │
│ - package_breakdown        (JSONB: size and color assortment curves)   │
│ - subtotal                 (DECIMAL: unit_price * quantity)            │
└────────────────────────────────────────────────────────────────────────┘
```

This guarantees that:
1. Subsequent catalog edits (e.g. price increases, title updates, description changes) never alter past commercial contracts.
2. Gross profit margin reporting remains 100% accurate over time using `buying_price_at_sale`.
3. Commercial Invoices, Packing Lists, and Proforma Invoices generated months after order placement match the exact transactional figures.

---

## 4. Cross-Reference Index

- **Canonical Active Specs**:
  - [docs/ORDERS_AND_CHECKOUT.md](ORDERS_AND_CHECKOUT.md)
  - [docs/PAYMENTS_AND_INVENTORY.md](PAYMENTS_AND_INVENTORY.md)
  - [docs/ADMIN_POS_AND_PERMISSIONS.md](ADMIN_POS_AND_PERMISSIONS.md)
- **Data Model**:
  - [docs/DATABASE.md](DATABASE.md)
  - [docs/DATABASE_AND_DATA_MODEL.md](DATABASE_AND_DATA_MODEL.md)
- **Document Generation**:
  - [docs/COMMERCIAL_DOCUMENTS.md](COMMERCIAL_DOCUMENTS.md)
  - [docs/PROFORMA_INVOICES.md](PROFORMA_INVOICES.md)
