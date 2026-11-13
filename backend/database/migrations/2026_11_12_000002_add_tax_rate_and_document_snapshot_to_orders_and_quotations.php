<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Orders table updates
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (!Schema::hasColumn('orders', 'tax_rate')) {
                    $table->decimal('tax_rate', 5, 2)->nullable()->default(0.00)->after('shipping_cost');
                }
                if (!Schema::hasColumn('orders', 'document_snapshot')) {
                    $table->jsonb('document_snapshot')->nullable()->after('shipping_snapshot');
                }
            });

            // Historical data backfill:
            // 1. Where tax_amount is 0 or null -> tax_rate = 0.00.
            // 2. Where tax_amount cleanly matches historical 5% (within 0.5% tolerance) -> tax_rate = 5.00.
            // 3. Where tax_amount > 0 but rate is unproven/non-standard -> leave tax_rate = NULL to avoid inventing fake rates,
            //    while preserving stored tax_amount and total_amount byte-for-byte.
            try {
                DB::statement("
                    UPDATE orders
                    SET tax_rate = CASE
                        WHEN tax_amount IS NULL OR tax_amount = 0 THEN 0.00
                        WHEN (subtotal - discount_amount) > 0 AND ABS((tax_amount / (subtotal - discount_amount)) - 0.05) < 0.005 THEN 5.00
                        ELSE NULL
                    END
                    WHERE tax_rate IS NULL OR tax_rate = 0.00
                ");
            } catch (\Throwable $e) {
                // Silently handle if dialect differs or table is empty
            }
        }

        // 2. Quotations table updates
        if (Schema::hasTable('quotations')) {
            Schema::table('quotations', function (Blueprint $table) {
                if (!Schema::hasColumn('quotations', 'tax_rate')) {
                    $table->decimal('tax_rate', 5, 2)->nullable()->default(0.00)->after('shipping_fee');
                }
                if (!Schema::hasColumn('quotations', 'document_snapshot')) {
                    $table->jsonb('document_snapshot')->nullable()->after('customer_notes');
                }
            });

            try {
                DB::statement("
                    UPDATE quotations
                    SET tax_rate = CASE
                        WHEN tax_amount IS NULL OR tax_amount = 0 THEN 0.00
                        WHEN (subtotal - discount_total) > 0 AND ABS((tax_amount / (subtotal - discount_total)) - 0.05) < 0.005 THEN 5.00
                        ELSE NULL
                    END
                    WHERE tax_rate IS NULL OR tax_rate = 0.00
                ");
            } catch (\Throwable $e) {
                // Silently handle if dialect differs
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table) {
                if (Schema::hasColumn('orders', 'document_snapshot')) {
                    $table->dropColumn('document_snapshot');
                }
                if (Schema::hasColumn('orders', 'tax_rate')) {
                    $table->dropColumn('tax_rate');
                }
            });
        }

        if (Schema::hasTable('quotations')) {
            Schema::table('quotations', function (Blueprint $table) {
                if (Schema::hasColumn('quotations', 'document_snapshot')) {
                    $table->dropColumn('document_snapshot');
                }
                if (Schema::hasColumn('quotations', 'tax_rate')) {
                    $table->dropColumn('tax_rate');
                }
            });
        }
    }
};

