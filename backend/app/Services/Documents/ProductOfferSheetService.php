<?php

namespace App\Services\Documents;

use App\Models\Order;
use App\Models\Product;
use App\Models\ProductOfferSheet;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class ProductOfferSheetService
{
    public const TARGET_SIZE_BYTES = 2097152; // 2.0 MB target
    public const MAX_SIZE_BYTES = 5242880;    // 5.0 MB hard limit

    public const LAYOUT_VERSION = 'v19.0_single_page_first_eight_images';

    public function __construct(
        protected OfferSheetService $offerSheetService,
        protected DocumentPdfService $pdfService,
        protected PdfMergerService $pdfMergerService
    ) {}

    /**
     * Compute deterministic source data fingerprint for a product Offer Sheet.
     * Incorporates all fields rendered in the template, images, and brand.
     * Unrelated fields (such as variant stock updates) are excluded.
     */
    public function computeFingerprint(Product $product): string
    {
        $brandName = $product->brand?->name ?? (is_string($product->brand) ? $product->brand : '');
        $brandLogoUrl = $product->brand?->logo_url ?? '';
        $brandLogoChecksum = $this->resolveLocalImageChecksum($brandLogoUrl);

        $galleryFingerprint = collect(OfferSheetService::getProductGallery($product))
            ->map(fn (string $url) => $url . '_' . $this->resolveLocalImageChecksum($url))
            ->join(',');

        $primaryChecksum = $this->resolveLocalImageChecksum($product->primary_image_url);

        $specsFingerprint = is_array($product->specifications) 
            ? json_encode($product->specifications) 
            : (string) ($product->specifications ?? '');

        // Exporter / company profile fingerprint (to invalidate if company address or contact details update)
        $exporter = DocumentHelper::getExporterProfile();
        $exporterFingerprint = md5(implode('|', [
            $exporter['company_name'] ?? '',
            $exporter['address'] ?? '',
            $exporter['whatsapp_display'] ?? '',
            $exporter['email'] ?? '',
        ]));

        $fsQty = (int) (OfferSheetService::resolveFullStockQuantity($product) ?? 0);

        $customPricingTiers = $product->relationLoaded('pricingTiers') ? $product->pricingTiers : $product->pricingTiers()->get();
        $pricingTiersFingerprint = $customPricingTiers ? $customPricingTiers->map(fn($t) => "{$t->id}_{$t->min_quantity}_{$t->max_quantity}_{$t->unit_price}_{$t->tier_name}")->join(',') : '';

        $packagingProfiles = $product->relationLoaded('shippingPackageProfiles')
            ? $product->shippingPackageProfiles
            : $product->shippingPackageProfiles()->get();
        $packagingFingerprint = $packagingProfiles
            ? $packagingProfiles->map(fn($p) => "{$p->id}_{$p->package_quantity}_{$p->quantity_max}_{$p->carton_count}_{$p->carton_length}x{$p->carton_width}x{$p->carton_height}_{$p->dimension_unit}_{$p->gross_weight}_{$p->is_active}")->join(',')
            : '';

        $corePayload = implode('~', [
            $product->id,
            $product->sku ?? '',
            $product->name ?? '',
            $product->description ?? '',
            $product->short_description ?? '',
            $product->design_type ?? '',
            $product->material ?? ($product->fabric ?? ''),
            $product->size_description ?? '',
            $product->colour_description ?? '',
            $product->package_assortment_message ?? '',
            $specsFingerprint,
            $product->cbm ?? '',
            $product->gross_weight ?? '',
            $product->unit_weight_kg ?? '',
            $packagingFingerprint,
            $product->moq ?? '',
            $product->standard_price ?? '',
            $product->wholesale_price ?? '',
            $pricingTiersFingerprint,
            $product->bulk_pricing_enabled ? "bulk:{$product->bulk_price}:{$product->bulk_threshold}" : 'no_bulk',
            $product->full_stock_price ? "stock:{$product->full_stock_price}:{$fsQty}" : "stock:0:{$fsQty}",
            $brandName,
            $brandLogoUrl,
            $brandLogoChecksum,
            $galleryFingerprint,
            $primaryChecksum,
            $exporterFingerprint,
            "fixed_validity:7_days",
        ]);

        return hash('sha256', "product_offer_sheet_" . self::LAYOUT_VERSION . "_{$product->id}_{$corePayload}");
    }

    /**
     * Validate whether a product has minimum required content and assets to generate
     * a complete, truthful Offer Sheet presentation without fabricating fallback data.
     *
     * @return array{eligible: bool, missing: array<int, string>, has_identity: bool}
     */
    public function validateCompleteness(Product $product): array
    {
        $missing = [];
        $hasName = !empty(trim((string) $product->name));
        $hasSku = !empty(trim((string) $product->sku));

        if (!$hasName) {
            $missing[] = 'name';
        }
        if (!$hasSku) {
            $missing[] = 'sku';
        }

        $images = $product->relationLoaded('images') ? $product->images : $product->images()->get();
        $primary = trim((string) ($product->primary_image_url ?? ''));
        $hasPrimary = $primary !== '' && $primary !== '/placeholder.jpg' && stripos($primary, 'placeholder') === false;

        if ($images->isEmpty() && !$hasPrimary) {
            $missing[] = 'images';
        }

        $tiers = $product->relationLoaded('pricingTiers') ? $product->pricingTiers : $product->pricingTiers()->get();
        $hasPrice = ($product->wholesale_price !== null && (float) $product->wholesale_price > 0)
            || ($tiers && $tiers->contains(fn($t) => (float) $t->unit_price > 0));

        if (!$hasPrice) {
            $missing[] = 'wholesale_price';
        }

        return [
            'eligible' => empty($missing),
            'missing' => $missing,
            'has_identity' => $hasName && $hasSku,
        ];
    }

    /**
     * Record that a product Offer Sheet needs attention due to missing required fields
     * without overwriting any previously preserved valid PDF on disk.
     */
    public function markNeedsAttention(Product $product, string $reason): void
    {
        $cleanSku = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($product->sku ?: "PROD-{$product->id}"));
        $filename = "Offer-Sheet-{$cleanSku}.pdf";
        $fingerprint = $this->computeFingerprint($product);

        $this->markFailed($product, $fingerprint, $filename, $reason);
    }

    /**
     * Retrieve a cached canonical product Offer Sheet PDF or generate and compress it atomically.
     *
     * @return array{content: string, is_hit: bool, filename: string, hash: string, filesize: int, time_ms: float}
     */
    public function getOrGenerate(Product $product, bool $force = false, ?string $expectedFingerprint = null): array
    {
        $startTime = microtime(true);
        $fingerprint = $this->computeFingerprint($product);
        $cleanSku = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($product->sku ?: "PROD-{$product->id}"));
        $filename = "Offer-Sheet-{$cleanSku}.pdf";

        if (empty(trim((string) $product->name)) || empty(trim((string) $product->sku))) {
            $errorMsg = 'Product is missing required identity (name or SKU) for Offer Sheet generation.';
            $this->markFailed($product, $fingerprint, $filename, $errorMsg);
            throw new RuntimeException($errorMsg);
        }

        $storageDisk = Storage::disk('local');
        $relativeDir = "product_offer_sheets/{$product->id}";
        $canonicalPath = "{$relativeDir}/OFFER_SHEET_{$fingerprint}.pdf";

        // 1. Fast path: check DB and disk cache
        if (!$force) {
            $sheetRecord = ProductOfferSheet::where('product_id', $product->id)->first();
            if ($sheetRecord && $sheetRecord->fingerprint === $fingerprint) {
                if ($storageDisk->exists($canonicalPath)) {
                    $content = $storageDisk->get($canonicalPath);
                    if ($this->isPdfValid($content) && preg_match_all('/\/Type\s*\/Page\b/', $content) === 1) {
                        if (!$sheetRecord->isReady()) {
                            $sheetRecord->update([
                                'status' => ProductOfferSheet::STATUS_READY,
                                'filesize_bytes' => strlen($content),
                                'checksum_sha256' => hash('sha256', $content),
                                'generated_at' => $sheetRecord->generated_at ?: now(),
                            ]);
                        }
                        $timeMs = round((microtime(true) - $startTime) * 1000, 2);
                        return [
                            'content' => $content,
                            'is_hit' => true,
                            'filename' => $sheetRecord->filename ?: $filename,
                            'hash' => $sheetRecord->checksum_sha256 ?: hash('sha256', $content),
                            'filesize' => strlen($content),
                            'time_ms' => $timeMs,
                        ];
                    }
                }
            }
        }

        // 2. Slow path: Acquire concurrency lock to prevent competing generation jobs
        $lockKey = "product_offer_sheet_lock_{$product->id}";
        $lock = Cache::lock($lockKey, 60);

        try {
            $lock->block(30);

            // Reload fresh committed state from DB to guarantee latest saved product state wins
            $product->refresh();
            $product->load(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles']);
            $fingerprint = $this->computeFingerprint($product);
            $cleanSku = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($product->sku ?: "PROD-{$product->id}"));
            $filename = "Offer-Sheet-{$cleanSku}.pdf";
            $canonicalPath = "{$relativeDir}/OFFER_SHEET_{$fingerprint}.pdf";

            // Double check cache in case concurrent worker completed generation
            if (!$force) {
                $sheetRecord = ProductOfferSheet::where('product_id', $product->id)->first();
                if ($sheetRecord && $sheetRecord->fingerprint === $fingerprint) {
                    if ($storageDisk->exists($canonicalPath)) {
                        $content = $storageDisk->get($canonicalPath);
                        if ($this->isPdfValid($content) && preg_match_all('/\/Type\s*\/Page\b/', $content) === 1) {
                            if (!$sheetRecord->isReady()) {
                                $sheetRecord->update([
                                    'status' => ProductOfferSheet::STATUS_READY,
                                    'filesize_bytes' => strlen($content),
                                    'checksum_sha256' => hash('sha256', $content),
                                    'generated_at' => $sheetRecord->generated_at ?: now(),
                                ]);
                            }
                            $timeMs = round((microtime(true) - $startTime) * 1000, 2);
                            return [
                                'content' => $content,
                                'is_hit' => true,
                                'filename' => $sheetRecord->filename ?: $filename,
                                'hash' => $sheetRecord->checksum_sha256 ?: hash('sha256', $content),
                                'filesize' => strlen($content),
                                'time_ms' => $timeMs,
                            ];
                        }
                    }
                }
            }

            // Mark as processing in DB
            ProductOfferSheet::updateOrCreate(
                ['product_id' => $product->id],
                [
                    'sku' => $product->sku ?: "PROD-{$product->id}",
                    'status' => ProductOfferSheet::STATUS_PROCESSING,
                    'fingerprint' => $fingerprint,
                    'filename' => $filename,
                ]
            );

            // Render canonical Offer Sheet payload + PDF with committed-version freshness guard
            // Prevents an older version from ever marking a newer product edit stale/ready if edited mid-render
            $renderAttempt = 0;
            $maxRenderAttempts = 2;
            do {
                $renderAttempt++;
                $product->refresh();
                $product->load(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles']);
                $fingerprint = $this->computeFingerprint($product);
                $cleanSku = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($product->sku ?: "PROD-{$product->id}"));
                $filename = "Offer-Sheet-{$cleanSku}.pdf";
                $canonicalPath = "{$relativeDir}/OFFER_SHEET_{$fingerprint}.pdf";

                $docPayload = $this->offerSheetService->generateForProduct($product);

                $renderStartTime = microtime(true);
                try {
                    $content = $this->pdfService->render($docPayload)->output(['compress' => 1]);
                } catch (\Throwable $exception) {
                    // Keep the last good file and never overwrite a newer scheduled version.
                    ProductOfferSheet::where('product_id', $product->id)
                        ->where('fingerprint', $fingerprint)
                        ->update(['status' => ProductOfferSheet::STATUS_FAILED, 'error_message' => $exception->getMessage()]);
                    throw $exception;
                }
                $renderMs = round((microtime(true) - $renderStartTime) * 1000, 2);

                $latestCommitted = Product::withTrashed()->with(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles'])->find($product->id);
                $latestFingerprint = $latestCommitted ? $this->computeFingerprint($latestCommitted) : $fingerprint;
            } while ($latestFingerprint !== $fingerprint && $renderAttempt < $maxRenderAttempts);

            if ($latestFingerprint !== $fingerprint) {
                throw new RuntimeException("Product #{$product->id} was concurrently updated during Offer Sheet rendering; aborting stale write.");
            }

            $sizeBytes = strlen($content);

            // Validate PDF integrity
            if (!$this->isPdfValid($content)) {
                $errorMsg = "Generated PDF failed integrity check (missing %PDF- or %%EOF).";
                $this->markFailed($product, $fingerprint, $filename, $errorMsg);
                throw new RuntimeException($errorMsg);
            }

            $pageCount = preg_match_all('/\/Type\s*\/Page\b/', $content);
            if ($pageCount !== 1) {
                $errorMsg = "Offer Sheet must contain exactly one page per product; received {$pageCount} pages.";
                $this->markFailed($product, $fingerprint, $filename, $errorMsg);
                throw new RuntimeException($errorMsg);
            }

            // Target budget warning and hard limit check
            if ($sizeBytes > self::TARGET_SIZE_BYTES) {
                Log::warning("Generated Offer Sheet size ({$sizeBytes} bytes) for Product #{$product->id} exceeds target budget (" . self::TARGET_SIZE_BYTES . " bytes).");
            }

            // Enforce 5 MB hard limit
            if ($sizeBytes > self::MAX_SIZE_BYTES) {
                $errorMsg = "Generated Offer Sheet size ({$sizeBytes} bytes) exceeds 5 MB hard limit.";
                $this->markFailed($product, $fingerprint, $filename, $errorMsg);
                throw new RuntimeException($errorMsg);
            }

            // Atomic file write using temporary file and rename
            $tempFile = "{$canonicalPath}.tmp." . uniqid('', true);
            $storageDisk->put($tempFile, $content);

            $fullTemp = $storageDisk->path($tempFile);
            $fullTarget = $storageDisk->path($canonicalPath);
            $targetDir = dirname($fullTarget);
            if (!is_dir($targetDir)) {
                @mkdir($targetDir, 0775, true);
            }
            @rename($fullTemp, $fullTarget);
            @chmod($fullTarget, 0664);
            @chmod($targetDir, 0775);

            // Prune obsolete older revisions of Offer Sheets for this product
            $this->pruneOldArtifacts($relativeDir, "OFFER_SHEET_", $canonicalPath);

            $hash = hash('sha256', $content);

            // Mark ready in DB with complete version metadata
            ProductOfferSheet::updateOrCreate(
                ['product_id' => $product->id],
                [
                    'sku' => $product->sku ?: "PROD-{$product->id}",
                    'status' => ProductOfferSheet::STATUS_READY,
                    'fingerprint' => $fingerprint,
                    'file_path' => $canonicalPath,
                    'filename' => $filename,
                    'filesize_bytes' => $sizeBytes,
                    'checksum_sha256' => $hash,
                    'page_count' => $pageCount,
                    'metadata' => [
                        'product_id' => $product->id,
                        'product_name' => $product->name,
                        'sku' => $product->sku,
                        'wholesale_price' => $product->wholesale_price,
                        'moq' => $product->moq,
                        'brand' => $product->brand?->name ?? 'AYAAN CLOTHING',
                        'gallery_count' => count($docPayload['product_gallery'] ?? []),
                        'render_duration_ms' => $renderMs,
                        'total_duration_ms' => round((microtime(true) - $startTime) * 1000, 2),
                    ],
                    'error_message' => null,
                    'generated_at' => now(),
                ]
            );

            $totalTimeMs = round((microtime(true) - $startTime) * 1000, 2);

            Log::info('Product Offer Sheet generated, compressed, and stored', [
                'product_id' => $product->id,
                'sku' => $product->sku,
                'filesize' => $sizeBytes,
                'page_count' => $pageCount,
                'duration_ms' => $totalTimeMs,
            ]);

            return [
                'content' => $content,
                'is_hit' => false,
                'filename' => $filename,
                'hash' => $hash,
                'filesize' => $sizeBytes,
                'time_ms' => $totalTimeMs,
            ];
        } finally {
            optional($lock)->release();
        }
    }

    /**
     * Merge canonical Offer Sheet PDFs for multiple products into a single combined PDF.
     * Preserves exact product selection order and original document formatting.
     *
     * @param Collection|array<Product> $products
     * @return array{content: string, is_hit: bool, filename: string, hash: string, filesize: int, time_ms: float}
     */
    public function mergeProductsOfferSheets($products): array
    {
        $startTime = microtime(true);
        $productList = $products instanceof Collection ? $products->values() : collect($products)->values();

        if ($productList->isEmpty()) {
            throw new RuntimeException("No products provided for bulk Offer Sheet generation.");
        }

        // If only 1 product, retrieve its canonical artifact directly
        if ($productList->count() === 1) {
            return $this->getOrGenerate($productList->first());
        }

        // Collect individual canonical PDFs and hashes in the exact requested order
        $binaries = [];
        $hashes = [];
        $productIds = [];

        foreach ($productList as $product) {
            $artifact = $this->getOrGenerate($product);
            $binaries[] = $artifact['content'];
            $hashes[] = $artifact['hash'];
            $productIds[] = $product->id;
        }

        $mergedFingerprint = hash('sha256', 'bulk_merged_' . implode('|', $hashes));
        $cacheDir = "documents_cache/bulk_offer_sheets";
        $cacheFile = "{$cacheDir}/bulk_{$mergedFingerprint}.pdf";
        $count = $productList->count();
        $filename = "AYC_Combined_Offer_Sheets_{$count}_Products_" . date('Ymd_His') . ".pdf";

        $storageDisk = Storage::disk('local');

        // Check cache for this exact set and order of product versions
        if ($storageDisk->exists($cacheFile)) {
            $content = $storageDisk->get($cacheFile);
            if ($this->isPdfValid($content)) {
                $timeMs = round((microtime(true) - $startTime) * 1000, 2);
                return [
                    'content' => $content,
                    'is_hit' => true,
                    'filename' => $filename,
                    'hash' => hash('sha256', $content),
                    'filesize' => strlen($content),
                    'time_ms' => $timeMs,
                ];
            }
        }

        // Merge using the pure PHP PdfMergerService
        $mergedBinary = $this->pdfMergerService->merge($binaries);

        // Store atomically
        $tempFile = "{$cacheFile}.tmp." . uniqid('', true);
        $storageDisk->put($tempFile, $mergedBinary);

        $fullTemp = $storageDisk->path($tempFile);
        $fullTarget = $storageDisk->path($cacheFile);
        $targetDir = dirname($fullTarget);
        if (!is_dir($targetDir)) {
            @mkdir($targetDir, 0775, true);
        }
        @rename($fullTemp, $fullTarget);
        @chmod($fullTarget, 0664);
        @chmod($targetDir, 0775);

        $totalTimeMs = round((microtime(true) - $startTime) * 1000, 2);

        return [
            'content' => $mergedBinary,
            'is_hit' => false,
            'filename' => $filename,
            'hash' => hash('sha256', $mergedBinary),
            'filesize' => strlen($mergedBinary),
            'time_ms' => $totalTimeMs,
        ];
    }

    /**
     * Check readiness of Offer Sheets for a set of products.
     * Returns count of ready products and non-ready products.
     *
     * @param Collection|array<Product> $products
     * @return array{ready_count: int, total_count: int, all_ready: bool, pending_products: array<Product>}
     */
    public function checkReadiness($products): array
    {
        $productList = $products instanceof Collection ? $products->values() : collect($products)->values();
        $readyCount = 0;
        $pendingProducts = [];
        $storageDisk = Storage::disk('local');

        foreach ($productList as $product) {
            $fingerprint = $this->computeFingerprint($product);
            $sheetRecord = ProductOfferSheet::where('product_id', $product->id)->first();
            $canonicalPath = "product_offer_sheets/{$product->id}/OFFER_SHEET_{$fingerprint}.pdf";

            if ($sheetRecord && $sheetRecord->fingerprint === $fingerprint && $sheetRecord->isReady() && $storageDisk->exists($canonicalPath)) {
                $readyCount++;
            } else {
                $pendingProducts[] = $product;
            }
        }

        return [
            'ready_count' => $readyCount,
            'total_count' => $productList->count(),
            'all_ready' => $readyCount === $productList->count(),
            'pending_products' => $pendingProducts,
        ];
    }

    /**
     * Retrieve or assemble the canonical Offer Sheet for an Order.
     * Starts directly with product presentation pages (never prepends an order summary cover page).
     * If 1 product: returns the product's canonical Offer Sheet.
     * If multiple products: merges their canonical Offer Sheets in order.
     */
    public function getOrGenerateForOrder(Order $order): array
    {
        $productIds = $order->items->pluck('product_id')->filter()->unique()->values();
        $products = Product::withTrashed()->with(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles'])
            ->whereIn('id', $productIds)
            ->get()
            ->keyBy('id');

        $orderedProducts = [];
        foreach ($order->items as $item) {
            if ($item->product_id && isset($products[$item->product_id])) {
                $p = $products[$item->product_id];
                if (!isset($orderedProducts[$p->id])) {
                    $orderedProducts[$p->id] = $p;
                }
            }
        }

        $cleanOrderNumber = preg_replace('/[^A-Za-z0-9_-]/', '', (string) $order->order_number);
        $targetFilename = "AYC_Offer_Sheet_{$cleanOrderNumber}.pdf";
        $year = date('Y', strtotime($order->created_at ?: now()));
        $docSuffix = substr((string) $order->order_number, -6);
        $documentNumber = "ORD-{$year}-{$docSuffix}";

        // Preserve every historical item, including mixed orders whose other products
        // have already been purged. The snapshot renderer is cached for byte parity.
        $hasMissingProduct = $order->items->contains(fn ($item) => !$item->product_id || !isset($products[$item->product_id]));
        if (empty($orderedProducts) || $hasMissingProduct) {
            $orderDoc = $this->offerSheetService->generateForOrder($order, 'ORDER_SHEET');
            $orderDoc['items'] = collect($orderDoc['items'])->unique(fn ($item) => !empty($item['product_id'])
                ? 'product:' . $item['product_id']
                : 'snapshot:' . ($item['sku'] ?: $item['id']))->values()->all();
            $artifactService = app(CommercialPdfArtifactService::class);
            $fallbackArtifact = $artifactService->getOrGenerateForOrder($order, 'OFFER_SHEET', $orderDoc, false);
            $fallbackArtifact['filename'] = $targetFilename;
            $fallbackArtifact['document_number'] = $orderDoc['doc_number'] ?? $documentNumber;
            return $fallbackArtifact;
        }

        $productList = array_values($orderedProducts);

        // Single-product order: return the canonical product Offer Sheet directly (starts on Page 1)
        if (count($productList) === 1) {
            $singleArtifact = $this->getOrGenerate($productList[0]);
            $singleArtifact['filename'] = $targetFilename;
            $singleArtifact['document_number'] = $documentNumber;
            return $singleArtifact;
        }

        // Multi-product order: merge ordered product Offer Sheets only (no summary cover page)
        $binaries = [];
        $hashes = [];
        foreach ($productList as $p) {
            $art = $this->getOrGenerate($p);
            $binaries[] = $art['content'];
            $hashes[] = $art['hash'];
        }

        $mergedFingerprint = hash('sha256', 'order_offer_sheet_v2_' . implode('|', $hashes));
        $cacheDir = "documents_cache/order_{$order->id}";
        $cacheFile = "{$cacheDir}/ORDER_OFFER_SHEET_{$mergedFingerprint}.pdf";
        $storageDisk = Storage::disk('local');

        if ($storageDisk->exists($cacheFile)) {
            $cachedContent = $storageDisk->get($cacheFile);
            if ($this->isPdfValid($cachedContent)) {
                return [
                    'content' => $cachedContent,
                    'is_hit' => true,
                    'filename' => $targetFilename,
                    'hash' => hash('sha256', $cachedContent),
                    'filesize' => strlen($cachedContent),
                    'document_number' => $documentNumber,
                ];
            }
        }

        $mergedBinary = $this->pdfMergerService->merge($binaries);
        $tempFile = "{$cacheFile}.tmp." . uniqid('', true);
        $storageDisk->put($tempFile, $mergedBinary);
        $fullTemp = $storageDisk->path($tempFile);
        $fullTarget = $storageDisk->path($cacheFile);
        $targetDir = dirname($fullTarget);
        if (!is_dir($targetDir)) {
            @mkdir($targetDir, 0775, true);
        }
        @rename($fullTemp, $fullTarget);
        @chmod($fullTarget, 0664);

        return [
            'content' => $mergedBinary,
            'is_hit' => false,
            'filename' => $targetFilename,
            'hash' => hash('sha256', $mergedBinary),
            'filesize' => strlen($mergedBinary),
            'document_number' => $documentNumber,
        ];
    }

    /**
     * Mark product Offer Sheet as failed without deleting previous valid artifact.
     */
    protected function markFailed(Product $product, string $fingerprint, string $filename, string $errorMsg): void
    {
        ProductOfferSheet::updateOrCreate(
            ['product_id' => $product->id],
            [
                'sku' => $product->sku ?: "PROD-{$product->id}",
                'status' => ProductOfferSheet::STATUS_FAILED,
                'fingerprint' => $fingerprint,
                'filename' => $filename,
                'error_message' => $errorMsg,
            ]
        );

        Log::error('Product Offer Sheet generation failed', [
            'product_id' => $product->id,
            'sku' => $product->sku,
            'error' => $errorMsg,
        ]);
    }

    /**
     * Validate raw PDF content.
     */
    public function isPdfValid(string $content): bool
    {
        return !empty($content) && str_starts_with($content, '%PDF-') && str_contains($content, '%%EOF');
    }

    /**
     * Resolve reliable content checksum for an image file.
     * Combines content hash, filesize, and mtime to guarantee invalidation on any asset modification.
     */
    protected function resolveLocalImageChecksum(?string $url): string
    {
        if (!$url || trim($url) === '') {
            return 'empty';
        }

        $trimmed = trim($url);
        if (str_starts_with($trimmed, 'data:image')) {
            return hash('sha256', $trimmed);
        }

        if (str_contains($trimmed, '..') || str_contains($trimmed, '\\') || str_contains($trimmed, "\0")) {
            return hash('sha256', $trimmed);
        }

        $clean = explode('?', explode('#', $trimmed)[0])[0];
        $clean = preg_replace('#^https?://[^/]+#i', '', $clean);
        $clean = preg_replace('#^/(?:efg27|ayc)(?=/|$)#i', '', $clean);
        $clean = preg_replace('#^/?storage/#i', '', $clean);
        $cleanRel = ltrim((string) $clean, '/');
        $decodedRel = urldecode($cleanRel);

        if (str_contains($decodedRel, '..') || str_contains($decodedRel, '\\')) {
            return hash('sha256', $trimmed);
        }

        $allowedRoots = array_values(array_filter([
            realpath(storage_path('app/public')),
            realpath(public_path()),
        ]));

        $candidates = [
            storage_path("app/public/{$cleanRel}"),
            public_path("storage/{$cleanRel}"),
            public_path($cleanRel),
            storage_path("app/public/{$decodedRel}"),
            public_path("storage/{$decodedRel}"),
            public_path($decodedRel),
        ];

        foreach ($candidates as $c) {
            $real = realpath($c);
            if ($real !== false && is_file($real)) {
                foreach ($allowedRoots as $root) {
                    if (str_starts_with($real, rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR)) {
                        $hash = @md5_file($real) ?: 'nohash';
                        $size = (int) @filesize($real);
                        $mtime = (int) @filemtime($real);
                        return "{$hash}_{$size}_{$mtime}";
                    }
                }
            }
        }

        return hash('sha256', $trimmed);
    }

    /**
     * Safely prune older cached revisions for this product.
     */
    protected function pruneOldArtifacts(string $directory, string $prefix, string $keepFile): void
    {
        try {
            $disk = Storage::disk('local');
            if (!$disk->exists($directory)) {
                return;
            }
            $allFiles = $disk->files($directory);
            foreach ($allFiles as $file) {
                if ($file !== $keepFile && str_starts_with(basename($file), $prefix)) {
                    $disk->delete($file);
                }
            }
        } catch (\Throwable $e) {
            Log::warning('Failed to prune old product Offer Sheet artifacts', [
                'directory' => $directory,
                'error' => $e->getMessage(),
            ]);
        }
    }
}

