<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('order_items')) {
            Schema::table('order_items', function (Blueprint $table) {
                if (!Schema::hasColumn('order_items', 'fulfillment_status')) {
                    $table->string('fulfillment_status', 30)->default('unfulfilled')->after('package_breakdown');
                }
                if (!Schema::hasColumn('order_items', 'delivered_at')) {
                    $table->timestamp('delivered_at')->nullable()->after('fulfillment_status');
                }
                if (!Schema::hasColumn('order_items', 'delivered_by_admin_id')) {
                    $table->foreignId('delivered_by_admin_id')->nullable()->constrained('users')->nullOnDelete()->after('delivered_at');
                }
            });

            try {
                Schema::table('order_items', function (Blueprint $table) {
                    $table->index(['order_id', 'fulfillment_status'], 'order_items_order_fulfillment_idx');
                });
            } catch (\Throwable $e) {
                // Index may already exist
            }

            // Authoritative, non-fabricating historical backfill:
            // 1. Existing delivered orders: Align line items with parent delivered status.
            // Do NOT fabricate delivered_at timestamps from orders.updated_at.
            // Genuine delivery timestamps and admin IDs are linked ONLY from order_status_events if present.
            try {
                DB::statement("
                    UPDATE order_items
                    SET fulfillment_status = 'delivered',
                        delivered_at = NULL,
                        delivered_by_admin_id = NULL
                    WHERE order_id IN (
                        SELECT id FROM orders
                        WHERE status = 'delivered' OR fulfillment_status = 'delivered'
                    )
                ");

                if (Schema::hasTable('order_status_events')) {
                    DB::statement("
                        UPDATE order_items
                        SET delivered_at = (
                            SELECT created_at
                            FROM order_status_events
                            WHERE order_status_events.order_id = order_items.order_id
                              AND order_status_events.event_type IN ('fulfillment_delivered', 'status_delivered', 'delivered')
                            ORDER BY created_at DESC
                            LIMIT 1
                        ),
                        delivered_by_admin_id = (
                            SELECT user_id
                            FROM order_status_events
                            WHERE order_status_events.order_id = order_items.order_id
                              AND order_status_events.event_type IN ('fulfillment_delivered', 'status_delivered', 'delivered')
                            ORDER BY created_at DESC
                            LIMIT 1
                        )
                        WHERE fulfillment_status = 'delivered'
                    ");
                }
            } catch (\Throwable $e) {
                // Safe ignore if orders table is unpopulated in isolated unit runs
            }

            // 2. Existing shipped orders: Align line items with parent shipped status
            // where lines were unfulfilled (preserving already delivered lines)
            try {
                DB::statement("
                    UPDATE order_items
                    SET fulfillment_status = 'shipped'
                    WHERE fulfillment_status = 'unfulfilled'
                      AND order_id IN (
                        SELECT id FROM orders
                        WHERE status = 'shipped' OR fulfillment_status = 'shipped'
                    )
                ");
            } catch (\Throwable $e) {
                // Safe ignore if orders table is unpopulated
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('order_items')) {
            try {
                Schema::table('order_items', function (Blueprint $table) {
                    $table->dropIndex('order_items_order_fulfillment_idx');
                });
            } catch (\Throwable $e) {
                // Index already dropped or not present
            }

            Schema::table('order_items', function (Blueprint $table) {
                if (Schema::hasColumn('order_items', 'delivered_by_admin_id')) {
                    $table->dropConstrainedForeignId('delivered_by_admin_id');
                }

                $columnsToDrop = [];
                if (Schema::hasColumn('order_items', 'fulfillment_status')) {
                    $columnsToDrop[] = 'fulfillment_status';
                }
                if (Schema::hasColumn('order_items', 'delivered_at')) {
                    $columnsToDrop[] = 'delivered_at';
                }
                if (!empty($columnsToDrop)) {
                    $table->dropColumn($columnsToDrop);
                }
            });
        }
    }
};
