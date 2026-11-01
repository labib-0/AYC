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
                if (!Schema::hasColumn('orders', 'coupon_manager_name')) {
                    $table->string('coupon_manager_name', 255)->nullable()->after('coupon_manager_user_id');
                }
                if (!Schema::hasColumn('orders', 'coupon_manager_email')) {
                    $table->string('coupon_manager_email', 255)->nullable()->after('coupon_manager_name');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (Schema::hasColumn('orders', 'coupon_manager_email')) {
                    $table->dropColumn('coupon_manager_email');
                }
                if (Schema::hasColumn('orders', 'coupon_manager_name')) {
                    $table->dropColumn('coupon_manager_name');
                }
            });
        }
    }
};

