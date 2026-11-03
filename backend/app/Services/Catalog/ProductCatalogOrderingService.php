<?php

namespace App\Services\Catalog;

use App\Models\HomepageFeaturedProduct;
use App\Models\Product;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Support\Facades\DB;

class ProductCatalogOrderingService
{
    /**
     * Get count of active pinned / featured products in the catalog.
     */
    public function getActivePinnedCount(): int
    {
        return Product::where(function ($q) {
            $q->where('is_pinned', true)->orWhere('is_featured', true);
        })->count();
    }

    /**
     * Rule C formula:
     * New Product Position = (Number of Active Pinned Products) + 1.
     */
    public function getFirstUnpinnedPosition(): int
    {
        return $this->getActivePinnedCount() + 1;
    }

    /**
     * Insert a newly published product at the first unpinned position (Rule C),
     * atomically shifting down all existing unpinned products by 1.
     *
     * Concurrency-safe: executes within a locked database transaction.
     */
    public function insertAtFirstUnpinnedPosition(Product $product): int
    {
        return DB::transaction(function () use ($product) {
            $isPg = DB::connection()->getDriverName() === 'pgsql';
            $pinnedCond = $isPg
                ? '(is_pinned IS TRUE OR is_featured IS TRUE)'
                : '(is_pinned = 1 OR is_featured = 1 OR is_pinned = true OR is_featured = true)';

            // Lock products table to prevent race conditions during concurrent publications
            $pinnedCount = Product::where('id', '!=', $product->id)
                ->whereRaw($pinnedCond)
                ->lockForUpdate()
                ->count();

            $targetPosition = $pinnedCount + 1;

            // Atomically shift down all existing unpinned products with sort_order >= targetPosition
            Product::where('id', '!=', $product->id)
                ->where('sort_order', '>=', $targetPosition)
                ->lockForUpdate()
                ->increment('sort_order');

            // Assign target position to newly published product
            Product::where('id', $product->id)->update([
                'sort_order' => $targetPosition,
                'is_pinned' => false,
                'is_featured' => false,
                'pinned_order' => 0,
                'featured_sort_order' => 0,
            ]);

            $product->sort_order = $targetPosition;
            $product->is_pinned = false;
            $product->is_featured = false;
            $product->pinned_order = 0;
            $product->featured_sort_order = 0;

            CatalogCacheService::invalidateAll();
            CatalogCacheService::bumpFeaturedVersion();

            return $targetPosition;
        });
    }

    /**
     * Handle when a product transitions to published (direct creation as published, or draft publication).
     * If the product is pinned, it joins the pinned group.
     * Otherwise, it is automatically inserted at the first unpinned position (Rule C).
     */
    public function handleProductPublished(Product $product): int
    {
        $isPinned = (bool) ($product->is_pinned || $product->is_featured);

        if ($isPinned) {
            return DB::transaction(function () use ($product) {
                $isPg = DB::connection()->getDriverName() === 'pgsql';
                $pinnedCond = $isPg
                    ? '(is_pinned IS TRUE OR is_featured IS TRUE)'
                    : '(is_pinned = 1 OR is_featured = 1 OR is_pinned = true OR is_featured = true)';

                $maxPinnedOrder = (int) (Product::where('id', '!=', $product->id)
                    ->whereRaw($pinnedCond)
                    ->lockForUpdate()
                    ->max('pinned_order') ?? 0);
                $newPinnedOrder = $maxPinnedOrder + 1;

                Product::where('id', $product->id)->update([
                    'sort_order' => $newPinnedOrder,
                    'pinned_order' => $newPinnedOrder,
                    'featured_sort_order' => $newPinnedOrder,
                ]);

                HomepageFeaturedProduct::updateOrCreate(
                    ['product_id' => $product->id],
                    ['sort_order' => $newPinnedOrder, 'is_active' => true]
                );

                $product->sort_order = $newPinnedOrder;
                $product->pinned_order = $newPinnedOrder;
                $product->featured_sort_order = $newPinnedOrder;

                CatalogCacheService::invalidateAll();
                CatalogCacheService::bumpFeaturedVersion();

                return $newPinnedOrder;
            });
        }

        return $this->insertAtFirstUnpinnedPosition($product);
    }

    /**
     * Handle pinning an existing product:
     * Product joins the pinned group at the next pinned rank, and catalog positions are normalized.
     */
    public function handleProductPinned(Product $product): void
    {
        DB::transaction(function () use ($product) {
            $isPg = DB::connection()->getDriverName() === 'pgsql';
            $pinnedCond = $isPg
                ? '(is_pinned IS TRUE OR is_featured IS TRUE)'
                : '(is_pinned = 1 OR is_featured = 1 OR is_pinned = true OR is_featured = true)';

            $maxPinnedOrder = (int) (Product::where('id', '!=', $product->id)
                ->whereRaw($pinnedCond)
                ->lockForUpdate()
                ->max('pinned_order') ?? 0);
            $newPinnedOrder = $maxPinnedOrder + 1;

            HomepageFeaturedProduct::updateOrCreate(
                ['product_id' => $product->id],
                ['sort_order' => $newPinnedOrder, 'is_active' => true]
            );

            Product::where('id', $product->id)->update([
                'is_pinned' => true,
                'is_featured' => true,
                'pinned_order' => $newPinnedOrder,
                'featured_sort_order' => $newPinnedOrder,
                'sort_order' => $newPinnedOrder,
            ]);

            $this->normalizeCatalogPositions();
        });

        CatalogCacheService::invalidateAll();
        CatalogCacheService::bumpFeaturedVersion();
    }

    /**
     * Handle unpinning an existing product:
     * Product leaves the pinned group and becomes the first unpinned item (Rule C slot),
     * shifting existing unpinned products down.
     */
    public function handleProductUnpinned(Product $product): void
    {
        DB::transaction(function () use ($product) {
            HomepageFeaturedProduct::where('product_id', $product->id)->delete();

            Product::where('id', $product->id)->update([
                'is_pinned' => false,
                'is_featured' => false,
                'pinned_order' => 0,
                'featured_sort_order' => 0,
            ]);

            $product->refresh();
            $this->insertAtFirstUnpinnedPosition($product);
            $this->normalizeCatalogPositions();
        });

        CatalogCacheService::invalidateAll();
        CatalogCacheService::bumpFeaturedVersion();
    }

    /**
     * Normalize the entire catalog to 1-based sequential sort_orders with zero gaps or duplicate ranks:
     * Pinned products: 1..P
     * Unpinned products: (P+1)..N
     */
    public function normalizeCatalogPositions(): void
    {
        DB::transaction(function () {
            $isPg = DB::connection()->getDriverName() === 'pgsql';
            $pinnedCond = $isPg
                ? '(is_pinned IS TRUE OR is_featured IS TRUE)'
                : '(is_pinned = 1 OR is_featured = 1 OR is_pinned = true OR is_featured = true)';

            $allProducts = Product::query()
                ->orderByRaw("CASE WHEN {$pinnedCond} THEN 0 ELSE 1 END ASC")
                ->orderByRaw("CASE WHEN {$pinnedCond} THEN COALESCE(pinned_order, featured_sort_order, sort_order, 0) ELSE NULL END ASC")
                ->orderByRaw("CASE WHEN {$pinnedCond} THEN id ELSE NULL END ASC")
                ->orderBy('sort_order', 'asc')
                ->orderBy('id', 'asc')
                ->lockForUpdate()
                ->get();

            $pinnedIndex = 1;

            foreach ($allProducts as $idx => $prod) {
                $pos = $idx + 1;
                $isPinned = (bool) ($prod->is_pinned || $prod->is_featured);

                if ($isPinned) {
                    Product::where('id', $prod->id)->update([
                        'sort_order' => $pos,
                        'pinned_order' => $pinnedIndex,
                        'featured_sort_order' => $pinnedIndex,
                    ]);
                    HomepageFeaturedProduct::where('product_id', $prod->id)->update([
                        'sort_order' => $pinnedIndex,
                    ]);
                    $pinnedIndex++;
                } else {
                    Product::where('id', $prod->id)->update([
                        'sort_order' => $pos,
                        'pinned_order' => 0,
                        'featured_sort_order' => 0,
                    ]);
                }
            }
        });
    }
}
