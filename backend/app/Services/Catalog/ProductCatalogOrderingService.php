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
     * Insert a newly published or edited published unpinned product at the first
     * unpinned position (Rule C = pinnedCount + 1), atomically shifting down only
     * the affected existing unpinned products cleanly without gaps or duplicates.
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

            $lockedProduct = Product::where('id', $product->id)->lockForUpdate()->first();
            $previousSortOrder = $lockedProduct
                ? (int) ($lockedProduct->sort_order ?? 0)
                : (int) ($product->sort_order ?? 0);

            // Calculate active pinned count excluding this product
            $pinnedCount = Product::where('id', '!=', $product->id)
                ->whereRaw($pinnedCond)
                ->count();

            $targetPosition = $pinnedCount + 1;
            $needsNormalization = false;

            if ($previousSortOrder === $targetPosition) {
                $hasConflict = Product::where('id', '!=', $product->id)
                    ->whereRaw("NOT {$pinnedCond}")
                    ->where('sort_order', '<=', $targetPosition)
                    ->exists();

                if ($hasConflict) {
                    Product::where('id', '!=', $product->id)
                        ->whereRaw("NOT {$pinnedCond}")
                        ->where('sort_order', '>=', $targetPosition)
                        ->increment('sort_order');
                    $needsNormalization = true;
                }
            } elseif ($previousSortOrder > $targetPosition) {
                $hasInvalidBelowTarget = Product::where('id', '!=', $product->id)
                    ->whereRaw("NOT {$pinnedCond}")
                    ->where('sort_order', '<', $targetPosition)
                    ->exists();
                $hasDuplicateAtPrevious = Product::where('id', '!=', $product->id)
                    ->whereRaw("NOT {$pinnedCond}")
                    ->where('sort_order', $previousSortOrder)
                    ->exists();
                $hasDuplicateAtTarget = Product::where('id', '!=', $product->id)
                    ->whereRaw("NOT {$pinnedCond}")
                    ->where('sort_order', $targetPosition)
                    ->count() > 1;

                // Shift only unpinned products previously ranked ahead of $previousSortOrder
                // so trailing items stay contiguous without leaving a gap at $previousSortOrder.
                Product::where('id', '!=', $product->id)
                    ->whereRaw("NOT {$pinnedCond}")
                    ->where('sort_order', '>=', $targetPosition)
                    ->where('sort_order', '<', $previousSortOrder)
                    ->increment('sort_order');

                if ($hasInvalidBelowTarget || $hasDuplicateAtPrevious || $hasDuplicateAtTarget) {
                    $needsNormalization = true;
                }
            } else {
                Product::where('id', '!=', $product->id)
                    ->whereRaw("NOT {$pinnedCond}")
                    ->where('sort_order', '>=', $targetPosition)
                    ->increment('sort_order');
                $needsNormalization = true;
            }

            // Assign target position to newly published or updated product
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

            if ($needsNormalization) {
                $this->normalizeCatalogPositions();
                $freshTarget = Product::where('id', $product->id)->first();
                if ($freshTarget) {
                    $targetPosition = (int) $freshTarget->sort_order;
                    $product->sort_order = $targetPosition;
                }
            }

            CatalogCacheService::invalidateAll();
            CatalogCacheService::bumpFeaturedVersion();

            return $targetPosition;
        });
    }

    /**
     * Handle when a product is created/transitioned to published or edited while published.
     * If the product is already pinned with a valid pinned_order, preserve its exact pinned rank!
     * If pinned without a valid pinned_order (> 0), append to the pinned group without displacing ranked items.
     * Otherwise, unpinned published products occupy the first unpinned position (Rule C: pinnedCount + 1).
     */
    public function handleProductPublished(Product $product): int
    {
        $isPinned = (bool) ($product->is_pinned || $product->is_featured);

        if ($isPinned) {
            return DB::transaction(function () use ($product) {
                $existingPinnedRank = (int) ($product->pinned_order ?? 0);
                if ($existingPinnedRank <= 0) {
                    $existingPinnedRank = (int) ($product->featured_sort_order ?? 0);
                }

                if ($existingPinnedRank > 0) {
                    $preservedSort = (int) ($product->sort_order ?? 0) > 0
                        ? (int) $product->sort_order
                        : $existingPinnedRank;

                    HomepageFeaturedProduct::updateOrCreate(
                        ['product_id' => $product->id],
                        ['sort_order' => $existingPinnedRank, 'is_active' => true]
                    );

                    CatalogCacheService::invalidateAll();
                    CatalogCacheService::bumpFeaturedVersion();

                    return $preservedSort;
                }

                $pinnedCond = Product::authoritativePinnedConditionSql();
                $maxPinnedOrder = (int) (Product::where('id', '!=', $product->id)
                    ->whereRaw($pinnedCond)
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

                $this->normalizeCatalogPositions();

                CatalogCacheService::invalidateAll();
                CatalogCacheService::bumpFeaturedVersion();

                return (int) $product->fresh()->sort_order;
            });
        }

        return $this->insertAtFirstUnpinnedPosition($product);
    }

    /**
     * Handle pinning an existing product:
     * If already pinned with a valid rank (> 0), preserve its rank cleanly.
     * Otherwise, product joins the pinned group at the next pinned rank, and catalog positions are normalized.
     */
    public function handleProductPinned(Product $product): void
    {
        DB::transaction(function () use ($product) {
            $pinnedCond = Product::authoritativePinnedConditionSql();

            $existingRank = ($product->is_pinned || $product->is_featured)
                ? max((int) ($product->pinned_order ?? 0), (int) ($product->featured_sort_order ?? 0))
                : 0;

            if ($existingRank > 0) {
                HomepageFeaturedProduct::updateOrCreate(
                    ['product_id' => $product->id],
                    ['sort_order' => $existingRank, 'is_active' => true]
                );

                Product::where('id', $product->id)->update([
                    'is_pinned' => true,
                    'is_featured' => true,
                    'pinned_order' => $existingRank,
                    'featured_sort_order' => $existingRank,
                ]);
            } else {
                $maxPinnedOrder = (int) (Product::where('id', '!=', $product->id)
                    ->whereRaw($pinnedCond)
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
            }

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
            $allProducts = Product::query()
                ->authoritativeCatalogOrder()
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

