<?php

namespace Tests\Feature\Order;

use App\Models\AdminInventoryAdjustment;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AuthoritativeInventoryCancellationAndRepurchaseTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $superAdmin;
    protected User $orderAdmin;
    protected Warehouse $warehouse;
    protected Product $product;
    protected ProductVariant $variant;
    protected Inventory $inventory;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Cache::flush();

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'buyer@export-direct.com',
            'name' => 'Commercial Buyer',
        ]);

        $this->superAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'name' => 'Lead Super Admin',
            'email' => 'superadmin@ayaanclothing.com',
        ]);

        $this->orderAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => false,
            'name' => 'Fulfillment Supervisor',
            'email' => 'fulfillment@ayaanclothing.com',
            'status' => 'active',
        ]);

        $permissions = [
            'order.view' => ['name' => 'View Orders', 'module' => 'Orders', 'action' => 'view'],
            'order.update_status' => ['name' => 'Update Status', 'module' => 'Orders', 'action' => 'update_status'],
            'order.cancel' => ['name' => 'Cancel Orders', 'module' => 'Orders', 'action' => 'cancel'],
            'order.reopen' => ['name' => 'Reopen Orders', 'module' => 'Orders', 'action' => 'reopen'],
            'order.mark_shipped' => ['name' => 'Mark Shipped', 'module' => 'Orders', 'action' => 'mark_shipped'],
        ];

        $permissionIds = [];
        foreach ($permissions as $slug => $data) {
            $p = Permission::firstOrCreate(['slug' => $slug], array_merge($data, ['is_system' => true]));
            $permissionIds[] = $p->id;
        }

        $opsRole = Role::firstOrCreate(
            ['slug' => 'fulfillment_role'],
            ['name' => 'Fulfillment Role', 'description' => 'Fulfillment Role', 'is_system' => false]
        );
        $opsRole->permissions()->sync($permissionIds);
        $this->orderAdmin->rbacRoles()->attach($opsRole->id);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-TEST-01'],
            [
                'name' => 'Uttara Hub Warehouse',
                'address' => 'House #33, Road #12, Sector #11, Uttara',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
            ]
        );

        $this->product = Product::factory()->create([
            'name' => 'Premium Men Boxer (Ready Stock)',
            'slug' => 'premium-men-boxer-ready-stock',
            'moq' => 50,
            'stock' => 100,
            'is_sold_out' => false,
            'status' => 'published',
        ]);

        $this->variant = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-BLK-L',
            'title' => 'Black / L',
            'size' => 'L',
            'color' => 'Black',
            'stock' => 100,
        ]);

        $this->inventory = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 100,
        ]);
    }

    /**
     * Scenario 1: Paid order cancellation and immediate repurchase.
     * 50 PCS deducted on order -> 50 PCS restored to warehouse on cancellation -> purchasable on storefront.
     */
    public function test_scenario_1_paid_order_cancellation_and_repurchase(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0001',
            'shipping_name' => 'Commercial Buyer',
            'shipping_address1' => '123 Market St',
            'shipping_city' => 'Dhaka',
            'shipping_country_code' => 'BD',
            'subtotal' => 200.00,
            'total_amount' => 200.00,
        ]);

        $item = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 50,
            'unit_price' => 4.00,
            'line_total' => 200.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // Deduct inventory (simulating payment approval)
        $order->decrementInventory($this->superAdmin->id, "Payment approved for Order #{$order->order_number}");

        $this->assertEquals(50, $this->inventory->fresh()->quantity);
        $this->assertEquals(50, $this->variant->fresh()->stock);
        $this->assertEquals(50, $this->product->fresh()->stock);

        // Cancel order via admin
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Buyer requested cancellation before packing',
            ]);

        $response->assertStatus(200);

        // Verify physical stock restored to exactly 100 PCS
        $this->assertEquals(100, $this->inventory->fresh()->quantity);
        $this->assertEquals(100, $this->variant->fresh()->stock);
        $this->assertEquals(100, $this->product->fresh()->stock);
        $this->assertFalse((bool) $this->product->fresh()->is_sold_out);

        // Verify audit log recorded
        $adjustment = AdminInventoryAdjustment::where('inventory_id', $this->inventory->id)
            ->where('adjustment_amount', 50)
            ->first();
        $this->assertNotNull($adjustment);
        $this->assertEquals(50, $adjustment->previous_quantity);
        $this->assertEquals(100, $adjustment->resulting_quantity);

        // Verify storefront can repurchase the product with MOQ = 50
        $this->assertTrue($this->product->fresh()->getTotalAvailableStock() >= 50);
    }

    /**
     * Scenario 2: Pending unpaid cancellation prevents phantom stock inflation.
     * An unpaid order whose inventory was never decremented must not increment stock when cancelled.
     */
    public function test_scenario_2_pending_unpaid_order_cancellation_prevents_stock_inflation(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'unpaid',
            'order_number' => 'ORD-TEST-0002',
            'shipping_name' => 'Commercial Buyer',
            'payment_details' => [
                'inventory_decremented' => false,
            ],
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 40,
            'unit_price' => 4.00,
            'line_total' => 160.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialInventoryQty = $this->inventory->fresh()->quantity; // 100
        $initialVariantStock = $this->variant->fresh()->stock;       // 100

        // Cancel order via customer or admin
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Draft order abandoned by customer',
            ]);

        $response->assertStatus(200);

        // Assert NO inventory inflation occurred
        $this->assertEquals($initialInventoryQty, $this->inventory->fresh()->quantity, "Stock must not increase on unpaid cancellation");
        $this->assertEquals($initialVariantStock, $this->variant->fresh()->stock, "Variant stock must not increase on unpaid cancellation");

        // Assert no positive adjustments were created for this cancellation
        $adjustments = AdminInventoryAdjustment::where('inventory_id', $this->inventory->id)->count();
        $this->assertEquals(0, $adjustments);

        $order->refresh();
        $details = $order->payment_details;
        $this->assertEmpty($details['inventory_restored'] ?? null, "inventory_restored must not be true for unpaid orders");
    }

    /**
     * Scenario 3: Full stock product cancellation with package assortment breakdown.
     */
    public function test_scenario_3_full_stock_product_cancellation_restores_all_variants_and_packages(): void
    {
        $variant2 = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-BLK-XL',
            'title' => 'Black / XL',
            'size' => 'XL',
            'color' => 'Black',
            'stock' => 50,
        ]);

        $inventory2 = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 50,
        ]);

        $packageBreakdown = [
            ['product_variant_id' => $this->variant->id, 'quantity' => 30],
            ['product_variant_id' => $variant2->id, 'quantity' => 20],
        ];

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'processing',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0003',
            'shipping_name' => 'Wholesale Buyer',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_name' => $this->product->name,
            'quantity' => 50,
            'package_breakdown' => $packageBreakdown,
            'unit_price' => 3.50,
            'line_total' => 175.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // Decrement inventory
        $order->decrementInventory($this->superAdmin->id, "Payment approved for Full Stock order");

        $this->assertEquals(70, $this->inventory->fresh()->quantity);
        $this->assertEquals(30, $inventory2->fresh()->quantity);

        // Cancel order
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Package order cancelled prior to dispatch',
            ]);

        $response->assertStatus(200);

        // Both variant package inventories restored
        $this->assertEquals(100, $this->inventory->fresh()->quantity);
        $this->assertEquals(50, $inventory2->fresh()->quantity);
    }

    /**
     * Scenario 4: Shipped cancellation rejection.
     * Orders in 'shipped' status represent goods in transit with carrier.
     * Generic cancellation must be rejected with 422 and stock NOT restocked.
     */
    public function test_scenario_4_shipped_order_cancellation_is_rejected_and_in_transit_goods_not_restocked(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0004',
            'shipping_name' => 'Export Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 50,
            'unit_price' => 4.00,
            'line_total' => 200.00,
            'fulfillment_status' => 'shipped',
        ]);

        // Initial inventory is 100 (50 was already decremented upon payment)
        $initialInventory = $this->inventory->fresh()->quantity;

        // Attempt to cancel shipped order via Admin API
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Customer claims carrier delay',
            ]);

        // Must be rejected with 422
        $response->assertStatus(422);
        $this->assertStringContainsString('Cannot cancel an order that has already been shipped', $response->json('message'));

        // Direct method call safeguard: calling restoreInventory on shipped order must return false
        $restored = $order->restoreInventory($this->orderAdmin->id, "Adversarial shipped restock");
        $this->assertFalse($restored, "Direct restoreInventory call on shipped order must return false");

        // Stock in warehouse must remain unchanged (in-transit goods NOT made sellable)
        $this->assertEquals($initialInventory, $this->inventory->fresh()->quantity);
    }

    /**
     * Scenario 5: Partial shipment order.
     * Only unshipped items are restored; shipped items remain in transit.
     */
    public function test_scenario_5_partially_shipped_order_restores_only_unshipped_items(): void
    {
        $variant2 = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-BLK-S',
            'title' => 'Black / S',
            'size' => 'S',
            'color' => 'Black',
            'stock' => 80,
        ]);

        $inventory2 = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 80,
        ]);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'processing',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0005',
            'shipping_name' => 'Partial Dispatch Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        // Item 1: Dispatched on shipment (in transit)
        $item1 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 30,
            'unit_price' => 4.00,
            'line_total' => 120.00,
            'fulfillment_status' => 'shipped',
        ]);

        // Item 2: Still in warehouse (unshipped)
        $item2 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'product_name' => $this->product->name,
            'quantity' => 20,
            'unit_price' => 4.00,
            'line_total' => 80.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialInv1 = $this->inventory->fresh()->quantity; // 100
        $initialInv2 = $inventory2->fresh()->quantity;       // 80

        // Cancel order
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Remaining unshipped line items cancelled by operations',
            ]);

        $response->assertStatus(200);

        // Item 1 (shipped) was NOT restored to warehouse
        $this->assertEquals($initialInv1, $this->inventory->fresh()->quantity, "Shipped item must not be restored to warehouse");

        // Item 2 (unshipped) WAS restored to warehouse (+20)
        $this->assertEquals($initialInv2 + 20, $inventory2->fresh()->quantity, "Unshipped item must be restored to warehouse");
    }

    /**
     * Scenario 6: Delivered order return strictly requires confirmed physical receipt.
     */
    public function test_scenario_6_delivered_order_return_strictly_requires_physical_receipt_confirmation(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0006',
            'shipping_name' => 'Delivered Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 25,
            'unit_price' => 4.00,
            'line_total' => 100.00,
            'fulfillment_status' => 'delivered',
        ]);

        $initialInventory = $this->inventory->fresh()->quantity;

        // Attempt without physical receipt confirmation
        $response1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'returned',
                'reason' => 'Damaged carton return requested',
                'confirm_physical_receipt' => false,
            ]);

        $response1->assertStatus(422);
        $this->assertEquals($initialInventory, $this->inventory->fresh()->quantity);

        // Now confirm physical receipt
        $response2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'returned',
                'reason' => 'Damaged carton return physically received at warehouse inspection dock',
                'confirm_physical_receipt' => true,
            ]);

        $response2->assertStatus(200);
        $this->assertEquals($initialInventory + 25, $this->inventory->fresh()->quantity);
    }

    /**
     * Scenario 7: Idempotency of inventory restoration.
     * Calling restoreInventory repeatedly safely no-ops without double-restoring stock.
     */
    public function test_scenario_7_cancellation_and_restoration_is_strictly_idempotent(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0007',
            'shipping_name' => 'Idempotent Buyer',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 15,
            'unit_price' => 4.00,
            'line_total' => 60.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialInv = $this->inventory->fresh()->quantity; // 100

        // First restore call
        $firstCall = $order->restoreInventory($this->orderAdmin->id, "First cancellation call");
        $this->assertTrue($firstCall);
        $this->assertEquals($initialInv + 15, $this->inventory->fresh()->quantity);

        // Second call (idempotent duplicate invocation)
        $secondCall = $order->restoreInventory($this->orderAdmin->id, "Second duplicate cancellation call");
        $this->assertFalse($secondCall, "Second call must return false without modifying inventory");
        $this->assertEquals($initialInv + 15, $this->inventory->fresh()->quantity, "Stock must NOT be double-restored");
    }

    /**
     * Scenario 8: Reopening cancelled order re-reserves stock.
     */
    public function test_scenario_8_reopening_cancelled_order_re_reserves_inventory(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'cancelled',
            'payment_status' => 'pending',
            'order_number' => 'ORD-TEST-0008',
            'shipping_name' => 'Reopening Client',
            'payment_details' => [
                'inventory_decremented' => false,
                'inventory_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 20,
            'unit_price' => 4.00,
            'line_total' => 80.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $initialInv = $this->inventory->fresh()->quantity; // 100

        // Reopen order from cancelled to pending
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'pending',
                'note' => 'Customer settled payment dispute, reopening order',
            ]);

        $response->assertStatus(200);

        // Inventory must be re-reserved (-20)
        $this->assertEquals($initialInv - 20, $this->inventory->fresh()->quantity);

        $order->refresh();
        $this->assertEquals('pending', $order->status);
        $this->assertEquals('unfulfilled', $order->fulfillment_status);
        $this->assertTrue(!empty($order->payment_details['reopened_at']));
    }
}
