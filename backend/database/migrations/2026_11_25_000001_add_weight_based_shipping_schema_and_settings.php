<?php

use App\Models\Permission;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add database columns, default shipping settings, and RBAC permission
     * for configurable per-kilogram weight-based shipping.
     */
    public function up(): void
    {
        if (Schema::hasTable('products') && ! Schema::hasColumn('products', 'unit_weight_kg')) {
            Schema::table('products', function (Blueprint $table) {
                $table->decimal('unit_weight_kg', 12, 6)->nullable()->after('weight_grams');
            });
        }

        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (! Schema::hasColumn('orders', 'shipping_delivery_mode')) {
                    $table->string('shipping_delivery_mode', 32)->nullable()->after('shipping_method');
                }
                if (! Schema::hasColumn('orders', 'shipping_rate_per_kg_usd')) {
                    $table->decimal('shipping_rate_per_kg_usd', 10, 2)->nullable()->after('shipping_delivery_mode');
                }
                if (! Schema::hasColumn('orders', 'shipping_weight_kg')) {
                    $table->decimal('shipping_weight_kg', 14, 6)->nullable()->after('shipping_rate_per_kg_usd');
                }
                if (! Schema::hasColumn('orders', 'shipping_included_in_payable')) {
                    $table->boolean('shipping_included_in_payable')->default(false)->after('shipping_weight_kg');
                }
            });
        }

        if (Schema::hasTable('order_items')) {
            Schema::table('order_items', function (Blueprint $table) {
                if (! Schema::hasColumn('order_items', 'unit_weight_kg')) {
                    $table->decimal('unit_weight_kg', 12, 6)->nullable()->after('quantity');
                }
                if (! Schema::hasColumn('order_items', 'line_weight_kg')) {
                    $table->decimal('line_weight_kg', 14, 6)->nullable()->after('unit_weight_kg');
                }
            });
        }

        // Idempotent seeding of shipping settings — never overwrite existing admin values
        if (Schema::hasTable('system_settings')) {
            $now = now();
            $defaults = [
                [
                    'key' => 'shipping_rate_per_kg_usd',
                    'value' => '12.00',
                    'type' => 'float',
                    'group' => 'shipping',
                ],
                [
                    'key' => 'weight_shipping_enabled',
                    'value' => '1',
                    'type' => 'boolean',
                    'group' => 'shipping',
                ],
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
        }

        // Idempotent RBAC permission seeding for shipping.rate.manage
        if (Schema::hasTable('permissions')) {
            $perm = Permission::updateOrCreate(
                ['slug' => 'shipping.rate.manage'],
                [
                    'name' => 'Manage Shipping Rate',
                    'module' => 'Shipping',
                    'action' => 'rate.manage',
                    'description' => 'Configure per-kg shipping rate and weight-based shipping settings',
                    'is_system' => true,
                ]
            );

            if (Schema::hasTable('permission_dependencies')) {
                $settingsView = Permission::where('slug', 'settings.view')->first();
                if ($settingsView) {
                    DB::table('permission_dependencies')->insertOrIgnore([
                        'permission_id' => $perm->id,
                        'requires_permission_id' => $settingsView->id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }
            }
        }
    }

    /**
     * Reverse the column additions cleanly without destroying configured data.
     */
    public function down(): void
    {
        if (Schema::hasTable('order_items')) {
            Schema::table('order_items', function (Blueprint $table) {
                if (Schema::hasColumn('order_items', 'line_weight_kg')) {
                    $table->dropColumn('line_weight_kg');
                }
                if (Schema::hasColumn('order_items', 'unit_weight_kg')) {
                    $table->dropColumn('unit_weight_kg');
                }
            });
        }

        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                foreach ([
                    'shipping_included_in_payable',
                    'shipping_weight_kg',
                    'shipping_rate_per_kg_usd',
                    'shipping_delivery_mode',
                ] as $col) {
                    if (Schema::hasColumn('orders', $col)) {
                        $table->dropColumn($col);
                    }
                }
            });
        }

        if (Schema::hasTable('products') && Schema::hasColumn('products', 'unit_weight_kg')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropColumn('unit_weight_kg');
            });
        }
    }
};
