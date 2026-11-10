# 04 — Domain Model & Data Dictionary

## 1. Complete Entity-Relationship (ER) Architecture

The AYAAN CLOTHING relational schema in **PostgreSQL 16** is organized around twelve interconnected domain aggregates.

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    USERS ||--o{ ADDRESSES : owns
    USERS ||--o{ WISHLISTS : maintains
    USERS ||--o{ CARTS : maintains
    USERS ||--o{ RFQ_MESSAGES : sends
    USERS ||--o{ QUOTATIONS : receives
    USERS }o--o{ ROLES : assigned
    ROLES }o--o{ PERMISSIONS : contains

    USERS ||--o{ COUPON_ADMIN_BINDINGS : assigned_manager
    COUPONS ||--o{ COUPON_ADMIN_BINDINGS : bound_to
    COUPONS ||--o{ COUPON_OWNERSHIP_HISTORIES : logs_transfers
    COUPONS ||--o{ ORDERS : applied_to

    BRANDS ||--o{ PRODUCTS : manufactures
    SUPPLIERS ||--o{ PRODUCTS : supplies
    CATEGORIES }o--o{ PRODUCTS : categorizes
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ PRODUCT_IMAGES : has
    PRODUCTS ||--o{ PRODUCT_PRICING_TIERS : defines
    PRODUCTS ||--o{ PRODUCT_PACKAGE_ALLOCATIONS : packages
    PRODUCTS ||--o{ INVENTORIES : tracks
    WAREHOUSES ||--o{ INVENTORIES : stores
    INVENTORIES ||--o{ ADMIN_INVENTORY_ADJUSTMENTS : audit_log

    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ ORDER_STATUS_EVENTS : tracks_state
    ORDERS ||--o{ ORDER_EMAIL_DISPATCHES : records_delivery
    ORDERS ||--o{ ORDER_IDEMPOTENCY_KEYS : guards_duplicates
    ORDERS ||--o{ PAYMENTS : settles

    QUOTES ||--o{ QUOTE_ITEMS : contains
    QUOTATIONS ||--o{ QUOTATION_ITEMS : contains

    CMS_PAGES ||--o{ CMS_FORM_SUBMISSIONS : captures
```

---

## 2. Core Domain Data Dictionary

### 2.1 Identity & Access (`users`, `roles`, `permissions`)

#### `users` Table
Stores all authenticated user entities across the platform. B2B wholesale buyers and internal administrative personnel share this table, distinguished by rigid role and status attributes.

| Column | Type | Nullable | Default | Constraints / Index | Description |
|---|---|:---:|---|---|---|
| `id` | `BIGSERIAL` | No | Auto | **PK** | Unique surrogate user identifier. |
| `name` | `VARCHAR(255)` | No | — | Index | Full individual name or primary contact person. |
| `email` | `VARCHAR(255)` | Yes | NULL | **Unique**, Index | Canonical login email address. (Nullable for POS walk-in accounts). |
| `password` | `VARCHAR(255)` | Yes | NULL | — | Bcrypt-hashed password. (Nullable for Google OAuth accounts). |
| `role` | `VARCHAR(32)` | No | `'customer'` | Index | Primary system role (`'admin'`, `'customer'`). |
| `status` | `VARCHAR(32)` | No | `'active'` | Index | Account state (`'active'`, `'inactive'`, `'suspended'`). Inactive admins are blocked from login and storefront preview. |
| `is_super_admin` | `BOOLEAN` | No | `false` | Index | Flag granting unrestricted platform-wide governance. |
| `phone` | `VARCHAR(64)` | Yes | NULL | Index | WhatsApp/mobile telephone number with international dial code. |
| `company_name` | `VARCHAR(255)`| Yes | NULL | Index | Legal enterprise name for B2B wholesale buyers. |
| `tax_id` | `VARCHAR(64)` | Yes | NULL | — | Corporate VAT, EIN, or TRN business registration number. |
| `b2b_approval_status`| `VARCHAR(32)` | No | `'pending'` | Index | Status of wholesale buyer vetting (`'pending'`, `'approved'`, `'rejected'`). |
| `b2b_payment_terms` | `VARCHAR(32)` | No | `'none'` | — | Commercial payment credit terms (`'none'`, `'net_30'`, `'net_60'`). |
| `email_verified_at` | `TIMESTAMP` | Yes | NULL | Index | Timestamp when buyer verified email address. Mandatory for checkout. |
| `google_id` | `VARCHAR(128)`| Yes | NULL | **Unique** | Google OAuth Socialite subject identifier. Isolated to customer accounts. |
| `created_at` / `updated_at` | `TIMESTAMP` | No | NOW() | — | Eloquent audit timestamps. |
| `deleted_at` | `TIMESTAMP` | Yes | NULL | Index | Soft deletion timestamp. |

#### `roles` & `permissions` Tables
Powers the granular Role-Based Access Control (RBAC) engine for internal staff.

- **`roles`**: Defines named administrative roles (`slug` unique: `'super_admin'`, `'catalog_manager'`, `'sales_manager'`, `'inventory_officer'`).
- **`permissions`**: Defines granular authorization gates (`slug` unique: `'products.create'`, `'orders.update'`, `'coupons.manage'`, `'pos.operate'`).
- **`role_user`**: Many-to-many junction binding users to roles with `assigned_by` audit tracking.
- **`permission_role`**: Many-to-many junction binding permissions to roles.

---

### 2.2 Product Master Data & Inventory

#### `products` Table
Houses all commercial styles, fabrications, wholesale pricing structures, and sorting invariants.

| Column | Type | Nullable | Default | Constraints / Index | Description |
|---|---|:---:|---|---|---|
| `id` | `BIGSERIAL` | No | Auto | **PK** | Internal unique product ID. |
| `product_id` | `VARCHAR(64)` | Yes | NULL | **Unique**, Index | Human-readable alphanumeric style code (e.g., `'AYC-TSH-001'`). |
| `name` | `VARCHAR(255)` | No | — | Index | Primary commercial style title. |
| `slug` | `VARCHAR(255)` | No | — | **Unique**, Index | SEO URL slug for storefront PDP. |
| `previous_slugs` | `JSONB` | Yes | `'[]'` | — | Array of historical slugs redirected (301) to current slug. |
| `brand_id` | `BIGINT` | Yes | NULL | **FK** -> `brands(id)` | Manufacturing or licensee brand relationship. |
| `supplier_id` | `BIGINT` | Yes | NULL | **FK** -> `suppliers(id)`| Sourcing factory relationship. |
| `description` | `TEXT` | Yes | NULL | — | Formatted marketing and fabric composition copy. |
| `sort_order` | `INTEGER` | No | `0` | Index | **Authoritative catalog position**. Lower numbers appear first. |
| `is_pinned` | `BOOLEAN` | No | `false` | Index | **Pinned Invariant**: Pinned products always precede unpinned items. |
| `pinned_at` | `TIMESTAMP` | Yes | NULL | — | Timestamp of pinning action. |
| `status` | `VARCHAR(32)` | No | `'draft'` | Index | Lifecycle state (`'published'`, `'draft'`, `'archived'`). |
| `is_hidden_from_storefront` | `BOOLEAN` | No | `false` | Index | Hide style from public storefront search while retaining direct link. |
| `is_sold_out` | `BOOLEAN` | No | `false` | Index | Manual override marking style as sold out regardless of stock. |
| `buying_price` | `NUMERIC(10,2)`| Yes | NULL | — | Internal factory purchase cost for profit margin analytics. |
| `wholesale_price` | `NUMERIC(10,2)`| No | `0.00` | Index | Base wholesale price per piece for Tier 1 quantities. |
| `moq` | `INTEGER` | No | `1` | Index | Minimum Order Quantity required to add style to cart. |
| `bulk_pricing_enabled` | `BOOLEAN` | No | `false` | — | Flag enabling automated Tier 2 and Tier 3 volume discounts. |
| `total_stock` | `INTEGER` | No | `0` | Index | Aggregated available inventory across all variants. |
| `design_type` | `VARCHAR(64)` | Yes | NULL | Index | Category layout design (`'knitwear'`, `'woven'`, `'denim'`, `'outerwear'`). |
| `specifications` | `JSONB` | Yes | `'{}'` | — | Structured apparel specs (GSM, Yarn Count, Weave, Shrinkage). |
| `package_assortment` | `TEXT` | Yes | NULL | — | Human-readable breakdown of size/color ratio per master carton. |
| `created_at` / `updated_at` | `TIMESTAMP` | No | NOW() | — | Eloquent audit timestamps. |
| `deleted_at` | `TIMESTAMP` | Yes | NULL | Index | Soft deletion timestamp. |

#### `product_variants` Table
Stores discrete size, color, and SKU combinations for a product.
- **`id`**: PK.
- **`product_id`**: FK -> `products(id)`.
- **`sku`**: Unique alphanumeric stock keeping unit code.
- **`color`**: Color name or hex reference.
- **`size`**: Size specification (`'S'`, `'M'`, `'L'`, `'XL'`, `'2XL'`).
- **`barcode`**: EAN-13 or Code-128 barcode scanned in physical POS operations.
- **`price_override`**: Nullable price overriding parent wholesale price.

#### `inventories` & `admin_inventory_adjustments` Tables
- **`inventories`**: Tracks stock quantities on hand per variant and warehouse (`warehouse_id`, `product_variant_id`, `quantity`).
- **`admin_inventory_adjustments`**: Immutable audit log recording every inventory mutation:
  - `adjusted_by`: Admin user ID.
  - `previous_quantity`, `new_quantity`, `change_amount`.
  - `reason`: Explanation (`'shipment_received'`, `'stocktake_correction'`, `'damaged_goods'`).

---

### 2.3 Pricing, Coupons & Manager Commissions

#### `coupons` Table
Enforces promotional customer discounts and sales manager commission rules.

| Column | Type | Nullable | Default | Constraints / Index | Description |
|---|---|:---:|---|---|---|
| `id` | `BIGSERIAL` | No | Auto | **PK** | Unique surrogate coupon ID. |
| `code` | `VARCHAR(64)` | No | — | **Unique**, Index | Alphanumeric uppercase redemption code (e.g., `'GLOBAL2026'`). |
| `discount_type` | `VARCHAR(32)` | No | `'percentage'` | — | Customer discount calculation method (`'percentage'`, `'flat'`). |
| `discount_value` | `NUMERIC(10,2)`| No | `0.00` | — | Customer discount value (percent 1–100 or dollar amount). |
| `min_spend` | `NUMERIC(10,2)`| Yes | NULL | — | Minimum order merchandise subtotal required for eligibility. |
| `max_discount` | `NUMERIC(10,2)`| Yes | NULL | — | Maximum ceiling cap on customer percentage discounts. |
| `manager_commission_type` | `VARCHAR(32)` | No | `'flat'` | Index | Manager earning calculation method: `'flat'`, `'per_piece'` (legacy: `'percentage'`). |
| `manager_commission_value`| `NUMERIC(10,2)`| No | `0.00` | — | Configured manager commission rate ($ flat or $ per piece). |
| `usage_limit` | `INTEGER` | Yes | NULL | — | Maximum total global redemptions allowed. |
| `used_count` | `INTEGER` | No | `0` | — | Total orders completed using this coupon. |
| `is_active` | `BOOLEAN` | No | `true` | Index | Administrative active toggle. |
| `starts_at` / `expires_at` | `TIMESTAMP` | Yes | NULL | Index | Validity date range window. |

#### `coupon_admin_bindings` Table
Binds coupons to designated internal Sales Managers for commission attribution.
- **`coupon_id`**: FK -> `coupons(id)`.
- **`admin_user_id`**: FK -> `users(id)`.
- **`assigned_by`**: Super Admin user ID who executed the assignment.
- **Invariant**: Every coupon must have exactly one active assigned manager before generating qualifying commissionable orders.

---

### 2.4 Orders, Checkout & Snapshots

#### `orders` Table
Stores commercial wholesale transactions, shipping allocations, financial totals, and immutable commission snapshots.

| Column | Type | Nullable | Default | Constraints / Index | Description |
|---|---|:---:|---|---|---|
| `id` | `BIGSERIAL` | No | Auto | **PK** | Internal unique order ID. |
| `reference` | `VARCHAR(64)` | No | — | **Unique**, Index | Public alphanumeric order reference (e.g., `'AYC-20261109-8821'`). |
| `user_id` | `BIGINT` | Yes | NULL | **FK** -> `users(id)` | Placing customer ID. (Nullable for POS guest walk-in orders). |
| `order_source` | `VARCHAR(32)` | No | `'storefront'` | Index | Origin of order (`'storefront'`, `'pos'`, `'admin_draft'`). |
| `operator_id` | `BIGINT` | Yes | NULL | **FK** -> `users(id)` | Internal cashier or admin user ID who booked the order. |
| `status` | `VARCHAR(32)` | No | `'pending_payment'`| Index | Order state (`'pending_payment'`, `'processing'`, `'shipped'`, `'delivered'`, `'cancelled'`). |
| `payment_status` | `VARCHAR(32)` | No | `'unpaid'` | Index | Financial settlement state (`'unpaid'`, `'receipt_uploaded'`, `'verified'`, `'refunded'`). |
| `subtotal` | `NUMERIC(12,2)`| No | `0.00` | — | Gross merchandise subtotal before discounts. |
| `discount_amount` | `NUMERIC(12,2)`| No | `0.00` | — | Total customer discounts applied (coupon + manual). |
| `shipping_amount` | `NUMERIC(12,2)`| No | `0.00` | — | Quoted international freight / delivery charges. |
| `tax_amount` | `NUMERIC(12,2)`| No | `0.00` | — | Assessed taxes, customs duties, or export surcharges. |
| `total_amount` | `NUMERIC(12,2)`| No | `0.00` | Index | Final net payable amount: `subtotal - discounts + shipping + taxes`. |
| `coupon_id` | `BIGINT` | Yes | NULL | **FK** -> `coupons(id)` | Applied promotional coupon ID. |
| `coupon_code` | `VARCHAR(64)` | Yes | NULL | Index | Snapshot of redeemed coupon code. |
| `coupon_manager_id` | `BIGINT` | Yes | NULL | Index | Snapshot of assigned Sales Manager user ID at order creation. |
| `coupon_manager_name` | `VARCHAR(255)`| Yes | NULL | — | Snapshot of Sales Manager name. |
| `coupon_manager_email`| `VARCHAR(255)`| Yes | NULL | — | Snapshot of Sales Manager email. |
| `coupon_manager_commission_type` | `VARCHAR(32)` | Yes | NULL | — | Snapshot of commission type (`'flat'`, `'per_piece'`). |
| `coupon_manager_commission_value`| `NUMERIC(10,2)`| Yes | NULL | — | Snapshot of configured commission rate ($ flat or $/pc). |
| `coupon_manager_commission_piece_quantity` | `INTEGER` | Yes | NULL | — | **Total merchandise piece count** across all line items for per-piece orders. |
| `coupon_manager_commission_amount` | `NUMERIC(10,2)`| Yes | NULL | — | Final calculated commission credited to the manager. |
| `created_at` / `updated_at` | `TIMESTAMP` | No | NOW() | — | Eloquent audit timestamps. |

#### `order_items` Table
Records individual style line items enclosed within an order.
- **`order_id`**: FK -> `orders(id)`.
- **`product_id`**: FK -> `products(id)`.
- **`product_variant_id`**: FK -> `product_variants(id)`.
- **`quantity`**: Total pieces ordered for this specific variant.
- **`unit_price`**: Selling price per piece applied to this order line.
- **`buying_price_at_sale`**: Snapshot of factory cost at time of transaction for immutable profit auditing.
- **`package_breakdown`**: JSONB snapshot of pack assortment ratios and carton allocations.

---

### 2.5 RFQ & Quotations

- **`rfq_messages`**: Initial commercial manufacturing inquiries submitted by buyers.
  - `user_id`, `company_name`, `email`, `target_quantity`, `target_price`, `tech_pack_path`, `specifications`.
- **`quotations`**: Formal commercial quotations generated by sales engineers.
  - `quotation_number`, `rfq_id`, `subtotal`, `valid_until`, `status` (`'draft'`, `'sent'`, `'accepted'`, `'expired'`).
- **`quotation_items`**: Line items within a quotation specifying target fabrics, custom lab dips, and quantity pricing.

---

### 2.6 Dynamic CMS & Forms

- **`cms_pages`**: Dynamic landing and content pages.
  - `title`, `slug`, `sections` (JSONB block structure), `status` (`'published'`, `'draft'`), `seo_metadata`.
- **`cms_form_submissions`**: Public contact, CSR, and inquiry submissions.
  - `form_key`, `submission_data` (JSONB), `idempotency_key`, `ip_address`, `status` (`'new'`, `'reviewed'`, `'archived'`).
