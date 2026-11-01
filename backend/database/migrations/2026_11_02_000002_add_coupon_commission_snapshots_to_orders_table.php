<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (!Schema::hasColumn('orders', 'coupon_discount_amount')) {
                    $table->decimal('coupon_discount_amount', 12, 2)->nullable()->after('discount_amount');
                }
                if (!Schema::hasColumn('orders', 'coupon_manager_user_id')) {
                    $table->unsignedBigInteger('coupon_manager_user_id')
                        ->nullable()
                        ->after('coupon_discount_amount');
                    $table->index('coupon_manager_user_id');
                }
                if (!Schema::hasColumn('orders', 'coupon_manager_commission_type')) {
                    $table->string('coupon_manager_commission_type', 20)->nullable()->after('coupon_manager_user_id');
                }
                if (!Schema::hasColumn('orders', 'coupon_manager_commission_value')) {
                    $table->decimal('coupon_manager_commission_value', 10, 2)->nullable()->after('coupon_manager_commission_type');
                }
                if (!Schema::hasColumn('orders', 'coupon_commissionable_amount')) {
                    $table->decimal('coupon_commissionable_amount', 12, 2)->nullable()->after('coupon_manager_commission_value');
                }
                if (!Schema::hasColumn('orders', 'coupon_manager_commission_amount')) {
                    $table->decimal('coupon_manager_commission_amount', 12, 2)->nullable()->after('coupon_commissionable_amount');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (Schema::hasColumn('orders', 'coupon_manager_user_id')) {
                    $table->dropIndex(['coupon_manager_user_id']);
                    $table->dropColumn('coupon_manager_user_id');
                }
                if (Schema::hasColumn('orders', 'coupon_manager_commission_amount')) {
                    $table->dropColumn('coupon_manager_commission_amount');
                }
                if (Schema::hasColumn('orders', 'coupon_commissionable_amount')) {
                    $table->dropColumn('coupon_commissionable_amount');
                }
                if (Schema::hasColumn('orders', 'coupon_manager_commission_value')) {
                    $table->dropColumn('coupon_manager_commission_value');
                }
                if (Schema::hasColumn('orders', 'coupon_manager_commission_type')) {
                    $table->dropColumn('coupon_manager_commission_type');
                }
                if (Schema::hasColumn('orders', 'coupon_discount_amount')) {
                    $table->dropColumn('coupon_discount_amount');
                }
            });
        }
    }
};
