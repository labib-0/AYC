> **Document:** `06-DATA-AND-SCHEMA.md` | **Audience:** Both | **Scope:** `All data stores, PostgreSQL 16 schema (65 total / 64 app + migrations tables, 90 FKs, 229 non-PK indexes + PKs), Redis patterns, storage layout, and 134 migration files` | **Verified against:** Local (`development`) · GitHub (`ayaanclproject26-max/ayaan`) · VPS (`srv2010990`) | **Last reconstructed:** `2026-12-12`

# 06 — Data and Schema

This document is the authoritative data-layer specification for **AYAAN CLOTHING (AYC)** across PostgreSQL 16 (`ayaan_production` / `ayaan_testing`), Redis 7, browser client storage, and filesystem/binary storage (`[CONFIRMED]`). Following migration `#131` (`2026_12_04_000001` adding `45` performance indexes) and `contracts/schema.sql` regeneration via `pg_dump`, [`contracts/schema.sql`](../contracts/schema.sql) and live `migrate:fresh` maintain **100% PostgreSQL 16 catalog parity** (`0` drift across `64` app tables) (`[CONFIRMED]`).

---

## 1. Data Stores Overview

| Data Store | Engine & Live Binding | Purpose | Persistence & Backup | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Relational DB** | PostgreSQL `16.15` (`127.0.0.1:5432`, DB `ayaan_production`) | All transactional, catalog, RBAC, order, payment, refund, RFQ, quotation, CMS, audit, session (`SESSION_DRIVER=database`), and `failed_jobs` records | ACID WAL; local daily `pg_dump -Fc` + B2 Restic | Implemented |
| **In-Memory Cache & Queue** | Redis `7.0.15` (`127.0.0.1:6379`, `maxmemory_policy=noeviction` — live `appendonly no`; hardened template `appendonly yes` in `scripts/ops/redis-durability.conf`) | DB 0 queue transport (`QUEUE_CONNECTION=redis`, `REDIS_DB=0`); DB 1 cache (`REDIS_CACHE_DB=1`: versioned catalog, coupon reports, rate limiters, preview grants, impersonation, nonces, search history, worker heartbeats) | Live VPS currently ephemeral until `scripts/ops/redis-durability.conf` is applied by operator (`[REQUIRES_OPERATOR_AUTH]`) | Implemented (hardening templated) |
| **Local Public Media Storage** | Filesystem `/var/www/ayaan/shared/storage/app/public/` (`1,993` files, `297 MB` on `srv2010990`) | Product images, brand logos, banners, branding, SEO OG images, legacy `receipts/` | Repo `scripts/backup/` updated in v2 to target `shared/storage/app/{public,private}` + `shared/*.env*`; live `srv2010990` `/usr/local/bin/*` sync awaiting operator (`[REQUIRES_OPERATOR_AUTH]`, [`24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) | Implemented (v2 fixed in repo) |
| **Local Private Binary Storage** | Filesystem `/var/www/ayaan/shared/storage/app/private/` (`307` files, `222 MB` on `srv2010990`) & `pdf_cache/` | Pre-generated Offer Sheets (`product_offer_sheets/`), cached PI/CI/merged PDFs (`documents_cache/`), new uploaded payment proofs (`order-receipts/` via private signed URLs), private RFQ attachments (`rfq-attachments/`), refund proofs (`refund-proofs/`), downsampled PDF image cache (`pdf_cache/`) | Covered in repo `scripts/backup/*` v2; excluded from live `srv2010990` scripts until operator syncs (`/usr/local/bin/`) | Implemented (v2 fixed in repo) |
| **MaxMind GeoIP MMDB** | Binary file `backend/database/maxmind/GeoLite2-Country.mmdb` (`8.0 MB`) | Offline country lookup (`BD` storefront access lock) | Updated weekly via `geoip:update`; committed in git | Implemented |
| **Browser Client Storage** | IndexedDB (`AyaanRfqDraftDB`), `sessionStorage`, `localStorage`, cookies | Guest RFQ binary attachments (IndexedDB, 7-day TTL), guest checkout draft & wishlist/cart state, admin preview (`ayc_admin_preview` HttpOnly cookie) | Client-only; ephemeral | Implemented |

---

## 2. Live PostgreSQL 16 Schema vs. `contracts/schema.sql` & Legacy `05_DATABASE.md`

Direct `information_schema` / `pg_catalog` introspection on `ayaan_production` (`srv2010990`) compared against [backend/database/migrations/](../backend/database/migrations) and [`contracts/schema.sql`](../contracts/schema.sql):

| Metric | Live Production DB (`srv2010990`, pre-`#131`) | Code Migrations (131-file verified baseline; 132 files now) | Regenerated [`contracts/schema.sql`](../contracts/schema.sql) | Legacy `docs/05_DATABASE.md` Claim | Drift Summary |
| :--- |---:|---:|---:|---:|---|
| **Base Tables** | `65` (`64` app + `migrations`, `814` columns) `[CONFIRMED]` | `65` total (`64` app + `migrations`, `811` columns in fresh migrate excl. 3 dropped cols) `[CONFIRMED]` | **`64` app tables (`0` drift vs `migrate:fresh`)** `[CONFIRMED]` | `61` claimed (`62` listed) | Reconciled cleanly via regenerated `contracts/schema.sql` (`--static-only` & PG16 dual-DB check `0` drift) |
| **Foreign Keys** | `90` `[CONFIRMED]` | `90` `[CONFIRMED]` | **`90` (`0` drift)** | `72` | 100% FK parity verified between `contracts/schema.sql` and `migrate:fresh` |
| **Indexes** | `249` (pre-`#131` total incl. PKs) `[CONFIRMED]` | `229` non-PK indexes + `64` PKs (`2026_12_04_000001` adds `45` indexes) | **`229` non-PK indexes + PKs (`0` drift)** | `91` | Historical `contracts/schema.sql` drift resolved cleanly; migration `#131` awaiting PG deploy to `srv2010990` |
| **CHECK Constraints** | `3` table CHECKs + `chk_pscr_non_negative_rates` | Matches live PG | `58` inline `CHECK` clauses | `60` claimed | `schema.sql` declares `58` inline CHECKs omitted by Laravel blueprints |
| **PG Extensions** | `plpgsql 1.0` only `[CONFIRMED]` | None installed beyond default `plpgsql` | Declares `uuid-ossp`, `pg_trgm` | Claims `uuid-ossp`, `pg_trgm` | Live PG runs without `uuid-ossp` or `pg_trgm`; Laravel generates UUIDs via PHP (`Str::uuid()`) and queries via standard B-tree/functional indexes |
| **Views / Triggers** | `0` views, `0` triggers `[CONFIRMED]` | `0` views, `0` triggers | `0` / `0` | `0` / `0` | Parity (`0` / `0`) |
| **Warehouses** | Dropped (`warehouses` & `inventories.warehouse_id` removed) `[CONFIRMED]` | Dropped in `2026_11_24_160000` | Single-pool `inventories` | Describes `warehouses` & `WH-UTTARA-01` | `05_DATABASE.md` completely obsolete on multi-warehouse inventory |
| **Live `permissions` Rows** | **`160` rows (`158` canonical + `2` unpruned warehouse rows)** `[CONFIRMED]` | **`158`** (`Permission::catalog()`) | N/A | N/A | **Migration Bug:** `2026_11_24_160000` filtered `'name'` instead of `'slug'` and `permission_role` instead of `role_permissions`, leaving `inventory.view_warehouse` & `inventory.transfer` in live PG alongside `shipping.rate.manage` from `2026_11_25_000001` (`160` total vs `158` canonical) |

**Live `system_settings` Rows (`69` keys, key names only `[CONFIRMED]`):**
- `banking` (8): `bank_account_number`, `bank_account_title`, `bank_address`, `bank_beneficiary_name`, `bank_branch`, `bank_is_configured`, `bank_name`, `bank_swift_code`
- `branding` (5): `company_name`, `footer_description`, `site_logo`, `site_title`, `social_links`
- `business` (4): `company_brand_mark`, `company_business_type`, `company_established_year`, `company_legal_name`
- `catalog` (3): `initial_pinned_product_ids`, `pinned_products_initialized`, `pinned_products_initialized_at`
- `contact` (14): `business_email`, `business_phone`, `business_website`, `office_address_formatted`, `office_address_line1`, `office_address_line2`, `office_area`, `office_city`, `office_country`, `office_country_code`, `office_postal_code`, `whatsapp_business_number`, `whatsapp_display`, `whatsapp_number`
- `document_defaults` (15): `default_air_port_of_loading`, `default_ci_notes`, `default_country_of_origin`, `default_currency`, `default_incoterm`, `default_offer_sheet_notes`, `default_offer_sheet_validity_days`, `default_payment_terms`, `default_pi_notes`, `default_place_of_receipt`, `default_quotation_notes`, `default_sea_port_of_loading`, `default_shipping_terms`, `signatory_division`, `signatory_title`
- `financial` (2): `tax_is_enabled`, `tax_rate_percent`
- `homepage` (1): `hot_sale_visible`
- `legal` (1): `reg_number`
- `security` (5): `bangladesh_storefront_block_enabled`, `bangladesh_storefront_blocked`, `geoip_db_last_attempt_at`, `geoip_db_last_error`, `geoip_db_last_error_at`
- `seo` (10): `google_search_console_verification`, `google_tag_body_code`, `google_tag_head_code`, `seo_canonical_domain`, `seo_meta_description`, `seo_meta_title`, `seo_og_description`, `seo_og_image`, `seo_og_title`, `seo_robots_index`
- `shipping` (7): `aramex_enabled`, `default_carton_dimension_unit`, `default_carton_height_cm`, `default_carton_length_cm`, `default_carton_width_cm`, `shipping_rate_per_kg_usd`, `weight_shipping_enabled`

### 2.1 `contracts/schema.sql` Table & Column Drift Enumeration (`4` Missing Tables, `32` Drifted Tables) — `[CONFIRMED]`

- **Live tables absent from `contracts/schema.sql` (`4`):** `admin_permissions`, `order_refunds`, `quote_item_attachments`, `migrations`.
- **Snapshot tables with obsolete/renamed columns in `contracts/schema.sql` vs. live §4 (`32` + `#51` cross-ref):**
  - `activities`: `type`, `description`, `properties`, `subject_id BIGINT` *(live uses `action`, `subject_id varchar(100)`, `metadata`, no `updated_at`)*
  - `addresses`: `address_line1`, `address_line2`, `country` *(live uses `address_line_1`, `address_line_2`, `country_code`)*
  - `brands`: `description` *(absent live)*
  - `categories_image_url_backup`: `category_id`, `created_at`, `updated_at` *(live backup holds `id`, `image_url`, `backed_up_at`)*
  - `category_product`: `id`, `created_at`, `updated_at` *(live composite join has `product_id`, `category_id` only)*
  - `cms_form_submissions`: `form_type`, `data` *(live uses `form_key`, `responses`, `field_labels`, `idempotency_key`)*
  - `cms_pages`: `content`, `is_published` *(live uses `sections`, `draft_sections`, `status`)*
  - `coupon_admin_bindings`: `admin_id`, `bound_by`, `bound_at` *(live uses `admin_user_id`, `created_by`, `is_commission_owner`)*
  - `coupon_ownership_histories`: `admin_id`, `assigned_by`, `action`, `notes` *(live uses `previous_owner_user_id`, `new_owner_user_id`, `changed_by_user_id`, `reason`)*
  - `coupons`: `description`, `type`, `value`, `min_order_amount`, `ends_at` *(live uses `discount_type`, `discount_value`, `min_spend`, `expires_at`, `commission_owner_user_id`)*
  - `email_verification_tokens`: `token` *(live hashes as `token_hash` + `registration_token` + `code`)*
  - `homepage_banners`: `title`, `button_text`, `button_action`, `button_target`, `badge_text` *(live uses `headline`, `subtitle`, `cta_text`, `destination_type`, `destination_value`)*
  - `homepage_hot_sale_categories_backup`: `id`, `category_id`, `sort_order`, `is_active`, `created_at`, `updated_at` *(matches live backup layout #51 / #50)*
  - `homepage_ticker_items`: `content`, `icon`, `url` *(live uses `text`, `is_active`, `sort_order`)*
  - `legal_pages`: `slug` *(live keys on `type`)*
  - `order_email_dispatches`: `email_type`, `dispatched_at` *(live uses `notification_type`, `sent_at`)*
  - `order_idempotency_keys`: `idempotency_key` *(live uses `key` + `request_hash`, `order_id`)*
  - `order_items`: `variant_name`, `total_price` *(live uses `variant_title`, `line_total`, plus `unit_weight_kg`, `line_weight_kg` from migration `2026_11_25_000001`)*
  - `order_status_events`: `admin_id`, `from_status`, `to_status`, `note` *(live uses `user_id`, `event_type`, `metadata`, `source`)*
  - `orders`: `shipping_fee`, `shipping_address_line1`, `shipping_address_line2`, `shipping_state`, `shipping_country`, `customer_notes`, `admin_notes` *(live uses `shipping_cost`, `shipping_delivery_mode`, `shipping_pricing_model`, `shipping_rate_per_kg_usd`, `shipping_weight_kg`, `shipping_included_in_payable`, `shipping_address1`, `shipping_address2`, `shipping_region`, `shipping_country_code`, `notes`, `coupon_manager_*`, `manual_discount_*`)*
  - `product_images`: `url` *(live uses `image_url`)*
  - `product_offer_sheets`: `file_name`, `file_size`, `sha256_hash`, `generation_parameters` *(live stores `content_hash`, `file_size_bytes`, `pdf_path`, `status`, `layout_version`)*
  - `product_shipping_package_profiles`: `package_length_cm`, `package_width_cm`, `package_height_cm`, `package_weight_kg`, `units_per_package`, `cbm` *(live uses `carton_length`, `carton_width`, `carton_height`, `gross_weight`, `total_gross_weight`, `net_weight`, `package_quantity`, `total_cbm`)*
  - `product_variants`: `additional_price` *(live uses `price`, `compare_at_price`)*
  - `products`: `category_id`, `retail_price`, `is_active` *(live uses M:N `category_product`, `status`, `standard_price`, `full_stock_price`, `unit_weight_kg`, `weight_grams`, `shipping_door_to_door_default_usd`, `shipping_fob_default_usd`, `is_pinned`, `is_hidden_from_storefront`)*
  - `quotation_items`: `variant_name`, `total_price` *(live uses `variant_title`, `line_total`)*
  - `quotations`: `quote_number`, `total_amount` *(live uses `rfq_id`, `revision_number`, `grand_total`)*
  - `quote_items`: `product_variant_id`, `notes` *(live uses `selected_color`, `selected_size`, `buyer_notes`)*
  - `quotes`: `shipping_address`, `additional_notes` *(live uses `destination_country`, `destination_city`, `shipping_port`, `general_notes`)*
  - `rfq_messages`: `sender_id`, `sender_type`, `attachments` *(live uses `user_id`, `sender_role`, `read_at`)*
  - `role_permissions`: `id` *(live uses composite PK `(role_id, permission_id)` without `id`)*
  - `suppliers`: `contact_name`, `address`, `country` *(live uses `contact_person`, `email`, `phone`, `notes`)*
  - `users`: `google_avatar` *(live uses `avatar_url`, `google_id`, `force_password_change`, `b2b_approval_status`)*

### 2.2 Snapshot `58` Inline `CHECK` Clauses vs. Live `3` Constraints — `[CONFIRMED]`

- **Live `ayaan_production` `CHECK` constraints (`3`):** `cms_form_submissions_status_check` (`status IN ('new','read')`), `cms_pages_status_check` (`status IN ('draft','published','archived')`), and `users_role_check` (`role IN ('customer','admin')`).
- **All `58` inline `CHECK` clauses present in `contracts/schema.sql` (not materialized as PG CHECKs by Laravel migrations):**
  - `users`: `role IN ('customer', 'admin')` *(also live)*
  - `products` (`7`): `wholesale_price >= 0`, `bulk_price >= 0`, `bulk_threshold >= 0`, `full_stock_price >= 0`, `retail_price >= 0`, `moq >= 1`, `stock >= 0`
  - `product_pricing_tiers` (`3`): `min_quantity >= 1`, `max_quantity >= min_quantity`, `unit_price >= 0`
  - `product_package_allocations` (`1`): `quantity >= 1`
  - `product_shipping_package_profiles` (`6`): `package_length_cm >= 0`, `package_width_cm >= 0`, `package_height_cm >= 0`, `package_weight_kg >= 0`, `units_per_package >= 1`, `cbm >= 0`
  - `product_offer_sheets` (`1`): `file_size >= 0`
  - `coupons` (`6`): `value >= 0`, `max_discount >= 0`, `min_order_amount >= 0`, `manager_commission_value >= 0`, `usage_limit >= 0`, `usage_count >= 0`
  - `cart_items` (`1`): `quantity >= 1`
  - `orders` (`10`): `subtotal >= 0`, `tax_rate >= 0`, `tax_amount >= 0`, `shipping_fee >= 0`, `shipping_cost >= 0`, `discount_amount >= 0`, `total_amount >= 0`, `paid_amount >= 0`, `balance_due >= 0`, `manual_discount_amount >= 0`
  - `order_items` (`4`): `quantity >= 1`, `unit_price >= 0`, `buying_price_at_sale >= 0`, `total_price >= 0`
  - `payments` (`1`): `amount >= 0`
  - `quote_items` (`2`): `quantity >= 1`, `target_price >= 0`
  - `quotations` (`5`): `subtotal >= 0`, `tax_rate >= 0`, `tax_amount >= 0`, `shipping_fee >= 0`, `total_amount >= 0`
  - `quotation_items` (`3`): `quantity >= 1`, `unit_price >= 0`, `total_price >= 0`
  - `jobs` (`4`): `attempts >= 0`, `reserved_at >= 0`, `available_at >= 0`, `created_at >= 0`
  - `job_batches` (`3`): `total_jobs >= 0`, `pending_jobs >= 0`, `failed_jobs >= 0`

---

## 3. Core Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ ADDRESSES : owns
    USERS ||--o{ ADMIN_ROLES : assigned
    ROLES ||--o{ ADMIN_ROLES : granted_via
    USERS ||--o{ ADMIN_PERMISSIONS : direct_grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : role_grants
    ROLES ||--o{ ROLE_PERMISSIONS : has
    PERMISSIONS ||--o{ PERMISSION_DEPENDENCIES : requires

    BRANDS ||--o{ PRODUCTS : manufactures
    SUPPLIERS ||--o{ PRODUCTS : supplies
    CATEGORIES ||--o{ CATEGORY_PRODUCT : classifies
    PRODUCTS ||--o{ CATEGORY_PRODUCT : tagged
    PRODUCTS ||--o{ PRODUCT_IMAGES : gallery
    PRODUCTS ||--o{ PRODUCT_VARIANTS : variants
    PRODUCTS ||--o{ PRODUCT_PRICING_TIERS : custom_tiers
    PRODUCTS ||--o{ PRODUCT_PACKAGE_ALLOCATIONS : prepacks
    PRODUCTS ||--o{ PRODUCT_SHIPPING_PACKAGE_PROFILES : cbm_specs
    PRODUCTS ||--o| PRODUCT_OFFER_SHEETS : offer_pdf

    PRODUCTS ||--o{ INVENTORIES : direct_pool
    PRODUCT_VARIANTS ||--o{ INVENTORIES : variant_pool
    INVENTORIES ||--o{ ADMIN_INVENTORY_ADJUSTMENTS : ledger

    USERS ||--o{ CARTS : holds
    CARTS ||--o{ CART_ITEMS : contains
    USERS ||--o{ ORDERS : places
    COUPONS ||--o{ ORDERS : discounted_by
    COUPONS ||--|| COUPON_ADMIN_BINDINGS : single_owner
    ORDERS ||--o{ ORDER_ITEMS : line_items
    ORDERS ||--o{ PAYMENTS : payment_proofs
    ORDERS ||--o{ ORDER_REFUNDS : refunds
    ORDERS ||--o{ ORDER_STATUS_EVENTS : timeline
    ORDERS ||--o{ ORDER_EMAIL_DISPATCHES : outbox

    USERS ||--o{ QUOTES : submits_rfq
    QUOTES ||--o{ QUOTE_ITEMS : rfq_lines
    QUOTE_ITEMS ||--o{ QUOTE_ITEM_ATTACHMENTS : private_files
    QUOTES ||--o{ QUOTATIONS : quoted_as
    QUOTATIONS ||--o{ QUOTATION_ITEMS : quote_lines
    ORDERS ||--o| QUOTATIONS : converted_from
```

---

## 4. Complete Table-by-Table Schema Catalog (All 65 Tables)

All timestamps unless noted are `timestamp(0) without time zone` in `UTC`. `bigint` columns are 64-bit signed (`nextval('<table>_id_seq')` for auto-incrementing PKs). `SoftDeletes` (`deleted_at`) exists on **5 tables only**: `users`, `products`, `orders`, `quotes`, `cms_pages`.

### 4.1 Identity, Authentication, RBAC & Sessions (12 Tables)

#### 1. `users` (`backend/app/Models/User.php`, consumes: Auth, Checkout, Admin RBAC, Coupons)
- **Columns (26)**: `id` (`bigint PK`), `name` (`varchar(255) NOT NULL`), `email` (`varchar(255) NULL`), `role` (`varchar(30) NOT NULL DEFAULT 'customer'`), `phone` (`varchar(50) NULL`), `company_name` (`varchar(255) NULL`), `avatar_url` (`varchar(500) NULL`), `email_verified_at` (`timestamp NULL`), `password` (`varchar(255) NOT NULL`), `remember_token` (`varchar(100) NULL`), `created_at` (`timestamp NULL`), `updated_at` (`timestamp NULL`), `deleted_at` (`timestamp NULL`), `tax_id` (`varchar(100) NULL`), `b2b_approval_status` (`varchar(30) NOT NULL DEFAULT 'approved'`), `b2b_payment_terms` (`varchar(50) NULL DEFAULT 'net_30'`), `is_demo` (`boolean NOT NULL DEFAULT false`), `status` (`varchar(30) NOT NULL DEFAULT 'active'`), `access_level` (`varchar(50) NOT NULL DEFAULT 'super_admin'` — legacy ignored column), `permissions` (`json NULL` — legacy unused), `is_super_admin` (`boolean NOT NULL DEFAULT false`), `google_id` (`varchar(255) NULL`), `password_change_required` (`boolean NOT NULL DEFAULT false`), `invitation_status` (`varchar(30) NULL`), `invitation_sent_at` (`timestamp NULL`), `invitation_error` (`text NULL`).
- **Constraints & Indexes (8)**: `CHECK (role IN ('customer','admin'))`, PK `users_pkey`, partial functional UNIQUE `users_active_lower_email_unique (LOWER(email)) WHERE deleted_at IS NULL AND email IS NOT NULL`, partial UNIQUE `users_active_google_id_unique (google_id) WHERE deleted_at IS NULL AND google_id IS NOT NULL`, `users_b2b_approval_status_index`, `users_invitation_status_index`, `users_is_demo_index`, `users_is_super_admin_index`, `users_role_index` (replacing legacy full-table `users_email_unique` / `users_google_id_unique` so soft-deleted and archived `@archived.invalid` accounts release their email/Google identities cleanly).
- **Valid values**: `status`: `active | inactive | suspended | pending_activation`; `invitation_status`: `pending | completed | failed`.

#### 2. `addresses` (`backend/app/Models/Address.php`, consumes: Customer Checkout & Address Book)
- **Columns (16)**: `id` (`bigint PK`), `user_id` (`bigint NOT NULL`), `type` (`varchar(30) NOT NULL DEFAULT 'shipping'`), `name` (`varchar(255) NOT NULL`), `phone` (`varchar(50) NULL`), `address_line_1` (`varchar(255) NOT NULL`), `address_line_2` (`varchar(255) NULL`), `city` (`varchar(100) NOT NULL`), `state` (`varchar(100) NULL`), `postal_code` (`varchar(30) NOT NULL`), `country_code` (`varchar(10) NOT NULL DEFAULT 'US'` — API forbids `'US'` fallback unless provided), `is_default` (`boolean NOT NULL DEFAULT false`), `created_at`, `updated_at`, `company_name` (`varchar(255) NULL`), `email` (`varchar(255) NULL`), `label` (`varchar(100) NULL`).
- **FKs & Indexes**: FK `user_id -> users(id) ON DELETE CASCADE`; PK `addresses_pkey`, `addresses_user_id_is_default_index`, partial functional UNIQUE `addresses_user_id_lower_label_unique (user_id, lower(TRIM(label))) WHERE label IS NOT NULL`.

#### 3. `roles` (`backend/app/Models/Role.php`, consumes: RBAC)
- **Columns (10)**: `id` (`bigint PK`), `name` (`varchar(100) NOT NULL`), `slug` (`varchar(100) NOT NULL`), `description` (`varchar(500) NULL`), `is_system` (`boolean NOT NULL DEFAULT false`), `is_active` (`boolean NOT NULL DEFAULT true`), `created_by` (`bigint NULL`), `updated_by` (`bigint NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: FKs `created_by, updated_by -> users(id) SET NULL`; PK, UNIQUE `roles_slug_unique`, `roles_is_active_is_system_index`. Live prod count: `15` roles (`13` system, `2` custom: `coupon_sales`, `product_upload`).

#### 4. `permissions` (`backend/app/Models/Permission.php`, consumes: RBAC)
- **Columns (9)**: `id` (`bigint PK`), `name` (`varchar(150) NOT NULL`), `slug` (`varchar(150) NOT NULL`), `description` (`varchar(500) NULL`), `module` (`varchar(80) NOT NULL`), `action` (`varchar(80) NOT NULL`), `is_system` (`boolean NOT NULL DEFAULT true`), `created_at`, `updated_at`.
- **Indexes**: PK, UNIQUE `permissions_slug_unique`, `permissions_slug_index`, `permissions_module_action_index`.

#### 5. `permission_dependencies` (Pivot model via `Permission`, consumes: `AdminAuthorizationService`)
- **Columns (5)**: `id` (`bigint PK`), `permission_id` (`bigint NOT NULL`), `requires_permission_id` (`bigint NOT NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: Both FKs `-> permissions(id) CASCADE`; PK, UNIQUE `perm_dep_unique (permission_id, requires_permission_id)`.

#### 6. `admin_roles` (Active pivot table via `User::rbacRoles()`)
- **Columns (7)**: `id` (`bigint PK`), `user_id` (`bigint NOT NULL`), `role_id` (`bigint NOT NULL`), `assigned_by` (`bigint NULL`), `assigned_at` (`timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`), `created_at`, `updated_at`.
- **FKs & Indexes**: `user_id -> users CASCADE`, `role_id -> roles CASCADE`, `assigned_by -> users SET NULL`; PK, UNIQUE `admin_role_unique (user_id, role_id)`, `admin_roles_role_id_index`, `admin_roles_user_id_index`.

#### 7. `admin_permissions` (Active direct grant pivot via `User::directPermissions()`)
- **Columns (7)**: `id` (`bigint PK`), `user_id` (`bigint NOT NULL`), `permission_id` (`bigint NOT NULL`), `assigned_by` (`bigint NULL`), `assigned_at` (`timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`), `created_at`, `updated_at`.
- **FKs & Indexes**: `user_id -> users CASCADE`, `permission_id -> permissions CASCADE`, `assigned_by -> users SET NULL`; PK, UNIQUE `admin_permission_unique (user_id, permission_id)`, `admin_permissions_user_id_index`, `admin_permissions_permission_id_index`.

#### 8. `role_permissions` (Pivot via `Role::permissions()`)
- **Columns (4)**: `role_id` (`bigint NOT NULL`), `permission_id` (`bigint NOT NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `role_id -> roles CASCADE`, `permission_id -> permissions RESTRICT`; composite PK `(role_id, permission_id)`.

#### 9. `personal_access_tokens` (`Laravel\Sanctum\PersonalAccessToken`)
- **Columns (10)**: `id` (`bigint PK`), `tokenable_type` (`varchar(255) NOT NULL`), `tokenable_id` (`bigint NOT NULL`), `name` (`text NOT NULL`), `token` (`varchar(64) NOT NULL`), `abilities` (`text NULL`), `last_used_at` (`timestamp NULL`), `expires_at` (`timestamp NULL`), `created_at`, `updated_at`.
- **Indexes**: PK, UNIQUE `personal_access_tokens_token_unique`, `personal_access_tokens_expires_at_index`, `personal_access_tokens_tokenable_type_tokenable_id_index`.

#### 10. `email_verification_tokens` (`backend/app/Models/EmailVerificationToken.php`)
- **Columns (11)**: `id` (`bigint PK`), `user_id` (`bigint NOT NULL`), `email` (`varchar(255) NOT NULL`), `token_hash` (`varchar(64) NOT NULL`), `browser_binding_hash` (`varchar(64) NULL`), `expires_at` (`timestamp NOT NULL`), `used_at` (`timestamp NULL`), `verified_ip` (`varchar(45) NULL`), `user_agent` (`varchar(255) NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `user_id -> users CASCADE`; PK, UNIQUE `email_verification_tokens_token_hash_unique`, indexes on `email`, `browser_binding_hash`, `expires_at`, `used_at`, `(user_id, used_at)`.

#### 11. `password_reset_tokens` (Laravel built-in broker)
- **Columns (3)**: `email` (`varchar(255) PK`), `token` (`varchar(255) NOT NULL`), `created_at` (`timestamp NULL`).

#### 12. `sessions` (Active in production: `SESSION_DRIVER=database`)
- **Columns (6)**: `id` (`varchar(255) PK`), `user_id` (`bigint NULL`), `ip_address` (`varchar(45) NULL`), `user_agent` (`text NULL`), `payload` (`text NOT NULL`), `last_activity` (`integer NOT NULL`).
- **Indexes**: PK, `sessions_user_id_index`, `sessions_last_activity_index`.

### 4.2 Catalog, Pricing, Package Profiles & Offer Sheets (12 Tables)

#### 13. `brands` (`backend/app/Models/Brand.php`)
- **Columns (11)**: `id` (`bigint PK`), `name` (`varchar(255) NOT NULL`), `slug` (`varchar(255) NOT NULL`), `logo_url` (`text NULL`), `website` (`varchar(255) NULL`), `is_active` (`boolean NOT NULL DEFAULT true`), `created_at`, `updated_at`, `sort_order` (`integer NOT NULL DEFAULT 0`), `is_featured_on_landing` (`boolean NOT NULL DEFAULT false`), `landing_sort_order` (`integer NOT NULL DEFAULT 0`).
- **Indexes**: PK, UNIQUE `brands_slug_unique`, functional UNIQUE `brands_lower_trim_name_unique (lower(TRIM(name)))`, indexes on `is_active`, `is_featured_on_landing`.

#### 14. `categories` (`backend/app/Models/Category.php`)
- **Columns (15)**: `id` (`bigint PK`), `parent_id` (`bigint NULL`), `name` (`varchar(255) NOT NULL`), `slug` (`varchar(255) NOT NULL`), `description` (`text NULL`), `image_url` (`text NULL`), `accent_color` (`varchar(50) NULL`), `sort_order` (`integer NOT NULL DEFAULT 0`), `is_active` (`boolean NOT NULL DEFAULT true`), `created_at`, `updated_at`, `is_featured_on_landing` (`boolean NOT NULL DEFAULT false`), `landing_sort_order` (`integer NOT NULL DEFAULT 0`), `seo_title` (`varchar(255) NULL`), `seo_description` (`text NULL`).
- **FKs & Indexes**: Self-FK `parent_id -> categories(id) SET NULL`; PK, UNIQUE `categories_slug_unique`, functional UNIQUE `categories_parent_lower_trim_name_unique (COALESCE(parent_id, 0::bigint), lower(TRIM(name)))`, indexes on `is_active`, `is_featured_on_landing`.

#### 15. `categories_image_url_backup` (Migration `2026_11_15_000001` archive table)
- **Columns (3)**: `id` (`bigint PK`), `image_url` (`text NULL`), `backed_up_at` (`timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`). Live prod rows: `9`.

#### 16. `suppliers` (`backend/app/Models/Supplier.php`)
- **Columns (10)**: `id` (`bigint PK`), `code` (`varchar(255) NOT NULL`), `name` (`varchar(255) NOT NULL`), `is_active` (`boolean NOT NULL DEFAULT true`), `contact_person` (`varchar(255) NULL`), `email` (`varchar(255) NULL`), `phone` (`varchar(255) NULL`), `notes` (`text NULL`), `created_at`, `updated_at`.
- **Indexes**: PK, UNIQUE `suppliers_code_unique`, indexes on `is_active`, `name`.

#### 17. `products` (`backend/app/Models/Product.php`, `SoftDeletes`)
- **Columns (62):** `id` (`bigint PK`), `brand_id` (`bigint NULL`), `name` (`varchar(255) NULL`), `slug` (`varchar(255) NOT NULL`), `sku` (`varchar(255) NOT NULL`), `short_description` (`varchar(500) NULL`), `description` (`text NULL`), `material` (`varchar(100) NULL`), `color_name` (`varchar(100) NULL`), `color_hex` (`varchar(50) NULL`), `audience` (`varchar(30) NULL`), `product_type` (`varchar(100) NULL`), `wholesale_price` (`numeric(12,2) NULL`), `msrp_price` (`numeric(12,2) NULL`), `cost_price` (`numeric(12,2) NULL`), `moq` (`integer NULL`), `status` (`varchar(30) NOT NULL DEFAULT 'published'` — `draft | published | archived`), `is_featured` (`boolean NOT NULL DEFAULT false`), `is_hot` (`boolean NOT NULL DEFAULT false`), `is_new` (`boolean NOT NULL DEFAULT false`), `is_limited_deal` (`boolean NOT NULL DEFAULT false`), `is_best_deal` (`boolean NOT NULL DEFAULT false`), `video_url` (`varchar(500) NULL`), `weight_grams` (`integer NULL`), `created_at`, `updated_at`, `deleted_at` (`timestamp NULL`), `bulk_threshold` (`integer NULL`), `bulk_price` (`numeric(12,2) NULL`), `full_stock_price` (`numeric(12,2) NULL`), `design_type` (`varchar(50) NULL`), `is_demo` (`boolean NOT NULL DEFAULT false`), `new_until` (`timestamp NULL`), `hot_until` (`timestamp NULL`), `featured_until` (`timestamp NULL`), `featured_sort_order` (`integer NOT NULL DEFAULT 0`), `purchase_price_updated_at` (`timestamp NULL`), `is_preorder` (`boolean NOT NULL DEFAULT false`), `estimated_delivery_date` (`date NULL`), `stock` (`integer NOT NULL DEFAULT 0`), `is_hidden_from_storefront` (`boolean NOT NULL DEFAULT false`), `size_description` (`varchar(255) NULL`), `colour_description` (`varchar(255) NULL`), `package_assortment_visible` (`boolean NOT NULL DEFAULT true`), `package_assortment_message` (`text NULL`), `bulk_pricing_enabled` (`boolean NOT NULL DEFAULT false`), `seo_title` (`varchar(255) NULL`), `seo_description` (`text NULL`), `keywords` (`json NULL`), `supplier_id` (`bigint NULL`), `is_sold_out` (`boolean NOT NULL DEFAULT false`), `sort_order` (`integer NOT NULL DEFAULT 0`), `supplier_name` (`varchar(255) NULL DEFAULT 'AYC'`), `is_pinned` (`boolean NOT NULL DEFAULT false`), `pinned_order` (`integer NOT NULL DEFAULT 0`), `previous_slugs` (`json NULL`), `unit_weight_kg` (`numeric(12,6) NULL`), `shipping_door_to_door_default_usd` (`numeric(18,8) NULL`), `shipping_fob_default_usd` (`numeric(18,8) NULL`), `shipping_sea_cargo_default_usd` (`numeric(18,8) NULL`), `scheduled_deletion_date` (`date NULL`), `trash_expires_at` (`timestamp(0) with time zone NULL`). `scheduled_deletion_at` is a derived UTC API timestamp, not a stored column. *(Note forward-only migration `2026_12_12_000001` removes `products.product_id` and `products_published_product_id_ci_unique`; `2026_12_16_000001` backfills unassigned `'ayc'` / empty `supplier_name` rows to `'AYC'` and sets default `'AYC'`; PG `attnum` also skips #13 from dropped `collection_season`; `shipping_*_default_usd` upgraded to `numeric(18,8)` via `2026_11_26_000007`; `shipping_sea_cargo_default_usd` added via `2026_11_28_000001`.)*
- **FKs & Indexes**: FKs `brand_id -> brands SET NULL`, `supplier_id -> suppliers SET NULL`; PK `products_pkey`, UNIQUE `products_slug_unique`, `products_sku_unique`; lifecycle indexes `products_scheduled_deletion_date_idx (scheduled_deletion_date, id) WHERE deleted_at IS NULL AND scheduled_deletion_date IS NOT NULL` and `products_trash_expires_at_idx (trash_expires_at, id) WHERE deleted_at IS NOT NULL`, composite ordering index `products_active_sort_order_id_idx (deleted_at, sort_order, id)` (`2026_11_27_000001`), plus `20` query/sort/visibility indexes (`products_audience_index`, `products_design_type_index`, `products_featured_until_index`, `products_hot_until_index`, `products_is_demo_index`, `products_is_featured_index`, `products_is_hidden_from_storefront_index`, `products_is_hot_index`, `products_is_new_index`, `products_is_pinned_index`, `products_is_preorder_index`, `products_is_sold_out_index`, `products_new_until_index`, `products_package_assortment_visible_index`, `products_pinned_order_index`, `products_sort_order_index`, `products_status_index`, `products_status_is_featured_index`, `products_status_is_hot_index`, `products_storefront_created_at_idx`, `products_supplier_name_index`).

#### 18. `category_product` (Many-to-many join)
- **Columns (2)**: `product_id` (`bigint NOT NULL`), `category_id` (`bigint NOT NULL`).
- **FKs & Indexes**: Both `CASCADE`; composite PK `(product_id, category_id)`, `category_product_category_id_idx`.

#### 19. `product_images` (`backend/app/Models/ProductImage.php`)
- **Columns (8)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `image_url` (`varchar(500) NOT NULL`), `alt_text` (`varchar(255) NULL`), `sort_order` (`integer NOT NULL DEFAULT 0`), `is_primary` (`boolean NOT NULL DEFAULT false`), `created_at`, `updated_at`.
- **FKs & Indexes**: `product_id -> products CASCADE`; PK, `product_images_product_id_is_primary_index`.

#### 20. `product_variants` (`backend/app/Models/ProductVariant.php`)
- **Columns (15)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `sku` (`varchar(255) NULL`), `title` (`varchar(255) NOT NULL`), `size` (`varchar(50) NULL`), `color` (`varchar(50) NULL`), `option_summary` (`varchar(255) NULL`), `image_url` (`varchar(500) NULL`), `price` (`numeric(12,2) NULL`), `compare_at_price` (`numeric(12,2) NULL`), `stock` (`integer NOT NULL DEFAULT 0`), `is_default` (`boolean NOT NULL DEFAULT false`), `is_active` (`boolean NOT NULL DEFAULT true`), `created_at`, `updated_at`.
- **FKs & Indexes**: `product_id -> products CASCADE`; PK, `product_variants_is_active_index`, `product_variants_product_id_is_active_index`.

#### 21. `product_pricing_tiers` (`backend/app/Models/ProductPricingTier.php`)
- **Columns (7)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `min_quantity` (`integer NOT NULL`), `max_quantity` (`integer NULL`), `unit_price` (`numeric(12,2) NOT NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `product_id -> products CASCADE`; PK, UNIQUE `product_pricing_tiers_product_id_min_quantity_unique`.

#### 22. `product_package_allocations` (`backend/app/Models/ProductPackageAllocation.php`)
- **Columns (9)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `product_variant_id` (`bigint NULL`), `quantity` (`integer NOT NULL DEFAULT 1`), `created_at`, `updated_at`, `package_name` (`varchar(100) NOT NULL DEFAULT 'Pack A'`), `color` (`varchar(100) NULL`), `size` (`varchar(50) NULL`).
- **FKs & Indexes**: `product_id, product_variant_id CASCADE`; PK, UNIQUE `pkg_alloc_prod_pkg_color_size_unique (product_id, package_name, color, size)`.

#### 23. `product_shipping_package_profiles` (`backend/app/Models/ProductShippingPackageProfile.php`)
- **Columns (16)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `package_quantity` (`integer NOT NULL`), `quantity_max` (`integer NULL`), `carton_count` (`integer NOT NULL DEFAULT 1`), `carton_length` (`numeric(10,2) NOT NULL`), `carton_width` (`numeric(10,2) NOT NULL`), `carton_height` (`numeric(10,2) NOT NULL`), `dimension_unit` (`varchar(10) NOT NULL DEFAULT 'cm'`), `gross_weight` (`numeric(10,2) NULL` via `2026_11_26_000001`), `net_weight` (`numeric(10,2) NULL`), `weight_unit` (`varchar(10) NOT NULL DEFAULT 'kg'`), `notes` (`varchar(255) NULL`), `is_active` (`boolean NOT NULL DEFAULT true`), `created_at`, `updated_at`.
- **FKs & Indexes**: `product_id -> products CASCADE`; PK, `(product_id, is_active)`, `(product_id, package_quantity)`.

#### 23a. `product_shipping_country_rates` (`backend/app/Models/ProductShippingCountryRate.php`, migrations `2026_11_26_000005`, `000007`, `2026_11_28_000001`)
- **Columns (8)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `country_code` (`varchar(2) NOT NULL`, uppercase ISO-2), `door_to_door_price_usd` (`numeric(18,8) NULL`), `fob_price_usd` (`numeric(18,8) NULL`), `sea_cargo_price_usd` (`numeric(18,8) NULL`), `created_at`, `updated_at`.
- **Constraints & Indexes**: `product_id -> products CASCADE`; CHECK `chk_pscr_non_negative_rates`; UNIQUE `uniq_product_shipping_country (product_id, country_code)`; index `idx_product_shipping_country_code (country_code)`.

#### 24. `product_offer_sheets` (`backend/app/Models/ProductOfferSheet.php`)
- **Columns (15)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `sku` (`varchar(100) NOT NULL`), `status` (`varchar(20) NOT NULL DEFAULT 'pending'` — `pending | ready | failed`), `fingerprint` (`varchar(64) NOT NULL`), `file_path` (`varchar(255) NULL`), `filename` (`varchar(255) NULL`), `filesize_bytes` (`bigint NOT NULL DEFAULT 0`), `checksum_sha256` (`varchar(64) NULL`), `page_count` (`integer NOT NULL DEFAULT 0`), `metadata` (`json NULL`), `error_message` (`text NULL`), `generated_at` (`timestamp NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `product_id -> products CASCADE`; PK, UNIQUE `product_offer_sheets_product_id_unique`, indexes on `fingerprint`, `sku`, `status`, `(product_id, status)`.

### 4.3 Single-Pool Inventory (2 Tables)

#### 25. `inventories` (`backend/app/Models/Inventory.php`, `warehouses` & `reserved_quantity` permanently removed)
- **Columns (5)**: `id` (`bigint PK`), `product_variant_id` (`bigint NULL`), `quantity` (`integer NOT NULL DEFAULT 0`), `created_at`, `updated_at`, `product_id` (`bigint NULL`).
- **FKs & Indexes**: `product_id -> products CASCADE`, `product_variant_id -> product_variants CASCADE`; PK `inventories_pkey`, partial UNIQUE `inventories_variant_unique (product_variant_id) WHERE product_variant_id IS NOT NULL`, partial UNIQUE `inventories_product_direct_unique (product_id) WHERE product_variant_id IS NULL AND product_id IS NOT NULL`.

#### 26. `admin_inventory_adjustments` (`backend/app/Models/AdminInventoryAdjustment.php`)
- **Columns (10)**: `id` (`bigint PK`), `inventory_id` (`bigint NULL`), `admin_user_id` (`bigint NOT NULL`), `previous_quantity` (`integer NOT NULL`), `adjustment_amount` (`integer NOT NULL`), `resulting_quantity` (`integer NOT NULL`), `reason` (`varchar(255) NULL` — caller MUST truncate `<= 250` chars via `Str::limit`), `created_at`, `updated_at`, `product_snapshot` (`json NULL`, backfilled and captured on creation for post-purge audit history).
- **FKs & Indexes**: `inventory_id -> inventories SET NULL`, `admin_user_id -> users CASCADE`; PK `admin_inventory_adjustments_pkey`. *(Note: `AdminUserController::destroy` reassigns `admin_user_id` to `$actor->id` prior to `forceDelete()` to avoid historical cascade loss or constraint issues.)*

### 4.4 Wishlists, Carts, Orders, Payments & Refunds (11 Tables)

#### 27. `wishlists` (`backend/app/Models/Wishlist.php`)
- **Columns (4)**: `id` (`bigint PK`), `user_id` (`bigint NOT NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `user_id -> users CASCADE`; PK, UNIQUE `wishlists_user_id_unique`.

#### 28. `wishlist_items` (`backend/app/Models/WishlistItem.php`)
- **Columns (5)**: `id` (`bigint PK`), `wishlist_id` (`bigint NOT NULL`), `product_id` (`bigint NOT NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `wishlist_id, product_id CASCADE`; PK, UNIQUE `(wishlist_id, product_id)`.

#### 29. `carts` (`backend/app/Models/Cart.php`)
- **Columns (6)**: `id` (`bigint PK`), `user_id` (`bigint NULL`), `session_id` (`varchar(100) NULL`), `status` (`varchar(30) NOT NULL DEFAULT 'active'`), `created_at`, `updated_at`.
- **FKs & Indexes**: `user_id -> users CASCADE`; PK, `carts_session_id_index`, `carts_status_index`.

#### 30. `cart_items` (`backend/app/Models/CartItem.php`)
- **Columns (13)**: `id` (`bigint PK`), `cart_id` (`bigint NOT NULL`), `product_id` (`bigint NOT NULL`), `product_variant_id` (`bigint NULL`), `size` (`varchar(50) NULL`), `quantity` (`integer NOT NULL DEFAULT 1`), `created_at`, `updated_at`, `package_breakdown` (`json NULL`), `pricing_mode` (`varchar(30) NULL`), `shipping_method` (`varchar(32) NULL`), `shipping_country_code` (`varchar(2) NULL`), `applied_shipping_rate_usd` (`numeric(18,8) NULL` via `2026_11_26_000007`).
- **FKs & Indexes**: `cart_id, product_id CASCADE`, `product_variant_id SET NULL`; PK `cart_items_pkey`.

#### 31. `orders` (`backend/app/Models/Order.php`, `SoftDeletes`)
- **Columns (71)**: `id` (`bigint PK`), `order_number` (`varchar(50) NOT NULL`), `user_id` (`bigint NULL`), `status` (`varchar(30) NOT NULL DEFAULT 'pending'`), `payment_status` (`varchar(30) NOT NULL DEFAULT 'pending'`), `fulfillment_status` (`varchar(30) NOT NULL DEFAULT 'unfulfilled'`), `currency` (`varchar(10) NOT NULL DEFAULT 'USD'`), `subtotal` (`numeric(12,2) DEFAULT 0`), `shipping_cost` (`numeric(12,2) DEFAULT 0`), `tax_amount` (`numeric(12,2) DEFAULT 0`), `discount_amount` (`numeric(12,2) DEFAULT 0`), `total_amount` (`numeric(12,2) DEFAULT 0`), `email` (`varchar(255) NULL`), `shipping_name` (`varchar(255) NOT NULL`), `shipping_phone` (`varchar(50) NULL`), `shipping_address1` (`varchar(255) NOT NULL`), `shipping_address2` (`varchar(255) NULL`), `shipping_city` (`varchar(100) NOT NULL`), `shipping_region` (`varchar(100) NULL`), `shipping_postal_code` (`varchar(30) NOT NULL`), `shipping_country_code` (`varchar(10) NOT NULL DEFAULT 'US'`), `billing_address` (`json NULL`), `payment_method` (`varchar(50) NOT NULL DEFAULT 'card'`), `payment_proof_url` (`varchar(500) NULL`), `notes` (`text NULL`), `placed_at` (`timestamp NULL`), `created_at`, `updated_at`, `deleted_at` (`timestamp NULL`), `shipping_method` (`varchar(100) NULL`), `carrier` (`varchar(100) NULL`), `tracking_number` (`varchar(100) NULL`), `shipment_id` (`varchar(100) NULL`), `shipment_reference` (`varchar(100) NULL`), `shipment_label_url` (`varchar(500) NULL`), `carrier_status` (`varchar(100) NULL`), `last_carrier_update` (`timestamp NULL`), `last_shipment_error` (`text NULL`), `shipping_quote_id` (`varchar(100) NULL`), `shipping_snapshot` (`json NULL`), `other_charges` (`numeric(12,2) DEFAULT 0`), `is_demo` (`boolean DEFAULT false`), `payment_details` (`json NULL` — holds `inventory_decremented`, `inventory_restored`, `inventory_partially_restored`, `restored_item_ids`, `physical_return_confirmed`, `delivered_return_confirmed`, `inventory_quarantined`, `quarantine_ledger`), `payment_confirmed_at` (`timestamp NULL`), `payment_confirmed_by` (`bigint NULL`), `coupon_id` (`bigint NULL`), `coupon_code` (`varchar(50) NULL`), `order_source` (`varchar(30) NOT NULL DEFAULT 'storefront'` — `storefront | pos`), `created_by_admin_id` (`bigint NULL`), `manual_discount_amount` (`numeric(12,2) DEFAULT 0`), `manual_discount_type` (`varchar(20) NULL`), `manual_discount_value` (`numeric(12,2) NULL`), `manual_discount_reason` (`varchar(255) NULL`), `paid_amount` (`numeric(12,2) DEFAULT 0`), `balance_due` (`numeric(12,2) DEFAULT 0`), `coupon_discount_amount` (`numeric(12,2) NULL`), `coupon_manager_user_id` (`bigint NULL`), `coupon_manager_commission_type` (`varchar(20) NULL`), `coupon_manager_commission_value` (`numeric(14,4) NULL`), `coupon_commissionable_amount` (`numeric(12,2) NULL`), `coupon_manager_commission_amount` (`numeric(12,2) NULL`), `coupon_manager_name` (`varchar(255) NULL`), `coupon_manager_email` (`varchar(255) NULL`), `coupon_manager_commission_piece_quantity` (`integer NULL`), `tax_rate` (`numeric(5,2) NULL DEFAULT 0`), `document_snapshot` (`jsonb NULL`), `shipping_delivery_mode` (`varchar(32) NULL`), `shipping_rate_per_kg_usd` (`numeric(10,2) NULL`), `shipping_weight_kg` (`numeric(14,6) NULL`), `shipping_included_in_payable` (`boolean NOT NULL DEFAULT false`), `shipping_pricing_model` (`varchar(32) NULL` — `'per_piece_product'` or `NULL` legacy).
- **FKs & Indexes**: FKs `user_id, created_by_admin_id, payment_confirmed_by -> users SET NULL`, `coupon_id -> coupons SET NULL`; PK `orders_pkey`, UNIQUE `orders_order_number_unique`, plus `11` indexes (`coupon_code`, `coupon_id`, `(coupon_id, status)`, `coupon_manager_user_id`, `(created_at, status)`, `fulfillment_status`, `is_demo`, `order_source`, `payment_status`, `status`, `(user_id, status)`).

#### 32. `order_items` (`backend/app/Models/OrderItem.php`)
- **Columns (27)**: `id` (`bigint PK`), `order_id` (`bigint NOT NULL`), `product_id` (`bigint NULL`), `product_variant_id` (`bigint NULL`), `product_name` (`varchar(255) NOT NULL`), `product_slug` (`varchar(255) NULL`), `sku` (`varchar(255) NULL`), `variant_title` (`varchar(255) NULL`), `size` (`varchar(50) NULL`), `color` (`varchar(50) NULL`), `product_image_url` (`varchar(500) NULL`), `unit_price` (`numeric(12,2) NOT NULL`), `quantity` (`integer NOT NULL DEFAULT 1`), `line_total` (`numeric(12,2) NOT NULL`), `created_at`, `updated_at`, `package_breakdown` (`json NULL`), `buying_price_at_sale` (`numeric(12,2) NULL`), `fulfillment_status` (`varchar(30) NOT NULL DEFAULT 'unfulfilled'`), `delivered_at` (`timestamp NULL`), `delivered_by_admin_id` (`bigint NULL`), `unit_weight_kg` (`numeric(12,6) NULL`), `line_weight_kg` (`numeric(14,6) NULL`), `shipping_method` (`varchar(32) NULL`), `shipping_country_code` (`varchar(2) NULL`), `shipping_rate_per_piece_usd` (`numeric(18,8) NULL`), `shipping_line_total_usd` (`numeric(18,8) NULL` via `2026_11_26_000007`).
- **FKs & Indexes**: `order_id -> orders CASCADE`, `product_id -> products SET NULL`, `product_variant_id -> product_variants SET NULL`, `delivered_by_admin_id -> users SET NULL`; PK, `order_items_order_id_index`, `order_items_product_id_idx`, `order_items_order_fulfillment_idx`.

#### 33. `order_status_events` (`backend/app/Models/OrderStatusEvent.php`)
- **Columns (7)**: `id` (`bigint PK`), `order_id` (`bigint NOT NULL`), `user_id` (`bigint NULL`), `event_type` (`varchar(50) NOT NULL`), `message` (`text NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `order_id CASCADE`, `user_id SET NULL`; PK, `order_status_events_order_id_created_at_index`.

#### 34. `order_idempotency_keys` (`backend/app/Models/OrderIdempotencyKey.php`)
- **Columns (14)**: `id` (`bigint PK`), `key` (`varchar(64) NOT NULL`), `user_id` (`bigint NOT NULL`), `request_hash` (`varchar(64) NOT NULL`), `order_id` (`bigint NULL`), `status` (`varchar(20) NOT NULL DEFAULT 'processing'`), `response_code` (`smallint NOT NULL DEFAULT 201`), `response_payload` (`json NULL`), `error_message` (`text NULL`), `locked_at` (`timestamp NULL`), `completed_at` (`timestamp NULL`), `expires_at` (`timestamp NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `order_id SET NULL`, `user_id CASCADE`; PK, UNIQUE `order_idempotency_keys_key_unique`, indexes on `expires_at`, `(user_id, status)`.

#### 35. `order_email_dispatches` (`backend/app/Models/OrderEmailDispatch.php`)
- **Columns (16)**: `id` (`bigint PK`), `order_id` (`bigint NOT NULL`), `notification_type` (`varchar(64) NOT NULL DEFAULT 'order_confirmation'`), `idempotency_key` (`varchar(128) NOT NULL`), `recipient_email` (`varchar(255) NULL`), `recipient_name` (`varchar(255) NULL`), `status` (`varchar(32) NOT NULL DEFAULT 'pending'`), `attempts` (`integer NOT NULL DEFAULT 0`), `attachments_count` (`integer NOT NULL DEFAULT 0`), `attachments_summary` (`json NULL` — holds SHA-256 checksums), `error_category` (`varchar(64) NULL`), `error_message` (`text NULL`), `last_attempted_at` (`timestamp NULL`), `sent_at` (`timestamp NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `order_id CASCADE`; PK, UNIQUE `order_email_dispatches_idempotency_key_unique`, indexes on `error_category`, `status`, `(status, created_at)`, `(order_id, notification_type)`.

#### 36. `payments` (`backend/app/Models/Payment.php`)
- **Columns (25)**: `id` (`bigint PK`), `order_id` (`bigint NOT NULL`), `transaction_id` (`varchar(100) NULL`), `provider` (`varchar(50) NOT NULL DEFAULT 'card'`), `amount` (`numeric(12,2) NOT NULL`), `currency` (`varchar(10) NOT NULL DEFAULT 'USD'`), `status` (`varchar(30) NOT NULL DEFAULT 'pending'`), `payload` (`json NULL`), `created_at`, `updated_at`, `customer_id` (`bigint NULL`), `receipt_path` (`varchar(500) NULL`), `receipt_url` (`varchar(500) NULL`), `receipt_original_name` (`varchar(255) NULL`), `receipt_mime_type` (`varchar(100) NULL`), `payment_method` (`varchar(50) NULL`), `payer_name` (`varchar(255) NULL`), `bank_name` (`varchar(255) NULL`), `account_number` (`varchar(100) NULL`), `payment_date` (`date NULL`), `notes` (`text NULL`), `admin_notes` (`text NULL`), `submitted_at` (`timestamp NULL`), `confirmed_at` (`timestamp NULL`), `confirmed_by` (`bigint NULL`).
- **FKs & Indexes**: `order_id CASCADE`, `customer_id, confirmed_by SET NULL`; PK, `payments_transaction_id_index`.

#### 37. `order_refunds` (`backend/app/Models/OrderRefund.php`)
- **Columns (19)**: `id` (`bigint PK`), `order_id` (`bigint NOT NULL`), `payment_id` (`bigint NULL`), `admin_user_id` (`bigint NULL`), `amount` (`numeric(12,2) NOT NULL`), `currency` (`varchar(10) NOT NULL DEFAULT 'USD'`), `refund_method` (`varchar(50) NOT NULL DEFAULT 'manual_recorded'`), `transaction_id` (`varchar(100) NULL`), `refund_date` (`date NULL`), `reason` (`text NOT NULL`), `status` (`varchar(30) NOT NULL DEFAULT 'completed'`), `proof_path` (`varchar(500) NULL`), `proof_filename` (`varchar(255) NULL`), `proof_mime_type` (`varchar(100) NULL`), `proof_size` (`bigint NULL`), `admin_notes` (`text NULL`), `customer_notes` (`text NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `order_id CASCADE`, `payment_id, admin_user_id SET NULL`; PK, indexes on `(order_id, status)`, `status`, `transaction_id`.

### 4.5 B2B RFQ & Quotations (6 Tables)

#### 38. `quotes` (`backend/app/Models/Quote.php`, `SoftDeletes`)
- **Columns (21)**: `id` (`bigint PK`), `rfq_number` (`varchar(50) NOT NULL`), `user_id` (`bigint NULL`), `buyer_name` (`varchar(255) NOT NULL`), `buyer_email` (`varchar(255) NOT NULL`), `buyer_phone` (`varchar(50) NULL`), `company_name` (`varchar(255) NOT NULL`), `business_type` (`varchar(100) NULL`), `website` (`varchar(255) NULL`), `tax_number` (`varchar(100) NULL`), `destination_country` (`varchar(100) NOT NULL DEFAULT 'United States'`), `destination_city` (`varchar(100) NULL`), `shipping_port` (`varchar(100) NULL`), `target_delivery_date` (`varchar(50) NULL`), `request_title` (`varchar(255) NULL`), `general_notes` (`text NULL`), `status` (`varchar(50) NOT NULL DEFAULT 'SUBMITTED'`), `created_at`, `updated_at`, `is_demo` (`boolean DEFAULT false`), `deleted_at` (`timestamp NULL`).
- **FKs & Indexes**: `user_id SET NULL`; PK, UNIQUE `quotes_rfq_number_unique`, indexes on `created_at`, `is_demo`, `status`, `user_id`, `(user_id, created_at)`.

#### 39. `quote_items` (`backend/app/Models/QuoteItem.php`)
- **Columns (18)**: `id` (`bigint PK`), `quote_id` (`bigint NOT NULL`), `product_id` (`bigint NULL`), `product_name` (`varchar(255) NOT NULL`), `product_slug` (`varchar(255) NULL`), `brand` (`varchar(100) NULL`), `sku` (`varchar(100) NULL`), `image_url` (`varchar(500) NULL`), `selected_color` (`varchar(50) NULL`), `selected_size` (`varchar(50) NULL`), `quantity` (`integer NOT NULL DEFAULT 1`), `moq` (`integer NOT NULL DEFAULT 1`), `unit_price` (`numeric(12,2) NULL`), `target_price` (`numeric(12,2) NULL`), `buyer_notes` (`text NULL`), `created_at`, `updated_at`, `reference_images` (`jsonb NULL`).
- **FKs & Indexes**: `quote_id CASCADE`, `product_id SET NULL`; PK, `quote_items_quote_id_index`.

#### 40. `quote_item_attachments` (`backend/app/Models/QuoteItemAttachment.php`)
- **Columns (14)**: `id` (`bigint PK`), `quote_id` (`bigint NULL` — nullable for pre-submit uploads), `quote_item_id` (`bigint NULL`), `user_id` (`bigint NULL`), `storage_path` (`varchar(500) NOT NULL`), `url` (`varchar(500) NOT NULL`), `filename` (`varchar(255) NULL`), `original_filename` (`varchar(255) NULL`), `mime_type` (`varchar(100) NULL`), `file_size` (`bigint NULL`), `display_order` (`integer NOT NULL DEFAULT 0`), `alt_text` (`varchar(255) NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `quote_id, quote_item_id CASCADE`, `user_id SET NULL`; PK, indexes on `quote_id`, `quote_item_id`, `user_id`.

#### 41. `rfq_messages` (`backend/app/Models/RfqMessage.php`)
- **Columns (9)**: `id` (`bigint PK`), `quote_id` (`bigint NOT NULL`), `user_id` (`bigint NULL`), `sender_role` (`varchar(30) NOT NULL DEFAULT 'customer'`), `sender_name` (`varchar(255) NOT NULL`), `message` (`text NOT NULL`), `read_at` (`timestamp NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `quote_id CASCADE`, `user_id SET NULL`; PK, `(quote_id, created_at)`.

#### 42. `quotations` (`backend/app/Models/Quotation.php`)
- **Columns (36)**: `id` (`bigint PK`), `quotation_number` (`varchar(50) NOT NULL`), `revision_number` (`integer NOT NULL DEFAULT 1`), `quote_id` (`bigint NULL`), `user_id` (`bigint NULL`), `created_by` (`bigint NULL`), `buyer_name` (`varchar(255) NOT NULL`), `buyer_email` (`varchar(255) NOT NULL`), `buyer_phone` (`varchar(50) NULL`), `company_name` (`varchar(255) NOT NULL`), `destination_country` (`varchar(100) NOT NULL DEFAULT 'United States'`), `destination_city` (`varchar(100) NULL`), `destination_port` (`varchar(100) NULL`), `currency` (`varchar(10) NOT NULL DEFAULT 'USD'`), `currency_symbol` (`varchar(10) NOT NULL DEFAULT '$'`), `subtotal`, `discount_total`, `shipping_fee`, `tax_amount`, `grand_total` (each `numeric(12,2) DEFAULT 0`), `payment_terms` (`varchar(255) NOT NULL DEFAULT '30% T/T Advance, 70% against B/L'`), `shipping_terms` (`varchar(255) NOT NULL DEFAULT 'FOB Chittagong'`), `incoterm` (`varchar(20) NOT NULL DEFAULT 'FOB'`), `delivery_estimate` (`varchar(100) NULL`), `valid_until` (`timestamp NULL`), `admin_notes` (`text NULL`), `customer_notes` (`text NULL`), `status` (`varchar(50) NOT NULL DEFAULT 'READY'`), `rejection_reason` (`text NULL`), `proforma_invoice_id` (`varchar(50) NULL`), `converted_order_id` (`bigint NULL`), `created_at`, `updated_at`, `is_demo` (`boolean DEFAULT false`), `tax_rate` (`numeric(5,2) NULL DEFAULT 0`), `document_snapshot` (`jsonb NULL`).
- **FKs & Indexes**: `quote_id -> quotes SET NULL`, `user_id, created_by -> users SET NULL`, `converted_order_id -> orders SET NULL`; PK, UNIQUE `quotations_quotation_number_unique`, indexes on `is_demo`, `quote_id`, `status`, `(status, created_at)`, `(status, valid_until)`, `(user_id, created_at)`.

#### 43. `quotation_items` (`backend/app/Models/QuotationItem.php`)
- **Columns (19)**: `id` (`bigint PK`), `quotation_id` (`bigint NOT NULL`), `product_id` (`bigint NULL`), `product_variant_id` (`bigint NULL`), `product_name` (`varchar(255) NOT NULL`), `product_slug` (`varchar(255) NULL`), `sku` (`varchar(100) NULL`), `variant_title` (`varchar(255) NULL`), `selected_size` (`varchar(50) NULL`), `selected_color` (`varchar(50) NULL`), `product_image_url` (`varchar(500) NULL`), `quantity` (`integer NOT NULL DEFAULT 1`), `unit_price`, `discount_amount`, `line_total` (each `numeric(12,2) DEFAULT 0`), `package_breakdown` (`json NULL`), `notes` (`text NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `quotation_id CASCADE`, `product_id, product_variant_id SET NULL`; PK, `quotation_items_quotation_id_index`.

### 4.6 Coupons & Sales Manager Commissions (3 Tables)

#### 44. `coupons` (`backend/app/Models/Coupon.php`)
- **Columns (16)**: `id` (`bigint PK`), `code` (`varchar(50) NOT NULL`), `discount_type` (`varchar(30) NOT NULL DEFAULT 'percentage'`), `discount_value` (`numeric(12,2) NOT NULL`), `min_spend` (`numeric(12,2) NULL`), `max_discount` (`numeric(12,2) NULL`), `usage_limit` (`integer NULL`), `usage_count` (`integer NOT NULL DEFAULT 0`), `starts_at`, `expires_at` (`timestamp NULL`), `is_active` (`boolean NOT NULL DEFAULT true`), `created_at`, `updated_at`, `manager_commission_type` (`varchar(20) NULL` — `flat | per_piece | percentage`), `manager_commission_value` (`numeric(14,4) NULL`), `commission_owner_user_id` (`bigint NULL`).
- **FKs & Indexes**: `commission_owner_user_id -> users SET NULL`; PK, UNIQUE `coupons_code_unique`, indexes on `is_active`, `commission_owner_user_id`.

#### 45. `coupon_admin_bindings` (`backend/app/Models/CouponAdminBinding.php`)
- **Columns (6)**: `id` (`bigint PK`), `coupon_id` (`bigint NOT NULL`), `admin_user_id` (`bigint NOT NULL`), `created_by` (`bigint NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `coupon_id, admin_user_id CASCADE`, `created_by SET NULL`; PK, UNIQUE `coupon_admin_bindings_coupon_id_unique` (enforces 1:1 owner), UNIQUE `coupon_admin_bindings_unique (coupon_id, admin_user_id)`, indexes on `coupon_id`, `admin_user_id`.

#### 46. `coupon_ownership_histories` (`backend/app/Models/CouponOwnershipHistory.php`)
- **Columns (8)**: `id` (`bigint PK`), `coupon_id` (`bigint NOT NULL`), `previous_owner_user_id` (`bigint NULL`), `new_owner_user_id` (`bigint NULL`), `changed_by_user_id` (`bigint NULL`), `reason` (`varchar(255) NULL`), `created_at`, `updated_at`.
- **FKs & Indexes**: `coupon_id CASCADE`, 3 user FKs `SET NULL`; PK, indexes on `coupon_id`, `created_at`, `new_owner_user_id`.

### 4.7 Storefront Merchandising, CMS & Legal (9 Tables)

#### 47. `homepage_banners` (`backend/app/Models/HomepageBanner.php`)
- **Columns (14)**: `id` (`bigint PK`), `image_path` (`varchar(500) NULL`), `image_url` (`varchar(500) NULL`), `headline` (`varchar(255) NOT NULL`), `subtitle` (`varchar(500) NULL`), `cta_text` (`varchar(100) NULL DEFAULT 'EXPLORE CATALOG →'`), `destination_type` (`varchar(50) NULL DEFAULT 'anchor'`), `destination_value` (`varchar(255) NULL DEFAULT '#featured'`), `is_active` (`boolean NOT NULL DEFAULT true`), `sort_order` (`integer NOT NULL DEFAULT 0`), `created_by`, `updated_by` (`bigint NULL`), `created_at`, `updated_at`. FKs `-> users SET NULL`; PK, `is_active` index.

#### 48. `homepage_featured_brands` (`backend/app/Models/HomepageFeaturedBrand.php`)
- **Columns (6)**: `id` (`bigint PK`), `brand_id` (`bigint NOT NULL`), `sort_order` (`integer DEFAULT 0`), `is_active` (`boolean DEFAULT true`), `created_at`, `updated_at`. FK `brand_id -> brands CASCADE`; PK, UNIQUE `brand_id`, `is_active` index.

#### 49. `homepage_featured_products` (`backend/app/Models/HomepageFeaturedProduct.php`)
- **Columns (6)**: `id` (`bigint PK`), `product_id` (`bigint NOT NULL`), `sort_order` (`integer DEFAULT 0`), `is_active` (`boolean DEFAULT true`), `created_at`, `updated_at`. FK `product_id -> products CASCADE`; PK, UNIQUE `product_id`, `hfp_active_sort_idx`, `is_active` index.

#### 50. `homepage_hot_sale_categories` (`backend/app/Models/HomepageHotSaleCategory.php` — emptied by `2026_11_15_000001`; `0` live rows)
- **Columns (6)**: `id` (`bigint PK`), `category_id` (`bigint NOT NULL`), `sort_order` (`integer DEFAULT 0`), `is_active` (`boolean DEFAULT true`), `created_at`, `updated_at`. FK `category_id CASCADE`; PK, UNIQUE `category_id`, `is_active` index.

#### 51. `homepage_hot_sale_categories_backup` (Migration `2026_11_15_000001` archive, `5` rows)
- **Columns (6)**: Same layout as #50 without FKs; PK `homepage_hot_sale_categories_backup_pkey`.

#### 52. `homepage_ticker_items` (`backend/app/Models/HomepageTickerItem.php`)
- **Columns (6)**: `id` (`bigint PK`), `text` (`varchar(255) NOT NULL`), `is_active` (`boolean DEFAULT true`), `sort_order` (`integer DEFAULT 0`), `created_at`, `updated_at`. PK, `is_active` index.

#### 53. `cms_pages` (`backend/app/Models/CmsPage.php`, `SoftDeletes`)
- **Columns (25)**: `id` (`bigint PK`), `title` (`varchar(255) NOT NULL`), `slug` (`varchar(255) NOT NULL`), `status` (`varchar(255) NOT NULL DEFAULT 'draft'`), `sections` (`json NULL` — live published), `draft_sections` (`json NULL` — working draft), `parent_id` (`bigint NULL`), `breadcrumb_label` (`varchar(100) NULL`), `show_in_footer` (`boolean DEFAULT false`), `footer_label` (`varchar(100) NULL`), `footer_sort_order` (`integer DEFAULT 0`), `meta_title` (`varchar(255) NULL`), `meta_description` (`text NULL`), `canonical_url` (`varchar(500) NULL`), `og_image_url` (`varchar(500) NULL`), `is_indexable` (`boolean DEFAULT true`), `scheduled_publish_at`, `scheduled_unpublish_at`, `published_at` (`timestamp NULL`), `created_by`, `updated_by` (`bigint NULL`), `previous_slugs` (`json NULL`), `created_at`, `updated_at`, `deleted_at` (`timestamp NULL`).
- **Constraints, FKs & Indexes**: `CHECK (status IN ('draft','published','archived'))`; self-FK `parent_id SET NULL`, `created_by, updated_by -> users SET NULL`; PK, UNIQUE `cms_pages_slug_unique`, indexes `(show_in_footer, footer_sort_order)`, `parent_id`, `published_at`, `status`. Live prod rows: `18` (`18` published).

#### 54. `cms_form_submissions` (`backend/app/Models/CmsFormSubmission.php`)
- **Columns (17)**: `id` (`bigint PK`), `uuid` (`uuid NOT NULL`), `form_key` (`varchar(100) NOT NULL`), `page_id` (`bigint NULL`), `section_id` (`varchar(100) NULL`), `form_title` (`varchar(255) NULL`), `responses` (`json NOT NULL`), `field_labels` (`json NULL`), `submitter_name`, `submitter_email` (`varchar(255) NULL`), `status` (`varchar(255) NOT NULL DEFAULT 'new'`), `ip_address` (`varchar(45) NULL`), `user_agent` (`text NULL`), `submitted_at` (`timestamp NOT NULL`), `created_at`, `updated_at`, `idempotency_key` (`varchar(128) NULL`).
- **Constraints, FKs & Indexes**: `CHECK (status IN ('new','read'))`; `page_id -> cms_pages SET NULL`; PK, UNIQUE `uuid`, UNIQUE `uniq_cfs_idempotency_key`, 6 query indexes (`form_key`, `page_id`, `status`, `submitted_at`, `submitter_email`, `submitter_name`).

#### 55. `legal_pages` (`backend/app/Models/LegalPage.php`)
- **Columns (7)**: `id` (`bigint PK`), `type` (`varchar(50) NOT NULL`), `title` (`varchar(255) NOT NULL`), `content` (`text NOT NULL`), `is_active` (`boolean DEFAULT true`), `created_at`, `updated_at`. PK, UNIQUE `legal_pages_type_unique`.

### 4.8 Settings, Audit, Notifications & Laravel Infrastructure (9 Tables)

#### 56. `system_settings` (`backend/app/Models/SystemSetting.php`)
- **Columns (7)**: `id` (`bigint PK`), `key` (`varchar(255) NOT NULL`), `value` (`text NULL`), `type` (`varchar(255) NOT NULL DEFAULT 'string'`), `group` (`varchar(255) NOT NULL DEFAULT 'general'`), `created_at`, `updated_at`. PK, UNIQUE `system_settings_key_unique`, `system_settings_group_index`.

#### 57. `activities` (`backend/app/Models/Activity.php` — append-only, no `updated_at`)
- **Columns (9)**: `id` (`bigint PK`), `user_id` (`bigint NULL`), `action` (`varchar(100) NOT NULL`), `subject_type` (`varchar(150) NULL`), `subject_id` (`varchar(100) NULL`), `metadata` (`json NULL`), `ip_address` (`varchar(45) NULL`), `user_agent` (`text NULL`), `created_at` (`timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`).
- **FKs & Indexes**: `user_id -> users SET NULL`; PK, 6 indexes (`action`, `created_at`, `subject_id`, `subject_type`, `(subject_type, subject_id)`, `(user_id, created_at)`).

#### 58. `notifications` (Laravel UUID notifications)
- **Columns (8)**: `id` (`uuid PK`), `type` (`varchar(255) NOT NULL`), `notifiable_type` (`varchar(255) NOT NULL`), `notifiable_id` (`bigint NOT NULL`), `data` (`text NOT NULL`), `read_at` (`timestamp NULL`), `created_at`, `updated_at`. PK, `(notifiable_type, notifiable_id)` index.

#### 59. `jobs` (Fallback DB queue table; prod uses Redis DB `0` / `REDIS_DB=0`)
- **Columns (7)**: `id` (`bigint PK`), `queue` (`varchar(255) NOT NULL`), `payload` (`text NOT NULL`), `attempts` (`smallint NOT NULL`), `reserved_at`, `available_at`, `created_at` (`integer NOT NULL`). PK, `jobs_queue_index`.

#### 60. `job_batches` (Laravel batch metadata)
- **Columns (10)**: `id` (`varchar(255) PK`), `name` (`varchar(255) NOT NULL`), `total_jobs`, `pending_jobs`, `failed_jobs` (`integer NOT NULL`), `failed_job_ids`, `options` (`text`), `cancelled_at`, `created_at`, `finished_at` (`integer`). PK only.

#### 61. `failed_jobs` (Active dead-letter table; `178` historical rows in `ayaan_production`)
- **Columns (7)**: `id` (`bigint PK`), `uuid` (`varchar(255) NOT NULL`), `connection` (`text/varchar(255) NOT NULL`), `queue` (`varchar(255) NOT NULL`), `payload` (`text NOT NULL`), `exception` (`text NOT NULL`), `failed_at` (`timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP`). PK, UNIQUE `failed_jobs_uuid_unique`, `(connection, queue, failed_at)` index.

#### 62. `cache` & 63. `cache_locks` (Laravel DB cache/lock fallback tables; prod uses Redis)
- **`cache`**: `key` (`varchar(255) PK`), `value` (`text NOT NULL`), `expiration` (`bigint NOT NULL`), index `cache_expiration_index`.
- **`cache_locks`**: `key` (`varchar(255) PK`), `owner` (`varchar(255) NOT NULL`), `expiration` (`bigint NOT NULL`), index `cache_locks_expiration_index`.

#### 64. `migrations` (Laravel migration state table)
- **Columns (3)**: `id` (`integer PK`), `migration` (`varchar(255) NOT NULL`), `batch` (`integer NOT NULL`). Live count: `130` rows.

---

## 5. Redis Key Patterns, Queues & Binary Storage Conventions

### 5.1 Observed Cache & Lock Keys (Redis DB `1` via Laravel `cache` / `REDIS_CACHE_DB=1` connection `[CONFIRMED]`)

| Key Pattern | Owning File | TTL | Purpose & Invalidation |
| :--- | :--- | :--- | :--- |
| `catalog:categories:tree` | `CatalogCacheService` | `3600s` | Storefront category hierarchy; cleared on category/catalog change |
| `catalog:brands:all` | `CatalogCacheService` | `3600s` | Storefront brand list; cleared on brand/catalog change |
| `catalog:products:featured` & `catalog:products:featured:version` | `CatalogCacheService` | `1800s` / forever | Monotonic version counter busting paged keys `catalog:products:featured:v{v}:p_{off}_{lim}:{tab}:{hash}` inside `DB::afterCommit()` |
| `catalog:products:hot_sales` | `CatalogCacheService` | `1800s` | Hot sale products list |
| `catalog:product:{slugOrId}:{tier}` | `CatalogCacheService` | `1800s` | `b2b` vs `retail` tier PDP payload + fallback `catalog:product:{id}` |
| `storefront_{brands\|categories\|landing_*}`, `active_{brands\|categories}_list` | `BrandController` / `CategoryController` | Legacy keys | Invalidated alongside `CatalogCacheService` on catalog mutations |
| `coupon_sales:global_version` & `coupon_sales:admin_version:{id}` | `CouponSalesCacheService` | Forever | Version salts for `coupon_sales:v{v}:{super_admin\|admin_{id}}:{summary\|overview}:{hash}` (`300s` TTL) |
| `rbac:user_perms:{userId}` & `rbac:all_permission_slugs` | `AdminAuthorizationService` | `1800s` | Flattened effective permission slugs per admin (`invalidateUser`/`invalidateRole`/`invalidateAll`) |
| `ayc:admin_preview:grant:{sha256}` & user set | `AdminStorefrontPreviewGrantService` | `1800s` sliding (`14400s` max) | Server-backed opaque preview grant mapped to `personal_access_tokens` & admin user |
| `admin_impersonation:session:{key}` | `AdminImpersonationService` | `7200s` | Super Admin impersonation target binding (`tokenId` / session hash) |
| `used_form_nonce:{nonce}` | `NativeBotProtectionService` | `<= 900s` | Single-use anti-bot form token replay guard |
| `pwd_reset_cooldown:{customer\|admin\|""}:{id}` | `AuthController` / `AdminPasswordManagementService` | `60s` | Anti-spam password reset dispatch throttle |
| `search_history:user:{id}` & `search_history:guest:{md5}` | `SearchController` | `30 days` | Up to `8` recent deduplicated search phrases |
| `geoip:cache_salt` + IP access cache keys (`log_geoip_*` `300s`) | `StorefrontCountryAccessService` / `GeoIpDatabaseManager` | `1800s` / forever | Salt bumped on `geoip:update`; logs throttled `300s` |
| `site_settings_public`, `homepage_config`, `legal_page_{type}` | `PublicSettingsController` / `MarketingController` | `3600s` | Storefront settings, homepage CMS, legal pages |
| `shipping_quote_*`, `pos_idempotency_{key}` | `ShippingController` / `AdminPosSaleService` | `600s` / `15m` | Shipping calculation cache & POS double-submit guard |
| `pdf_lock_order_{id}_{docType}`, `offer_sheet_lock_{id}` | `CommercialPdfArtifactService` / `ProductOfferSheetService` | `30s` / `60s` | Distributed mutex preventing duplicate Dompdf renders |
| `ayaan:worker:{pid}`, `ayaan:workers:active_pids`, `ayaan:worker:release_identity` | `AppServiceProvider` / `HealthController` | `180s` | Supervisor worker commit/PID telemetry verified by release gate |

### 5.2 Queue Topology & Payloads (`[CONFIRMED]`)
- **Connection**: `QUEUE_CONNECTION=redis` (`backend.env`), Redis `default` connection (`REDIS_DB=0`; whereas Laravel `cache` / locks use `REDIS_CACHE_DB=1`, matching `db1:keys=34`, `32` with expires observed on `ayaan-vps`).
- **Configured Queue**: `ORDER_MAIL_QUEUE=default`; Supervisor listens strictly on `--queue=default` (`numprocs=1`).
- **Jobs**: `GenerateCommercialDocumentJob`, `GenerateProductOfferSheetJob` (`[30,90,180]` backoff, `180s` timeout), `SendOrderConfirmationEmailJob`, `SendOrderConfirmedEmailJob`, `SendPaymentProofReceivedEmailJob`, `SendPaymentProofRejectedEmailJob`. Five standalone Mailables and 9 Notifications also implement `ShouldQueue` (`default` queue).

### 5.3 Storage Path Conventions (`/var/www/ayaan/shared/storage/app/`)
- `public/products/`, `public/brands/`, `public/seo/`, `public/banners/`, `public/branding/`, `public/order-receipts/` (WebP Q85 + `originals/`), `public/receipts/` (`1,993` files / `297 MB` total on `srv2010990`) — served directly via Nginx `/storage/` and `/efg27/storage/`.
- `private/product_offer_sheets/{productId}/OFFER_SHEET_{fingerprint}.pdf` — canonical offer sheets (`local` disk).
- `private/documents_cache/order_{orderId}/{DOC_TYPE}_{fingerprint}.pdf` & `documents_cache/bulk_offer_sheets/bulk_{sha256}.pdf` — commercial PDFs (`local` disk).
- `private/rfq-attachments/{userId}/...` & `private/refund-proofs/{orderId}/...` — private attachments streamed only after controller ownership/RBAC checks (`307` files / `222 MB` in `private/` on `srv2010990`; `/storage/rfq/` blocked HTTP `404` at Nginx).
- `pdf_cache/{hash}.{png|jpg}` — GD-downsampled thumbnails (`240x100` logos, `600x600` q80 photos) for Dompdf.

---

## 6. Migrations & Seed Tooling

- **Migration Count**: The production snapshot had **130** PHP migrations (`0001_01_01_000000` through `2026_11_28_000002`) — `130/130` applied on `ayaan_production` (`[CONFIRMED]`). Development now contains **134** migration files (adding `2026_12_04_000001_add_missing_foreign_key_and_soft_delete_indexes.php`, `2026_12_05_000001_remove_retired_warehouse_permissions.php`, `2026_12_06_000001_product_publication_and_deletion_lifecycle.php`, and forward-only `2026_12_12_000001_remove_manual_product_id_from_products_table.php` pending release application). Domain distribution prior to December additions: Catalog/Shipping/Inventory/Pricing (`57`), Orders/Cart/Payments/POS (`23`), Auth/Users/RBAC/Addresses (`18`), Core Infra/Settings/Audit (`11`), Coupons/Commissions/Promotions (`7`), RFQ/Quotations (`7`), CMS/Homepage/SEO/GeoBlock (`7`).
- **Production Migration Apply Protocol**: Never run `php artisan migrate` inside `/var/www/ayaan/current/` against pending schema changes before symlink cutover, and **never** execute `migrate:rollback` during a code rollback (`deploy-production.sh` checks pending migrations in the candidate release directory and requires explicit `--run-migrations` before `current` swap `[CONFIRMED]`).
- **Seeder Tooling (`16` PHP classes under `backend/database/seeders/`)**:
  - Production-safe idempotent catalog: `RbacPermissionCatalogSeeder` (`Permission::catalog()` `158` permissions + `15` default roles + auto super-admin fallback).
  - Local dev & QA seeders (`LocalDevelopmentSeeder`, `DevelopmentDemoSeeder`, `AdminPreviewE2ESeeder`, `RbacAuditFixtureSeeder`): guarded by explicit host/DB checks (`LocalDevelopmentSeeder` aborts if `APP_ENV=production`, `DB_DATABASE=*prod*`, or VPS host IP detected); `DevelopmentWarehouseSeeder` is a deprecated no-op stub (`Warehouse.php` model returns in-memory shims).

---

## 7. Backup & Retention Lifecycle Overview

See [`24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`](./24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) and [`17-OPERATIONS-AND-TROUBLESHOOTING.md`](./17-OPERATIONS-AND-TROUBLESHOOTING.md) for full runbooks. Summary of DB-related backup behavior on `srv2010990`:
- PostgreSQL `ayaan_production` custom dump (`pg_dump -Fc`) + `pg_dumpall --globals-only` run daily via systemd timers `ayaan-backup.timer` (`02:00 UTC`, local `/var/backups/ayaan/database/`) and `ayaan-offsite-backup.timer` (`02:30 UTC`, Backblaze B2 via Restic `0.16.4`, `259.65 MiB` total repo snapshot on `2026-12-03`).
- Local retention pruning in `/usr/local/bin/ayaan-retention.sh` suffers an argument-collision bug (`1` positional arg leaves `KEEP_GENERATIONS=7` dry-run `[DRY RUN]`) (`[CONFIRMED]`).

---

## Unverified items and open questions

1. **[PENDING CI AND PRODUCTION UPGRADE VERIFICATION: forward-only cleanup for `inventory.view_warehouse` & `inventory.transfer`]:** Production `permissions` holds `160` rows (`158` canonical + `2` unpruned warehouse rows) due to the column/table-name typo in `2026_11_24_160000_migrate_to_single_pool_inventory_and_drop_warehouses.php`. Whether any active `role_permissions` rows in `ayaan_production` remain linked to those two legacy permission IDs was not queried at row-join level.
2. **[UNVERIFIED: Purpose of `failed_jobs` rows (`178`) retention policy]:** Live `ayaan_production.failed_jobs` retains historical Oct/Nov failures (`137` legacy 2MB offer sheet failures, `19` `$piNumber` errors, `11` SMTP/mail failures, `8` missing `User` model errors); whether any automated `queue:prune-failed` cleanup runs was not found in `backend/routes/console.php` or crontab.


### Independent migration correction (2026-12-05)
The deployed November 24 migration has been restored byte-for-byte to the version on `main@0478e6e2`. The new data-only migration `2026_12_05_000001_remove_retired_warehouse_permissions.php` removes the two exact retired slugs, deletes their restricted role grants, relies on declared cascading foreign keys for direct grants/dependencies, and invalidates only RBAC caches. It intentionally does not recreate retired grants on rollback. The schema DDL is unchanged; the forward upgrade, fresh migration, and regression test still require PostgreSQL/CI verification. The historical counts and earlier test results above are point-in-time evidence, not results for this new candidate.
