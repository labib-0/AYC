<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropUnique('products_product_id_unique');
            $table->date('scheduled_deletion_date')->nullable();
            $table->timestampTz('trash_expires_at')->nullable();
        });

        DB::statement('DROP INDEX IF EXISTS products_active_product_id_ci_unique');
        DB::statement("CREATE UNIQUE INDEX products_published_product_id_ci_unique
            ON products (LOWER(TRIM(product_id)))
            WHERE deleted_at IS NULL AND status = 'published'
              AND product_id IS NOT NULL AND TRIM(product_id) <> ''");
        DB::statement('CREATE INDEX products_scheduled_deletion_date_idx
            ON products (scheduled_deletion_date, id)
            WHERE deleted_at IS NULL AND scheduled_deletion_date IS NOT NULL');
        DB::statement('CREATE INDEX products_trash_expires_at_idx
            ON products (trash_expires_at, id) WHERE deleted_at IS NOT NULL');

        // Existing Trash receives a fresh grace period; deployment never immediately purges old rows.
        DB::table('products')->whereNotNull('deleted_at')->whereNull('trash_expires_at')
            ->update(['trash_expires_at' => now('UTC')->addDays(60)]);

        // Product/variant/inventory cleanup must not cascade into historical stock adjustments.
        Schema::table('admin_inventory_adjustments', function (Blueprint $table) {
            $table->dropForeign(['inventory_id']);
            $table->unsignedBigInteger('inventory_id')->nullable()->change();
            $table->json('product_snapshot')->nullable();
            $table->foreign('inventory_id')->references('id')->on('inventories')->nullOnDelete();
        });

        DB::table('admin_inventory_adjustments as a')
            ->leftJoin('inventories as i', 'i.id', '=', 'a.inventory_id')
            ->leftJoin('product_variants as v', 'v.id', '=', 'i.product_variant_id')
            ->leftJoin('products as p', function ($join) {
                $join->on('p.id', '=', DB::raw('COALESCE(i.product_id, v.product_id)'));
            })
            ->select('a.id', 'a.inventory_id', 'p.id as product_id', 'p.product_id as manual_product_id',
                'p.sku', 'p.name', 'v.id as product_variant_id', 'v.sku as variant_sku',
                'v.title as variant_title', 'v.size as variant_size', 'v.color as variant_color')
            ->orderBy('a.id')
            ->chunkById(250, function ($rows) {
                foreach ($rows as $row) {
                    $snapshot = (array) $row;
                    unset($snapshot['id']);
                    foreach (['sku', 'variant_sku'] as $field) {
                        if (is_string($snapshot[$field])) {
                            $snapshot[$field] = preg_replace('/-del-\d+-\d+$/', '', $snapshot[$field]);
                        }
                    }
                    DB::table('admin_inventory_adjustments')->where('id', $row->id)
                        ->update(['product_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR)]);
                }
            }, 'a.id', 'id');
    }

    public function down(): void
    {
        throw new LogicException('This migration is forward-only: draft IDs may now repeat and inventory history must remain preserved.');
    }
};
