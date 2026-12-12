<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\HomepageFeaturedProduct;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\User;
use App\Services\Cache\CatalogCacheService;
use App\Services\Catalog\ProductCatalogOrderingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminProductCatalogPaginationAndOrderingFixTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;
    protected Brand $brand;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create([
            'name' => 'Ayaan Catalog Studio',
            'slug' => 'ayaan-catalog-studio',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Sweaters',
            'slug' => 'sweaters',
            'is_active' => true,
        ]);

        Cache::flush();
        CatalogCacheService::bumpFeaturedVersion();
    }

    protected function createCatalogProduct(int $seq, array $overrides = []): Product
    {
        $product = Product::create(array_merge([
            'name' => 'Catalog Garment ' . str_pad((string) $seq, 2, '0', STR_PAD_LEFT),
            'slug' => 'catalog-garment-' . $seq . '-' . uniqid(),
            'sku' => 'SKU-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT),
            'brand_id' => $this->brand->id,
            'wholesale_price' => 14.00,
            'full_stock_price' => 12.00,
            'moq' => 20,
            'stock' => 250,
            'status' => 'draft',
            'is_hidden_from_storefront' => false,
            'is_pinned' => false,
            'is_featured' => false,
            'pinned_order' => 0,
            'featured_sort_order' => 0,
            'sort_order' => $seq,
            'shipping_door_to_door_default_usd' => 0.25,
            'unit_weight_kg' => 0.35,
            'created_at' => now()->subMinutes(1000 - $seq),
        ], $overrides));

        $product->categories()->sync([$this->category->id]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 20,
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 12.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        return $product;
    }

    public function test_initial_admin_load_returns_first_10_products_and_complete_database_counts(): void
    {
        // Seed 35 active products:
        // 1..5 pinned (5 active featured), #6 expired featured pinned (still pinned, not active featured)
        // 1..10 published, 11..35 draft
        // 6 low stock (< MOQ 20)
        // 8 with cost_price updated (27 cost pending)
        for ($i = 1; $i <= 35; $i++) {
            $isPinned = $i <= 6;
            $isExpiredFeatured = $i === 6;
            $status = $i <= 10 ? 'published' : 'draft';
            $isLowStock = $i >= 25 && $i <= 30;
            $hasCostUpdated = $i <= 8;

            $p = $this->createCatalogProduct($i, [
                'status' => $status,
                'is_pinned' => $isPinned,
                'is_featured' => $isPinned,
                'pinned_order' => $isPinned ? $i : 0,
                'featured_sort_order' => $isPinned ? $i : 0,
                'featured_until' => $isExpiredFeatured ? now()->subDay() : null,
                'stock' => $isLowStock ? 5 : 250,
                'moq' => 20,
                'cost_price' => $hasCostUpdated ? 6.50 : null,
                'purchase_price_updated_at' => $hasCostUpdated ? now() : null,
            ]);

            if ($isPinned) {
                HomepageFeaturedProduct::create([
                    'product_id' => $p->id,
                    'sort_order' => $i,
                    'is_active' => true,
                ]);
            }
        }

        // Also create 2 soft-deleted products that MUST be excluded from all metrics
        $deletedDraft = $this->createCatalogProduct(901, ['status' => 'draft', 'stock' => 2]);
        $deletedDraft->delete();
        $deletedPub = $this->createCatalogProduct(902, ['status' => 'published', 'stock' => 1]);
        $deletedPub->delete();

        Sanctum::actingAs($this->admin);

        $res = $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=10&sort=manual');
        $res->assertStatus(200)
            ->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('meta.per_page', 10)
            ->assertJsonPath('meta.total', 35)
            ->assertJsonPath('meta.has_more', true)
            ->assertJsonPath('meta.next_page', 2)
            ->assertJsonPath('meta.counts.total', 35)
            ->assertJsonPath('meta.counts.published', 10)
            ->assertJsonPath('meta.counts.draft', 25)
            ->assertJsonPath('meta.counts.low_stock', 6)
            ->assertJsonPath('meta.counts.price_pending', 27)
            ->assertJsonPath('meta.counts.featured', 5)
            ->assertJsonPath('meta.counts.pinned', 6);

        $data = $res->json('data');
        $this->assertCount(10, $data);

        // Verify catalog positions 1..10
        $positions = collect($data)->pluck('catalog_position')->all();
        $this->assertSame(range(1, 10), $positions);

        // Verify dedicated statistics endpoint matches 100%
        $statsRes = $this->getJson('/api/v1/admin/products/statistics');
        $statsRes->assertStatus(200)
            ->assertJsonPath('data.total_products', 35)
            ->assertJsonPath('data.published_products', 10)
            ->assertJsonPath('data.draft_products', 25)
            ->assertJsonPath('data.low_stock_products', 6)
            ->assertJsonPath('data.purchase_price_pending', 27)
            ->assertJsonPath('data.featured_products', 5);
    }

    public function test_load_more_pagination_appends_next_batches_without_duplicates_or_skips(): void
    {
        for ($i = 1; $i <= 35; $i++) {
            $this->createCatalogProduct($i, [
                'is_pinned' => $i <= 3,
                'is_featured' => $i <= 3,
                'pinned_order' => $i <= 3 ? $i : 0,
                'featured_sort_order' => $i <= 3 ? $i : 0,
            ]);
        }

        Sanctum::actingAs($this->admin);

        $allIds = [];
        $allPositions = [];

        $expectedPageCounts = [1 => 10, 2 => 10, 3 => 10, 4 => 5];
        foreach ($expectedPageCounts as $page => $expectedCount) {
            $res = $this->getJson("/api/v1/products?isAdmin=true&page={$page}&per_page=10&sort=manual");
            $res->assertStatus(200);
            $items = $res->json('data');
            $this->assertCount($expectedCount, $items);

            $expectedHasMore = $page < 4;
            $this->assertSame($expectedHasMore, $res->json('meta.has_more'));
            $this->assertSame($expectedHasMore ? $page + 1 : null, $res->json('meta.next_page'));

            foreach ($items as $item) {
                $allIds[] = $item['id'];
                $allPositions[] = $item['catalog_position'];
            }
        }

        $this->assertCount(35, $allIds);
        $this->assertCount(35, array_unique($allIds), 'Sequential Load More pages must contain zero duplicate product IDs');
        $this->assertSame(range(1, 35), $allPositions, 'Sequential Load More pages must preserve exact 1..35 catalog positions without skips');
    }

    public function test_filtered_queries_preserve_complete_database_kpis_while_reporting_filtered_total(): void
    {
        for ($i = 1; $i <= 24; $i++) {
            $this->createCatalogProduct($i, [
                'status' => $i <= 6 ? 'published' : 'draft',
                'is_pinned' => $i <= 2,
                'is_featured' => $i <= 2,
                'pinned_order' => $i <= 2 ? $i : 0,
                'featured_sort_order' => $i <= 2 ? $i : 0,
                'stock' => $i > 12 ? 5 : 300,
            ]);
        }

        Sanctum::actingAs($this->admin);

        $draftRes = $this->getJson('/api/v1/products?isAdmin=true&status=draft&page=1&per_page=10&sort=manual');
        $draftRes->assertStatus(200)
            ->assertJsonPath('meta.total', 18)
            ->assertJsonPath('meta.has_more', true)
            ->assertJsonPath('meta.counts.total', 24)
            ->assertJsonPath('meta.counts.published', 6)
            ->assertJsonPath('meta.counts.draft', 18);
        $this->assertCount(10, $draftRes->json('data'));

        // Global catalog position is still reported on filtered rows (first draft in our seed was seq=7)
        $this->assertSame(7, $draftRes->json('data.0.catalog_position'));
    }

    public function test_ordinary_product_edit_and_save_never_changes_catalog_position_or_pinned_rank(): void
    {
        $p1 = $this->createCatalogProduct(1, ['status' => 'published', 'is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $p2 = $this->createCatalogProduct(2, ['status' => 'draft', 'is_pinned' => true, 'is_featured' => true, 'pinned_order' => 2, 'featured_sort_order' => 2]);
        $p3ExpiredPin = $this->createCatalogProduct(3, [
            'status' => 'published',
            'is_pinned' => true,
            'is_featured' => true,
            'pinned_order' => 3,
            'featured_sort_order' => 3,
            'featured_until' => now()->subDays(3),
        ]);
        $u4 = $this->createCatalogProduct(4, ['status' => 'published']);
        $u5 = $this->createCatalogProduct(5, ['status' => 'draft']);
        $u6 = $this->createCatalogProduct(6, ['status' => 'draft']);
        $u7 = $this->createCatalogProduct(7, ['status' => 'published']);

        foreach ([$p1, $p2, $p3ExpiredPin] as $pinnedProd) {
            HomepageFeaturedProduct::create([
                'product_id' => $pinnedProd->id,
                'sort_order' => $pinnedProd->pinned_order,
                'is_active' => true,
            ]);
        }

        Sanctum::actingAs($this->admin);

        $beforeOrder = collect($this->getJson('/api/v1/products?isAdmin=true&all=true&sort=manual')->json('data'))
            ->pluck('id')
            ->all();

        // 1. Ordinary edit on published unpinned product u4 (even with high-precision shipping update)
        $this->putJson("/api/v1/products/{$u4->id}", [
            'name' => 'Edited Published Product 4',
            'description' => 'Updated description without moving position',
            'wholesale_price' => 19.99,
            'shipping_door_to_door_default_usd' => 0.00032,
            'unit_weight_kg' => 0.45,
            'status' => 'published',
            'sort_order' => 999,
            'pinned_order' => 999,
        ])->assertStatus(200);

        // 2. Ordinary edit & save as draft on u5
        $this->putJson("/api/v1/products/{$u5->id}", [
            'name' => 'Edited Draft Product 5',
            'description' => 'Draft description updated',
            'cost_price' => 8.25,
            'status' => 'draft',
            'shipping_door_to_door_default_usd' => 0.125,
        ])->assertStatus(200);

        // 3. Ordinary edit on expired-featured pinned product p3 WITHOUT modifying pin state
        $this->putJson("/api/v1/products/{$p3ExpiredPin->id}", [
            'description' => 'Updated expired-featured pinned product description',
            'wholesale_price' => 22.00,
        ])->assertStatus(200);

        // 4. Publish pinned draft p2 (reproduces #251 production jump bug: pinned_order=2 must NOT jump to 4)
        $this->putJson("/api/v1/products/{$p2->id}", [
            'description' => 'Published pinned garment',
            'status' => 'published',
        ])->assertStatus(200);

        // Verify all exact positions & pin ranks remained 100% preserved
        $this->assertSame(1, $p1->fresh()->sort_order);
        $this->assertSame(2, $p2->fresh()->sort_order);
        $this->assertSame(2, $p2->fresh()->pinned_order);
        $this->assertSame(3, $p3ExpiredPin->fresh()->sort_order);
        $this->assertTrue((bool) $p3ExpiredPin->fresh()->is_pinned);
        $this->assertSame(3, $p3ExpiredPin->fresh()->pinned_order);
        $this->assertSame(4, $u4->fresh()->sort_order);
        $this->assertSame(5, $u5->fresh()->sort_order);
        $this->assertSame(6, $u6->fresh()->sort_order);
        $this->assertSame(7, $u7->fresh()->sort_order);

        $afterOrder = collect($this->getJson('/api/v1/products?isAdmin=true&all=true&sort=manual')->json('data'))
            ->pluck('id')
            ->all();
        $this->assertSame($beforeOrder, $afterOrder, 'Catalog ordering must remain identical after editing P+1 item, draft edits, and pinned draft publication');

        // 5. Editing a lower-ranked published unpinned product (u7 at pos 7) promotes it to P+1 (pos 4)
        // while ignoring client-supplied sort_order/pinned_order overrides and keeping pinned items 1..3 intact.
        $this->putJson("/api/v1/products/{$u7->id}", [
            'name' => 'Edited Published Product 7',
            'description' => 'Updated lower-ranked published product moves after pinned items',
            'sort_order' => 999,
            'pinned_order' => 1,
        ])->assertStatus(200);

        $this->assertSame(1, $p1->fresh()->sort_order);
        $this->assertSame(2, $p2->fresh()->sort_order);
        $this->assertSame(3, $p3ExpiredPin->fresh()->sort_order);
        $this->assertSame(4, $u7->fresh()->sort_order);
        $this->assertSame(5, $u4->fresh()->sort_order);
        $this->assertSame(6, $u5->fresh()->sort_order);
        $this->assertSame(7, $u6->fresh()->sort_order);
    }

    public function test_zero_pinned_order_anomaly_never_floats_ahead_of_ranked_pinned_items_and_normalization_fixes_duplicates(): void
    {
        $p1 = $this->createCatalogProduct(1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $p2 = $this->createCatalogProduct(2, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 2, 'featured_sort_order' => 2]);
        $u3 = $this->createCatalogProduct(3, ['sort_order' => 2]); // Duplicate sort_order
        // Anomaly like production rows 263..268: is_pinned=true, pinned_order=0, sort_order=4
        $anomaly = $this->createCatalogProduct(4, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 0, 'featured_sort_order' => 0, 'sort_order' => 4]);

        Sanctum::actingAs($this->admin);

        // Before normalization, index query MUST still place pinned_order 1 and 2 BEFORE pinned_order 0 (sort_order 4)
        $res = $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=10&sort=manual');
        $res->assertStatus(200);
        $orderedIds = collect($res->json('data'))->pluck('id')->all();
        $this->assertSame([$p1->id, $p2->id, $anomaly->id, $u3->id], $orderedIds);

        // Run normalization
        app(ProductCatalogOrderingService::class)->normalizeCatalogPositions();

        $this->assertSame(1, $p1->fresh()->sort_order);
        $this->assertSame(2, $p2->fresh()->sort_order);
        $this->assertSame(3, $anomaly->fresh()->sort_order);
        $this->assertSame(3, $anomaly->fresh()->pinned_order);
        $this->assertSame(4, $u3->fresh()->sort_order);
    }

    public function test_partial_load_more_prefix_reorder_and_update_position_preserve_unique_sequence(): void
    {
        $prods = [];
        for ($i = 1; $i <= 15; $i++) {
            $isPinned = $i <= 3;
            $prods[$i] = $this->createCatalogProduct($i, [
                'is_pinned' => $isPinned,
                'is_featured' => $isPinned,
                'pinned_order' => $isPinned ? $i : 0,
                'featured_sort_order' => $isPinned ? $i : 0,
            ]);
        }

        Sanctum::actingAs($this->admin);

        // Simulate reordering first 10 loaded items: swap position 4 and position 5 (both unpinned)
        $first10Orders = [
            ['id' => $prods[1]->id, 'sort_order' => 1],
            ['id' => $prods[2]->id, 'sort_order' => 2],
            ['id' => $prods[3]->id, 'sort_order' => 3],
            ['id' => $prods[5]->id, 'sort_order' => 4],
            ['id' => $prods[4]->id, 'sort_order' => 5],
            ['id' => $prods[6]->id, 'sort_order' => 6],
            ['id' => $prods[7]->id, 'sort_order' => 7],
            ['id' => $prods[8]->id, 'sort_order' => 8],
            ['id' => $prods[9]->id, 'sort_order' => 9],
            ['id' => $prods[10]->id, 'sort_order' => 10],
        ];

        $this->putJson('/api/v1/products/reorder', ['orders' => $first10Orders])->assertStatus(200);

        $this->assertSame(4, $prods[5]->fresh()->sort_order);
        $this->assertSame(5, $prods[4]->fresh()->sort_order);
        // Un-loaded items 11..15 retain exact positions 11..15 without overlap
        for ($i = 11; $i <= 15; $i++) {
            $this->assertSame($i, $prods[$i]->fresh()->sort_order);
        }

        // Now move product 14 from pos 14 -> pos 4 via Sort Modal endpoint
        $this->putJson("/api/v1/products/{$prods[14]->id}/position", ['position' => 4])->assertStatus(200);
        $this->assertSame(4, $prods[14]->fresh()->sort_order);
        $this->assertSame(5, $prods[5]->fresh()->sort_order);
    }

    public function test_numbered_pagination_returns_accurate_page_slices_and_page_two_reorder_preserves_preceding_and_following_pages(): void
    {
        $prods = [];
        for ($i = 1; $i <= 25; $i++) {
            $isPinned = $i <= 4;
            $prods[$i] = $this->createCatalogProduct($i, [
                'is_pinned' => $isPinned,
                'is_featured' => $isPinned,
                'pinned_order' => $isPinned ? $i : 0,
                'featured_sort_order' => $isPinned ? $i : 0,
            ]);
        }

        Sanctum::actingAs($this->admin);

        // Verify Page 1 (1-10), Page 2 (11-20), Page 3 (21-25) with no overlap and accurate metadata
        $p1 = $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=10&sort=manual')->assertStatus(200);
        $p1->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('meta.last_page', 3)
            ->assertJsonPath('meta.per_page', 10)
            ->assertJsonPath('meta.total', 25)
            ->assertJsonPath('meta.has_previous', false)
            ->assertJsonPath('meta.prev_page', null)
            ->assertJsonPath('meta.has_more', true)
            ->assertJsonPath('meta.next_page', 2);

        $p2 = $this->getJson('/api/v1/products?isAdmin=true&page=2&per_page=10&sort=manual')->assertStatus(200);
        $p2->assertJsonPath('meta.current_page', 2)
            ->assertJsonPath('meta.has_previous', true)
            ->assertJsonPath('meta.prev_page', 1)
            ->assertJsonPath('meta.has_more', true)
            ->assertJsonPath('meta.next_page', 3);

        $p3 = $this->getJson('/api/v1/products?isAdmin=true&page=3&per_page=10&sort=manual')->assertStatus(200);
        $p3->assertJsonPath('meta.current_page', 3)
            ->assertJsonPath('meta.has_previous', true)
            ->assertJsonPath('meta.prev_page', 2)
            ->assertJsonPath('meta.has_more', false)
            ->assertJsonPath('meta.next_page', null);

        $p1Ids = collect($p1->json('data'))->pluck('id')->all();
        $p2Ids = collect($p2->json('data'))->pluck('id')->all();
        $p3Ids = collect($p3->json('data'))->pluck('id')->all();
        $this->assertCount(10, $p1Ids);
        $this->assertCount(10, $p2Ids);
        $this->assertCount(5, $p3Ids);
        $mergedIds = array_merge($p1Ids, $p2Ids, $p3Ids);
        $this->assertCount(25, array_unique($mergedIds));

        // Verify page size options 5, 20, 50
        foreach ([5, 20, 50] as $size) {
            $res = $this->getJson("/api/v1/products?isAdmin=true&page=1&per_page={$size}&sort=manual")->assertStatus(200);
            $res->assertJsonPath('meta.per_page', $size);
            $this->assertCount(min($size, 25), $res->json('data'));
        }

        // Reorder ONLY Page 2 items (11..20): swap 11 and 12 cleanly without disturbing Page 1 (1..10) or Page 3 (21..25)
        $page2Orders = [
            ['id' => $prods[12]->id, 'sort_order' => 11],
            ['id' => $prods[11]->id, 'sort_order' => 12],
        ];
        for ($i = 13; $i <= 20; $i++) {
            $page2Orders[] = ['id' => $prods[$i]->id, 'sort_order' => $i];
        }

        $this->putJson('/api/v1/products/reorder', ['orders' => $page2Orders])->assertStatus(200);

        for ($i = 1; $i <= 10; $i++) {
            $this->assertSame($i, $prods[$i]->fresh()->sort_order, "Page 1 item #{$i} must remain undisturbed");
        }
        $this->assertSame(11, $prods[12]->fresh()->sort_order);
        $this->assertSame(12, $prods[11]->fresh()->sort_order);
        for ($i = 21; $i <= 25; $i++) {
            $this->assertSame($i, $prods[$i]->fresh()->sort_order, "Page 3 item #{$i} must remain undisturbed");
        }
    }

    public function test_per_page_all_loads_complete_filtered_and_unfiltered_catalog_with_constant_query_count(): void
    {
        for ($i = 1; $i <= 30; $i++) {
            $isPinned = $i <= 3;
            $this->createCatalogProduct($i, [
                'name' => $i % 3 === 0 ? "Fleece Hoodie {$i}" : "Catalog Garment {$i}",
                'status' => $i <= 12 ? 'published' : 'draft',
                'is_pinned' => $isPinned,
                'is_featured' => $isPinned,
                'pinned_order' => $isPinned ? $i : 0,
                'featured_sort_order' => $isPinned ? $i : 0,
            ]);
        }

        Sanctum::actingAs($this->admin);

        // Measure query count on per_page=10 vs per_page=all to prove zero per-product N+1 queries
        DB::enableQueryLog();
        DB::flushQueryLog();
        $page10Res = $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=10&sort=manual')->assertStatus(200);
        $queries10 = count(DB::getQueryLog());

        DB::flushQueryLog();
        $allRes = $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=all&sort=manual')->assertStatus(200);
        $queriesAll = count(DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertLessThanOrEqual(
            $queries10 + 1,
            $queriesAll,
            "All mode query count ({$queriesAll}) must stay constant vs per_page=10 ({$queries10}) without N+1 queries"
        );

        $allRes->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('meta.last_page', 1)
            ->assertJsonPath('meta.per_page', 'all')
            ->assertJsonPath('meta.is_all', true)
            ->assertJsonPath('meta.truncated', false)
            ->assertJsonPath('meta.has_more', false)
            ->assertJsonPath('meta.has_previous', false)
            ->assertJsonPath('meta.total', 30)
            ->assertJsonPath('meta.counts.total', 30)
            ->assertJsonPath('meta.counts.published', 12)
            ->assertJsonPath('meta.counts.draft', 18);

        $allData = $allRes->json('data');
        $this->assertCount(30, $allData);
        $this->assertSame(range(1, 30), collect($allData)->pluck('catalog_position')->all());

        // Case-insensitive ALL parameter also works identically
        $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=ALL&sort=manual')
            ->assertStatus(200)
            ->assertJsonPath('meta.per_page', 'all')
            ->assertJsonPath('meta.is_all', true)
            ->assertJsonCount(30, 'data');

        // Search + status filter combined with per_page=all returns all matching records while keeping global counts intact
        $filteredAll = $this->getJson('/api/v1/products?isAdmin=true&status=draft&search=Fleece&page=1&per_page=all&sort=manual')
            ->assertStatus(200)
            ->assertJsonPath('meta.per_page', 'all')
            ->assertJsonPath('meta.is_all', true)
            ->assertJsonPath('meta.last_page', 1)
            ->assertJsonPath('meta.truncated', false)
            ->assertJsonPath('meta.counts.total', 30)
            ->assertJsonPath('meta.counts.draft', 18);

        // Divisible by 3 and > 12 => 15, 18, 21, 24, 27, 30 (6 products)
        $filteredAll->assertJsonPath('meta.total', 6)->assertJsonCount(6, 'data');

        // Switching back from All to 10 page 1 restores paginated mode cleanly
        $backTo10 = $this->getJson('/api/v1/products?isAdmin=true&page=1&per_page=10&sort=manual')
            ->assertStatus(200)
            ->assertJsonPath('meta.per_page', 10)
            ->assertJsonPath('meta.is_all', false)
            ->assertJsonPath('meta.last_page', 3)
            ->assertJsonPath('meta.total', 30);
        $this->assertCount(10, $backTo10->json('data'));
        $this->assertSame(range(1, 10), collect($backTo10->json('data'))->pluck('catalog_position')->all());

        // Compare KPI parity between page=10 and page=all
        $this->assertSame($page10Res->json('meta.counts'), $allRes->json('meta.counts'));
    }
}
