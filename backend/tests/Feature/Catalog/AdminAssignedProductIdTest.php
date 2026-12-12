<?php

namespace Tests\Feature\Catalog;

use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * STEP — Admin-Assigned Unique Product ID Feature Tests
 */
class AdminAssignedProductIdTest extends TestCase
{
    use RefreshDatabase;

    protected Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->warehouse = Warehouse::create([
            'name' => 'Main Test WH',
            'code' => 'WH-ID-' . uniqid(),
            'city' => 'Dhaka',
            'country_code' => 'BD',
            'is_active' => true,
        ]);
    }

    private function adminUser(): User
    {
        return User::factory()->create([
            'email' => 'admin_id_' . uniqid() . '@ayaan-test.local',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);
    }

    private function customerUser(): User
    {
        return User::factory()->create([
            'email' => 'customer_id_' . uniqid() . '@ayaan-test.local',
            'role' => 'customer',
        ]);
    }

    private function baseProductPayload(array $overrides = []): array
    {
        $uid = strtolower(substr(uniqid(), -6));
        return array_merge([
            'name' => 'Product ' . $uid,
            'slug' => 'product-' . $uid,
            'sku' => 'SKU-' . $uid,
            'brand' => 'Ayaan Active',
            'audience' => 'MEN',
            'status' => 'published',
            'wholesale_price' => 25.00,
            'bulk_threshold' => 100,
            'bulk_price' => 20.00,
            'full_stock_price' => 18.00,
            'moq' => 10,
            'initial_stock' => 500,
            'warehouse_id' => $this->warehouse->id,
            'colors' => ['Navy'],
            'sizes' => ['M', 'L'],
            'shipping_package_profiles' => [
                [
                    'carton_count' => 1,
                    'carton_length' => 60,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 10.0,
                    'weight_unit' => 'kg',
                ],
            ],
        ], $overrides);
    }

    public function test_products_table_has_removed_manual_product_id_column(): void
    {
        $this->assertFalse(\Illuminate\Support\Facades\Schema::hasColumn('products', 'product_id'));
    }

    public function test_admin_can_create_published_product_and_draft_without_manual_product_id(): void
    {
        $admin = $this->adminUser();

        $publishedPayload = $this->baseProductPayload();
        $pubResponse = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/v1/products', $publishedPayload);
        $pubResponse->assertStatus(201)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonMissingPath('data.productId')
            ->assertJsonMissingPath('data.product_id');

        $draftPayload = $this->baseProductPayload(['status' => 'draft']);
        $draftResponse = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/v1/products', $draftPayload);
        $draftResponse->assertStatus(201)
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonMissingPath('data.productId')
            ->assertJsonMissingPath('data.product_id');
    }

    public function test_admin_can_update_product_and_search_by_numeric_id_or_sku(): void
    {
        $admin = $this->adminUser();
        $target = Product::factory()->create([
            'sku' => 'SKU-2026-EXACT99',
            'name' => 'Target Catalog Garment',
            'status' => 'published',
        ]);
        Product::factory()->create([
            'sku' => 'SKU-2026-OTHER01',
            'name' => 'Other Catalog Garment',
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $target->id,
            'package_quantity' => 1,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 10.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $updateResponse = $this->actingAs($admin, 'sanctum')
            ->putJson("/api/v1/products/{$target->id}", [
                'name' => 'Updated Product Name',
            ]);
        $updateResponse->assertStatus(200)
            ->assertJsonPath('data.name', 'Updated Product Name')
            ->assertJsonMissingPath('data.productId')
            ->assertJsonMissingPath('data.product_id');

        $searchBySku = $this->actingAs($admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true&q=SKU-2026-EXACT99');
        $searchBySku->assertStatus(200);
        $this->assertCount(1, $searchBySku->json('data'));
        $this->assertEquals($target->id, $searchBySku->json('data.0.id'));

        $searchById = $this->actingAs($admin, 'sanctum')
            ->getJson("/api/v1/products?isAdmin=true&search={$target->id}");
        $searchById->assertStatus(200);
        $this->assertContains($target->id, array_column($searchById->json('data'), 'id'));
    }

    public function test_product_id_is_strictly_absent_from_public_and_customer_apis(): void
    {
        $customer = $this->customerUser();
        $product = Product::factory()->create([
            'status' => 'published',
        ]);

        $publicRes = $this->getJson("/api/v1/products/{$product->slug}")->assertStatus(200);
        $this->assertArrayNotHasKey('productId', $publicRes->json('data'));
        $this->assertArrayNotHasKey('product_id', $publicRes->json('data'));

        $customerRes = $this->actingAs($customer, 'sanctum')
            ->getJson("/api/v1/products/{$product->slug}")
            ->assertStatus(200);
        $this->assertArrayNotHasKey('productId', $customerRes->json('data'));
        $this->assertArrayNotHasKey('product_id', $customerRes->json('data'));
    }
}
