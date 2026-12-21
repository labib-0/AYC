<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductDetailTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_fetch_product_by_slug_and_id(): void
    {
        $brand = Brand::factory()->create(['name' => 'Ayaan Lux']);
        $product = Product::factory()->create([
            'brand_id' => $brand->id,
            'name' => 'Luxury Knit Sweater',
            'slug' => 'luxury-knit-sweater',
            'status' => 'published',
        ]);

        ProductVariant::factory()->count(3)->create(['product_id' => $product->id]);
        ProductImage::factory()->count(2)->create(['product_id' => $product->id]);

        // By slug
        $responseSlug = $this->getJson('/api/v1/products/luxury-knit-sweater');
        $responseSlug->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'id' => (string) $product->id,
                    'slug' => 'luxury-knit-sweater',
                    'name' => 'Luxury Knit Sweater',
                    'brand' => 'Ayaan Lux',
                ],
            ]);

        $this->assertCount(3, $responseSlug->json('data.variants'));
        $this->assertCount(2, $responseSlug->json('data.images'));

        // By ID
        $responseId = $this->getJson('/api/v1/products/' . $product->id);
        $responseId->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'id' => (string) $product->id,
                ],
            ]);

        // By /slug/{slug} alias
        $responseAlias = $this->getJson('/api/v1/products/slug/luxury-knit-sweater');
        $responseAlias->assertStatus(200);
    }

    public function test_nonexistent_product_returns_404(): void
    {
        $response = $this->getJson('/api/v1/products/non-existent-product-12345');
        $response->assertStatus(404)
            ->assertJson([
                'success' => false,
                'message' => 'Product not found',
            ]);
    }

    public function test_draft_archived_and_hidden_products_are_blocked_for_public_and_customers_across_all_detail_routes(): void
    {
        Cache::flush();

        $draft = Product::factory()->create([
            'name' => 'Secret Draft Jacket',
            'slug' => 'secret-draft-jacket',
            'sku' => 'SEC-DRF-001',
            'status' => 'draft',
            'moq' => 10,
            'stock' => 200,
        ]);

        $archived = Product::factory()->create([
            'name' => 'Retired Archived Polo',
            'slug' => 'retired-archived-polo',
            'sku' => 'RET-ARC-001',
            'status' => 'archived',
            'moq' => 10,
            'stock' => 200,
        ]);

        $hidden = Product::factory()->create([
            'name' => 'Private Hidden Hoodie',
            'slug' => 'private-hidden-hoodie',
            'sku' => 'PRV-HID-001',
            'status' => 'published',
            'is_hidden_from_storefront' => true,
            'moq' => 10,
            'stock' => 200,
        ]);

        $customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
        ]);

        $admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        foreach ([$draft, $archived, $hidden] as $blocked) {
            // Anonymous guest access must be 404 across every detail/spec/rate/offer-sheet route
            $this->app['auth']->forgetGuards();
            $this->getJson("/api/v1/products/{$blocked->slug}")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->id}")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->sku}")->assertStatus(404);
            $this->getJson("/api/v1/products/slug/{$blocked->slug}")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->slug}/shipping-specs")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->slug}/shipping-rate")->assertStatus(404);
            $this->getJson("/api/v1/shipping/rate?product_id={$blocked->id}")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->slug}/offer-sheet?status_only=1")->assertStatus(404);
            $this->postJson('/api/v1/products/bulk-offer-sheet', [
                'product_ids' => [$blocked->id],
            ])->assertStatus(404);

            // Authenticated customer must also be blocked (404 on reads, 422 on cart add)
            Sanctum::actingAs($customer);
            $this->getJson("/api/v1/products/{$blocked->slug}")->assertStatus(404);
            $this->getJson("/api/v1/products/slug/{$blocked->slug}")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->slug}/shipping-specs")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->slug}/shipping-rate")->assertStatus(404);
            $this->getJson("/api/v1/products/{$blocked->slug}/offer-sheet?status_only=1")->assertStatus(404);
            $this->postJson('/api/v1/cart/items', [
                'product_id' => $blocked->id,
                'quantity' => 10,
            ])->assertStatus(422);

            // Authenticated admin retains access for edit/preview workflows
            Sanctum::actingAs($admin);
            $this->getJson("/api/v1/products/{$blocked->slug}")
                ->assertStatus(200)
                ->assertJsonPath('data.id', $blocked->id);
            $this->getJson("/api/v1/products/slug/{$blocked->slug}")
                ->assertStatus(200)
                ->assertJsonPath('data.id', $blocked->id);
            $this->getJson("/api/v1/products/{$blocked->slug}/shipping-specs")->assertStatus(200);
            $this->getJson("/api/v1/products/{$blocked->slug}/shipping-rate")->assertStatus(200);
            $this->getJson("/api/v1/products/{$blocked->slug}/offer-sheet?status_only=1")->assertStatus(200);
        }
    }

    public function test_unpublishing_a_cached_published_product_immediately_returns_404_publicly(): void
    {
        Cache::flush();

        $admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $product = Product::factory()->create([
            'name' => 'Transient Published Shirt',
            'slug' => 'transient-published-shirt',
            'sku' => 'TRN-PUB-001',
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'wholesale_price' => 5.50,
            'moq' => 10,
            'stock' => 100,
        ]);

        // Populate guest & customer cache while published
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/products/{$product->slug}")->assertStatus(200);

        // Transition back to draft as admin
        Sanctum::actingAs($admin);
        $this->putJson("/api/v1/products/{$product->id}", [
            'status' => 'draft',
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'draft');

        // Public detail, shipping rate, and offer sheet must immediately return 404 (no stale cache)
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/products/{$product->slug}")->assertStatus(404);
        $this->getJson("/api/v1/products/{$product->slug}/shipping-rate")->assertStatus(404);
        $this->getJson("/api/v1/products/{$product->slug}/offer-sheet?status_only=1")->assertStatus(404);
    }
}
