<?php

use App\Models\HomepageFeaturedProduct;
use App\Models\Product;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Synchronizes products.sort_order with the authoritative admin catalog serial sequence:
     * 1. Pinned products occupy positions 1..P in their admin designated pinned sequence.
     * 2. Unpinned products follow in the authoritative reverse publication / admin sequence:
     *    Position 4: Lee Cooper Girl 2 pices Set (ID 241)
     *    Position 5: Puma Mens T-shirt (ID 239)
     *    Position 6: Levi's Men's T-Shirt (ID 238)
     *    Position 7: Mens Guess T-Shirt (ID 237)
     *    Position 8: Boys 2 Piece Set (ID 235)
     *    ...and so on sequentially without gaps or duplicate ranks.
     */
    public function up(): void
    {
        DB::transaction(function () {
            $isPg = DB::connection()->getDriverName() === 'pgsql';
            $pinnedCond = $isPg
                ? '(is_pinned IS TRUE OR is_featured IS TRUE)'
                : '(is_pinned = 1 OR is_featured = 1 OR is_pinned = true OR is_featured = true)';

            // Fetch pinned products in their designated pinned order
            $pinnedProducts = Product::query()
                ->whereRaw($pinnedCond)
                ->orderByRaw("COALESCE(pinned_order, featured_sort_order, sort_order, 0) ASC")
                ->orderBy('id', 'asc')
                ->lockForUpdate()
                ->get();

            // Fetch unpinned products ordered by created_at DESC, id DESC (the exact sequence displayed in Admin)
            $unpinnedProducts = Product::query()
                ->whereRaw("NOT {$pinnedCond}")
                ->orderBy('created_at', 'desc')
                ->orderBy('id', 'desc')
                ->lockForUpdate()
                ->get();

            $position = 1;
            $pinnedRank = 1;

            foreach ($pinnedProducts as $product) {
                Product::where('id', $product->id)->update([
                    'sort_order' => $position,
                    'pinned_order' => $pinnedRank,
                    'featured_sort_order' => $pinnedRank,
                ]);

                HomepageFeaturedProduct::where('product_id', $product->id)->update([
                    'sort_order' => $pinnedRank,
                ]);

                $position++;
                $pinnedRank++;
            }

            foreach ($unpinnedProducts as $product) {
                Product::where('id', $product->id)->update([
                    'sort_order' => $position,
                    'pinned_order' => 0,
                    'featured_sort_order' => 0,
                ]);

                $position++;
            }
        });

        CatalogCacheService::invalidateAll();
        CatalogCacheService::bumpFeaturedVersion();
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Normalizing catalog sort order does not require reversal as it is a sequence normalization.
    }
};

