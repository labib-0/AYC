<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * ProductRestorationAndConflictTest
 * Tests soft-deleted product management, safe restoration, collision handling, and route precedence.
 */
class ProductRestorationAndConflictTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private Brand $brand;
    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
        ]);

        $this->brand = Brand::factory()->create([
            'name' => 'Restoration Brand',
            'slug' => 'restoration-brand',
            'is_active' => true,
        ]);

        $this->category = Category::factory()->create([
            'name' => 'Restoration Category',
            'slug' => 'restoration-category',
            'is_active' => true,
        ]);
    }

    public function test_trashed_route_is_not_intercepted_by_wildcard_slug(): void
    {
        Sanctum::actingAs($this->admin);

        // Even with no trashed products, route returns 200 with empty data array, NOT 404 (product not found)
        $res = $this->getJson('/api/v1/products/trashed');
        $res->assertStatus(200);
        $res->assertJsonPath('success', true);
        $this->assertIsArray($res->json('data'));
    }

    public function test_soft_deleted_product_is_excluded_from_public_catalog_and_appears_in_trashed(): void
    {
        $product = Product::factory()->create([
            'name' => 'Original Poplin Shirt',
            'slug' => 'original-poplin-shirt',
            'sku' => 'SKU-POPLIN-01',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'brand_id' => $this->brand->id,
        ]);
        $product->categories()->attach($this->category->id);

        // Verify visible in public catalog
        $resPublicBefore = $this->getJson('/api/v1/products');
        $resPublicBefore->assertStatus(200);
        $this->assertTrue(collect($resPublicBefore->json('data'))->pluck('id')->contains($product->id));

        // Soft delete via admin endpoint
        Sanctum::actingAs($this->admin);
        $delRes = $this->deleteJson("/api/v1/products/{$product->id}");
        $delRes->assertStatus(200);

        // Verify excluded from public catalog
        $resPublicAfter = $this->getJson('/api/v1/products');
        $resPublicAfter->assertStatus(200);
        $this->assertFalse(collect($resPublicAfter->json('data'))->pluck('id')->contains($product->id));

        // Verify present in admin trashed endpoint
        $resTrashed = $this->getJson('/api/v1/products/trashed');
        $resTrashed->assertStatus(200);
        $trashedItems = $resTrashed->json('data.data') ?? $resTrashed->json('data');
        $trashedIds = collect($trashedItems)->pluck('id')->map(fn($id) => (string) $id);
        $this->assertTrue($trashedIds->contains((string) $product->id));
    }

    public function test_admin_can_safely_restore_product_with_preserved_identity(): void
    {
        $product = Product::factory()->create([
            'name' => 'Export Twill Trousers',
            'slug' => 'export-twill-trousers',
            'sku' => 'SKU-TWILL-88',
            'status' => 'published',
            'wholesale_price' => 15.50,
            'stock' => 120,
            'brand_id' => $this->brand->id,
        ]);
        $product->categories()->attach($this->category->id);

        Sanctum::actingAs($this->admin);
        $product->delete();
        $this->assertNotNull($product->fresh()->deleted_at);

        // Restore product
        $restoreRes = $this->postJson("/api/v1/products/{$product->id}/restore");
        $restoreRes->assertStatus(200);
        $restoreRes->assertJsonPath('success', true);

        // Verify database state
        $fresh = $product->fresh();
        $this->assertNull($fresh->deleted_at);
        $this->assertEquals($product->id, $fresh->id);
        $this->assertEquals('export-twill-trousers', $fresh->slug);
        $this->assertEquals('SKU-TWILL-88', $fresh->sku);
        $this->assertEquals(15.50, (float) $fresh->wholesale_price);
        $this->assertEquals(120, $fresh->stock);
        $this->assertTrue($fresh->categories->pluck('id')->contains($this->category->id));
    }

    public function test_restoration_is_rejected_when_active_product_conflicts_on_sku(): void
    {
        $original = Product::factory()->create([
            'name' => 'Original Cotton Hoodie',
            'slug' => 'original-cotton-hoodie',
            'sku' => 'SKU-HOODIE-COLLISION',
            'status' => 'published',
        ]);

        Sanctum::actingAs($this->admin);
        $original->delete();

        // Create new active product taking the same SKU
        Product::factory()->create([
            'name' => 'New Active Hoodie Holding Same SKU',
            'slug' => 'new-active-hoodie-distinct-slug',
            'sku' => 'SKU-HOODIE-COLLISION',
            'status' => 'published',
        ]);

        // Attempt restore -> Must return HTTP 409 Conflict
        $restoreRes = $this->postJson("/api/v1/products/{$original->id}/restore");
        $restoreRes->assertStatus(409);
        $restoreRes->assertJsonPath('success', false);
        $this->assertStringContainsString('SKU', $restoreRes->json('message'));

        // Original remains soft-deleted
        $this->assertNotNull($original->fresh()->deleted_at);
    }

    public function test_restoration_is_rejected_when_active_product_conflicts_on_slug(): void
    {
        $original = Product::factory()->create([
            'name' => 'Denim Jacket Classic',
            'slug' => 'denim-jacket-classic',
            'sku' => 'SKU-JACKET-ORIGINAL',
            'status' => 'published',
        ]);

        Sanctum::actingAs($this->admin);
        $original->delete();

        // Create new active product taking the same slug
        Product::factory()->create([
            'name' => 'New Active Jacket Holding Same Slug',
            'slug' => 'denim-jacket-classic',
            'sku' => 'SKU-JACKET-NEW-DIFFERENT',
            'status' => 'published',
        ]);

        // Attempt restore -> Must return HTTP 409 Conflict
        $restoreRes = $this->postJson("/api/v1/products/{$original->id}/restore");
        $restoreRes->assertStatus(409);
        $restoreRes->assertJsonPath('success', false);
        $this->assertStringContainsString('slug', $restoreRes->json('message'));

        // Original remains soft-deleted
        $this->assertNotNull($original->fresh()->deleted_at);
    }

    public function test_unauthorized_user_cannot_view_trashed_or_restore_products(): void
    {
        $product = Product::factory()->create();
        $product->delete();

        // Customer
        Sanctum::actingAs($this->customer);
        $this->getJson('/api/v1/products/trashed')->assertStatus(403);
        $this->postJson("/api/v1/products/{$product->id}/restore")->assertStatus(403);
    }
}
