<?php

namespace Tests\Feature\Product;

use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductFormRestructureInventorySeparationTest extends TestCase
{
    use RefreshDatabase;

    protected User $adminUser;
    protected Brand $brand;
    protected Category $category;
    protected Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->adminUser = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'admin.test@ayaanclothing.com',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create([
            'name' => 'Apex Test Brand',
            'slug' => 'apex-test-brand',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Knitwear',
            'slug' => 'knitwear',
            'is_active' => true,
        ]);

        $this->warehouse = Warehouse::create([
            'name' => 'Main Central Hub',
            'code' => 'MCH-01',
            'is_active' => true,
        ]);
    }

    private function defaultShippingPackageProfiles(): array
    {
        return [
            [
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'dimension_unit' => 'cm',
                'gross_weight' => 12.0,
                'weight_unit' => 'kg',
            ],
        ];
    }

    /**
     * Requirement: Product draft creation does not require initial warehouse or initial stock,
     * and publishing succeeds without a warehouse once packaging and MOQ stock are satisfied.
     */
    public function test_product_can_be_created_and_published_without_initial_warehouse(): void
    {
        $draftResponse = $this->actingAs($this->adminUser, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-9001-DRAFT',
            'name' => 'Restructured Draft Polo Shirt',
            'slug' => 'restructured-draft-polo-shirt',
            'sku' => 'POLO-REST-DRAFT',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'design_type' => 'ORIGINAL',
            'description' => 'A premium restructured polo shirt specification.',
            'wholesale_price' => 2.50,
            'standard_price' => 2.50,
            'moq' => 150,
            'bulk_pricing_enabled' => false,
            'full_stock_price' => 2.30,
            'status' => 'draft',
            // Notice: ZERO initial_stock, ZERO warehouse_id provided from product form
        ]);

        $draftResponse->assertStatus(201);
        $draftId = $draftResponse->json('data.id') ?? $draftResponse->json('id');
        $draftProduct = Product::findOrFail($draftId);
        $this->assertEquals('draft', $draftProduct->status);
        $this->assertFalse(Inventory::where('product_id', $draftProduct->id)->exists());

        $response = $this->actingAs($this->adminUser, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-9001',
            'name' => 'Restructured Test Polo Shirt',
            'slug' => 'restructured-test-polo-shirt',
            'sku' => 'POLO-REST-001',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'design_type' => 'ORIGINAL',
            'description' => 'A premium restructured polo shirt specification.',
            'wholesale_price' => 2.50,
            'standard_price' => 2.50,
            'moq' => 150,
            'initial_stock' => 150,
            'bulk_pricing_enabled' => false,
            'full_stock_price' => 2.30,
            'status' => 'published',
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
            // Notice: ZERO warehouse_id provided under single-pool inventory
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $this->assertNotNull($productId);

        $product = Product::find($productId);
        $this->assertNotNull($product);
        $this->assertEquals('published', $product->status);
        $this->assertEquals(150, $product->moq);
        $this->assertEquals(2.50, (float) $product->wholesale_price);
        $this->assertEquals(2.30, (float) $product->full_stock_price);
        $this->assertTrue(Inventory::where('product_id', $product->id)->exists());
    }

    /**
     * Requirement: Existing physical inventory and warehouse stock are 100% preserved
     * when an administrator edits product information, pricing, or MOQ.
     */
    public function test_product_edit_preserves_existing_inventory_records_and_quantities(): void
    {
        $product = Product::create([
            'product_id' => 'AYC-HVF-9988',
            'name' => 'Heritage Vintage Fleece',
            'slug' => 'heritage-vintage-fleece',
            'sku' => 'HVF-9988-01',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'UNISEX',
            'design_type' => 'ORIGINAL',
            'description' => 'Heritage vintage specification fleece.',
            'wholesale_price' => 5.00,
            'standard_price' => 5.00,
            'full_stock_price' => 4.75,
            'moq' => 100,
            'stock' => 850,
            'status' => 'published',
            'sort_order' => 1,
        ]);

        $inventory = Inventory::create([
            'product_id' => $product->id,
            'quantity' => 850,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 100,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 12.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        AdminInventoryAdjustment::create([
            'inventory_id' => $inventory->id,
            'admin_user_id' => $this->adminUser->id,
            'previous_quantity' => 0,
            'adjustment_amount' => 850,
            'resulting_quantity' => 850,
            'reason' => 'Initial bulk warehouse intake',
        ]);

        $this->assertEquals(1, AdminInventoryAdjustment::count());

        // Update product via product form (which does not send inventory/warehouse fields)
        $response = $this->actingAs($this->adminUser, 'sanctum')->putJson("/api/v1/products/{$product->id}", [
            'name' => 'Heritage Vintage Fleece (Updated Edition)',
            'wholesale_price' => 4.90,
            'standard_price' => 4.90,
            'full_stock_price' => 4.60,
            'moq' => 200,
            'bulk_pricing_enabled' => true,
            'bulk_threshold' => 500,
            'bulk_price' => 4.70,
            'status' => 'published',
        ]);

        $response->assertStatus(200);

        // Verify product attributes updated
        $product->refresh();
        $this->assertEquals('Heritage Vintage Fleece (Updated Edition)', $product->name);
        $this->assertEquals(4.90, (float) $product->wholesale_price);
        $this->assertEquals(4.60, (float) $product->full_stock_price);
        $this->assertEquals(200, $product->moq);
        $this->assertTrue((bool) $product->bulk_pricing_enabled);
        $this->assertEquals(500, $product->bulk_threshold);
        $this->assertEquals(4.70, (float) $product->bulk_price);

        // Verify physical inventory was 100% untouched
        $inventory->refresh();
        $this->assertEquals(850, $inventory->quantity);

        // Verify no false inventory audit logs were created
        $this->assertEquals(1, AdminInventoryAdjustment::count());
    }

    /**
     * Requirement: Standard, Bulk, and Full Stock pricing configurations persist authoritatively.
     */
    public function test_pricing_tiers_configure_and_persist_correctly(): void
    {
        $product = Product::create([
            'name' => 'Men Comfort Boxer Set',
            'slug' => 'men-comfort-boxer-set',
            'sku' => 'MCB-3322-01',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'design_type' => 'ORIGINAL',
            'wholesale_price' => 1.92,
            'standard_price' => 1.92,
            'moq' => 200,
            'stock' => 400,
            'status' => 'published',
            'sort_order' => 2,
        ]);

        Inventory::create([
            'product_id' => $product->id,
            'quantity' => 400,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 200,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 12.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        // Enable bulk and full stock price
        $response = $this->actingAs($this->adminUser, 'sanctum')->putJson("/api/v1/products/{$product->id}", [
            'wholesale_price' => 1.92,
            'standard_price' => 1.92,
            'moq' => 200,
            'bulk_pricing_enabled' => true,
            'bulk_threshold' => 400,
            'bulk_price' => 1.85,
            'full_stock_price' => 1.78,
            'pricing_tiers' => [
                ['min_quantity' => 200, 'max_quantity' => 399, 'unit_price' => 1.92],
                ['min_quantity' => 400, 'max_quantity' => null, 'unit_price' => 1.85],
            ],
        ]);

        $response->assertStatus(200);

        $product->refresh();
        $this->assertEquals(1.92, (float) $product->wholesale_price);
        $this->assertEquals(200, $product->moq);
        $this->assertTrue((bool) $product->bulk_pricing_enabled);
        $this->assertEquals(400, $product->bulk_threshold);
        $this->assertEquals(1.85, (float) $product->bulk_price);
        $this->assertEquals(1.78, (float) $product->full_stock_price);

        // When bulk is disabled, bulk pricing must not apply
        $disableResponse = $this->actingAs($this->adminUser, 'sanctum')->putJson("/api/v1/products/{$product->id}", [
            'bulk_pricing_enabled' => false,
            'full_stock_price' => 1.80,
        ]);

        $disableResponse->assertStatus(200);
        $product->refresh();
        $this->assertFalse((bool) $product->bulk_pricing_enabled);
        $this->assertEquals(1.80, (float) $product->full_stock_price);
    }

    /**
     * Requirement: Packaging section carton details and gross weight calculations save and persist.
     */
    public function test_packaging_details_persist_and_calculate_correctly(): void
    {
        $product = Product::create([
            'name' => 'Heavyweight Denim Jacket',
            'slug' => 'heavyweight-denim-jacket',
            'sku' => 'HDJ-7711-01',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'design_type' => 'ORIGINAL',
            'wholesale_price' => 12.00,
            'standard_price' => 12.00,
            'full_stock_price' => 11.50,
            'moq' => 50,
            'status' => 'published',
            'sort_order' => 3,
        ]);

        $response = $this->actingAs($this->adminUser, 'sanctum')->putJson("/api/v1/products/{$product->id}", [
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'gross_weight' => 15.5,
                    'weight_unit' => 'kg',
                    'carton_count' => 10,
                    'carton_length' => 60,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'is_active' => true,
                ],
            ],
        ]);

        $response->assertStatus(200);

        $product->refresh();
        $profile = $product->shippingPackageProfiles()->first();
        $this->assertNotNull($profile);
        $this->assertEquals(15.5, (float) $profile->gross_weight);
        $this->assertEquals('kg', $profile->weight_unit);
        $this->assertEquals(10, $profile->carton_count);
        $this->assertEquals(60, (float) $profile->carton_length);
        $this->assertEquals(40, (float) $profile->carton_width);
        $this->assertEquals(30, (float) $profile->carton_height);
        $this->assertEquals('cm', $profile->dimension_unit);
    }

    /**
     * Requirement: RBAC - A product editor without inventory adjustment permissions
     * cannot adjust stock through the inventory endpoints.
     */
    public function test_product_editor_without_inventory_permission_cannot_adjust_stock(): void
    {
        $editor = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'product.editor@ayaanclothing.com',
            'is_super_admin' => false,
            'email_verified_at' => now(),
        ]);

        // Attempt stock adjustment without inventory.adjust permission
        $product = Product::create([
            'name' => 'RBAC Test Garment',
            'slug' => 'rbac-test-garment',
            'sku' => 'RBAC-TEST-001',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'design_type' => 'ORIGINAL',
            'wholesale_price' => 10.00,
            'standard_price' => 10.00,
            'moq' => 100,
            'status' => 'published',
            'sort_order' => 99,
        ]);

        $inventory = Inventory::create([
            'product_id' => $product->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 100,
        ]);

        $response = $this->actingAs($editor, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inventory->id,
            'adjustment_amount' => 50,
            'adjustment_mode' => 'delta',
            'reason' => 'Unauthorized stock tampering test',
        ]);

        $response->assertStatus(403);
    }
}
