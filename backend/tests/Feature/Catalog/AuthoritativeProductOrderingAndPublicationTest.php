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
use Tests\TestCase;

/**
 * Authoritative test suite for Catalog Ordering and Automatic New Product Insertion (Rule A, B, C & D).
 */
class AuthoritativeProductOrderingAndPublicationTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;
    protected Brand $brand;
    protected Category $category;
    protected ProductCatalogOrderingService $orderingService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'role'           => 'admin',
            'is_super_admin' => true,
        ]);

        $this->brand = Brand::factory()->create(['name' => 'Test Brand', 'slug' => 'test-brand']);
        $this->category = Category::factory()->create(['name' => 'Apparel', 'slug' => 'apparel']);
        $this->orderingService = new ProductCatalogOrderingService();

        Cache::flush();
        CatalogCacheService::bumpFeaturedVersion();
    }

    /**
     * Helper to create a product.
     */
    protected function createCatalogProduct(string $name, int $sortOrder, array $overrides = []): Product
    {
        static $seq = 100;
        $n = ++$seq;

        $product = Product::create(array_merge([
            'product_id'                => 'AYC-CAT-' . $n,
            'name'                      => $name,
            'slug'                      => 'prod-' . $n . '-' . str_replace(' ', '-', strtolower($name)),
            'sku'                       => 'SKU-' . str_pad((string) $n, 5, '0', STR_PAD_LEFT),
            'brand_id'                  => $this->brand->id,
            'wholesale_price'           => 15.00,
            'full_stock_price'          => 12.00,
            'stock'                     => 100,
            'moq'                       => 1,
            'status'                    => 'published',
            'is_hidden_from_storefront' => false,
            'sort_order'                => $sortOrder,
            'is_pinned'                 => false,
            'is_featured'               => false,
            'pinned_order'              => 0,
            'featured_sort_order'       => 0,
            'created_at'                => now()->subMinutes(1000 - $sortOrder),
        ], $overrides));

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => max(1, (int) ($product->moq ?? 1)),
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 10.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        return $product;
    }

    /**
     * Helper to get featured IDs from storefront endpoint.
     */
    protected function getStorefrontFeaturedIds(): array
    {
        $res = $this->getJson('/api/v1/products/featured?limit=50');
        $res->assertStatus(200);
        return collect($res->json('data'))->pluck('id')->all();
    }

    /**
     * Helper to get product IDs from admin products endpoint.
     */
    protected function getAdminProductIds(): array
    {
        $res = $this->actingAs($this->admin, 'sanctum')->getJson('/api/v1/products?all=true&sort=manual');
        $res->assertStatus(200);
        return collect($res->json('data'))->pluck('id')->all();
    }

    /**
     * Test 1: Pinned products always precede unpinned products in their designated order.
     */
    public function test_pinned_products_precede_unpinned_in_designated_order(): void
    {
        $p1 = $this->createCatalogProduct('Pinned Calvin Klein', 1, [
            'is_pinned' => true,
            'is_featured' => true,
            'pinned_order' => 1,
            'featured_sort_order' => 1,
        ]);
        HomepageFeaturedProduct::create(['product_id' => $p1->id, 'sort_order' => 1, 'is_active' => true]);

        $p2 = $this->createCatalogProduct('Pinned PEPCO', 2, [
            'is_pinned' => true,
            'is_featured' => true,
            'pinned_order' => 2,
            'featured_sort_order' => 2,
        ]);
        HomepageFeaturedProduct::create(['product_id' => $p2->id, 'sort_order' => 2, 'is_active' => true]);

        $p3 = $this->createCatalogProduct('Pinned H&M', 3, [
            'is_pinned' => true,
            'is_featured' => true,
            'pinned_order' => 3,
            'featured_sort_order' => 3,
        ]);
        HomepageFeaturedProduct::create(['product_id' => $p3->id, 'sort_order' => 3, 'is_active' => true]);

        $u1 = $this->createCatalogProduct('Unpinned Lee Cooper', 4);
        $u2 = $this->createCatalogProduct('Unpinned PUMA', 5);

        $featuredIds = $this->getStorefrontFeaturedIds();
        $adminIds = $this->getAdminProductIds();

        // Admin and Storefront must return identical order
        $this->assertEquals([$p1->id, $p2->id, $p3->id, $u1->id, $u2->id], $featuredIds);
        $this->assertEquals($featuredIds, $adminIds);
    }

    /**
     * Test 2: Existing sequence matches exactly between Admin and Storefront.
     */
    public function test_existing_sequence_matches_between_admin_and_storefront(): void
    {
        $p1 = $this->createCatalogProduct('Calvin Klein', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $p2 = $this->createCatalogProduct('PEPCO', 2, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 2, 'featured_sort_order' => 2]);
        $p3 = $this->createCatalogProduct('H&M', 3, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 3, 'featured_sort_order' => 3]);
        HomepageFeaturedProduct::create(['product_id' => $p1->id, 'sort_order' => 1, 'is_active' => true]);
        HomepageFeaturedProduct::create(['product_id' => $p2->id, 'sort_order' => 2, 'is_active' => true]);
        HomepageFeaturedProduct::create(['product_id' => $p3->id, 'sort_order' => 3, 'is_active' => true]);

        $u4 = $this->createCatalogProduct('Lee Cooper', 4);
        $u5 = $this->createCatalogProduct('PUMA', 5);
        $u6 = $this->createCatalogProduct("Levi's", 6);
        $u7 = $this->createCatalogProduct('GUESS', 7);
        $u8 = $this->createCatalogProduct('Members Mark', 8);

        $featuredIds = $this->getStorefrontFeaturedIds();
        $adminIds = $this->getAdminProductIds();

        $expected = [$p1->id, $p2->id, $p3->id, $u4->id, $u5->id, $u6->id, $u7->id, $u8->id];
        $this->assertEquals($expected, $featuredIds);
        $this->assertEquals($expected, $adminIds);
    }

    /**
     * Test 3: Rule C - Direct creation as published inserts at pinned_count + 1 (position 4)
     * and shifts existing unpinned products down without changing their relative sequence.
     */
    public function test_direct_creation_as_published_inserts_at_first_unpinned_position(): void
    {
        $p1 = $this->createCatalogProduct('Pinned 1', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $p2 = $this->createCatalogProduct('Pinned 2', 2, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 2, 'featured_sort_order' => 2]);
        $p3 = $this->createCatalogProduct('Pinned 3', 3, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 3, 'featured_sort_order' => 3]);

        $u4 = $this->createCatalogProduct('Existing 4', 4);
        $u5 = $this->createCatalogProduct('Existing 5', 5);
        $u6 = $this->createCatalogProduct('Existing 6', 6);

        // Create new published product via API
        $payload = [
            'product_id' => 'AYC-ORD-NEW-01',
            'name' => 'Brand New Product',
            'slug' => 'brand-new-product',
            'sku' => 'SKU-NEW-01',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 25.00,
            'full_stock_price' => 20.00,
            'stock' => 50,
            'initial_stock' => 50,
            'moq' => 1,
            'status' => 'published',
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 1,
                    'carton_count' => 1,
                    'carton_length' => 60,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 10.0,
                    'weight_unit' => 'kg',
                ],
            ],
        ];

        $res = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $payload);
        $res->assertStatus(201);
        $newId = $res->json('data.id');

        $newProd = Product::find($newId);
        $this->assertEquals(4, $newProd->sort_order, 'New product must receive position 4 (pinnedCount 3 + 1)');

        // Verify shift
        $this->assertEquals(5, $u4->fresh()->sort_order, 'Previous position 4 must become position 5');
        $this->assertEquals(6, $u5->fresh()->sort_order, 'Previous position 5 must become position 6');
        $this->assertEquals(7, $u6->fresh()->sort_order, 'Previous position 6 must become position 7');

        // Storefront order must reflect the new product at position 4
        $featuredIds = $this->getStorefrontFeaturedIds();
        $this->assertEquals([$p1->id, $p2->id, $p3->id, $newId, $u4->id, $u5->id, $u6->id], $featuredIds);
    }

    /**
     * Test 4: Rule C - Draft publication inserts at position 4 and shifts existing products down.
     */
    public function test_draft_publication_inserts_at_first_unpinned_position_and_shifts_existing(): void
    {
        $p1 = $this->createCatalogProduct('Pinned 1', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $p2 = $this->createCatalogProduct('Pinned 2', 2, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 2, 'featured_sort_order' => 2]);
        $p3 = $this->createCatalogProduct('Pinned 3', 3, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 3, 'featured_sort_order' => 3]);

        $u4 = $this->createCatalogProduct('Existing 4', 4);
        $u5 = $this->createCatalogProduct('Existing 5', 5);

        // Create draft product
        $draft = $this->createCatalogProduct('Draft Product', 10, ['status' => 'draft']);

        // Confirm draft is not on storefront
        $featuredBefore = $this->getStorefrontFeaturedIds();
        $this->assertNotContains($draft->id, $featuredBefore);

        // Publish the draft via update API
        $res = $this->actingAs($this->admin, 'sanctum')->putJson('/api/v1/products/' . $draft->id, [
            'status' => 'published',
            'name' => 'Draft Product (Now Published)',
            'wholesale_price' => 30.00,
            'stock' => 20,
        ]);
        $res->assertStatus(200);

        // Must occupy position 4
        $draftFresh = $draft->fresh();
        $this->assertEquals('published', $draftFresh->status);
        $this->assertEquals(4, $draftFresh->sort_order, 'Published draft must occupy position 4');

        $this->assertEquals(5, $u4->fresh()->sort_order);
        $this->assertEquals(6, $u5->fresh()->sort_order);

        $featuredAfter = $this->getStorefrontFeaturedIds();
        $this->assertEquals([$p1->id, $p2->id, $p3->id, $draft->id, $u4->id, $u5->id], $featuredAfter);
    }

    /**
     * Test 5: Editing an already published product preserves its sort position.
     */
    public function test_editing_published_product_does_not_change_its_sort_position(): void
    {
        $p1 = $this->createCatalogProduct('Pinned 1', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $u4 = $this->createCatalogProduct('Product 4', 4);
        $u5 = $this->createCatalogProduct('Product 5', 5);

        // Edit Product 4
        $res = $this->actingAs($this->admin, 'sanctum')->putJson('/api/v1/products/' . $u4->id, [
            'name' => 'Product 4 Renamed',
            'description' => 'Updated description text',
        ]);
        $res->assertStatus(200);

        $this->assertEquals(4, $u4->fresh()->sort_order, 'Editing published product must not change its sort_order');
        $this->assertEquals(5, $u5->fresh()->sort_order);
    }

    /**
     * Test 6: Pinning an existing product moves it to the pinned group and normalizes positions.
     */
    public function test_pinning_existing_product_joins_pinned_group_and_normalizes_positions(): void
    {
        $p1 = $this->createCatalogProduct('Pinned 1', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $u2 = $this->createCatalogProduct('Unpinned 2', 2);
        $u3 = $this->createCatalogProduct('Unpinned 3', 3);

        // Pin Unpinned 2 via API
        $res = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products/' . $u2->id . '/pin');
        $res->assertStatus(200);

        $u2Fresh = $u2->fresh();
        $this->assertTrue((bool) $u2Fresh->is_pinned);
        $this->assertEquals(2, $u2Fresh->pinned_order);
        $this->assertEquals(2, $u2Fresh->sort_order);

        $this->assertEquals(3, $u3->fresh()->sort_order);
    }

    /**
     * Test 7: Unpinning an existing product moves it to the first unpinned slot (Rule C slot).
     */
    public function test_unpinning_product_joins_unpinned_group_at_first_unpinned_slot(): void
    {
        $p1 = $this->createCatalogProduct('Pinned 1', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $p2 = $this->createCatalogProduct('Pinned 2', 2, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 2, 'featured_sort_order' => 2]);
        $u3 = $this->createCatalogProduct('Unpinned 3', 3);

        // Unpin P2
        $res = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products/' . $p2->id . '/unpin');
        $res->assertStatus(200);

        $p2Fresh = $p2->fresh();
        $this->assertFalse((bool) $p2Fresh->is_pinned);
        $this->assertEquals(2, $p2Fresh->sort_order, 'Unpinned product must occupy first unpinned position (1 pinned + 1 = 2)');
        $this->assertEquals(3, $u3->fresh()->sort_order, 'Existing unpinned product must shift to position 3');
    }

    /**
     * Test 8: Manual repositioning via updatePosition shifts products and normalizes ranks.
     */
    public function test_update_position_endpoint_moves_product_and_normalizes_ranks(): void
    {
        $p1 = $this->createCatalogProduct('Pinned 1', 1, ['is_pinned' => true, 'is_featured' => true, 'pinned_order' => 1, 'featured_sort_order' => 1]);
        $u2 = $this->createCatalogProduct('Unpinned A', 2);
        $u3 = $this->createCatalogProduct('Unpinned B', 3);
        $u4 = $this->createCatalogProduct('Unpinned C', 4);

        // Move Unpinned C (pos 4) to pos 2
        $res = $this->actingAs($this->admin, 'sanctum')->putJson('/api/v1/products/' . $u4->id . '/position', [
            'position' => 2,
        ]);
        $res->assertStatus(200);

        $this->assertEquals(2, $u4->fresh()->sort_order);
        $this->assertEquals(3, $u2->fresh()->sort_order);
        $this->assertEquals(4, $u3->fresh()->sort_order);
    }
}

