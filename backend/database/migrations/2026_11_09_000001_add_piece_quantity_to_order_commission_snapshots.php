<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (!Schema::hasColumn('orders', 'coupon_manager_commission_piece_quantity')) {
                $table->integer('coupon_manager_commission_piece_quantity')
                    ->nullable()
                    ->after('coupon_manager_commission_value');
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (Schema::hasColumn('orders', 'coupon_manager_commission_piece_quantity')) {
                $table->dropColumn('coupon_manager_commission_piece_quantity');
            }
        });
    }
};
