<?php

namespace App\Console\Commands;

use App\Models\Product;
use App\Services\Catalog\ProductLifecycleService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class PurgeProductTrashCommand extends Command
{
    protected $signature = 'products:purge-trash';
    protected $description = 'Permanently remove products after their 60-day Trash retention while preserving commercial and stock history.';

    public function handle(ProductLifecycleService $lifecycle): int
    {
        $purged = 0;
        $failed = 0;
        Product::onlyTrashed()->where(function ($query) {
            $query->where('trash_expires_at', '<=', now())
                ->orWhere(function ($fallback) {
                    $fallback->whereNull('trash_expires_at')
                        ->where('deleted_at', '<=', now()->subDays(Product::TRASH_RETENTION_DAYS));
                });
        })->chunkById(100, function ($products) use ($lifecycle, &$purged, &$failed) {
            foreach ($products as $product) {
                try {
                    $purged += (int) $lifecycle->purgeExpired((int) $product->id);
                } catch (\Throwable $e) {
                    $failed++;
                    Log::error('Product Trash purge failed.', ['product_id' => $product->id, 'error' => $e->getMessage()]);
                }
            }
        });
        $this->info("Purged {$purged} product(s) after Trash retention; {$failed} failure(s).");
        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
