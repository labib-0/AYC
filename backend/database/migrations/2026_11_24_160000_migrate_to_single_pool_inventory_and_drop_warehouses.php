<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Cache;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Transitions AYAAN CLOTHING from multi-warehouse inventory to a single-pool
     * physical inventory model and drops the warehouses table entirely.
     */
    public function up(): void
    {
        // ---------------------------------------------------------------------
        // 1. Data Consolidation: Merge duplicate inventory records per variant/product
        // ---------------------------------------------------------------------
        // Consolidate duplicate variant inventory records
        $duplicateVariants = DB::table('inventories')
            ->select('product_variant_id')
            ->whereNotNull('product_variant_id')
            ->groupBy('product_variant_id')
            ->havingRaw('COUNT(*) > 1')
            ->pluck('product_variant_id');

        foreach ($duplicateVariants as $variantId) {
            $rows = DB::table('inventories')
                ->where('product_variant_id', $variantId)
                ->orderBy('id', 'asc')
                ->get();

            if ($rows->count() > 1) {
                $primary = $rows->first();
                $totalQty = $rows->sum('quantity');
                $duplicateIds = $rows->slice(1)->pluck('id')->toArray();

                // Point adjustment history to surviving primary record
                DB::table('admin_inventory_adjustments')
                    ->whereIn('inventory_id', $duplicateIds)
                    ->update(['inventory_id' => $primary->id]);

                // Update primary with summed quantity
                DB::table('inventories')
                    ->where('id', $primary->id)
                    ->update(['quantity' => $totalQty]);

                // Delete duplicate records
                DB::table('inventories')
                    ->whereIn('id', $duplicateIds)
                    ->delete();
            }
        }

        // Consolidate duplicate direct-product inventory records (variantless)
        $duplicateProducts = DB::table('inventories')
            ->select('product_id')
            ->whereNull('product_variant_id')
            ->whereNotNull('product_id')
            ->groupBy('product_id')
            ->havingRaw('COUNT(*) > 1')
            ->pluck('product_id');

        foreach ($duplicateProducts as $productId) {
            $rows = DB::table('inventories')
                ->where('product_id', $productId)
                ->whereNull('product_variant_id')
                ->orderBy('id', 'asc')
                ->get();

            if ($rows->count() > 1) {
                $primary = $rows->first();
                $totalQty = $rows->sum('quantity');
                $duplicateIds = $rows->slice(1)->pluck('id')->toArray();

                DB::table('admin_inventory_adjustments')
                    ->whereIn('inventory_id', $duplicateIds)
                    ->update(['inventory_id' => $primary->id]);

                DB::table('inventories')
                    ->where('id', $primary->id)
                    ->update(['quantity' => $totalQty]);

                DB::table('inventories')
                    ->whereIn('id', $duplicateIds)
                    ->delete();
            }
        }

        // ---------------------------------------------------------------------
        // 2. Drop warehouse foreign keys, constraints, and column from inventories
        // ---------------------------------------------------------------------
        $driver = DB::getDriverName();

        if (Schema::hasColumn('inventories', 'warehouse_id')) {
            // Drop indexes and foreign keys
            if ($driver === 'pgsql') {
                DB::statement('ALTER TABLE inventories DROP CONSTRAINT IF EXISTS inventories_warehouse_id_foreign CASCADE');
                DB::statement('ALTER TABLE inventories DROP CONSTRAINT IF EXISTS inventories_product_variant_id_warehouse_id_unique CASCADE');
                DB::statement('DROP INDEX IF EXISTS inventories_product_id_warehouse_id_index');
                DB::statement('ALTER TABLE inventories DROP COLUMN IF EXISTS warehouse_id CASCADE');
            } elseif ($driver === 'sqlite') {
                // In SQLite, dropping columns with foreign keys requires table recreate via Laravel schema builder
                Schema::table('inventories', function (Blueprint $table) {
                    $table->dropColumn('warehouse_id');
                });
            } else {
                Schema::table('inventories', function (Blueprint $table) {
                    $table->dropForeign(['warehouse_id']);
                    $table->dropIndex(['product_id', 'warehouse_id']);
                    $table->dropUnique(['product_variant_id', 'warehouse_id']);
                    $table->dropColumn('warehouse_id');
                });
            }
        }

        // ---------------------------------------------------------------------
        // 3. Add Partial Unique Indexes for Single-Pool Inventory
        // ---------------------------------------------------------------------
        // In single-pool architecture:
        // - At most one inventory record per product variant
        // - At most one direct inventory record per variantless product
        if ($driver === 'pgsql' || $driver === 'sqlite') {
            DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS inventories_variant_unique ON inventories (product_variant_id) WHERE product_variant_id IS NOT NULL');
            DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS inventories_product_direct_unique ON inventories (product_id) WHERE product_variant_id IS NULL AND product_id IS NOT NULL');
        } else {
            // Fallback for MySQL if ever needed
            Schema::table('inventories', function (Blueprint $table) {
                $table->unique('product_variant_id', 'inventories_variant_unique');
            });
        }

        // ---------------------------------------------------------------------
        // 4. Drop warehouses table
        // ---------------------------------------------------------------------
        Schema::dropIfExists('warehouses');

        // ---------------------------------------------------------------------
        // 5. Clean up obsolete warehouse permissions from RBAC
        // ---------------------------------------------------------------------
        $obsoletePermissions = ['inventory.view_warehouse', 'inventory.transfer'];
        $permIds = DB::table('permissions')
            ->where(function ($q) use ($obsoletePermissions) {
                $q->whereIn('name', $obsoletePermissions)
                    ->orWhereIn('slug', $obsoletePermissions);
            })
            ->pluck('id')
            ->toArray();

        if (!empty($permIds)) {
            if (Schema::hasTable('role_permissions')) {
                DB::table('role_permissions')->whereIn('permission_id', $permIds)->delete();
            }
            if (Schema::hasTable('permission_role')) {
                DB::table('permission_role')->whereIn('permission_id', $permIds)->delete();
            }
            DB::table('permissions')->whereIn('id', $permIds)->delete();
        }

        // Clear permission cache
        Cache::flush();
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $driver = DB::getDriverName();

        // Recreate warehouses table
        if (!Schema::hasTable('warehouses')) {
            Schema::create('warehouses', function (Blueprint $table) {
                $table->id();
                $table->string('name');
                $table->string('code', 50)->unique();
                $table->string('address_line_1')->nullable();
                $table->string('city', 100)->nullable();
                $table->string('country_code', 10)->default('BD');
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });

            // Seed default warehouse
            $defaultWhId = DB::table('warehouses')->insertGetId([
                'name' => 'Uttara Warehouse',
                'code' => 'WH-UTTARA-01',
                'address_line_1' => 'Sector 3, Uttara',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        } else {
            $defaultWh = DB::table('warehouses')->where('code', 'WH-UTTARA-01')->first();
            $defaultWhId = $defaultWh ? $defaultWh->id : 1;
        }

        // Drop single-pool partial unique indexes
        if ($driver === 'pgsql' || $driver === 'sqlite') {
            DB::statement('DROP INDEX IF EXISTS inventories_variant_unique');
            DB::statement('DROP INDEX IF EXISTS inventories_product_direct_unique');
        }

        // Re-add warehouse_id column to inventories
        if (!Schema::hasColumn('inventories', 'warehouse_id')) {
            Schema::table('inventories', function (Blueprint $table) use ($defaultWhId) {
                $table->foreignId('warehouse_id')->default($defaultWhId)->constrained('warehouses')->cascadeOnDelete();
                $table->unique(['product_variant_id', 'warehouse_id']);
                $table->index(['product_id', 'warehouse_id']);
            });
        }
    }
};
