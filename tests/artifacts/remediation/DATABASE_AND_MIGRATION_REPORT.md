# AYC — Database Schema, Migrations & PostgreSQL 16 Parity Report (Phase 6)

**Date**: 2026-12-04  
**Branch**: `remediation/full-platform-hardening-20261204`  
**PostgreSQL Engine Verified**: `PostgreSQL 16.16` (`psql` / `pg_dump 16.16`)  
**Tracked Issues Resolved Locally**: `DB-01`, `DB-02`

---

## 1. Executive Summary

Phase 6 audited all `131` Laravel database migrations, live PostgreSQL 16 catalog metadata (`information_schema` & `pg_catalog`), [`contracts/schema.sql`](../../../contracts/schema.sql), and [`scripts/reconcile-postgresql-catalogs.py`](../../../scripts/reconcile-postgresql-catalogs.py). Both PostgreSQL drift issues (`DB-01` and `DB-02`) are now resolved locally and certified via live dual-database parity checks (`ayaan_schema_verify` vs `ayaan_migration_verify`).

| Metric | Before Phase 6 (`schema.sql`) | Live Migration DB (`ayaan_migration_verify`) | Post-Phase 6 (`schema.sql` & Migration DB) | Parity Status |
| --- | --- | --- | --- | --- |
| **Migrations** | `110` noted (`130` files) | `130` -> `131` files | **`131`** (incl. `2026_12_04_000001`) | **Synced** |
| **Active Base Tables** *(excl. `migrations`)* | `61` | `64` | **`64`** (`65` incl. `migrations`) | **64 / 64 Exact Parity** |
| **Columns** *(types, nullability, defaults)* | Drifted across `32` tables | `811` | **`811`** | **811 / 811 Exact Parity** |
| **Foreign Keys** | `69` inline refs | `90` | **`90`** | **90 / 90 Exact Parity** |
| **Non-PK Indexes** | `93` | `184` -> `229` | **`229`** (`+45` indexed FKs & `deleted_at`) | **229 / 229 Exact Parity** |
| **CHECK Constraints** | `58` inline CHECKs | `6` materialized CHECKs | **`6`** | **6 / 6 Exact Parity** |

---

## 2. Migration Fixes & Index Remediation (`DB-01`)

### 2.1 Fixed Obsolete RBAC Table Lookup in Existing Migration
- **File**: [2026_11_24_160000_migrate_to_single_pool_inventory_and_drop_warehouses.php](../../../backend/database/migrations/2026_11_24_160000_migrate_to_single_pool_inventory_and_drop_warehouses.php#L145-L162)
- **Root Cause**: `up()` queried nonexistent `permission_role` instead of canonical `role_permissions` when retiring obsolete `warehouses.*` permissions and filtered only on `name` instead of `name` OR `slug`.
- **Fix**: Updated cleanup to query `whereIn('name', ...)->orWhereIn('slug', ...)` and guard both `role_permissions` and legacy `permission_role` via `Schema::hasTable()`.

### 2.2 Added 45 Missing Foreign Key & Soft-Delete Indexes
- **Migration**: [2026_12_04_000001_add_missing_foreign_key_and_soft_delete_indexes.php](../../../backend/database/migrations/2026_12_04_000001_add_missing_foreign_key_and_soft_delete_indexes.php)
- PostgreSQL does not automatically index child foreign-key columns, causing sequential scans on parent deletes/updates and relational joins. Live PG catalog inspection identified **`41` unindexed foreign-key columns** (excl. `COALESCE(parent_id, 0)` expression-only unique index on `categories.parent_id`) and **`4` unindexed `deleted_at` columns**:
  - **4 `SoftDeletes` columns**: `cms_pages.deleted_at`, `orders.deleted_at`, `quotes.deleted_at`, `users.deleted_at` (`products.deleted_at` already leads `products_active_sort_order_id_idx`).
  - **41 Unindexed FK columns**:
    - `admin_inventory_adjustments(admin_user_id, inventory_id)`
    - `admin_permissions(assigned_by)`, `admin_roles(assigned_by)`
    - `cart_items(cart_id, product_id, product_variant_id)`, `carts(user_id)`
    - `categories(parent_id)`
    - `cms_pages(created_by, updated_by)`
    - `coupon_admin_bindings(created_by)`, `coupon_ownership_histories(changed_by_user_id, previous_owner_user_id)`
    - `homepage_banners(created_by, updated_by)`
    - `order_idempotency_keys(order_id)`, `order_items(delivered_by_admin_id, product_variant_id)`
    - `order_refunds(admin_user_id, payment_id)`, `order_status_events(user_id)`
    - `orders(created_by_admin_id, payment_confirmed_by)`
    - `payments(confirmed_by, customer_id, order_id)`
    - `permission_dependencies(requires_permission_id)`, `role_permissions(permission_id)`
    - `roles(created_by, updated_by)`
    - `product_package_allocations(product_variant_id)`, `products(brand_id, supplier_id)`
    - `quotations(converted_order_id, created_by)`, `quotation_items(product_id, product_variant_id)`
    - `quote_items(product_id)`, `rfq_messages(user_id)`, `wishlist_items(product_id)`
- All `45` index identifiers are strictly `< 45` chars (`<= 63`-byte PG identifier limit) and created idempotently (`Schema::hasTable` / `Schema::hasColumn` + PG `pg_indexes` guard + `CREATE INDEX IF NOT EXISTS`). Both `up()` and `down()` rollback were verified on live PostgreSQL 16.

### 2.3 Audited Non-FK Columns & Backup Tables
- **`orders.coupon_manager_user_id`**: Confirmed by [CouponManagerCommissionTest.php](../../../backend/tests/Feature/Admin/CouponManagerCommissionTest.php#L964-L977) to **intentionally omit** a database foreign-key constraint (`"The historical order MUST preserve the manager ID, name, email, and commission amount"` even after `User::forceDelete()`). Adding an FK constraint here would break financial audit integrity; its B-tree index (`orders_coupon_manager_user_id_index`) is already present.
- **Polymorphic & external scalar IDs**: `activities.subject_id` (`(subject_type, subject_id)` indexed), `notifications.notifiable_id` (`(notifiable_type, notifiable_id)` indexed), `personal_access_tokens.tokenable_id` (`(tokenable_type, tokenable_id)` indexed), `sessions.user_id` (indexed; intentionally un-constrained for anonymous/expired sessions), `orders.shipment_id` / `orders.shipping_quote_id` / `quotations.proforma_invoice_id` / `cms_form_submissions.section_id` / `payments.transaction_id` / `order_refunds.transaction_id` (external string identifiers).
- **Backup tables retained safely**: `categories_image_url_backup` and `homepage_hot_sale_categories_backup` (created by `2026_11_15_000001`) are preserved intact in compliance with irreversible-data-loss safeguards.

---

## 3. Authoritative Schema DDL & Verifier Hardening (`DB-02`)

1. **Regenerated [`contracts/schema.sql`](../../../contracts/schema.sql)** (`5,809` lines):
   - Exported via `pg_dump --schema-only --no-owner --no-privileges --exclude-table=migrations` from a freshly migrated PostgreSQL 16 catalog (`131` migrations).
   - Stripped PG `16.10+` `\restrict` / `\unrestrict` psql meta-commands and host version banners so `contracts/schema.sql` executes cleanly across `postgres:16-alpine` (CI), Ubuntu PG 16, and macOS PG 16.16.
2. **Upgraded [`scripts/reconcile-postgresql-catalogs.py`](../../../scripts/reconcile-postgresql-catalogs.py)**:
   - Supports `psycopg2` natively **and** falls back cleanly to the `psql` CLI subprocess (`PGPASSWORD` passed via environment, zero secrets in CLI args).
   - **Fails closed (`exit 1`)** if PostgreSQL connections cannot be established (previous script falsely exited `0` when `psycopg2` was absent); static syntax/table-count validation moved behind explicit `--static-only`.
   - Enforces full 5-dimension parity across `SCHEMA_DB` and `MIG_DB`: active table names, ordered per-table columns (`udt_name`, length/precision/scale, nullability, default), foreign keys (table/column/target/`ON DELETE`), non-PK index definitions, and normalized `CHECK` constraints (`pg_get_constraintdef`).

---

## 4. Verification Evidence (Post-Edit Commands)

| Verification Step | Command / Scope | Result |
| --- | --- | --- |
| **Fresh Migrate + Rollback + Re-Migrate (`ayaan_testing`)** | `php artisan migrate:fresh --env=testing --force && php artisan migrate:rollback --step=1 && php artisan migrate` (`131` migrations) | **PASS** (Exit `0`, `229` non-PK indexes, `0` unindexed FKs) |
| **Dual-DB PG 16 Catalog Reconciliation** | `psql -f contracts/schema.sql` (`ayaan_schema_verify`) vs `php artisan migrate:fresh` (`ayaan_migration_verify`) -> `python3 scripts/reconcile-postgresql-catalogs.py` | **PASS** (`64` tables, `811` cols, `90` FKs, `229` indexes, `6` checks — 100% parity) |
| **Fail-Closed Negative Check** | `SCHEMA_DB=nonexistent_verify_db python3 scripts/reconcile-postgresql-catalogs.py` | **PASS** (`Exit 1` as required) |
| **Static Check (`--static-only`)** | `python3 scripts/reconcile-postgresql-catalogs.py --static-only` | **PASS** (`64` tables verified) |
| **Affected PHPUnit Suites (PG 16 `ayaan_testing`)** | `ProductionDatabaseCleanupTest`, `SinglePoolInventoryTest`, `CouponManagerCommissionTest`, `CanonicalCustomerOrderLifecycleTest`, `RfqWorkflowAndCommercialDocumentVerificationTest` | **PASS** (`90 tests, 90 passed, 493 assertions, 0 failed`) |
