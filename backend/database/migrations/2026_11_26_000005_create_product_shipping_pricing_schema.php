<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('products', 'shipping_door_to_door_default_usd')) {
            Schema::table('products', function (Blueprint $table) {
                $table->decimal('shipping_door_to_door_default_usd', 10, 2)->nullable()->after('unit_weight_kg');
                $table->decimal('shipping_fob_default_usd', 10, 2)->nullable()->after('shipping_door_to_door_default_usd');
            });
        }

        if (! Schema::hasTable('product_shipping_country_rates')) {
            Schema::create('product_shipping_country_rates', function (Blueprint $table) {
                $table->id();
                $table->foreignId('product_id')->constrained('products')->onDelete('cascade');
                $table->string('country_code', 2);
                $table->decimal('door_to_door_price_usd', 10, 2)->nullable();
                $table->decimal('fob_price_usd', 10, 2)->nullable();
                $table->timestamps();

                $table->unique(['product_id', 'country_code'], 'uniq_product_shipping_country');
                $table->index(['country_code'], 'idx_product_shipping_country_code');
            });

            if (DB::getDriverName() === 'pgsql') {
                DB::statement(
                    'ALTER TABLE product_shipping_country_rates '
                    . 'ADD CONSTRAINT chk_pscr_non_negative_rates CHECK ('
                    . '(door_to_door_price_usd IS NULL OR door_to_door_price_usd >= 0) '
                    . 'AND (fob_price_usd IS NULL OR fob_price_usd >= 0)'
                    . ')'
                );
            }
        }

        if (! Schema::hasColumn('cart_items', 'shipping_method')) {
            Schema::table('cart_items', function (Blueprint $table) {
                $table->string('shipping_method', 32)->nullable()->after('pricing_mode');
                $table->string('shipping_country_code', 2)->nullable()->after('shipping_method');
                $table->decimal('applied_shipping_rate_usd', 10, 2)->nullable()->after('shipping_country_code');
            });
        }

        if (! Schema::hasColumn('order_items', 'shipping_method')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->string('shipping_method', 32)->nullable()->after('line_weight_kg');
                $table->string('shipping_country_code', 2)->nullable()->after('shipping_method');
                $table->decimal('shipping_rate_per_piece_usd', 10, 2)->nullable()->after('shipping_country_code');
                $table->decimal('shipping_line_total_usd', 12, 2)->nullable()->after('shipping_rate_per_piece_usd');
            });
        }

        if (! Schema::hasColumn('orders', 'shipping_pricing_model')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->string('shipping_pricing_model', 32)->nullable()->after('shipping_included_in_payable');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('orders', 'shipping_pricing_model')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->dropColumn('shipping_pricing_model');
            });
        }

        if (Schema::hasColumn('order_items', 'shipping_method')) {
            Schema::table('order_items', function (Blueprint $table) {
                $table->dropColumn([
                    'shipping_method',
                    'shipping_country_code',
                    'shipping_rate_per_piece_usd',
                    'shipping_line_total_usd',
                ]);
            });
        }

        if (Schema::hasColumn('cart_items', 'shipping_method')) {
            Schema::table('cart_items', function (Blueprint $table) {
                $table->dropColumn([
                    'shipping_method',
                    'shipping_country_code',
                    'applied_shipping_rate_usd',
                ]);
            });
        }

        Schema::dropIfExists('product_shipping_country_rates');

        if (Schema::hasColumn('products', 'shipping_door_to_door_default_usd')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropColumn([
                    'shipping_door_to_door_default_usd',
                    'shipping_fob_default_usd',
                ]);
            });
        }
    }
};
