<?php

use App\Models\Product;
use App\Services\Catalog\ProductPackagingValidationService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Allow profile gross_weight to be nullable when piece-level unit_weight_kg provides weight
        Schema::table('product_shipping_package_profiles', function (Blueprint $table) {
            $table->decimal('gross_weight', 10, 2)->nullable()->change();
        });

        // 2. Seed initial global default master carton dimensions (60 x 40 x 30 cm) without overwriting existing choices
        $now = now();
        $defaults = [
            ['key' => 'default_carton_length_cm', 'value' => '60.00', 'type' => 'float', 'group' => 'shipping'],
            ['key' => 'default_carton_width_cm', 'value' => '40.00', 'type' => 'float', 'group' => 'shipping'],
            ['key' => 'default_carton_height_cm', 'value' => '30.00', 'type' => 'float', 'group' => 'shipping'],
            ['key' => 'default_carton_dimension_unit', 'value' => 'cm', 'type' => 'string', 'group' => 'shipping'],
        ];

        foreach ($defaults as $setting) {
            $exists = DB::table('system_settings')->where('key', $setting['key'])->exists();
            if (! $exists) {
                DB::table('system_settings')->insert([
                    'key' => $setting['key'],
                    'value' => $setting['value'],
                    'type' => $setting['type'],
                    'group' => $setting['group'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }

        // 3. Audit all existing non-deleted published products and safely move incomplete products to 'draft'
        $validator = app(ProductPackagingValidationService::class);
        $demoted = [];

        Product::query()
            ->whereNull('deleted_at')
            ->where('status', 'published')
            ->with('shippingPackageProfiles')
            ->chunkById(100, function ($products) use ($validator, &$demoted, $now) {
                foreach ($products as $product) {
                    $evaluation = $validator->evaluate($product);
                    if (! $evaluation['valid']) {
                        DB::table('products')
                            ->where('id', $product->id)
                            ->update([
                                'status' => 'draft',
                                'updated_at' => $now,
                            ]);

                        $demoted[] = [
                            'id' => (int) $product->id,
                            'sku' => $product->sku,
                            'name' => $product->name,
                            'missing_fields' => $evaluation['missing_fields'],
                        ];
                    }
                }
            });

        if (! empty($demoted)) {
            Log::warning('Moved incomplete published products to draft status during packaging enforcement migration.', [
                'count' => count($demoted),
                'products' => $demoted,
            ]);
        } else {
            Log::info('All existing published products passed mandatory packaging validation.');
        }
    }

    public function down(): void
    {
        // Non-destructive rollback: remove seeded default dimension keys if untouched,
        // and only tighten gross_weight nullability when no NULL rows exist.
        // Never re-publish incomplete products or fabricate missing weights/dimensions.
        $hasNullGrossWeight = DB::table('product_shipping_package_profiles')
            ->whereNull('gross_weight')
            ->exists();

        if (! $hasNullGrossWeight) {
            Schema::table('product_shipping_package_profiles', function (Blueprint $table) {
                $table->decimal('gross_weight', 10, 2)->nullable(false)->change();
            });
        }
    }
};
