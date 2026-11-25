<?php

namespace Tests\Feature\Admin;

use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductPackageAllocation;
use App\Models\ProductPricingTier;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\Order\OrderCalculationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminPosCustomQuantityWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $posAdmin;
    private User $customer;
    private Warehouse $warehouse;
    private Product $customProduct;
    private Product $variantProduct;
    private ProductVariant $variantM;
    private Product $packageProduct;

    protected function setUp(): void
    {
        parent::setUp();

        $posViewPerm = Permission::firstOrCreate(
            ['slug' => 'pos.view'],
            ['name' => 'View POS', 'module' => 'POS', 'action' => 'view', 'description' => 'View POS', 'is_system' => true]
        );
        $posCreatePerm = Permission::firstOrCreate(
            ['slug' => 'pos.create'],
            ['name' => 'Create POS Sale', 'module' => 'POS', 'action' => 'create', 'description' => 'Create POS Sale', 'is_system' => true]
        );

        $posRole = Role::firstOrCreate(
            ['slug' => 'pos_custom_qty_operator'],
            ['name' => 'POS Custom Qty Operator', 'description' => 'POS Operator', 'is_system' => false]
        );
        $posRole->permissions()->syncWithoutDetaching([$posViewPerm->id, $posCreatePerm->id]);

        $this->posAdmin = User::factory()->create([
            'name' => 'POS Cashier',
            'email' => 'pos-cashier-custom@ayaan.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);
        $this->posAdmin->rbacRoles()->attach($posRole->id);

        $this->customer = User::factory()->create([
            'name' => 'Verified Storefront Buyer',
            'email' => 'buyer-custom@retailer.com',
            'email_verified_at' => now(),
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
        ]);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-POS-CUSTOM'],
            ['name' => 'Central Pool', 'country_code' => 'BD', 'is_active' => true]
        );

        $brand = Brand::create(['name' => 'Ayaan Exports', 'slug' => 'ayaan-exports-custom']);

        // Product matching production bug scenario: MOQ = 300, Stock = 4200, Standard = $10, Bulk (1000+) = $9, Full Stock = $8
        $this->customProduct = Product::create([
            'brand_id' => $brand->id,
            'name' => 'Custom Quantity Crew Tee',
            'slug' => 'custom-quantity-crew-tee',
            'sku' => 'POS-CUSTOM-4000-UNIT',
            'wholesale_price' => 10.00,
            'bulk_pricing_enabled' => true,
            'bulk_threshold' => 1000,
            'bulk_price' => 9.00,
            'full_stock_price' => 8.00,
            'stock' => 4200,
            'moq' => 300,
            'status' => 'published',
        ]);
        Inventory::create([
            'product_id' => $this->customProduct->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 4200,
        ]);
        ProductPricingTier::create([
            'product_id' => $this->customProduct->id,
            'min_quantity' => 300,
            'max_quantity' => 999,
            'unit_price' => 10.00,
        ]);
        ProductPricingTier::create([
            'product_id' => $this->customProduct->id,
            'min_quantity' => 1000,
            'max_quantity' => null,
            'unit_price' => 9.00,
        ]);

        // Piece-based variant product (no package allocations): MOQ = 300, Variant M stock = 500
        $this->variantProduct = Product::create([
            'brand_id' => $brand->id,
            'name' => 'Custom Variant Polo',
            'slug' => 'custom-variant-polo',
            'sku' => 'POS-VAR-CUSTOM',
            'wholesale_price' => 12.00,
            'stock' => 900,
            'moq' => 300,
            'status' => 'published',
        ]);
        $this->variantM = ProductVariant::create([
            'product_id' => $this->variantProduct->id,
            'sku' => 'POS-VAR-CUSTOM-M',
            'title' => 'Navy / M',
            'size' => 'M',
            'color' => 'Navy',
            'stock' => 500,
            'price' => 12.00,
            'is_active' => true,
        ]);
        Inventory::create([
            'product_id' => $this->variantProduct->id,
            'product_variant_id' => $this->variantM->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 500,
        ]);
        $variantL = ProductVariant::create([
            'product_id' => $this->variantProduct->id,
            'sku' => 'POS-VAR-CUSTOM-L',
            'title' => 'Navy / L',
            'size' => 'L',
            'color' => 'Navy',
            'stock' => 400,
            'price' => 12.00,
            'is_active' => true,
        ]);
        Inventory::create([
            'product_id' => $this->variantProduct->id,
            'product_variant_id' => $variantL->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 400,
        ]);

        // Package-assorted product: MOQ = 300 with packageAllocations summing to 300
        $this->packageProduct = Product::create([
            'brand_id' => $brand->id,
            'name' => 'Assorted Pack Jeans',
            'slug' => 'assorted-pack-jeans',
            'sku' => 'POS-PACK-300',
            'wholesale_price' => 18.00,
            'stock' => 1200,
            'moq' => 300,
            'status' => 'published',
        ]);
        $packVarS = ProductVariant::create([
            'product_id' => $this->packageProduct->id,
            'sku' => 'POS-PACK-S',
            'title' => 'Blue / S',
            'size' => 'S',
            'color' => 'Blue',
            'stock' => 600,
            'price' => 18.00,
            'is_active' => true,
        ]);
        $packVarM = ProductVariant::create([
            'product_id' => $this->packageProduct->id,
            'sku' => 'POS-PACK-M',
            'title' => 'Blue / M',
            'size' => 'M',
            'color' => 'Blue',
            'stock' => 600,
            'price' => 18.00,
            'is_active' => true,
        ]);
        ProductPackageAllocation::create([
            'product_id' => $this->packageProduct->id,
            'package_name' => 'Universal Assorted',
            'product_variant_id' => $packVarS->id,
            'color' => 'Blue',
            'size' => 'S',
            'quantity' => 150,
        ]);
        ProductPackageAllocation::create([
            'product_id' => $this->packageProduct->id,
            'package_name' => 'Universal Assorted',
            'product_variant_id' => $packVarM->id,
            'color' => 'Blue',
            'size' => 'M',
            'quantity' => 150,
        ]);
    }

    public function test_pos_calculate_accepts_custom_quantities_and_enforces_tier_pricing_and_bounds(): void
    {
        Sanctum::actingAs($this->posAdmin);

        // 300 (MOQ) -> $10.00
        $res300 = $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 300]],
        ]);
        $res300->assertStatus(200)
            ->assertJsonPath('data.lines.0.unit_price', 10)
            ->assertJsonPath('data.subtotal', 3000);

        // 301 (MOQ + 1, non-multiple) -> $10.00
        $res301 = $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 301]],
        ]);
        $res301->assertStatus(200)
            ->assertJsonPath('data.lines.0.unit_price', 10)
            ->assertJsonPath('data.subtotal', 3010);

        // 4000 (non-multiple of 300, >= bulk threshold 1000, < full stock 4200) -> $9.00 bulk price, NOT $8.00 full stock
        $res4000 = $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 4000]],
        ]);
        $res4000->assertStatus(200)
            ->assertJsonPath('data.lines.0.quantity', 4000)
            ->assertJsonPath('data.lines.0.unit_price', 9)
            ->assertJsonPath('data.subtotal', 36000);

        // 4200 (exact full stock) -> $8.00 full stock price
        $res4200 = $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 4200]],
        ]);
        $res4200->assertStatus(200)
            ->assertJsonPath('data.lines.0.unit_price', 8)
            ->assertJsonPath('data.subtotal', 33600);

        // 299 (below MOQ) -> rejected 422
        $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 299]],
        ])->assertStatus(422)->assertJsonPath('success', false);

        // 4201 (above stock) -> rejected 422
        $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 4201]],
        ])->assertStatus(422)->assertJsonPath('success', false);
    }

    public function test_pos_sale_of_4000_from_4200_creates_order_and_deducts_inventory_atomically(): void
    {
        Sanctum::actingAs($this->posAdmin);

        $initialOrderCount = Order::count();

        $res = $this->postJson('/api/v1/admin/pos/orders', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 4000]],
            'payment_method' => 'pos_cash',
            'idempotency_key' => 'pos_custom_4000_idem_001',
        ]);

        $res->assertStatus(201)->assertJsonPath('success', true);

        $this->assertEquals($initialOrderCount + 1, Order::count());
        $order = Order::with('items')->latest('id')->first();
        $this->assertEquals('pos', $order->order_source);
        $this->assertEquals($this->posAdmin->id, $order->created_by_admin_id);
        $this->assertCount(1, $order->items);
        $this->assertEquals(4000, (int) $order->items->first()->quantity);
        $this->assertEquals(9.00, (float) $order->items->first()->unit_price);
        $this->assertEquals(36000.00, (float) $order->subtotal);

        $this->customProduct->refresh();
        $this->assertEquals(200, (int) $this->customProduct->stock);

        $inventory = Inventory::where('product_id', $this->customProduct->id)
            ->whereNull('product_variant_id')
            ->first();
        $this->assertNotNull($inventory);
        $this->assertEquals(200, (int) $inventory->quantity);

        $adjustments = AdminInventoryAdjustment::where('inventory_id', $inventory->id)
            ->where('reason', 'like', "%{$order->order_number}%")
            ->get();
        $this->assertCount(1, $adjustments);
        $this->assertEquals(-4000, (int) $adjustments->first()->adjustment_amount);
        $this->assertEquals($this->posAdmin->id, $adjustments->first()->admin_user_id);

        // Idempotency replay returns same order without double-deducting inventory
        $replay = $this->postJson('/api/v1/admin/pos/orders', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 4000]],
            'payment_method' => 'pos_cash',
            'idempotency_key' => 'pos_custom_4000_idem_001',
        ]);
        $replay->assertStatus(201);
        $this->assertEquals($order->id, $replay->json('data.id'));
        $this->assertEquals(200, (int) $this->customProduct->fresh()->stock);
    }

    public function test_storefront_checkout_still_enforces_exact_moq_multiple_and_ignores_client_policy_flags(): void
    {
        Sanctum::actingAs($this->customer);

        // Even with malicious client-submitted flags attempting to opt into POS relaxation, storefront rejects 4000 (MOQ 300)
        $resValidate = $this->postJson('/api/v1/checkout/validate', [
            'items' => [
                [
                    'product_id' => $this->customProduct->id,
                    'quantity' => 4000,
                ],
            ],
            'quantity_policy' => OrderCalculationService::QUANTITY_POLICY_ADMIN_POS_CUSTOM,
            'bypass_moq' => true,
        ]);

        $resValidate->assertStatus(422)
            ->assertJsonPath('success', false);
        $this->assertStringContainsString('exact multiple of the MOQ (300 pcs)', $resValidate->json('message') ?? '');

        // Storefront OrderController::store also rejects non-MOQ multiple 4000
        $resOrder = $this->postJson('/api/v1/orders', [
            'items' => [
                [
                    'product_id' => $this->customProduct->id,
                    'quantity' => 4000,
                ],
            ],
            'shipping_name' => 'Verified Buyer',
            'email' => $this->customer->email,
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'Dhaka',
            'shipping_region' => 'Dhaka',
            'shipping_postal_code' => '1200',
            'shipping_country_code' => 'BD',
            'shipping_method' => 'discuss_directly',
            'payment_method' => 'bank_transfer',
            'quantity_policy' => OrderCalculationService::QUANTITY_POLICY_ADMIN_POS_CUSTOM,
        ]);
        $resOrder->assertStatus(422);
    }

    public function test_pos_variant_custom_quantity_and_package_allocation_restriction(): void
    {
        Sanctum::actingAs($this->posAdmin);

        // Piece-based variant accepts 350 for MOQ=300, variant stock=500
        $varOk = $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [[
                'product_id' => $this->variantProduct->id,
                'variant_id' => $this->variantM->id,
                'size' => 'M',
                'quantity' => 350,
            ]],
        ]);
        $varOk->assertStatus(200)->assertJsonPath('data.lines.0.quantity', 350);

        // Rejects 501 (> variant stock 500) even though total product stock = 900
        $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [[
                'product_id' => $this->variantProduct->id,
                'variant_id' => $this->variantM->id,
                'size' => 'M',
                'quantity' => 501,
            ]],
        ])->assertStatus(422);

        // Package-assorted product MUST reject non-multiple 301 on POS
        $packBad = $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [[
                'product_id' => $this->packageProduct->id,
                'quantity' => 301,
            ]],
        ]);
        $packBad->assertStatus(422);
        $this->assertStringContainsString('exact multiple', $packBad->json('message') ?? '');

        // Package-assorted product accepts exact multiple 600
        $this->postJson('/api/v1/admin/pos/calculate', [
            'customer_id' => $this->customer->id,
            'items' => [[
                'product_id' => $this->packageProduct->id,
                'quantity' => 600,
            ]],
        ])->assertStatus(200)->assertJsonPath('data.lines.0.quantity', 600);
    }

    public function test_pos_concurrent_stock_drop_before_submit_rolls_back_atomically(): void
    {
        Sanctum::actingAs($this->posAdmin);

        // Simulate concurrent order reducing available stock below 4000
        $this->customProduct->update(['stock' => 3999]);
        Inventory::where('product_id', $this->customProduct->id)->update(['quantity' => 3999]);

        $initialOrderCount = Order::count();

        $res = $this->postJson('/api/v1/admin/pos/orders', [
            'customer_id' => $this->customer->id,
            'items' => [['product_id' => $this->customProduct->id, 'quantity' => 4000]],
            'payment_method' => 'pos_cash',
        ]);

        $res->assertStatus(422)->assertJsonPath('success', false);
        $this->assertEquals($initialOrderCount, Order::count());
        $this->assertEquals(3999, (int) $this->customProduct->fresh()->stock);
    }
}
