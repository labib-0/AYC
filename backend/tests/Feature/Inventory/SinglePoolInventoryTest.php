<?php

namespace Tests\Feature\Inventory;

use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SinglePoolInventoryTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;
    protected Brand $brand;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'admin@ayaanclothing.com',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create([
            'name' => 'Single Pool Brand',
            'slug' => 'single-pool-brand',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Single Pool Category',
            'slug' => 'single-pool-category',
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
                'gross_weight' => 10.0,
                'weight_unit' => 'kg',
            ],
        ];
    }

    /**
     * 1. Direct product inventory creation and manual stock adjustment under single-pool architecture.
     */
    public function test_single_pool_direct_product_inventory_creation_and_adjustment(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-SP-001',
            'name' => 'Single Pool Direct Product',
            'slug' => 'single-pool-direct-product',
            'sku' => 'SP-DIR-001',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 10.00,
            'standard_price' => 10.00,
            'moq' => 50,
            'full_stock_price' => 8.50,
            'status' => 'published',
            'stock' => 500,
            'initial_stock' => 500,
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $product = Product::findOrFail($productId);

        $inventory = Inventory::where('product_id', $product->id)->whereNull('product_variant_id')->first();
        $this->assertNotNull($inventory);
        $this->assertEquals(500, $inventory->quantity);

        // Adjust stock without warehouse parameter
        $adjResponse = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inventory->id,
            'adjustment_amount' => 50,
            'adjustment_type' => 'addition',
            'reason' => 'Physical stock count arrival',
        ]);

        $adjResponse->assertStatus(200);
        $this->assertEquals(550, $inventory->fresh()->quantity);
        $this->assertEquals(550, $product->fresh()->stock);

        $adjustment = AdminInventoryAdjustment::where('inventory_id', $inventory->id)->orderByDesc('id')->first();
        $this->assertNotNull($adjustment);
        $this->assertEquals(500, $adjustment->previous_quantity);
        $this->assertEquals(50, $adjustment->adjustment_amount);
        $this->assertEquals(550, $adjustment->resulting_quantity);
    }

    /**
     * 2. Variant inventory creation and manual stock adjustment under single-pool architecture.
     */
    public function test_single_pool_variant_inventory_creation_and_adjustment(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', [
            'product_id' => 'AY-SP-002',
            'name' => 'Single Pool Variant Product',
            'slug' => 'single-pool-variant-product',
            'sku' => 'SP-VAR-002',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'WOMEN',
            'wholesale_price' => 12.00,
            'standard_price' => 12.00,
            'moq' => 20,
            'full_stock_price' => 10.00,
            'status' => 'published',
            'variants' => [
                ['title' => 'Red / S', 'color' => 'Red', 'size' => 'S', 'price' => 12.00, 'stock' => 100],
                ['title' => 'Red / M', 'color' => 'Red', 'size' => 'M', 'price' => 12.00, 'stock' => 150],
            ],
            'shipping_package_profiles' => $this->defaultShippingPackageProfiles(),
        ]);

        $response->assertStatus(201);
        $productId = $response->json('data.id') ?? $response->json('id');
        $product = Product::findOrFail($productId);
        $this->assertEquals(250, $product->stock);

        $inventories = Inventory::where('product_id', $product->id)->orderBy('id')->get();
        $this->assertCount(2, $inventories);
        $this->assertEquals(100, $inventories[0]->quantity);
        $this->assertEquals(150, $inventories[1]->quantity);

        // Adjust first variant stock
        $adjResponse = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inventories[0]->id,
            'adjustment_amount' => -10,
            'adjustment_type' => 'subtraction',
            'reason' => 'Damaged during showroom staging',
        ]);

        $adjResponse->assertStatus(200);
        $this->assertEquals(90, $inventories[0]->fresh()->quantity);
        $this->assertEquals(240, $product->fresh()->stock);
    }

    /**
     * 3. Partial unique indexes prevent duplicate inventories for the same direct product or variant.
     */
    public function test_single_pool_unique_constraints_reject_duplicates(): void
    {
        $product = Product::create([
            'product_id' => 'AY-SP-003',
            'name' => 'Unique Invariant Product',
            'slug' => 'unique-invariant-product',
            'sku' => 'SP-UNIQ-003',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 15.00,
            'standard_price' => 15.00,
            'moq' => 10,
            'status' => 'published',
            'stock' => 100,
        ]);

        // First inventory record
        Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => 100,
        ]);

        // Attempting to create duplicate direct product inventory must throw QueryException
        $this->expectException(QueryException::class);
        Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => 50,
        ]);
    }

    /**
     * 4. Order payment approval decrements single-pool inventory with pessimistic locking.
     */
    public function test_order_payment_approval_decrements_single_pool_inventory(): void
    {
        $product = Product::create([
            'product_id' => 'AY-SP-004',
            'name' => 'Order Lifecycle Product',
            'slug' => 'order-lifecycle-product',
            'sku' => 'SP-ORD-004',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 20.00,
            'standard_price' => 20.00,
            'moq' => 25,
            'status' => 'published',
            'stock' => 200,
        ]);

        $inventory = Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => 200,
        ]);

        $customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email_verified_at' => now(),
        ]);

        $order = Order::factory()->create([
            'order_number' => 'ORD-SP-001',
            'user_id' => $customer->id,
            'status' => 'payment_pending',
            'payment_status' => 'unpaid',
            'fulfillment_status' => 'unfulfilled',
            'payment_details' => ['inventory_decremented' => false],
            'total_amount' => 1000.00,
            'currency' => 'USD',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 50,
            'unit_price' => 20.00,
            'line_total' => 1000.00,
        ]);

        $initialDetails = $order->payment_details;
        $this->assertFalse(!empty($initialDetails['inventory_decremented']));

        // Approve payment and trigger inventory decrement
        $order->decrementInventory($this->admin->id, 'Order #ORD-SP-001 payment approved');

        $updatedDetails = $order->fresh()->payment_details;
        $this->assertTrue(!empty($updatedDetails['inventory_decremented']));
        $this->assertEquals(150, $inventory->fresh()->quantity);
        $this->assertEquals(150, $product->fresh()->stock);

        // Verify audit trail
        $adjustment = AdminInventoryAdjustment::where('inventory_id', $inventory->id)->first();
        $this->assertNotNull($adjustment);
        $this->assertEquals(200, $adjustment->previous_quantity);
        $this->assertEquals(-50, $adjustment->adjustment_amount);
        $this->assertEquals(150, $adjustment->resulting_quantity);
    }

    /**
     * 5. Physical return restores single-pool inventory with audit log.
     */
    public function test_physical_return_restores_single_pool_inventory(): void
    {
        $product = Product::create([
            'product_id' => 'AY-SP-005',
            'name' => 'Return Lifecycle Product',
            'slug' => 'return-lifecycle-product',
            'sku' => 'SP-RET-005',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'audience' => 'MEN',
            'wholesale_price' => 20.00,
            'standard_price' => 20.00,
            'moq' => 20,
            'status' => 'published',
            'stock' => 150,
        ]);

        $inventory = Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => 150,
        ]);

        $customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email_verified_at' => now(),
        ]);

        $order = Order::factory()->create([
            'order_number' => 'ORD-SP-002',
            'user_id' => $customer->id,
            'status' => 'delivered',
            'payment_status' => 'paid',
            'fulfillment_status' => 'delivered',
            'payment_details' => ['inventory_decremented' => true],
            'total_amount' => 600.00,
            'currency' => 'USD',
        ]);

        $item = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 30,
            'unit_price' => 20.00,
            'line_total' => 600.00,
        ]);

        $order->restoreInventory(
            $this->admin->id,
            'Customer size mismatch return inspected and verified',
            true
        );

        $details = $order->fresh()->payment_details;
        $this->assertTrue(!empty($details['delivered_return_confirmed']));
        $this->assertEquals(180, $inventory->fresh()->quantity);
        $this->assertEquals(180, $product->fresh()->stock);

        $adj = AdminInventoryAdjustment::where('inventory_id', $inventory->id)->orderByDesc('id')->first();
        $this->assertNotNull($adj);
        $this->assertEquals(150, $adj->previous_quantity);
        $this->assertEquals(30, $adj->adjustment_amount);
        $this->assertEquals(180, $adj->resulting_quantity);
    }

    /**
     * 6. Admin inventory endpoints operate cleanly without warehouse parameter.
     */
    public function test_admin_inventory_index_and_summary_have_no_warehouse(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')->getJson('/api/v1/admin/inventory/summary');
        $response->assertStatus(200);
        $response->assertJsonStructure([
            'data' => [
                'totalItems',
                'totalProducts',
                'totalRecords',
                'totalQuantity',
                'inStock',
                'lowStock',
                'outOfStock',
            ],
        ]);

        $indexRes = $this->actingAs($this->admin, 'sanctum')->getJson('/api/v1/admin/inventory');
        $indexRes->assertStatus(200);
    }
}
