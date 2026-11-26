<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'ALTER TABLE products '
                . 'ALTER COLUMN shipping_door_to_door_default_usd TYPE NUMERIC(18,8) USING shipping_door_to_door_default_usd::NUMERIC(18,8), '
                . 'ALTER COLUMN shipping_fob_default_usd TYPE NUMERIC(18,8) USING shipping_fob_default_usd::NUMERIC(18,8)'
            );

            DB::statement(
                'ALTER TABLE product_shipping_country_rates '
                . 'ALTER COLUMN door_to_door_price_usd TYPE NUMERIC(18,8) USING door_to_door_price_usd::NUMERIC(18,8), '
                . 'ALTER COLUMN fob_price_usd TYPE NUMERIC(18,8) USING fob_price_usd::NUMERIC(18,8)'
            );

            DB::statement(
                'ALTER TABLE cart_items '
                . 'ALTER COLUMN applied_shipping_rate_usd TYPE NUMERIC(18,8) USING applied_shipping_rate_usd::NUMERIC(18,8)'
            );

            DB::statement(
                'ALTER TABLE order_items '
                . 'ALTER COLUMN shipping_rate_per_piece_usd TYPE NUMERIC(18,8) USING shipping_rate_per_piece_usd::NUMERIC(18,8), '
                . 'ALTER COLUMN shipping_line_total_usd TYPE NUMERIC(18,8) USING shipping_line_total_usd::NUMERIC(18,8)'
            );

            return;
        }

        Schema::table('products', function (Blueprint $table) {
            $table->decimal('shipping_door_to_door_default_usd', 18, 8)->nullable()->change();
            $table->decimal('shipping_fob_default_usd', 18, 8)->nullable()->change();
        });

        Schema::table('product_shipping_country_rates', function (Blueprint $table) {
            $table->decimal('door_to_door_price_usd', 18, 8)->nullable()->change();
            $table->decimal('fob_price_usd', 18, 8)->nullable()->change();
        });

        Schema::table('cart_items', function (Blueprint $table) {
            $table->decimal('applied_shipping_rate_usd', 18, 8)->nullable()->change();
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->decimal('shipping_rate_per_piece_usd', 18, 8)->nullable()->change();
            $table->decimal('shipping_line_total_usd', 18, 8)->nullable()->change();
        });
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'ALTER TABLE order_items '
                . 'ALTER COLUMN shipping_rate_per_piece_usd TYPE NUMERIC(10,2) USING ROUND(shipping_rate_per_piece_usd, 2), '
                . 'ALTER COLUMN shipping_line_total_usd TYPE NUMERIC(12,2) USING ROUND(shipping_line_total_usd, 2)'
            );

            DB::statement(
                'ALTER TABLE cart_items '
                . 'ALTER COLUMN applied_shipping_rate_usd TYPE NUMERIC(10,2) USING ROUND(applied_shipping_rate_usd, 2)'
            );

            DB::statement(
                'ALTER TABLE product_shipping_country_rates '
                . 'ALTER COLUMN door_to_door_price_usd TYPE NUMERIC(10,2) USING ROUND(door_to_door_price_usd, 2), '
                . 'ALTER COLUMN fob_price_usd TYPE NUMERIC(10,2) USING ROUND(fob_price_usd, 2)'
            );

            DB::statement(
                'ALTER TABLE products '
                . 'ALTER COLUMN shipping_door_to_door_default_usd TYPE NUMERIC(10,2) USING ROUND(shipping_door_to_door_default_usd, 2), '
                . 'ALTER COLUMN shipping_fob_default_usd TYPE NUMERIC(10,2) USING ROUND(shipping_fob_default_usd, 2)'
            );

            return;
        }

        Schema::table('order_items', function (Blueprint $table) {
            $table->decimal('shipping_rate_per_piece_usd', 10, 2)->nullable()->change();
            $table->decimal('shipping_line_total_usd', 12, 2)->nullable()->change();
        });

        Schema::table('cart_items', function (Blueprint $table) {
            $table->decimal('applied_shipping_rate_usd', 10, 2)->nullable()->change();
        });

        Schema::table('product_shipping_country_rates', function (Blueprint $table) {
            $table->decimal('door_to_door_price_usd', 10, 2)->nullable()->change();
            $table->decimal('fob_price_usd', 10, 2)->nullable()->change();
        });

        Schema::table('products', function (Blueprint $table) {
            $table->decimal('shipping_door_to_door_default_usd', 10, 2)->nullable()->change();
            $table->decimal('shipping_fob_default_usd', 10, 2)->nullable()->change();
        });
    }
};
