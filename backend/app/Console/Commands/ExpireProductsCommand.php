<?php

namespace App\Console\Commands;

use App\Models\Product;
use App\Services\Catalog\ProductLifecycleService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class ExpireProductsCommand extends Command
{
    protected $signature = 'products:expire';
    protected $description = 'Move products past their Asia/Dhaka deletion date into 60-day Trash.';

    public function handle(ProductLifecycleService $lifecycle): int
    {
        $deleted = 0;
        $failed = 0;
        Product::whereNotNull('scheduled_deletion_date')
            ->where('scheduled_deletion_date', '<', now(Product::DELETION_TIMEZONE)->toDateString())
            ->chunkById(100, function ($products) use ($lifecycle, &$deleted, &$failed) {
                foreach ($products as $product) {
                    try {
                        $deleted += (int) $lifecycle->trash($product, null, ['timed_deletion' => true], true);
                    } catch (\Throwable $e) {
                        $failed++;
                        Log::error('Scheduled product deletion failed.', ['product_id' => $product->id, 'error' => $e->getMessage()]);
                    }
                }
            });
        $this->info("Moved {$deleted} expired product(s) to Trash; {$failed} failure(s).");
        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
