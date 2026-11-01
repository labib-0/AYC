<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('coupons')) {
            Schema::table('coupons', function (Blueprint $table) {
                if (!Schema::hasColumn('coupons', 'manager_commission_type')) {
                    $table->string('manager_commission_type', 20)->nullable()->after('max_discount');
                }
                if (!Schema::hasColumn('coupons', 'manager_commission_value')) {
                    $table->decimal('manager_commission_value', 10, 2)->nullable()->after('manager_commission_type');
                }
                if (!Schema::hasColumn('coupons', 'commission_owner_user_id')) {
                    $table->foreignId('commission_owner_user_id')
                        ->nullable()
                        ->after('manager_commission_value')
                        ->constrained('users')
                        ->nullOnDelete();
                    $table->index('commission_owner_user_id');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('coupons')) {
            Schema::table('coupons', function (Blueprint $table) {
                if (Schema::hasColumn('coupons', 'commission_owner_user_id')) {
                    $table->dropForeign(['commission_owner_user_id']);
                    $table->dropIndex(['commission_owner_user_id']);
                    $table->dropColumn('commission_owner_user_id');
                }
                if (Schema::hasColumn('coupons', 'manager_commission_value')) {
                    $table->dropColumn('manager_commission_value');
                }
                if (Schema::hasColumn('coupons', 'manager_commission_type')) {
                    $table->dropColumn('manager_commission_type');
                }
            });
        }
    }
};
