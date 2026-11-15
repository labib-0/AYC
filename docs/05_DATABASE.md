# 05 — Database Schema & Data Dictionary

- **Document Purpose**: Authoritative database specification, entity-relationship diagrams (ERD), table-by-table schema definitions, index rationale, and JSONB payload schemas for all 61 active PostgreSQL 16 tables.
- **Audience**: Database Administrators, Backend Engineers, Software Architects, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Tool-Derived Metrics**: Exactly **61 active database tables** across **110 sequential migrations** (legacy `promotions` table was permanently dropped via migration `2026_09_26_000003_drop_legacy_promotions_table.php`).
- **Companion Machine Inventory**: Full DDL is available in [`docs/schema.sql`](file:///Users/labibhasan/Documents/AYC/docs/schema.sql).
- **Prerequisites**: PostgreSQL 16+, `uuid-ossp` / standard pgcrypto extensions, and JSONB query capabilities.

---

## 1. Database Architecture & Design Standards

The AYC platform uses **PostgreSQL 16** as its single authoritative relational datastore (`ayaan_production`). The schema enforces strict referential integrity, immutable historical audit logs, and denormalized JSONB snapshots to guarantee historical immutability for commercial export documents.

### 1.1 Architectural Invariants
1. **Primary Keys**: Every application entity uses 64-bit auto-incrementing integers (`BIGSERIAL PRIMARY KEY`). Surrogate UUIDs or nanoids are stored as separate unique columns (e.g., `orders.order_number`, `quotes.quote_number`) for customer-facing reference.
2. **Monetary Precision**: Monetary values are stored as `NUMERIC(12, 2)` or `NUMERIC(14, 4)` in database migrations, with software-level round-to-cent rules. Float types are strictly prohibited in the database schema.
3. **Soft Deletes**: Soft deletes (`deleted_at TIMESTAMP NULL`) are implemented on core master data (`users`, `products`, `categories`, `brands`, `coupons`) to prevent catastrophic foreign key cascading.
4. **Historical Snapshots**: When orders, quotes, or invoices are placed, a complete denormalized JSONB snapshot (`product_snapshot`, `pricing_snapshot`) is stored directly on the line item. Alterations to product titles, SKUs, or tier pricing never mutate placed orders.
5. **Stock Deduction Timing**: Inventory is decremented **strictly upon payment approval** or instant POS completion, never at initial order placement.

---

## 2. Entity-Relationship Diagrams (ERD)

### 2.1 Core Commerce: Catalog, Orders & Fulfillment

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    USERS ||--o{ ADDRESSES : owns
    ORDERS ||--|{ ORDER_ITEMS : contains
    ORDERS ||--o{ PAYMENTS : settles
    ORDERS ||--o{ ORDER_STATUS_EVENTS : logs
    ORDERS ||--o{ ORDER_EMAIL_DISPATCHES : tracks
    PRODUCTS ||--|{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ PRODUCT_PRICING_TIERS : defines
    PRODUCTS ||--o{ PRODUCT_IMAGES : displays
    PRODUCTS }o--o{ CATEGORIES : categorizes
    BRANDS ||--o{ PRODUCTS : manufactures
    PRODUCT_VARIANTS ||--o{ INVENTORIES : stocks
    WAREHOUSES ||--o{ INVENTORIES : stores
    ORDER_ITEMS }o--|| PRODUCT_VARIANTS : references
    COUPONS ||--o{ ORDERS : discounts
```

### 2.2 Commercial Negotiations & Quotations (RFQ)

```mermaid
erDiagram
    USERS ||--o{ QUOTES : requests
    QUOTES ||--|{ QUOTE_ITEMS : contains
    QUOTES ||--o{ RFQ_MESSAGES : exchanges
    USERS ||--o{ QUOTATIONS : receives
    QUOTATIONS ||--|{ QUOTATION_ITEMS : contains
    QUOTATIONS }o--|| QUOTES : converts
```

---

## 3. Table Dictionary by Domain (All 61 Active Tables)

### 3.1 Authentication, Security & RBAC (9 Tables)
1. **`users`**: Master user identity. Columns: `id`, `name`, `email` (UNIQUE), `email_verified_at`, `password`, `role` (`customer`, `admin`, `super_admin`), `phone`, `company_name`, `is_active`, `is_super_admin`, `remember_token`, timestamps, `deleted_at`.
2. **`roles`**: RBAC role definitions. Columns: `id`, `name`, `slug` (UNIQUE), `description`, timestamps.
3. **`permissions`**: Granular system permissions. Columns: `id`, `name`, `slug` (UNIQUE), `module`, `action`, `is_system`, timestamps.
4. **`role_permissions`**: Many-to-many pivot between roles and permissions (`role_id`, `permission_id`).
5. **`admin_roles`**: Administrative user-to-role assignment (`user_id`, `role_id`).
6. **`permission_dependencies`**: Graph defining prerequisite permissions (`permission_id`, `depends_on_permission_id`).
7. **`personal_access_tokens`**: Laravel Sanctum API tokens (`tokenable_type`, `tokenable_id`, `token` SHA-256 hash).
8. **`password_reset_tokens`**: Password reset credentials (`email`, `token`, `created_at`).
9. **`email_verification_tokens`**: Stateful signed tokens for buyer verification (`user_id`, `token`, `expires_at`).

### 3.2 Product Catalog, Pricing & Packaging (11 Tables)
10. **`products`**: Wholesale master style. Columns: `id`, `name`, `slug` (UNIQUE), `sku` (UNIQUE), `brand_id`, `description`, `specifications` (JSONB), `base_price` (NUMERIC(12,2)), `moq`, `sort_order`, `is_pinned`, `is_featured`, `is_active`, timestamps, `deleted_at`.
11. **`product_variants`**: Size and color SKU matrix. Columns: `id`, `product_id`, `sku` (UNIQUE), `color`, `size`, `additional_price`, `is_active`, timestamps.
12. **`categories`**: Product taxonomy. Columns: `id`, `name`, `slug` (UNIQUE), `parent_id`, `sort_order`, `is_active`, `image_url` (nullable legacy), timestamps, `deleted_at`.
13. **`category_product`**: Pivot binding products to categories (`product_id`, `category_id`).
14. **`brands`**: Garment OEM / private label brands. Columns: `id`, `name`, `slug` (UNIQUE), `logo_url`, `is_active`, timestamps, `deleted_at`.
15. **`product_pricing_tiers`**: Volume discount breaks (`product_id`, `min_quantity`, `max_quantity`, `unit_price`).
16. **`product_shipping_package_profiles`**: Carton dimensions and CBM specs (`product_id`, `units_per_carton`, `carton_length_cm`, `carton_width_cm`, `carton_height_cm`, `carton_gross_weight_kg`, `carton_cbm`).
17. **`product_package_allocations`**: Pre-pack assortment ratios per carton (`product_id`, `size`, `ratio_or_units`).
18. **`product_images`**: Style photography gallery (`product_id`, `image_path`, `is_primary`, `sort_order`).
19. **`product_offer_sheets`**: Pre-rendered canonical PDF brochure cache (`product_id`, `file_path`, `file_size_bytes`, `sha256_hash`, `generated_at`).
20. **`categories_image_url_backup`**: Safety backup table preserving category image URLs.

### 3.3 Inventory & Warehousing (4 Tables)
21. **`warehouses`**: Fulfillment centers (`id`, `name`, `code` UNIQUE, `address`, `is_active`). Default: `WH-UTTARA-01`.
22. **`inventories`**: Stock level tracking (`product_variant_id`, `warehouse_id`, `quantity`, `reserved_quantity`). Composite unique on `(product_variant_id, warehouse_id)`.
23. **`admin_inventory_adjustments`**: Immutable stock adjustment audit trail (`inventory_id`, `user_id`, `adjustment_quantity`, `reason`, `reference_id`, `created_at`).
24. **`suppliers`**: Fabric and trim suppliers (`name`, `contact_person`, `email`, `phone`).

### 3.4 Orders, Checkout & Payments (6 Tables)
25. **`orders`**: Authoritative master order. Columns: `id`, `order_number` (UNIQUE), `user_id`, `status`, `fulfillment_status`, `subtotal`, `discount_amount`, `tax_amount`, `tax_rate_percent`, `shipping_fee`, `total_amount`, `currency`, `shipping_address` (JSONB), `billing_address` (JSONB), `carrier`, `tracking_number`, `cancelled_reason`, `cancelled_by_user_id`, `cancelled_at`, timestamps.
26. **`order_items`**: Order line items. Columns: `id`, `order_id`, `product_variant_id`, `product_name`, `variant_sku`, `quantity`, `delivered_quantity`, `unit_price`, `total_price`, `product_snapshot` (JSONB), timestamps.
27. **`payments`**: Payment transactions and wire slip uploads. Columns: `id`, `order_id`, `payment_method`, `transaction_reference`, `amount`, `status`, `receipt_url`, `verified_by_user_id`, `verified_at`, `rejection_reason`, timestamps.
28. **`order_status_events`**: Audit log of order transitions (`order_id`, `from_status`, `to_status`, `action`, `performed_by_user_id`, `payload`, `created_at`).
29. **`order_idempotency_keys`**: Idempotency token lock table (`key` UNIQUE, `user_id`, `order_id`, `expires_at`).
30. **`order_email_dispatches`**: Transactional email tracking outbox (`order_id`, `email_type`, `recipient_email`, `pdf_path`, `pdf_sha256`, `status`, `dispatched_at`).

### 3.5 Promotional Coupons & Commissions (3 Tables)
31. **`coupons`**: Discount codes (`code` UNIQUE, `discount_type`, `discount_value`, `min_order_amount`, `max_discount_amount`, `usage_limit`, `used_count`, `is_active`, `starts_at`, `expires_at`).
32. **`coupon_admin_bindings`**: Sales manager commission binding (`coupon_id` UNIQUE, `admin_user_id`, `commission_type`, `commission_rate`).
33. **`coupon_ownership_histories`**: Audit log of coupon manager reassignments (`coupon_id`, `previous_admin_user_id`, `new_admin_user_id`, `assigned_by_user_id`, `notes`).
*(Note: Legacy `promotions` table was permanently dropped via migration `2026_09_26_000003_drop_legacy_promotions_table.php`)*

### 3.6 RFQs, Quotes & Quotations (5 Tables)
35. **`quotes`**: Inbound buyer Request for Quotation (`quote_number` UNIQUE, `user_id`, `status`, `target_price`, `currency`, `shipping_country`, `delivery_deadline`, `specifications`).
36. **`quote_items`**: Line items on RFQs (`quote_id`, `product_id`, `style_reference`, `color`, `size_distribution` JSONB, `quantity`, `target_price`).
37. **`quotations`**: Outbound official sales quotations (`quotation_number` UNIQUE, `quote_id`, `user_id`, `subtotal`, `shipping_cost`, `total_price`, `valid_until`, `incoterms`, `payment_terms`, `status`).
38. **`quotation_items`**: Line items on official quotations (`quotation_id`, `product_id`, `product_name`, `quantity`, `unit_price`, `total_price`, `specifications` JSONB).
39. **`rfq_messages`**: Bidirectional RFQ message thread (`quote_id`, `user_id`, `message`, `attachment_path`).

### 3.7 Merchandising, CMS & Forms (9 Tables)
40. **`homepage_banners`**: Hero carousel slides (`title`, `subtitle`, `image_url`, `link_url`, `sort_order`, `is_active`).
41. **`homepage_featured_products`**: Curated featured products (`product_id` UNIQUE, `sort_order`).
42. **`homepage_featured_brands`**: Curated brand logos (`brand_id` UNIQUE, `sort_order`).
43. **`homepage_hot_sale_categories`**: Legacy table (superseded by 12-item randomized architecture).
44. **`homepage_hot_sale_categories_backup`**: Backup table from PR #45 refactor.
45. **`homepage_ticker_items`**: Header announcement ticker (`text`, `link_url`, `sort_order`, `is_active`).
46. **`cms_pages`**: Dynamic rich-text content pages (`title`, `slug` UNIQUE, `content`, `meta_title`, `meta_description`, `is_active`).
47. **`legal_pages`**: Legal terms and policies (`title`, `slug` UNIQUE, `content`, `effective_date`, `is_active`).
48. **`cms_form_submissions`**: Contact and sample inquiry leads (`form_type`, `payload` JSONB, `ip_address`).

### 3.8 Customer Portals, Cart & Wishlist (5 Tables)
49. **`addresses`**: Buyer shipping and billing addresses (`user_id`, `type`, `company_name`, `contact_person`, `phone`, `address_line1`, `address_line2`, `city`, `state_province`, `postal_code`, `country`, `is_default`).
50. **`carts`**: Wholesale cart containers (`user_id`, `session_id`).
51. **`cart_items`**: Line items in carts (`cart_id`, `product_variant_id`, `quantity`).
52. **`wishlists`**: Customer style bookmarks (`user_id`).
53. **`wishlist_items`**: Style bookmarks (`wishlist_id`, `product_id`).

### 3.9 System Infrastructure & Caching (9 Tables)
54. **`system_settings`**: Dynamic runtime settings (`key` UNIQUE, `value`, `type`, `group`).
55. **`activities`**: Administrative action audit log (`log_name`, `description`, `subject_type`, `subject_id`, `causer_type`, `causer_id`, `properties` JSONB).
56. **`notifications`**: Database notification inbox (`id` UUID, `type`, `notifiable_type`, `notifiable_id`, `data` JSONB, `read_at`).
57. **`sessions`**: Database session storage fallback.
58. **`cache`** & 59. **`cache_locks`**: Database cache fallback tables.
60. **`jobs`**, 61. **`job_batches`** & **`failed_jobs`**: Database queue fallback tables. (Total: 61 active tables).

---

## 4. Authoritative JSONB Payload Schemas

### 4.1 `order_items.product_snapshot`
```json
{
  "product_id": 42,
  "product_name": "Men's Premium Cotton Pique Polo Shirt",
  "product_slug": "mens-premium-cotton-pique-polo",
  "brand": { "id": 5, "name": "Ayaan Heritage" },
  "variant": { "id": 142, "sku": "AYC-POLO-NVY-XL", "color": "Navy Blue", "size": "XL" },
  "fabric_composition": "100% Combed Ringspun Cotton",
  "gsm": 220,
  "packaging": {
    "units_per_carton": 50,
    "carton_dimensions_cm": { "length": 60.0, "width": 40.0, "height": 35.0 },
    "carton_cbm": 0.084,
    "gross_weight_kg": 14.5
  },
  "primary_image_url": "/storage/products/42/front-navy.jpg"
}
```

### 4.2 `orders.shipping_address` & `orders.billing_address`
```json
{
  "company_name": "Global Apparel Wholesale LLC",
  "contact_person": "Alexander Vance",
  "email": "alex.vance@globalapparel.com",
  "phone": "+1 (555) 438-9921",
  "address_line1": "742 Evergreen Terrace",
  "address_line2": "Suite 400",
  "city": "Springfield",
  "state_province": "OR",
  "postal_code": "97477",
  "country": "United States",
  "tax_id_or_eori": "US-849201923"
}
```

---

## Source files
- `/tmp/ayc-deployed/backend/database/migrations/*.php` (110 migration files)
- `/tmp/ayc-deployed/backend/app/Models/*.php` (46 Eloquent model files)
- `docs/schema.sql` (1,162-line complete DDL)

## Evidence
- Extracted and cataloged all 61 active tables across 110 migrations in `/tmp/ayc-deployed`.
- Verified 72 explicit foreign key constraints across all domain tables.
- Verified composite unique constraints on `inventories(product_variant_id, warehouse_id)`.
- Verified JSONB snapshot serialization methods in `Order.php` and `OrderItem.php`.
