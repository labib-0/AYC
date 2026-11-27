<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('products', 'shipping_sea_cargo_default_usd')) {
            Schema::table('products', function (Blueprint $table) {
                $table->decimal('shipping_sea_cargo_default_usd', 18, 8)
                    ->nullable()
                    ->after('shipping_door_to_door_default_usd');
            });
        }

        if (! Schema::hasColumn('product_shipping_country_rates', 'sea_cargo_price_usd')) {
            Schema::table('product_shipping_country_rates', function (Blueprint $table) {
                $table->decimal('sea_cargo_price_usd', 18, 8)
                    ->nullable()
                    ->after('door_to_door_price_usd');
            });
        }

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'ALTER TABLE products DROP CONSTRAINT IF EXISTS chk_products_positive_sea_cargo_default'
            );
            DB::statement(
                'ALTER TABLE products '
                . 'ADD CONSTRAINT chk_products_positive_sea_cargo_default CHECK ('
                . 'shipping_sea_cargo_default_usd IS NULL OR shipping_sea_cargo_default_usd > 0'
                . ')'
            );

            DB::statement(
                'ALTER TABLE product_shipping_country_rates DROP CONSTRAINT IF EXISTS chk_pscr_positive_sea_cargo'
            );
            DB::statement(
                'ALTER TABLE product_shipping_country_rates '
                . 'ADD CONSTRAINT chk_pscr_positive_sea_cargo CHECK ('
                . 'sea_cargo_price_usd IS NULL OR sea_cargo_price_usd > 0'
                . ')'
            );
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'ALTER TABLE product_shipping_country_rates DROP CONSTRAINT IF EXISTS chk_pscr_positive_sea_cargo'
            );
            DB::statement(
                'ALTER TABLE products DROP CONSTRAINT IF EXISTS chk_products_positive_sea_cargo_default'
            );
        }

        if (Schema::hasColumn('product_shipping_country_rates', 'sea_cargo_price_usd')) {
            Schema::table('product_shipping_country_rates', function (Blueprint $table) {
                $table->dropColumn('sea_cargo_price_usd');
            });
        }

        if (Schema::hasColumn('products', 'shipping_sea_cargo_default_usd')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropColumn('shipping_sea_cargo_default_usd');
            });
        }
    }
};
