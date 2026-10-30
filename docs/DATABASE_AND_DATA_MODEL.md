# AYAAN CLOTHING (AYC) — Data Model Dictionary & Entity Catalog

**Document Purpose**: Comprehensive data model dictionary, field-level entity specifications, lifecycle state machines, identifier invariants, and schema evolution history.
**Audience**: Database Administrators, Backend Engineers, Data Analysts, and System Architects.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, PostgreSQL 16 (`ayaan_production`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Data Model Conventions & Standards

The AYC platform utilizes **PostgreSQL 16** as its authoritative, ACID-compliant relational datastore:

1. **Primary Keys**: Auto-incrementing 64-bit integers (`bigserial PK`).
2. **Monetary Precision**: Stored as exact `decimal(10,2)` or `decimal(12,2)` values in standard USD base currency. All calculations are executed using PHP `bcmath` extension to eliminate floating-point rounding errors.
3. **JSONB Structures**: Utilized for flexible structured metadata that does not require direct relational indexing, such as `specifications` (fabric composition, GSM, weave), `package_breakdown` (size/color curve snapshots), and `shipping_address`.
4. **Timestamps**: All tables maintain UTC `created_at` and `updated_at` timestamps.
5. **Soft Deletions**: Soft delete timestamps (`deleted_at`) are utilized on high-value business entities (products, categories, brands, orders) to prevent accidental data loss.
6. **No Production Truncation**: Database resets (`migrate:fresh`, `db:wipe`, `TRUNCATE`) are strictly prohibited in production.

---

## 2. Product Catalog Data Model & Identifiers

A product in AYC is defined by a rigorous set of identifiers with distinct uniqueness and business semantics:

| Identifier Field | Format / Example | Uniqueness | Purpose & Semantics |
| :--- | :--- | :--- | :--- |
| **`id`** | `bigint` (e.g. `101`) | **Globally Unique** | Internal database primary key for foreign-key relations. |
| **`product_id`** | `string` (e.g. `AYC-2026-0101`) | **Globally Unique** | Visible commercial identifier used on Offer Sheets, Proforma Invoices, and warehouse labels. |
| **`sku`** | `string` (e.g. `AYN-ROMP-01`) | **Globally Unique** | Stock Keeping Unit used for inventory management and barcode scanning. |
| **`slug`** | `string` (e.g. `baby-long-sleeve-cotton-romper-101`) | **Globally Unique** | Canonical URL slug for SEO routing (`/products/[slug]`). |
| **`name`** | `string` (e.g. `Baby Long Sleeve Cotton Romper`) | **Non-Unique** | Buyer-facing product title. Multiple products may share names when differentiated by SKU/color. |
| **`sort_order`** | `integer` (e.g. `0, 1, 2...`) | **Sequential Integer** | Explicit manual position established by factory merchandisers for catalog and storefront ordering. |
| **`is_pinned`** | `boolean` (default `false`) | **Boolean Flag** | Anchors products at the top of the catalog ahead of all unpinned products. |

### Complete `products` Table Definition
```sql
CREATE TABLE products (
    id BIGSERIAL PRIMARY KEY,
    product_id VARCHAR(50) NOT NULL UNIQUE,
    sku VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    brand_id BIGINT REFERENCES brands(id) ON DELETE RESTRICT,
    short_description TEXT,
    description TEXT,
    material VARCHAR(100) NOT NULL,
    color_name VARCHAR(100),
    color_hex VARCHAR(20),
    audience VARCHAR(50) NOT NULL,
    product_type VARCHAR(100) DEFAULT 'Apparel',
    wholesale_price DECIMAL(10,2) NOT NULL,
    msrp_price DECIMAL(10,2) NOT NULL,
    cost_price DECIMAL(10,2) NOT NULL,
    moq INTEGER NOT NULL DEFAULT 1,
    stock INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(50) NOT NULL DEFAULT 'published',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_hot BOOLEAN NOT NULL DEFAULT FALSE,
    is_new BOOLEAN NOT NULL DEFAULT FALSE,
    is_limited_deal BOOLEAN NOT NULL DEFAULT FALSE,
    is_best_deal BOOLEAN NOT NULL DEFAULT FALSE,
    weight_grams INTEGER DEFAULT 250,
    specifications JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_products_sort_order ON products (sort_order ASC);
CREATE INDEX idx_products_status ON products (status);
CREATE INDEX idx_products_brand ON products (brand_id);
```

---

## 3. Order & Commercial Transaction Data Model

### A. `orders` Table
```sql
CREATE TABLE orders (
    id BIGSERIAL PRIMARY KEY,
    order_number VARCHAR(100) NOT NULL UNIQUE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(50) NOT NULL DEFAULT 'pending_payment',
    fulfillment_status VARCHAR(50) NOT NULL DEFAULT 'unfulfilled',
    payment_status VARCHAR(50) NOT NULL DEFAULT 'unpaid',
    subtotal DECIMAL(12,2) NOT NULL,
    discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    shipping_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    tax_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    total_amount DECIMAL(12,2) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    shipping_method VARCHAR(50) NOT NULL,
    payment_method VARCHAR(50) NOT NULL,
    shipping_address JSONB NOT NULL,
    billing_address JSONB NOT NULL,
    consignee_name VARCHAR(255),
    consignee_company VARCHAR(255),
    consignee_tax_id VARCHAR(100),
    tracking_number VARCHAR(100),
    carrier_name VARCHAR(100),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_orders_user ON orders (user_id);
CREATE INDEX idx_orders_status ON orders (status);
CREATE INDEX idx_orders_created ON orders (created_at DESC);
```

### B. Order State Machine Transitions
```mermaid
stateDiagram-v2
    [*] --> pending_payment: Checkout Placed (Idempotency Locked)
    pending_payment --> payment_uploaded: Customer Uploads Wire Transfer Receipt
    payment_uploaded --> confirmed: Finance Admin Verifies Deposit
    confirmed --> processing: Warehouse Packing & Assortment Assembly
    processing --> shipped: Carrier Dispatched (Tracking Assigned)
    shipped --> delivered: Commercial Port / Buyer Delivery Confirmed
    pending_payment --> cancelled: Expired or Cancelled
    payment_uploaded --> cancelled: Invalid Receipt / Payment Rejected
    confirmed --> cancelled: Mutual Cancellation (Restores Inventory)
```

---

## 4. Historical Schema Discrepancy Reconciliation

During historical development, earlier documentation referenced prospective or legacy columns that were refined during production hardening:

1. **`shipping_status` vs `fulfillment_status`**:
   - *Historical Note*: Early draft specs referenced `shipping_status`.
   - *Authoritative Truth*: The physical database column is **`fulfillment_status`** (`unfulfilled`, `partially_fulfilled`, `fulfilled`). Shipping carrier tracking is represented via `tracking_number` and `carrier_name`.
2. **`customer_status`**:
   - *Historical Note*: References to `customer_status` in legacy notes suggested a physical database column.
   - *Authoritative Truth*: `customer_status` is an appended Eloquent accessor (`getCustomerStatusAttribute`) dynamically derived from verification date, order count, and activity timestamps.
3. **Inventory Deduction Timing**:
   - *Historical Note*: Earlier notes claimed stock was deducted immediately upon order placement.
   - *Authoritative Truth*: Storefront order placement (`OrderController::store`) does **not** deduct physical inventory to prevent inventory lockup from unpaid orders. Inventory is decremented only upon administrative payment confirmation (`confirmed` status) or immediate in-person POS counter sale (`AdminPosSaleService`).
4. **Database Engine**:
   - *Historical Note*: `.env.example` specifies `DB_CONNECTION=mysql`.
   - *Authoritative Truth*: Production, CI pipelines, and all automated feature tests operate strictly on **PostgreSQL 16**.

---

## 5. Related Architecture Documents

* **[`DATABASE.md`](DATABASE.md)**: Authoritative PostgreSQL schemas, migrations, relations, and indexes.
* **[`BACKEND.md`](BACKEND.md)**: Laravel model definitions, Eloquent relationships, and transactions.
* **[`PAYMENTS_AND_INVENTORY.md`](PAYMENTS_AND_INVENTORY.md)**: Inventory mutation models and payment confirmation rules.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: Checkout pipeline and order states.
