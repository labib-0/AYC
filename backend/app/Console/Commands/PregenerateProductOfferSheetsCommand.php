<?php

namespace App\Console\Commands;

use App\Jobs\GenerateProductOfferSheetJob;
use App\Models\Product;
use App\Models\ProductOfferSheet;
use App\Services\Documents\ProductOfferSheetService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

class PregenerateProductOfferSheetsCommand extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'ayaan:pregenerate-offer-sheets
                            {--product= : Specific product ID, SKU, or slug to generate}
                            {--published-only : Restrict processing strictly to published products (default processes all non-deleted products including drafts)}
                            {--force : Force regeneration even if an artifact is already current}
                            {--queue : Dispatch generation jobs to the background queue instead of executing synchronously}
                            {--dry-run : Inspect catalog readiness and print summary without generating}
                            {--chunk=25 : Number of products to process per chunk to control memory}
                            {--delay=0 : Delay in milliseconds between item generations}';

    /**
     * Console command aliases.
     *
     * @var array<int, string>
     */
    protected $aliases = [
        'products:reconcile-offer-sheets',
        'ayaan:reconcile-offer-sheets',
    ];

    /**
     * The console command description.
     */
    protected $description = 'Audit, reconcile, pre-generate, and cache product Offer Sheet PDF artifacts.';

    /**
     * Execute the console command.
     */
    public function handle(ProductOfferSheetService $service): int
    {
        $productId = $this->option('product');
        $publishedOnly = (bool) $this->option('published-only');
        $force = (bool) $this->option('force');
        $queue = (bool) $this->option('queue');
        $dryRun = (bool) $this->option('dry-run');
        $chunkSize = max(1, (int) $this->option('chunk'));
        $delayMs = max(0, (int) $this->option('delay'));

        $query = Product::with(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles'])
            ->whereNull('deleted_at')
            ->orderBy('id', 'asc');

        if ($publishedOnly) {
            $query->where('status', 'published');
        }

        if ($productId) {
            $query->where(function ($q) use ($productId) {
                if (is_numeric($productId)) {
                    $q->where('id', (int) $productId);
                } else {
                    $q->where('sku', $productId)->orWhere('slug', $productId);
                }
            });
        }

        $totalProducts = (clone $query)->count();

        if ($totalProducts === 0) {
            $this->warn('No non-deleted products found matching criteria.');
            return 0;
        }

        $scopeLabel = $publishedOnly ? 'published product(s)' : 'non-deleted product(s) (published + draft)';
        $this->info("Catalog audit: Found {$totalProducts} {$scopeLabel}. Mode: " .
            ($dryRun ? 'DRY-RUN (audit only)' : ($queue ? 'QUEUE DISPATCH' : 'SYNCHRONOUS GENERATION')));

        $storageDisk = Storage::disk('local');

        // DRY-RUN AUDIT MODE
        if ($dryRun) {
            $currentReady = 0;
            $staleCount = 0;
            $missingCount = 0;
            $missingFileCount = 0;
            $corruptedCount = 0;
            $needsAttentionCount = 0;
            $attentionRows = [];

            $bar = $this->output->createProgressBar($totalProducts);
            $bar->start();

            $query->chunkById($chunkSize, function ($products) use (
                $service,
                $storageDisk,
                &$currentReady,
                &$staleCount,
                &$missingCount,
                &$missingFileCount,
                &$corruptedCount,
                &$needsAttentionCount,
                &$attentionRows,
                $bar
            ) {
                foreach ($products as $product) {
                    $completeness = $service->validateCompleteness($product);
                    if (!$completeness['eligible']) {
                        $needsAttentionCount++;
                        $attentionRows[] = [
                            $product->id,
                            $product->sku ?: "PROD-{$product->id}",
                            $product->status,
                            substr((string) ($product->name ?: '(Unnamed)'), 0, 28),
                            implode(', ', $completeness['missing']),
                        ];
                        $bar->advance();
                        continue;
                    }

                    $fingerprint = $service->computeFingerprint($product);
                    $sheetRecord = ProductOfferSheet::where('product_id', $product->id)->first();
                    $canonicalPath = "product_offer_sheets/{$product->id}/OFFER_SHEET_{$fingerprint}.pdf";

                    if (!$sheetRecord) {
                        $missingCount++;
                    } elseif ($sheetRecord->fingerprint !== $fingerprint || !$sheetRecord->isReady()) {
                        $staleCount++;
                    } elseif (!$storageDisk->exists($canonicalPath)) {
                        $missingFileCount++;
                    } elseif (!$service->isPdfValid((string) $storageDisk->get($canonicalPath))) {
                        $corruptedCount++;
                    } else {
                        $currentReady++;
                    }
                    $bar->advance();
                }
                gc_collect_cycles();
            });

            $bar->finish();
            $this->newLine(2);

            $pendingTotal = $staleCount + $missingCount + $missingFileCount + $corruptedCount;
            $this->table(
                ['Metric', 'Count', 'Percentage'],
                [
                    ['Total Non-Deleted Products Audited', $totalProducts, '100%'],
                    ['Current Ready (Fingerprint + Valid PDF on Disk)', $currentReady, round(($currentReady / $totalProducts) * 100, 1) . '%'],
                    ['Stale (Fingerprint Mismatch or Non-Ready Status)', $staleCount, round(($staleCount / $totalProducts) * 100, 1) . '%'],
                    ['Record Exists but Missing File on Disk', $missingFileCount, round(($missingFileCount / $totalProducts) * 100, 1) . '%'],
                    ['Corrupted / Invalid PDF on Disk', $corruptedCount, round(($corruptedCount / $totalProducts) * 100, 1) . '%'],
                    ['Never Generated (No Offer Sheet Record)', $missingCount, round(($missingCount / $totalProducts) * 100, 1) . '%'],
                    ['Needs Attention (Missing Required Content/Images)', $needsAttentionCount, round(($needsAttentionCount / $totalProducts) * 100, 1) . '%'],
                    ['Eligible Pending Reconciliation', $pendingTotal, round(($pendingTotal / $totalProducts) * 100, 1) . '%'],
                ]
            );

            if (!empty($attentionRows)) {
                $this->warn('Products Missing Required Content / Images (Skipped, Not Fabricated):');
                $this->table(['ID', 'SKU', 'Status', 'Name', 'Missing Requirements'], $attentionRows);
            }

            return 0;
        }

        // QUEUE DISPATCH MODE
        if ($queue) {
            $dispatchedCount = 0;
            $skippedCount = 0;
            $attentionCount = 0;

            $bar = $this->output->createProgressBar($totalProducts);
            $bar->start();

            $query->chunkById($chunkSize, function ($products) use ($service, $storageDisk, $force, &$dispatchedCount, &$skippedCount, &$attentionCount, $bar) {
                foreach ($products as $product) {
                    $completeness = $service->validateCompleteness($product);
                    if (!$completeness['eligible']) {
                        $service->markNeedsAttention(
                            $product,
                            'Needs attention — missing required content: ' . implode(', ', $completeness['missing'])
                        );
                        $attentionCount++;
                        $bar->advance();
                        continue;
                    }

                    if (!$force) {
                        $fingerprint = $service->computeFingerprint($product);
                        $sheetRecord = ProductOfferSheet::where('product_id', $product->id)->first();
                        $canonicalPath = "product_offer_sheets/{$product->id}/OFFER_SHEET_{$fingerprint}.pdf";

                        if ($sheetRecord && $sheetRecord->fingerprint === $fingerprint && $sheetRecord->isReady() && $storageDisk->exists($canonicalPath)) {
                            $skippedCount++;
                            $bar->advance();
                            continue;
                        }
                    }

                    GenerateProductOfferSheetJob::dispatch((int) $product->id, $force, $service->computeFingerprint($product));
                    $dispatchedCount++;
                    $bar->advance();
                }
                gc_collect_cycles();
            });

            $bar->finish();
            $this->newLine(2);
            $this->info("Queue Dispatch Complete: {$dispatchedCount} jobs queued, {$skippedCount} skipped (already current), {$attentionCount} needing attention.");
            return 0;
        }

        // SYNCHRONOUS GENERATION & RECONCILIATION
        $tableRows = [];
        $attentionRows = [];
        $passCount = 0;
        $failCount = 0;
        $skippedIncompleteCount = 0;
        $cacheHitCount = 0;
        $generatedCount = 0;

        $bar = $this->output->createProgressBar($totalProducts);
        $bar->start();

        $startTime = microtime(true);

        $query->chunkById($chunkSize, function ($products) use (
            $service,
            $force,
            $delayMs,
            &$passCount,
            &$failCount,
            &$skippedIncompleteCount,
            &$cacheHitCount,
            &$generatedCount,
            &$tableRows,
            &$attentionRows,
            $bar
        ) {
            foreach ($products as $product) {
                $completeness = $service->validateCompleteness($product);
                if (!$completeness['eligible']) {
                    $reason = 'Needs attention — missing required content: ' . implode(', ', $completeness['missing']);
                    $service->markNeedsAttention($product, $reason);
                    $skippedIncompleteCount++;
                    $attentionRows[] = [
                        $product->id,
                        $product->sku ?: "PROD-{$product->id}",
                        $product->status,
                        substr((string) ($product->name ?: '(Unnamed)'), 0, 28),
                        implode(', ', $completeness['missing']),
                    ];
                    $bar->advance();
                    continue;
                }

                try {
                    $result = $service->getOrGenerate($product, $force);
                    $sizeKb = round($result['filesize'] / 1024, 1);
                    $sizeMb = round($result['filesize'] / 1024 / 1024, 2);

                    if ($result['is_hit']) {
                        $cacheHitCount++;
                        $statusLabel = '<info>CACHE_HIT</info>';
                    } else {
                        $generatedCount++;
                        $statusLabel = '<comment>GENERATED</comment>';
                    }

                    if ($result['filesize'] > ProductOfferSheetService::MAX_SIZE_BYTES) {
                        $statusLabel = '<error>OVERSIZED</error>';
                        $failCount++;
                    } else {
                        $passCount++;
                    }

                    if (count($tableRows) < 50 || $failCount > 0) {
                        $tableRows[] = [
                            $product->id,
                            $product->sku ?: "PROD-{$product->id}",
                            substr((string) $product->name, 0, 28) . " [{$product->status}]",
                            "{$sizeKb} KB ({$sizeMb} MB)",
                            $statusLabel,
                            "{$result['time_ms']} ms",
                        ];
                    }
                } catch (\Throwable $e) {
                    $failCount++;
                    $tableRows[] = [
                        $product->id,
                        $product->sku ?: "PROD-{$product->id}",
                        substr((string) ($product->name ?: '(Unnamed)'), 0, 28),
                        '0 KB',
                        '<error>FAILED</error>',
                        $e->getMessage(),
                    ];
                }

                if ($delayMs > 0) {
                    usleep($delayMs * 1000);
                }

                $bar->advance();
            }

            gc_collect_cycles();
        });

        $bar->finish();
        $this->newLine(2);

        $totalDuration = round(microtime(true) - $startTime, 2);

        if (!empty($tableRows)) {
            $this->table(
                ['ID', 'SKU', 'Name [Status]', 'Size', 'Status', 'Duration'],
                array_slice($tableRows, 0, 30)
            );
            if (count($tableRows) > 30) {
                $this->comment('... (table truncated to first 30 entries for display clarity)');
            }
        }

        if (!empty($attentionRows)) {
            $this->warn('Skipped Products Missing Required Content / Images (Marked Needs Attention):');
            $this->table(['ID', 'SKU', 'Status', 'Name', 'Missing Requirements'], $attentionRows);
        }

        $this->table(
            ['Metric', 'Count'],
            [
                ['Total Non-Deleted Products Audited', $totalProducts],
                ['Existing Cache Hits (Already Current)', $cacheHitCount],
                ['Newly Generated / Refreshed', $generatedCount],
                ['Successful Eligible Total', $passCount],
                ['Skipped (Needs Attention / Missing Content)', $skippedIncompleteCount],
                ['Failed Total', $failCount],
                ['Total Time', "{$totalDuration} s"],
            ]
        );

        $this->info("Completed: {$passCount} successful, {$skippedIncompleteCount} needs attention, {$failCount} failed in {$totalDuration}s.");

        return $failCount > 0 ? 1 : 0;
    }
}
