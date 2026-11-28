<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Enforces case-insensitive trimmed uniqueness for active product identifiers
     * (e.g. `AYC-1140/24A` vs `ayc-1140/24a`) while preserving existing trashed rows
     * without rewriting any historical identifiers.
     */
    public function up(): void
    {
        if (DB::connection()->getDriverName() !== 'pgsql') {
            return;
        }

        // Audit active product_id collisions before applying constraint; never rewrite IDs silently.
        $activeCollisions = DB::select("
            SELECT LOWER(BTRIM(product_id)) AS norm_pid,
                   STRING_AGG(id::text || ' (' || product_id || ')', ', ' ORDER BY id) AS conflicting_rows
            FROM products
            WHERE deleted_at IS NULL
              AND product_id IS NOT NULL
              AND BTRIM(product_id) <> ''
            GROUP BY LOWER(BTRIM(product_id))
            HAVING COUNT(*) > 1
        ");

        if (!empty($activeCollisions)) {
            $details = array_map(
                fn ($row) => "{$row->norm_pid}: [{$row->conflicting_rows}]",
                $activeCollisions
            );
            throw new RuntimeException(
                'Cannot create case-insensitive unique index on products.product_id because duplicate active identifiers exist: '
                . implode('; ', $details)
            );
        }

        DB::statement("
            CREATE UNIQUE INDEX IF NOT EXISTS products_active_product_id_ci_unique
            ON products (LOWER(BTRIM(product_id)))
            WHERE deleted_at IS NULL
              AND product_id IS NOT NULL
              AND BTRIM(product_id) <> ''
        ");
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::connection()->getDriverName() !== 'pgsql') {
            return;
        }

        DB::statement('DROP INDEX IF EXISTS products_active_product_id_ci_unique');
    }
};
