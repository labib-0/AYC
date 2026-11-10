<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * Increases precision of manager commission rate from decimal(10,2) to decimal(14,4)
     * to support fractional per-piece rates (e.g. $0.001 per physical garment piece).
     */
    public function up(): void
    {
        Schema::table('coupons', function (Blueprint $table) {
            if (Schema::hasColumn('coupons', 'manager_commission_value')) {
                $table->decimal('manager_commission_value', 14, 4)->nullable()->change();
            }
        });

        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'coupon_manager_commission_value')) {
                $table->decimal('coupon_manager_commission_value', 14, 4)->nullable()->change();
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('coupons', function (Blueprint $table) {
            if (Schema::hasColumn('coupons', 'manager_commission_value')) {
                $table->decimal('manager_commission_value', 10, 2)->nullable()->change();
            }
        });

        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'coupon_manager_commission_value')) {
                $table->decimal('coupon_manager_commission_value', 10, 2)->nullable()->change();
            }
        });
    }
};
