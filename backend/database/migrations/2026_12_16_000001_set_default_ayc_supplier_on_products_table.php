<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('products') || !Schema::hasColumn('products', 'supplier_name')) {
            return;
        }

        // Backfill unassigned products to the default in-house supplier 'AYC'
        DB::table('products')
            ->whereNull('supplier_id')
            ->where(function ($query) {
                $query->whereNull('supplier_name')
                    ->orWhereRaw("TRIM(supplier_name) = ''");
            })
            ->update(['supplier_name' => 'AYC']);

        // Canonicalize case variants such as 'ayc' / 'Ayc' to 'AYC'
        DB::table('products')
            ->whereRaw("LOWER(TRIM(COALESCE(supplier_name, ''))) = ?", ['ayc'])
            ->where(function ($query) {
                $query->where('supplier_name', '!=', 'AYC')
                    ->orWhereRaw("TRIM(supplier_name) != 'AYC'");
            })
            ->update(['supplier_name' => 'AYC']);

        Schema::table('products', function (Blueprint $table) {
            $table->string('supplier_name', 255)->nullable()->default('AYC')->change();
        });
    }

    public function down(): void
    {
        if (!Schema::hasTable('products') || !Schema::hasColumn('products', 'supplier_name')) {
            return;
        }

        Schema::table('products', function (Blueprint $table) {
            $table->string('supplier_name', 255)->nullable()->default(null)->change();
        });
    }
};
