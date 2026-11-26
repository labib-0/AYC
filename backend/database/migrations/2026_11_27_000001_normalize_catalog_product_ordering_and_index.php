<?php

use App\Services\Cache\CatalogCacheService;
use App\Services\Catalog\ProductCatalogOrderingService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * 1. Normalizes active non-deleted products to unique, gapless 1-based sort_order
     *    values (1..N) while eliminating pinned_order = 0 anomalies (where NULLIF(0, 0)
     *    correctly falls back to featured_sort_order / sort_order instead of floating to #1)
     *    and duplicate sort_order ranks across pinned and unpinned products.
     * 2. Adds a composite catalog ordering index on products (deleted_at, sort_order, id).
     */
    public function up(): void
    {
        if (Schema::hasTable('products')) {
            Schema::table('products', function (Blueprint $table) {
                $table->index(['deleted_at', 'sort_order', 'id'], 'products_active_sort_order_id_idx');
            });

            DB::transaction(function () {
                app(ProductCatalogOrderingService::class)->normalizeCatalogPositions();
            });

            CatalogCacheService::invalidateAll();
            CatalogCacheService::bumpFeaturedVersion();
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('products')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropIndex('products_active_sort_order_id_idx');
            });
        }
    }
};
