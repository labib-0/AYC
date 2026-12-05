<?php

namespace App\Services\Catalog;

use App\Models\AdminInventoryAdjustment;
use App\Models\CartItem;
use App\Models\HomepageFeaturedProduct;
use App\Models\Inventory;
use App\Models\Product;
use App\Models\User;
use App\Models\WishlistItem;
use App\Services\Audit\ActivityLogger;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Support\Facades\DB;

class ProductLifecycleService
{
    public function trash(Product $product, ?User $actor = null, array $audit = [], bool $onlyIfDue = false): bool
    {
        return DB::transaction(function () use ($product, $actor, $audit, $onlyIfDue) {
            $locked = Product::whereKey($product->id)->lockForUpdate()->first();
            if (!$locked || ($onlyIfDue && !$locked->isScheduledDeletionDue())) {
                return false;
            }

            CatalogCacheService::invalidateProduct($locked);
            ActivityLogger::log('product.deleted', $locked, array_merge([
                'name' => $locked->name,
                'sku' => $locked->sku,
                'product_id' => $locked->product_id,
                'admin_id' => $actor?->id,
                'scheduled_deletion_date' => $locked->scheduled_deletion_date?->toDateString(),
            ], $audit));

            HomepageFeaturedProduct::where('product_id', $locked->id)->delete();
            CartItem::where('product_id', $locked->id)->delete();
            WishlistItem::where('product_id', $locked->id)->delete();
            $locked->delete();
            return true;
        });
    }

    public function purgeExpired(int $id): bool
    {
        return DB::transaction(function () use ($id) {
            $product = Product::onlyTrashed()->whereKey($id)->lockForUpdate()->first();
            if (!$product || !$product->trashRetentionDeadline()?->lessThanOrEqualTo(now())) {
                return false;
            }

            // Repair snapshots even for legacy/imported adjustments that bypassed model events.
            $variantIds = $product->allVariants()->pluck('id');
            $inventoryIds = Inventory::where(function ($q) use ($product, $variantIds) {
                $q->where('product_id', $product->id)->orWhereIn('product_variant_id', $variantIds);
            })->pluck('id');
            AdminInventoryAdjustment::whereIn('inventory_id', $inventoryIds)->whereNull('product_snapshot')
                ->each(function (AdminInventoryAdjustment $adjustment) {
                    $adjustment->captureProductSnapshot();
                    $adjustment->saveQuietly();
                });

            ActivityLogger::log('product.purged', $product, [
                'name' => $product->name,
                'sku' => $product->sku,
                'product_id' => $product->product_id,
                'deleted_at' => $product->deleted_at?->toISOString(),
                'trash_expires_at' => $product->trashRetentionDeadline()?->toISOString(),
            ]);
            CatalogCacheService::invalidateProduct($product);

            // Historical order/quote items keep their snapshots through SET NULL foreign keys.
            // Shared images and generated document files are retained: history may still refer to them.
            $product->forceDelete();
            return true;
        });
    }
}
