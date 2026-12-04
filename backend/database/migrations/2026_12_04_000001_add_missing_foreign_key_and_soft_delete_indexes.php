<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Missing single-column B-tree indexes for PostgreSQL foreign keys and
     * active SoftDeletes tables. All names are <= 63 chars for PG 16 parity.
     *
     * Note: orders.coupon_manager_user_id intentionally has NO database FK
     * constraint because financial audit snapshots must retain historical
     * manager IDs even if the manager user is force-deleted.
     *
     * @var array<int, array{0: string, 1: string, 2: string}>
     */
    private const INDEX_DEFINITIONS = [
        ['admin_inventory_adjustments', 'admin_user_id', 'idx_admin_inv_adj_admin_user_id'],
        ['admin_inventory_adjustments', 'inventory_id', 'idx_admin_inv_adj_inventory_id'],
        ['admin_permissions', 'assigned_by', 'idx_admin_permissions_assigned_by'],
        ['admin_roles', 'assigned_by', 'idx_admin_roles_assigned_by'],
        ['cart_items', 'cart_id', 'idx_cart_items_cart_id'],
        ['cart_items', 'product_id', 'idx_cart_items_product_id'],
        ['cart_items', 'product_variant_id', 'idx_cart_items_product_variant_id'],
        ['carts', 'user_id', 'idx_carts_user_id'],
        ['categories', 'parent_id', 'idx_categories_parent_id'],
        ['cms_pages', 'created_by', 'idx_cms_pages_created_by'],
        ['cms_pages', 'updated_by', 'idx_cms_pages_updated_by'],
        ['cms_pages', 'deleted_at', 'idx_cms_pages_deleted_at'],
        ['coupon_admin_bindings', 'created_by', 'idx_coupon_admin_bindings_created_by'],
        ['coupon_ownership_histories', 'changed_by_user_id', 'idx_coupon_own_hist_changed_by'],
        ['coupon_ownership_histories', 'previous_owner_user_id', 'idx_coupon_own_hist_prev_owner'],
        ['homepage_banners', 'created_by', 'idx_homepage_banners_created_by'],
        ['homepage_banners', 'updated_by', 'idx_homepage_banners_updated_by'],
        ['order_idempotency_keys', 'order_id', 'idx_order_idempotency_keys_order_id'],
        ['order_items', 'delivered_by_admin_id', 'idx_order_items_delivered_by_admin_id'],
        ['order_items', 'product_variant_id', 'idx_order_items_product_variant_id'],
        ['order_refunds', 'admin_user_id', 'idx_order_refunds_admin_user_id'],
        ['order_refunds', 'payment_id', 'idx_order_refunds_payment_id'],
        ['order_status_events', 'user_id', 'idx_order_status_events_user_id'],
        ['orders', 'created_by_admin_id', 'idx_orders_created_by_admin_id'],
        ['orders', 'payment_confirmed_by', 'idx_orders_payment_confirmed_by'],
        ['orders', 'deleted_at', 'idx_orders_deleted_at'],
        ['payments', 'confirmed_by', 'idx_payments_confirmed_by'],
        ['payments', 'customer_id', 'idx_payments_customer_id'],
        ['payments', 'order_id', 'idx_payments_order_id'],
        ['permission_dependencies', 'requires_permission_id', 'idx_perm_deps_requires_perm_id'],
        ['product_package_allocations', 'product_variant_id', 'idx_pkg_alloc_product_variant_id'],
        ['products', 'brand_id', 'idx_products_brand_id'],
        ['products', 'supplier_id', 'idx_products_supplier_id'],
        ['quotation_items', 'product_id', 'idx_quotation_items_product_id'],
        ['quotation_items', 'product_variant_id', 'idx_quotation_items_variant_id'],
        ['quotations', 'converted_order_id', 'idx_quotations_converted_order_id'],
        ['quotations', 'created_by', 'idx_quotations_created_by'],
        ['quote_items', 'product_id', 'idx_quote_items_product_id'],
        ['quotes', 'deleted_at', 'idx_quotes_deleted_at'],
        ['rfq_messages', 'user_id', 'idx_rfq_messages_user_id'],
        ['role_permissions', 'permission_id', 'idx_role_permissions_permission_id'],
        ['roles', 'created_by', 'idx_roles_created_by'],
        ['roles', 'updated_by', 'idx_roles_updated_by'],
        ['users', 'deleted_at', 'idx_users_deleted_at'],
        ['wishlist_items', 'product_id', 'idx_wishlist_items_product_id'],
    ];

    public function up(): void
    {
        $driver = DB::connection()->getDriverName();

        foreach (self::INDEX_DEFINITIONS as [$table, $column, $indexName]) {
            if (!Schema::hasTable($table) || !Schema::hasColumn($table, $column)) {
                continue;
            }

            if ($driver === 'pgsql') {
                $existing = DB::selectOne(
                    "SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = ? AND (indexname = ? OR indexdef ~* ?)",
                    [$table, $indexName, 'USING [^ ]+ \\(' . $column . '(,|\\))']
                );
                if ($existing !== null) {
                    continue;
                }
            }

            DB::statement(sprintf(
                'CREATE INDEX IF NOT EXISTS "%s" ON "%s" ("%s")',
                $indexName,
                $table,
                $column
            ));
        }
    }

    public function down(): void
    {
        $driver = DB::connection()->getDriverName();

        foreach (array_reverse(self::INDEX_DEFINITIONS) as [$table, $column, $indexName]) {
            if (!Schema::hasTable($table)) {
                continue;
            }

            if ($driver === 'pgsql' || $driver === 'sqlite') {
                DB::statement(sprintf('DROP INDEX IF EXISTS "%s"', $indexName));
            }
        }
    }
};
