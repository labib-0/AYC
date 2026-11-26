<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (
            ! Schema::hasColumn('products', 'shipping_door_to_door_default_usd')
            || ! Schema::hasColumn('products', 'shipping_fob_default_usd')
        ) {
            return;
        }

        $now = now();

        // Auditable, idempotent one-time draft reset for published non-deleted products
        // lacking explicit Door-to-Door and FOB USD/piece defaults.
        $affected = DB::table('products')
            ->whereNull('deleted_at')
            ->where('status', 'published')
            ->where(function ($q) {
                $q->whereNull('shipping_door_to_door_default_usd')
                    ->orWhereNull('shipping_fob_default_usd');
            })
            ->orderBy('id')
            ->get(['id', 'sku', 'name']);

        if ($affected->isEmpty()) {
            Log::info('No published products lacked mandatory per-piece shipping pricing defaults during draft transition.');
            return;
        }

        $ids = $affected->pluck('id')->all();
        $skuList = $affected->map(fn ($p) => [
            'id' => (int) $p->id,
            'sku' => $p->sku,
            'name' => $p->name,
        ])->values()->all();

        DB::table('products')
            ->whereIn('id', $ids)
            ->update([
                'status' => 'draft',
                'updated_at' => $now,
            ]);

        if (Schema::hasTable('activities') && Schema::hasColumn('activities', 'action')) {
            try {
                DB::table('activities')->insert([
                    'user_id' => null,
                    'action' => 'product.shipping_pricing_draft_migration',
                    'subject_type' => null,
                    'subject_id' => null,
                    'metadata' => json_encode([
                        'description' => sprintf(
                            'Moved %d published product(s) to draft pending mandatory product-specific Door-to-Door and FOB USD/piece shipping rates.',
                            count($ids)
                        ),
                        'count' => count($ids),
                        'affected_products' => $skuList,
                    ]),
                    'ip_address' => null,
                    'user_agent' => 'artisan/migrate',
                    'created_at' => $now,
                ]);
            } catch (\Throwable $e) {
                Log::warning('Could not insert audit activity row for draft migration: ' . $e->getMessage());
            }
        }

        try {
            Cache::flush();
        } catch (\Throwable $e) {
            // Non-blocking cache flush
        }

        Log::warning('Moved existing published products to draft pending product-specific shipping rates.', [
            'count' => count($ids),
            'products' => $skuList,
        ]);
    }

    public function down(): void
    {
        // Intentionally non-destructive: never auto-republish products lacking configured
        // Door-to-Door and FOB default shipping rates or fabricate missing rates on rollback.
    }
};
