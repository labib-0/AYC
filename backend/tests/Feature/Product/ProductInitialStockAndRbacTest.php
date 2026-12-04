<?php

namespace Tests\Feature\Product;

use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductInitialStockAndRbacTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $publisherUser;
    protected User $inventoryManagerUser;
    protected Brand $brand;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        // Seed basic permissions and roles
        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'superadmin@ayaanclothing.com',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        // Publisher has product.create, product.save_draft, product.publish, etc. but LACKS inventory.adjust
        $publisherRole = Role::where('slug', 'product_publisher')->first();
        $this->publisherUser = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'publisher@ayaanclothing.com',
            'is_super_admin' => false,
            'email_verified_at' => now(),
        ]);
        if ($publisherRole) {
            $this->publisherUser->rbacRoles()->attach($publisherRole->id);
        }

        // Inventory Manager has inventory.adjust but LACKS product.create
        $inventoryRole = Role::where('slug', 'inventory_manager')->first();
        $this->inventoryManagerUser = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'invmanager@ayaanclothing.com',
            'is_super_admin' => false,
            'email_verified_at' => now(),
        ]);
        if ($inventoryRole) {
            $this->inventoryManagerUser->rbacRoles()->attach($inventoryRole->id);
        }

        $this->brand = Brand::create([
            'name' => 'RBAC Test Brand',
            'slug' => 'rbac-test-brand',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Polos',
            'slug' => 'polos',
            'is_active' => true,
        ]);
    }

    /**
     * 1. A user with product.create can create a zero-stock draft product
     * without selecting a warehouse, even without inventory.adjust permission.
     */
    public function test_publisher_can_create_zero_stock_product_without_warehouse(): void
    {
        $response = $this->actingAs($this->publisherUser, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-001',
            'name' => 'Zero Stock Polo',
            'slug' => 'zero-stock-polo',
            'sku' => 'ZERO-POLO-001',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 5.00,
            'standard_price' => 5.00,
            'moq' => 100,
            'full_stock_price' => 4.50,
            'status' => 'draft',
            'stock' => 0,
            'initial_stock' => 0,
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $this->assertNotNull($productId);

        $product = Product::find($productId);
        $this->assertEquals(0, $product->stock);
        $inventory = Inventory::where('product_id', $product->id)->whereNull('product_variant_id')->first();
        $this->assertNotNull($inventory);
        $this->assertEquals(0, $inventory->quantity);
    }

    /**
     * 2. A user lacking 'inventory.adjust' permission is rejected with HTTP 403
     * when attempting to set initial_stock > 0.
     */
    public function test_setting_nonzero_initial_stock_without_inventory_adjust_returns_403(): void
    {
        $response = $this->actingAs($this->publisherUser, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-002',
            'name' => 'Unauthorized Stock Polo',
            'slug' => 'unauthorized-stock-polo',
            'sku' => 'UNAUTH-POLO-002',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 5.00,
            'standard_price' => 5.00,
            'moq' => 100,
            'full_stock_price' => 4.50,
            'status' => 'published',
            'stock' => 500,
            'initial_stock' => 500,
        ]);

        $response->assertStatus(403);
        $response->assertJsonFragment([
            'message' => 'Forbidden: you do not have permission to adjust inventory or set initial stock.',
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
     * 3. Setting initial stock > 0 with inventory.adjust permission succeeds without requiring warehouse.
     */
    public function test_authorized_user_creates_initial_stock_without_warehouse(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-003',
            'name' => 'Single Pool Stock Polo',
            'slug' => 'single-pool-stock-polo',
            'sku' => 'SINGLE-POOL-003',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 5.00,
            'standard_price' => 5.00,
            'moq' => 100,
            'full_stock_price' => 4.50,
            'status' => 'published',
            'stock' => 300,
            'initial_stock' => 300,
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $product = Product::find($productId);
        $this->assertEquals(300, $product->stock);

        $inventory = Inventory::where('product_id', $product->id)->first();
        $this->assertNotNull($inventory);
        $this->assertEquals(300, $inventory->quantity);
    }

    /**
     * 4. Setting negative initial stock returns HTTP 422.
     */
    public function test_negative_initial_stock_returns_422(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-005',
            'name' => 'Negative Stock Polo',
            'slug' => 'negative-stock-polo',
            'sku' => 'NEG-WH-005',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 5.00,
            'standard_price' => 5.00,
            'moq' => 100,
            'full_stock_price' => 4.50,
            'status' => 'published',
            'stock' => -50,
            'initial_stock' => -50,
        ]);

        $response->assertStatus(422);
    }

    /**
     * 5. Valid initial stock creation (single product, no variants) creates Product,
     * single-pool Inventory record with product_id, and AdminInventoryAdjustment record.
     */
    public function test_authorized_user_creates_initial_stock_for_simple_product(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-006',
            'name' => 'Simple Initial Stock Tee',
            'slug' => 'simple-initial-stock-tee',
            'sku' => 'SIMPLE-INIT-006',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 3.50,
            'standard_price' => 3.50,
            'moq' => 50,
            'full_stock_price' => 3.00,
            'status' => 'published',
            'stock' => 750,
            'initial_stock' => 750,
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $this->assertNotNull($productId);

        $product = Product::find($productId);
        $this->assertEquals(750, $product->stock);

        $inventory = Inventory::where('product_id', $product->id)
            ->whereNull('product_variant_id')
            ->first();
        $this->assertNotNull($inventory, 'Inventory record must be created');
        $this->assertEquals(750, $inventory->quantity);

        $adjustment = AdminInventoryAdjustment::where('inventory_id', $inventory->id)->first();
        $this->assertNotNull($adjustment, 'Adjustment audit record must be created');
        $this->assertEquals(0, $adjustment->previous_quantity);
        $this->assertEquals(750, $adjustment->adjustment_amount);
        $this->assertEquals(750, $adjustment->resulting_quantity);
        $this->assertEquals($this->superAdmin->id, $adjustment->admin_user_id);
    }

    /**
     * 6. Creating product with variants and initial stock (no explicit variant stock)
     * distributes initial stock across variants with exact remainder distribution:
     * e.g. 100 stock across 3 variants distributes as 34, 33, 33.
     * Product-level stock is updated to sum of variants (100).
     */
    public function test_variant_initial_stock_remainder_distribution(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-007',
            'name' => 'Variant Remainder Tee',
            'slug' => 'variant-remainder-tee',
            'sku' => 'VAR-REM-007',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'UNISEX',
            'wholesale_price' => 4.00,
            'standard_price' => 4.00,
            'moq' => 30,
            'full_stock_price' => 3.50,
            'status' => 'published',
            'stock' => 100,
            'initial_stock' => 100,
            'variants' => [
                ['title' => 'Black / S', 'color' => 'Black', 'size' => 'S', 'price' => 4.00],
                ['title' => 'Black / M', 'color' => 'Black', 'size' => 'M', 'price' => 4.00],
                ['title' => 'Black / L', 'color' => 'Black', 'size' => 'L', 'price' => 4.00],
            ],
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $product = Product::find($productId);

        $variants = ProductVariant::where('product_id', $product->id)->orderBy('id')->get();
        $this->assertCount(3, $variants);

        // 100 / 3 = 33 with remainder 1 -> first gets 34, next two get 33
        $this->assertEquals(34, $variants[0]->stock);
        $this->assertEquals(33, $variants[1]->stock);
        $this->assertEquals(33, $variants[2]->stock);

        // Product stock must equal sum of variants exactly (100)
        $this->assertEquals(100, $product->stock);

        // Inventories created for each variant in single-pool inventory
        $inventories = Inventory::where('product_id', $product->id)->get();
        $this->assertCount(3, $inventories);
        $this->assertEquals(100, $inventories->sum('quantity'));
    }

    /**
     * 7. Creating product with explicit variant stock sums to the exact total and creates inventory rows.
     */
    public function test_explicit_variant_stock_creation(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-008',
            'name' => 'Explicit Variant Tee',
            'slug' => 'explicit-variant-tee',
            'sku' => 'EXP-VAR-008',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 4.50,
            'standard_price' => 4.50,
            'moq' => 50,
            'full_stock_price' => 4.00,
            'status' => 'published',
            'variants' => [
                ['title' => 'Navy / M', 'color' => 'Navy', 'size' => 'M', 'price' => 4.50, 'stock' => 150],
                ['title' => 'Navy / L', 'color' => 'Navy', 'size' => 'L', 'price' => 4.50, 'stock' => 250],
            ],
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $product = Product::find($productId);

        $this->assertEquals(400, $product->stock);

        $inventories = Inventory::where('product_id', $product->id)->get();
        $this->assertCount(2, $inventories);
        $this->assertEquals(400, $inventories->sum('quantity'));
    }

    /**
     * 8. Editing product does not alter physical single-pool inventory.
     */
    public function test_updating_product_preserves_single_pool_inventory(): void
    {
        $createRes = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-INIT-009',
            'name' => 'Original Polo',
            'slug' => 'original-polo-009',
            'sku' => 'ORIG-POLO-009',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 6.00,
            'standard_price' => 6.00,
            'moq' => 100,
            'full_stock_price' => 5.50,
            'status' => 'published',
            'stock' => 500,
            'initial_stock' => 500,
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);
        $createRes->assertStatus(201);
        $productId = $createRes->json('data.id') ?? $createRes->json('id');

        // Update product title and description only
        $updateRes = $this->actingAs($this->superAdmin, 'sanctum')->putJson("/api/v1/products/{$productId}", [
            'name' => 'Renamed Original Polo',
            'description' => 'Updated description text',
        ]);
        $updateRes->assertStatus(200);

        $product = Product::find($productId);
        $this->assertEquals('Renamed Original Polo', $product->name);
        $this->assertEquals(500, $product->stock);

        $inv = Inventory::where('product_id', $product->id)->first();
        $this->assertEquals(500, $inv->quantity);
    }
}
