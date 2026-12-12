<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();

        if ($driver === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS products_published_product_id_ci_unique');
            DB::statement('DROP INDEX IF EXISTS products_active_product_id_ci_unique');
            DB::statement('ALTER TABLE products DROP CONSTRAINT IF EXISTS products_product_id_unique');
            DB::statement('DROP INDEX IF EXISTS products_product_id_unique');
        } else {
            foreach ([
                'products_published_product_id_ci_unique',
                'products_active_product_id_ci_unique',
                'products_product_id_unique',
            ] as $indexName) {
                try {
                    DB::statement("DROP INDEX IF EXISTS {$indexName}");
                } catch (\Throwable) {
                    // Ignore missing index on non-PostgreSQL drivers
                }
            }
        }

        if (Schema::hasColumn('products', 'product_id')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropColumn('product_id');
            });
        }
    }

    public function down(): void
    {
        throw new LogicException('This migration is forward-only: manual products.product_id values are permanently removed.');
    }
};
