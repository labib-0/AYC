# AYAAN CLOTHING (AYC) — Database Architecture & Schema Reference

**Document Purpose**: Definitive technical specification for the PostgreSQL 16 database, relational schema, table relationships, foreign-key constraints, index optimizations, sequential sorting attributes, and data integrity invariants.
**Audience**: Database Administrators, Backend Engineers, Data Architects, System Auditors, and Site Reliability Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, PostgreSQL 16 (`ayaan_production`), 165 catalog product rows.
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Database Engine & Connection Architecture

* **Database Engine**: PostgreSQL 16.x.
* **Database Name**: `ayaan_production` (Production) / `ayaan_testing` (CI & Automated Test Suites).
* **Database User**: `ayaan` (Production) / `ayaan_test_user` (CI).
* **Character Set & Collation**: UTF-8 with standard Unicode collation.
* **Connection**: Local TCP connection on port `5432` / Unix domain socket.
* **Migration Inventory**: 94 versioned migrations located in `backend/database/migrations/`.
* **Configuration Discrepancy Note**: While `backend/.env.example` includes a generic `mysql` template for local quickstarts, the production environment, CI/CD pipeline, and all automated integration test suites run strictly on **PostgreSQL 16**.

---

## 2. Core Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ EMAIL_VERIFICATION_TOKENS : "has challenges"
    USERS ||--o{ ORDERS : "places"
    USERS ||--o{ CARTS : "owns"
    USERS ||--o{ ADDRESSES : "saves"
    USERS ||--o{ QUOTES : "submits RFQs"

    PRODUCTS ||--o{ PRODUCT_IMAGES : "has gallery"
    PRODUCTS ||--o{ PRODUCT_VARIANTS : "has sizes/colors"
    PRODUCTS ||--o{ PRODUCT_PRICING_TIERS : "has volume pricing"
    PRODUCTS ||--o{ PRODUCT_PACKAGE_ALLOCATIONS : "has carton ratios"
    PRODUCTS ||--o| PRODUCT_SHIPPING_PACKAGE_PROFILES : "has shipping specs"
    PRODUCTS ||--o| PRODUCT_OFFER_SHEETS : "has pre-generated PDF"
    PRODUCTS }o--|| BRANDS : "manufactured by"
    PRODUCTS }o--o{ CATEGORIES : "categorized in"

    ORDERS ||--|{ ORDER_ITEMS : "contains"
    ORDERS ||--o{ ORDER_STATUS_EVENTS : "logs timeline"
    ORDERS ||--o{ PAYMENTS : "settled via"
    ORDERS ||--o| ORDER_IDEMPOTENCY_KEYS : "locked by"
    ORDERS ||--o{ ORDER_EMAIL_DISPATCHES : "tracks email deliveries"

    QUOTES ||--|{ QUOTE_ITEMS : "details"
    QUOTES ||--o{ QUOTATIONS : "yields formal"
    QUOTATIONS ||--|{ QUOTATION_ITEMS : "itemizes"
    QUOTES ||--o{ RFQ_MESSAGES : "negotiates via"
```

---

## 3. Major Table Schema Specifications

### A. Authentication & Identity
1. **`users`**:
   - `id`: `bigint PK`
   - `name`: `varchar(255)`
   - `email`: `varchar(255) nullable` (unique for registered web accounts)
   - `password`: `varchar(255)` (Bcrypt hash)
   - `role`: `varchar(50)` (`customer` or `admin`)
   - `is_super_admin`: `boolean default false`
   - `status`: `varchar(50)` (`active`, `inactive`)
   - `google_id`: `varchar(255) nullable` (OAuth provider ID)
   - `avatar_url`: `text nullable`
   - `email_verified_at`: `timestamp nullable` (**Mandatory gate for ordering**)
2. **`email_verification_tokens`**:
   - `id`: `bigint PK`
   - `user_id`: `bigint FK -> users.id` (cascade delete)
   - `email`: `varchar(255)`
   - `token_hash`: `varchar(64)` (SHA-256 hash of 256-bit challenge secret)
   - `expires_at`: `timestamp` (24-hour expiration)
   - `used_at`: `timestamp nullable`

### B. Catalog, Products & Taxonomies
1. **`products`**:
   - `id`: `bigint PK`
   - `product_id`: `varchar(50) UNIQUE` (e.g. `AYC-2026-0101`)
   - `name`: `varchar(255)`
   - `slug`: `varchar(255) UNIQUE`
   - `sku`: `varchar(100) UNIQUE`
   - `brand_id`: `bigint FK -> brands.id`
   - `short_description`: `text nullable`
   - `description`: `text nullable`
   - `material`: `varchar(100)`
   - `color_name`: `varchar(100)`
   - `color_hex`: `varchar(20)`
   - `audience`: `varchar(50)` (`MEN`, `WOMEN`, `BOYS`, `GIRLS`, `UNISEX`)
   - `wholesale_price`: `decimal(10,2)`
   - `msrp_price`: `decimal(10,2)`
   - `cost_price`: `decimal(10,2)`
   - `moq`: `integer default 1`
   - `stock`: `integer default 0`
   - `status`: `varchar(50)` (`published`, `draft`, `archived`)
   - **`sort_order`**: `integer default 0` (**Manual catalog sequence position**)
   - **`is_pinned`**: `boolean default false` (**Pinned above unpinned products**)
   - **`is_featured`**: `boolean default false`
   - **`is_hot`**: `boolean default false`
   - **`is_new`**: `boolean default false`
   - `created_at`, `updated_at`: `timestamp`
2. **`categories`**:
   - `id`: `bigint PK`
   - `name`: `varchar(255)`
   - `slug`: `varchar(255) UNIQUE`
   - `sort_order`: `integer default 0`
   - `is_active`: `boolean default true`
3. **`brands`**:
   - `id`: `bigint PK`
   - `name`: `varchar(255)`
   - `slug`: `varchar(255) UNIQUE`
   - `logo_url`: `text nullable`
   - `sort_order`: `integer default 0`
   - `is_active`: `boolean default true`
4. **`homepage_featured_products`**:
   - `id`: `bigint PK`
   - `product_id`: `bigint FK -> products.id`
   - `sort_order`: `integer default 0`

### C. Commercial Orders & Checkout
1. **`orders`**:
   - `id`: `bigint PK`
   - `order_number`: `varchar(100) UNIQUE` (e.g. `AYC-ORD-2026-0482`)
   - `user_id`: `bigint FK -> users.id`
   - `status`: `varchar(50)` (`pending_payment`, `payment_uploaded`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`)
   - `total_amount`: `decimal(12,2)`
   - `subtotal`: `decimal(12,2)`
   - `shipping_amount`: `decimal(10,2)`
   - `discount_amount`: `decimal(10,2) default 0.00`
   - `currency`: `varchar(10) default 'USD'`
   - `shipping_method`: `varchar(50)` (`air_freight`, `sea_freight`, `ex_factory`)
   - `payment_method`: `varchar(50)` (`bank_wire`, `lc`, `cash`)
   - `shipping_address`: `jsonb`
   - `billing_address`: `jsonb`
   - `created_at`, `updated_at`: `timestamp`
2. **`order_items`**:
   - `id`: `bigint PK`
   - `order_id`: `bigint FK -> orders.id` (cascade delete)
   - `product_id`: `bigint FK -> products.id`
   - `product_name`: `varchar(255)`
   - `sku`: `varchar(100)`
   - `unit_price`: `decimal(10,2)`
   - `quantity`: `integer`
   - `subtotal`: `decimal(12,2)`
   - `package_breakdown`: `jsonb nullable`
3. **`order_idempotency_keys`**:
   - `id`: `bigint PK`
   - `idempotency_key`: `varchar(100) UNIQUE`
   - `order_id`: `bigint FK -> orders.id`
   - `expires_at`: `timestamp`

---

## 4. Sequential Sorting & Catalog Invariants

1. **Deterministic Indexing**:
   - Manual sequence is preserved via integer `sort_order` on `products`, `categories`, and `brands`.
   - Index `CREATE INDEX idx_products_sort_order ON products (sort_order ASC);` optimizes manual catalog queries.
2. **Pinned Hierarchy Constraint**:
   - In `ProductController::reorder()`, the server verifies that `min(sort_order WHERE is_pinned = false) > max(sort_order WHERE is_pinned = true)`.
   - If violated, the system shifts all unpinned products below pinned products and normalizes `sort_order` sequentially.
3. **Storefront Featured Sequence**:
   - Storefront queries `orderBy('sort_order', 'asc')` so that featured items appear in their exact relative manual catalog order.

---

## 5. Safe Migration Governance & Destructive Change Policy

1. **Zero Production Resets**: Commands such as `migrate:fresh`, `migrate:reset`, or `migrate:rollback` against production are strictly forbidden.
2. **Non-Destructive Column Changes**: Schema modifications must be additive (adding nullable columns or columns with safe defaults). Dropping or renaming columns requires a multi-release deprecation cycle.
3. **Automated Migration Gate**: Production migrations execute via `scripts/deploy-production.sh --execute --run-migrations`. If migrations are not explicitly authorized, the deployment script executes code updates without modifying the database.
4. **Automated Rollback Safeguard**: Deployment rollbacks restore frontend and backend code pointers immediately, with **zero database rollback**, guaranteeing customer data preservation.
