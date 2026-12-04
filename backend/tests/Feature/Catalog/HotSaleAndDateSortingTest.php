<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * HotSaleAndDateSortingTest
 * Tests the Hot Sale endpoint randomization, eligibility filtering, no-cache headers,
 * and deterministic product date sorting (newest vs oldest).
 */
class HotSaleAndDateSortingTest extends TestCase
{
    use RefreshDatabase;

    private Brand $brand;
    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->brand = Brand::factory()->create([
            'name' => 'Hot Sale Brand',
            'slug' => 'hot-sale-brand',
            'is_active' => true,
        ]);

        $this->category = Category::factory()->create([
            'name' => 'Hot Sale Category',
            'slug' => 'hot-sale-category',
            'is_active' => true,
        ]);
    }

    public function test_hot_sale_endpoint_returns_up_to_12_eligible_products_with_no_cache_headers(): void
    {
        // Create 15 eligible published products
        for ($i = 1; $i <= 15; $i++) {
            $p = Product::factory()->create([
                'name' => "Hot Sale Product {$i}",
                'slug' => "hot-sale-product-{$i}",
                'sku' => "SKU-HOT-{$i}",
                'status' => 'published',
                'is_hidden_from_storefront' => false,
                'stock' => 100,
                'brand_id' => $this->brand->id,
            ]);
            $p->categories()->attach($this->category->id);
        }

        // Create 1 soft-deleted product
        $deleted = Product::factory()->create([
            'name' => 'Deleted Ineligible Product',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
        ]);
        $deleted->delete();

        // Create 1 draft product
        $draft = Product::factory()->create([
            'name' => 'Draft Ineligible Product',
            'status' => 'draft',
            'is_hidden_from_storefront' => false,
        ]);

        // Create 1 hidden product
        $hidden = Product::factory()->create([
            'name' => 'Hidden Ineligible Product',
            'status' => 'published',
            'is_hidden_from_storefront' => true,
        ]);

        $res = $this->getJson('/api/v1/homepage/hot-sale-products');
        $res->assertStatus(200);
        $res->assertJsonPath('success', true);

        // Header check
        $cc = $res->headers->get('cache-control') ?? '';
        $this->assertTrue(str_contains($cc, 'no-cache') || str_contains($cc, 'no-store'));

        $items = $res->json('data');
        $this->assertCount(12, $items, 'Hot sale must return exactly 12 items when >=12 eligible products exist');

        $ids = collect($items)->pluck('id');
        $this->assertEquals($ids->unique()->count(), 12, 'Hot sale must contain no duplicate products');
        $this->assertFalse($ids->contains($deleted->id), 'Soft deleted product must not appear in Hot Sale');
        $this->assertFalse($ids->contains($draft->id), 'Draft product must not appear in Hot Sale');
        $this->assertFalse($ids->contains($hidden->id), 'Hidden product must not appear in Hot Sale');

        $eligibleIds = Product::query()->storefrontVisible()->pluck('id');
        foreach ($items as $item) {
            $this->assertEquals('published', $item['status']);
            $this->assertNotEmpty($item['id']);
            $this->assertTrue($eligibleIds->contains($item['id']), "Product #{$item['id']} must belong to eligible catalog set");
        }
    }

    public function test_hot_sale_query_applies_postgresql_random_ordering_and_limit(): void
    {
        $query = Product::query()
            ->storefrontVisible()
            ->whereNull('deleted_at')
            ->inRandomOrder()
            ->limit(12);

        $sql = strtolower($query->toSql());
        
        // In PostgreSQL and SQLite, inRandomOrder() compiles to "random()"
        $this->assertTrue(str_contains($sql, 'random()'), 'Query must contain random() ordering clause');
        $this->assertTrue(str_contains($sql, 'is_hidden_from_storefront'), 'Query must enforce is_hidden_from_storefront exclusion');
        $this->assertTrue(str_contains($sql, 'status'), 'Query must filter by status');
        $this->assertTrue(str_contains($sql, 'limit 12') || str_contains($sql, 'limit ?'), 'Query must enforce limit of 12 items');
    }

    public function test_date_sorting_newest_returns_reverse_chronological_order(): void
    {
        $baseTime = Carbon::now()->subDays(10);

        $p1 = Product::factory()->create([
            'name' => 'Oldest Product',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'created_at' => $baseTime,
        ]);

        $p2 = Product::factory()->create([
            'name' => 'Middle Product',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'created_at' => $baseTime->copy()->addDays(2),
        ]);

        $p3 = Product::factory()->create([
            'name' => 'Newest Product',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'created_at' => $baseTime->copy()->addDays(5),
        ]);

        $res = $this->getJson('/api/v1/products?sort=newest&per_page=10');
        $res->assertStatus(200);

        $items = $res->json('data');
        $ids = collect($items)->pluck('id')->values()->all();

        // Newest first should have p3 before p2, and p2 before p1
        $idx3 = array_search($p3->id, $ids);
        $idx2 = array_search($p2->id, $ids);
        $idx1 = array_search($p1->id, $ids);

        $this->assertNotFalse($idx3);
        $this->assertNotFalse($idx2);
        $this->assertNotFalse($idx1);

        $this->assertLessThan($idx2, $idx3, 'P3 (newest) must appear before P2');
        $this->assertLessThan($idx1, $idx2, 'P2 must appear before P1 (oldest)');
    }

    public function test_date_sorting_oldest_returns_chronological_order(): void
    {
        $baseTime = Carbon::now()->subDays(20);

        $p1 = Product::factory()->create([
            'name' => 'Early Alpha Product',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'created_at' => $baseTime,
        ]);

        $p2 = Product::factory()->create([
            'name' => 'Later Beta Product',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'created_at' => $baseTime->copy()->addDays(4),
        ]);

        $res = $this->getJson('/api/v1/products?sort=oldest&per_page=10');
        $res->assertStatus(200);

        $items = $res->json('data');
        $ids = collect($items)->pluck('id')->values()->all();

        $idx1 = array_search($p1->id, $ids);
        $idx2 = array_search($p2->id, $ids);

        $this->assertNotFalse($idx1);
        $this->assertNotFalse($idx2);
        $this->assertLessThan($idx2, $idx1, 'P1 (oldest) must appear before P2 (later)');
    }
}
