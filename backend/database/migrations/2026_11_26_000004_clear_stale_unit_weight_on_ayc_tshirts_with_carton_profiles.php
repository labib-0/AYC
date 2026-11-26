<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Audit Fix (Nov 26, 2026): Clear stale/miscalculated product-level `unit_weight_kg` values
     * on SKU AYC-172 (ID 272), AYC-174 (ID 273), and AYC-175 (ID 275) where each product already has
     * a verified MOQ-100 single-carton export package profile (20 kg, 20 kg, and 22 kg gross weight).
     *
     * Historical orders are strictly untouched.
     */
    private const AFFECTED_PRODUCTS = [
        'AYC-172' => ['expected_stale_unit_weight' => 5.000000, 'expected_pkg_qty' => 100, 'expected_gross_kg' => 20.00],
        'AYC-174' => ['expected_stale_unit_weight' => 5.000000, 'expected_pkg_qty' => 100, 'expected_gross_kg' => 20.00],
        'AYC-175' => ['expected_stale_unit_weight' => 1.833333, 'expected_pkg_qty' => 100, 'expected_gross_kg' => 22.00],
    ];

    public function up(): void
    {
        if (!Schema::hasTable('products') || !Schema::hasTable('product_shipping_package_profiles')) {
            return;
        }
        if (!Schema::hasColumn('products', 'unit_weight_kg')) {
            return;
        }

        foreach (self::AFFECTED_PRODUCTS as $sku => $spec) {
            $product = DB::table('products')->where('sku', $sku)->first();
            if (!$product || $product->unit_weight_kg === null) {
                continue;
            }

            $currentUnitWeight = (float) $product->unit_weight_kg;
            if (abs($currentUnitWeight - $spec['expected_stale_unit_weight']) > 0.01) {
                continue;
            }

            $hasVerifiedProfile = DB::table('product_shipping_package_profiles')
                ->where('product_id', $product->id)
                ->where('is_active', true)
                ->where('package_quantity', $spec['expected_pkg_qty'])
                ->where('carton_count', 1)
                ->whereBetween('gross_weight', [$spec['expected_gross_kg'] - 0.05, $spec['expected_gross_kg'] + 0.05])
                ->exists();

            if ($hasVerifiedProfile) {
                DB::table('products')
                    ->where('id', $product->id)
                    ->update([
                        'unit_weight_kg' => null,
                        'updated_at' => now(),
                    ]);
            }
        }
    }

    public function down(): void
    {
        if (!Schema::hasTable('products') || !Schema::hasColumn('products', 'unit_weight_kg')) {
            return;
        }

        foreach (self::AFFECTED_PRODUCTS as $sku => $spec) {
            $product = DB::table('products')->where('sku', $sku)->first();
            if ($product && $product->unit_weight_kg === null) {
                DB::table('products')
                    ->where('id', $product->id)
                    ->update([
                        'unit_weight_kg' => $spec['expected_stale_unit_weight'],
                        'updated_at' => now(),
                    ]);
            }
        }
    }
};
