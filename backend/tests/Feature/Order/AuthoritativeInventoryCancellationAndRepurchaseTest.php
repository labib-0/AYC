<?php

namespace Tests\Feature\Order;

use App\Models\AdminInventoryAdjustment;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusEvent;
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

    // =========================================================================
    // NEW SCENARIOS — Partial restoration state correctness
    // =========================================================================

    /**
     * Scenario 9: Partial order cancellation sets inventory_partially_restored,
     * NOT inventory_restored, so the shipped goods can still be returned later.
     *
     * Order has 2 items: one shipped, one unfulfilled.
     * On cancellation: unshipped item is restored → inventory_partially_restored = true.
     * inventory_restored must remain unset so the Super Admin return workflow still applies.
     */
    public function test_scenario_9_partial_cancellation_sets_partially_restored_flag_not_full_restored(): void
    {
        $variant2 = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-WHT-M',
            'title' => 'White / M',
            'size' => 'M',
            'color' => 'White',
            'stock' => 60,
        ]);

        $inventory2 = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 60,
        ]);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'processing',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0009',
            'shipping_name' => 'Partial Restore Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        // Item 1: in transit
        $item1 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 40,
            'unit_price' => 4.00,
            'line_total' => 160.00,
            'fulfillment_status' => 'shipped',
        ]);

        // Item 2: still in warehouse
        $item2 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'product_name' => $this->product->name,
            'quantity' => 25,
            'unit_price' => 4.00,
            'line_total' => 100.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // Cancel via admin API
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Customer cancelled remaining unshipped portion',
            ]);

        $response->assertStatus(200);

        // Unshipped item (25 PCS) restored to warehouse
        $this->assertEquals(60 + 25, $inventory2->fresh()->quantity, 'Unshipped item must be returned to warehouse');

        // Shipped item (40 PCS) must NOT be restored — goods are in transit
        $this->assertEquals(100, $this->inventory->fresh()->quantity, 'Shipped item must NOT be restored to warehouse');

        $order->refresh();
        $details = $order->payment_details;

        // CRITICAL: inventory_partially_restored must be true
        $this->assertTrue(!empty($details['inventory_partially_restored']),
            'inventory_partially_restored must be set after partial cancellation');

        // CRITICAL: inventory_restored must NOT be true — shipped goods still need a certified return
        $this->assertEmpty($details['inventory_restored'] ?? null,
            'inventory_restored must NOT be set when shipped items remain outstanding');

        // CRITICAL: inventory_decremented must remain true — shipped goods are still unaccounted
        $this->assertTrue(!empty($details['inventory_decremented']),
            'inventory_decremented must remain true when shipped items are still outstanding');

        // restored_item_ids must contain item2's ID only
        $this->assertContains($item2->id, $details['restored_item_ids'] ?? [],
            'restored_item_ids must include the unshipped item ID');
        $this->assertNotContains($item1->id, $details['restored_item_ids'] ?? [],
            'restored_item_ids must NOT include the shipped item ID');

        $this->assertEquals(1, $details['skipped_shipped_items_count'] ?? 0,
            'skipped_shipped_items_count must reflect the one skipped shipped item');
    }

    /**
     * Scenario 10: Real HTTP administrative physical-return workflow for partially cancelled orders.
     * Replaces direct model calls with end-to-end HTTP feature testing against /api/v1/admin/orders/{id}/return.
     *
     * Tests all 12 mandatory steps:
     * 1. Create a mixed shipped/unshipped order.
     * 2. Cancel the order using the existing admin endpoint.
     * 3. Verify that only unshipped quantities are restored.
     * 4. Confirm that the order enters partial-restoration state.
     * 5. Attempt the physical-return workflow without authorization.
     * 6. Confirm the request is rejected (403/401).
     * 7. Attempt certification without explicit physical receipt confirmation.
     * 8. Confirm the request is rejected (422).
     * 9. Submit a valid authorized physical-return certification.
     * 10. Confirm only outstanding shipped quantities are restored.
     * 11. Confirm previously restored quantities are not added twice.
     * 12. Confirm the complete inventory reconciliation state and audit trail.
     */
    public function test_scenario_10_physical_return_after_partial_restoration_completes_full_restoration(): void
    {
        $variant2 = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-GRY-XL',
            'title' => 'Grey / XL',
            'size' => 'XL',
            'color' => 'Grey',
            'stock' => 50,
        ]);

        $inventory2 = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 50,
        ]);

        // Step 1: Create a mixed shipped/unshipped order
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'processing',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0010',
            'shipping_name' => 'Full Return Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        // Item 1: shipped (40 PCS in transit)
        $item1 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 40,
            'unit_price' => 4.00,
            'line_total' => 160.00,
            'fulfillment_status' => 'shipped',
        ]);

        // Item 2: unshipped (25 PCS in warehouse)
        $item2 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'product_name' => $this->product->name,
            'quantity' => 25,
            'unit_price' => 4.00,
            'line_total' => 100.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $inv1Initial = $this->inventory->fresh()->quantity; // 100
        $inv2Initial = $inventory2->fresh()->quantity;       // 50

        // Step 2: Cancel order using the existing admin endpoint
        $cancelResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Customer cancelled remaining portion of partially shipped order',
            ]);
        $cancelResponse->assertStatus(200);

        // Step 3: Verify that only unshipped quantities are restored
        $this->assertEquals($inv2Initial + 25, $inventory2->fresh()->quantity, 'Unshipped item (25 PCS) must be restored');
        $this->assertEquals($inv1Initial, $this->inventory->fresh()->quantity, 'Shipped item (40 PCS) must NOT be restored yet');

        // Step 4: Confirm that the order enters partial-restoration state
        $order->refresh();
        $details = $order->payment_details;
        $this->assertTrue(!empty($details['inventory_partially_restored']), 'Order must have inventory_partially_restored = true');
        $this->assertTrue(!empty($details['inventory_decremented']), 'inventory_decremented must remain true');
        $this->assertEmpty($details['inventory_restored'] ?? null, 'inventory_restored must be empty');
        $this->assertEquals([$item2->id], $details['restored_item_ids']);

        // Step 5: Attempt the physical-return workflow without authorization
        $unauthorizedResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/return", [
                'reason' => 'Customer trying to trigger return',
                'confirm_physical_receipt' => true,
            ]);

        // Step 6: Confirm the request is rejected
        $this->assertContains($unauthorizedResponse->status(), [401, 403], 'Unauthorized user must be rejected');

        // Step 7: Attempt certification without explicit physical receipt confirmation
        $unconfirmedResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/return", [
                'reason' => 'Goods reported at port',
                'confirm_physical_receipt' => false,
            ]);

        // Step 8: Confirm the request is rejected
        $unconfirmedResponse->assertStatus(422);

        // Step 9: Submit a valid authorized physical-return certification
        $certifyResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/return", [
                'reason' => 'Returned shipment physically received and inspected at warehouse dock',
                'confirm_physical_receipt' => true,
                'inventory_disposition' => 'restock_sellable',
            ]);
        $certifyResponse->assertStatus(200);

        // Step 10: Confirm only outstanding shipped quantities are restored
        $this->assertEquals($inv1Initial + 40, $this->inventory->fresh()->quantity, 'Outstanding shipped item (40 PCS) must now be restored');

        // Step 11: Confirm previously restored quantities are not added twice
        $this->assertEquals($inv2Initial + 25, $inventory2->fresh()->quantity, 'Previously restored item (25 PCS) must not be restored twice');

        // Step 12: Confirm the complete inventory reconciliation state and audit trail
        $order->refresh();
        $finalDetails = $order->payment_details;
        $this->assertTrue(!empty($finalDetails['inventory_restored']), 'inventory_restored must be true');
        $this->assertFalse(!empty($finalDetails['inventory_decremented']), 'inventory_decremented must be false');
        $this->assertEmpty($finalDetails['inventory_partially_restored'] ?? null, 'inventory_partially_restored must be cleared');
        $this->assertTrue(!empty($finalDetails['physical_return_confirmed']), 'physical_return_confirmed must be true');
        $this->assertEquals('restock_sellable', $finalDetails['inventory_disposition'] ?? null);
        $this->assertEquals('cancelled', $order->status, 'Order status must preserve original cancelled status');
        $this->assertEquals('returned', $order->fulfillment_status, 'Order fulfillment status must be returned');

        // Verify child items marked returned
        $this->assertEquals('returned', $item1->fresh()->fulfillment_status);

        // Verify audit event
        $statusEvent = OrderStatusEvent::where('order_id', $order->id)
            ->where('event_type', 'physical_return_certified')
            ->first();
        $this->assertNotNull($statusEvent, 'physical_return_certified event must be logged');

        // Verify AdminInventoryAdjustment record for item 1 (+40)
        $adjustment = AdminInventoryAdjustment::where('inventory_id', $this->inventory->id)
            ->where('adjustment_amount', 40)
            ->first();
        $this->assertNotNull($adjustment, 'AdminInventoryAdjustment for +40 must be created');
    }

    /**
     * Scenario 11: Partial restoration idempotency — calling restoreInventory again after
     * partial restoration does NOT double-restore already-restored items, but correctly
     * restores newly eligible items.
     *
     * Simulates: First call restores item2 (unfulfilled). Second call with item1 now delivered
     * and $isDeliveredReturn = true restores item1 and merges restored_item_ids.
     */
    public function test_scenario_11_partial_restoration_does_not_double_restore_already_restored_items(): void
    {
        $variant2 = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-BLK-M',
            'title' => 'Black / M',
            'size' => 'M',
            'color' => 'Black',
            'stock' => 70,
        ]);

        $inventory2 = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 70,
        ]);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'processing',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0011',
            'shipping_name' => 'Idempotent Partial Return Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        // Item 1: shipped
        $item1 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 35,
            'unit_price' => 4.00,
            'line_total' => 140.00,
            'fulfillment_status' => 'shipped',
        ]);

        // Item 2: unfulfilled (still in warehouse)
        $item2 = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'product_name' => $this->product->name,
            'quantity' => 15,
            'unit_price' => 4.00,
            'line_total' => 60.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $inv1Before = $this->inventory->fresh()->quantity;  // 100
        $inv2Before = $inventory2->fresh()->quantity;        // 70

        // === FIRST CALL: Partial restoration (item2 unfulfilled restored, item1 shipped skipped) ===
        $result1 = $order->restoreInventory($this->orderAdmin->id, "Partial cancellation call 1");
        $this->assertTrue($result1);

        // item2 (15 PCS) restored
        $this->assertEquals($inv2Before + 15, $inventory2->fresh()->quantity);
        // item1 (shipped) NOT restored
        $this->assertEquals($inv1Before, $this->inventory->fresh()->quantity);

        $order->refresh();
        $this->assertTrue(!empty($order->payment_details['inventory_partially_restored']));
        $this->assertEmpty($order->payment_details['inventory_restored'] ?? null);
        $this->assertContains($item2->id, $order->payment_details['restored_item_ids'] ?? []);

        // === SECOND CALL: Idempotent — same non-delivered call must return false (all remaining are shipped) ===
        $result2 = $order->restoreInventory($this->orderAdmin->id, "Duplicate partial cancellation call");
        $this->assertFalse($result2, 'Second non-certified call with all remaining items shipped must return false');

        // No double-restore occurred
        $this->assertEquals($inv2Before + 15, $inventory2->fresh()->quantity);
        $this->assertEquals($inv1Before, $this->inventory->fresh()->quantity);

        // === THIRD CALL: Certified Super Admin physical return — restores the shipped item ===
        $result3 = $order->restoreInventory($this->superAdmin->id,
            "Physical return certified for remaining shipped goods", true);
        $this->assertTrue($result3, 'Certified delivered return must succeed');

        // item1 (35 PCS) now restored
        $this->assertEquals($inv1Before + 35, $this->inventory->fresh()->quantity);
        // item2 must NOT be double-restored
        $this->assertEquals($inv2Before + 15, $inventory2->fresh()->quantity);

        $order->refresh();
        $this->assertTrue(!empty($order->payment_details['inventory_restored']));
        $this->assertFalse(!empty($order->payment_details['inventory_decremented']));
    }

    /**
     * Scenario 12: End-to-end API repurchase proof.
     * Genuine cancellation-to-cart-to-new-order flow via HTTP:
     *   1. Decrement inventory (simulate payment approval).
     *   2. Cancel order via admin API.
     *   3. Verify stock restored.
     *   4. Add to cart via POST /api/v1/cart.
     *   5. Validate checkout.
     *   6. Create new order via POST /api/v1/orders.
     *   7. Assert new order created with correct quantity and price.
     */
    public function test_scenario_12_end_to_end_api_cancellation_and_repurchase(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0012',
            'shipping_name' => 'E2E Repurchase Buyer',
            'shipping_address1' => '55 Commerce Road',
            'shipping_city' => 'Dhaka',
            'shipping_country_code' => 'BD',
            'subtotal' => 200.00,
            'total_amount' => 200.00,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 50,
            'unit_price' => 4.00,
            'line_total' => 200.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // Step 1: Decrement inventory (payment approved)
        $order->decrementInventory($this->superAdmin->id, "Payment approved for Order #{$order->order_number}");

        $this->assertEquals(50, $this->inventory->fresh()->quantity);
        $this->assertEquals(50, $this->variant->fresh()->stock);

        // Step 2: Cancel via admin API
        $cancelResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'E2E test cancellation for repurchase proof',
            ]);

        $cancelResponse->assertStatus(200);

        // Step 3: Verify full stock restored
        $this->assertEquals(100, $this->inventory->fresh()->quantity);
        $this->assertEquals(100, $this->variant->fresh()->stock);
        $this->assertEquals(100, $this->product->fresh()->stock);
        $this->assertFalse((bool) $this->product->fresh()->is_sold_out);

        $order->refresh();
        $this->assertTrue(!empty($order->payment_details['inventory_restored']),
            'inventory_restored must be true after full cancellation');
        $this->assertFalse(!empty($order->payment_details['inventory_decremented']),
            'inventory_decremented must be false after full restoration');

        // Step 4: Add to cart via POST /api/v1/cart
        $cartResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/cart', [
                'product_id' => $this->product->id,
                'product_variant_id' => $this->variant->id,
                'quantity' => 50,
            ]);

        // Cart add must succeed (2xx)
        $this->assertContains($cartResponse->status(), [200, 201],
            "Cart add must succeed after stock restoration. Got: {$cartResponse->status()}. Body: {$cartResponse->content()}");

        // Step 5: Validate checkout
        $checkoutValidateResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/checkout/validate', [
                'shipping_country_code' => 'BD',
                'shipping_delivery_mode' => 'fob',
                'items' => [
                    [
                        'product_id' => $this->product->id,
                        'product_variant_id' => $this->variant->id,
                        'quantity' => 50,
                    ],
                ],
            ]);

        $checkoutValidateResponse->assertStatus(200);

        // Step 6: Create new order via POST /api/v1/orders
        $newOrderResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', [
                'items' => [
                    [
                        'product_id' => $this->product->id,
                        'product_variant_id' => $this->variant->id,
                        'quantity' => 50,
                        'unit_price' => 4.00,
                        'line_total' => 200.00,
                        'product_name' => $this->product->name,
                    ],
                ],
                'shipping_name' => 'E2E Repurchase Buyer',
                'shipping_address1' => '55 Commerce Road',
                'shipping_city' => 'Dhaka',
                'shipping_country_code' => 'BD',
                'shipping_postal_code' => '1230',
                'subtotal' => 200.00,
                'total_amount' => 200.00,
                'currency' => 'USD',
                'shipping_delivery_mode' => 'fob',
                'payment_method' => 'bank_transfer', // bank_transfer is NOT auto-decremented on order creation
            ]);

        // Step 7: Assert new order created
        $this->assertContains($newOrderResponse->status(), [200, 201],
            "New order creation must succeed after stock restoration. Got: {$newOrderResponse->status()}. Body: {$newOrderResponse->content()}");

        $newOrderData = $newOrderResponse->json();
        $newOrder = Order::find($newOrderData['data']['id'] ?? $newOrderData['id'] ?? null);

        $this->assertNotNull($newOrder, 'New order must be persisted in the database');
        $this->assertEquals($this->customer->id, $newOrder->user_id);
        $this->assertNotEquals($order->id, $newOrder->id, 'New order must be a distinct order from the cancelled one');

        // Inventory must NOT be decremented yet (payment not yet approved)
        $this->assertEquals(100, $this->inventory->fresh()->quantity,
            'Inventory must not be decremented until payment is approved for the new order');

        // No duplicate stock deduction
        $this->assertEquals(100, $this->variant->fresh()->stock,
            'Variant stock must not be changed until new order payment is approved');
    }

    /**
     * Scenario 13: Reopening protection for partially restored cancelled orders.
     *
     * 1. Fully restored order can be reopened with correct stock reservation.
     * 2. Partially restored order with shipped goods outstanding cannot be reopened.
     * 3. No inventory quantities change when the partial reopen is rejected.
     */
    public function test_scenario_13_reopening_protection_for_partially_restored_orders(): void
    {
        $variant2 = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'PMB-RDY-BLU-L',
            'title' => 'Blue / L',
            'size' => 'L',
            'color' => 'Blue',
            'stock' => 80,
        ]);

        $inventory2 = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 80,
        ]);

        // Part A: Partially restored order with shipped goods outstanding
        $partialOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0013-PARTIAL',
            'shipping_name' => 'Partial Reopen Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_partially_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        $shippedItem = OrderItem::create([
            'order_id' => $partialOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 30,
            'unit_price' => 4.00,
            'line_total' => 120.00,
            'fulfillment_status' => 'shipped',
        ]);

        $restoredItem = OrderItem::create([
            'order_id' => $partialOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $variant2->id,
            'product_name' => $this->product->name,
            'quantity' => 20,
            'unit_price' => 4.00,
            'line_total' => 80.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $details = $partialOrder->payment_details;
        $details['restored_item_ids'] = [$restoredItem->id];
        $partialOrder->payment_details = $details;
        $partialOrder->save();

        $inv1Before = $this->inventory->fresh()->quantity; // 100
        $inv2Before = $inventory2->fresh()->quantity;      // 80

        // Attempt 1: Reopen via POST /api/v1/admin/orders/{id}/reopen
        $reopenResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$partialOrder->id}/reopen", [
                'reason' => 'Attempting to reopen partially restored order',
            ]);

        $reopenResponse->assertStatus(422);
        $this->assertStringContainsString('partially reconciled inventory', $reopenResponse->json('message'));

        // Attempt 2: Reopen via PATCH /api/v1/admin/orders/{id}/status with status: 'pending'
        $statusReopenResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$partialOrder->id}/status", [
                'status' => 'pending',
                'note' => 'Attempting status update reopen on partially restored order',
            ]);

        $statusReopenResponse->assertStatus(422);
        $this->assertStringContainsString('partially reconciled inventory', $statusReopenResponse->json('message'));

        // Requirement 3: No inventory quantities change when the partial reopen is rejected
        $this->assertEquals($inv1Before, $this->inventory->fresh()->quantity, 'Inventory 1 must not change on rejected reopen');
        $this->assertEquals($inv2Before, $inventory2->fresh()->quantity, 'Inventory 2 must not change on rejected reopen');

        $partialOrder->refresh();
        $this->assertEquals('cancelled', $partialOrder->status, 'Order status must remain cancelled');

        // Part B: Fully restored order CAN be reopened with correct stock reservation
        $fullyRestoredOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'cancelled',
            'payment_status' => 'pending',
            'order_number' => 'ORD-TEST-0013-FULL',
            'shipping_name' => 'Fully Restored Reopen Client',
            'payment_details' => [
                'inventory_decremented' => false,
                'inventory_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $fullyRestoredOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 15,
            'unit_price' => 4.00,
            'line_total' => 60.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $invBeforeFullReopen = $this->inventory->fresh()->quantity; // 100

        $fullReopenResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$fullyRestoredOrder->id}/reopen", [
                'reason' => 'Customer confirmed commercial wire slip, reopening order',
            ]);

        $fullReopenResponse->assertStatus(200);

        // Inventory must be re-reserved (-15)
        $this->assertEquals($invBeforeFullReopen - 15, $this->inventory->fresh()->quantity);

        $fullyRestoredOrder->refresh();
        $this->assertEquals('pending', $fullyRestoredOrder->status);
        $this->assertEquals('unfulfilled', $fullyRestoredOrder->fulfillment_status);
        $this->assertTrue(!empty($fullyRestoredOrder->payment_details['reopened_at']));
    }

    /**
     * Scenario 14: Reopening fully reconciled returns and duplicate deduction prevention.
     *
     * 4. A fully reconciled order follows the appropriate existing reopening policy.
     * 5. Repeated reopening attempts do not duplicate inventory deductions.
     */
    public function test_scenario_14_fully_reconciled_return_reopen_prevention_and_idempotency(): void
    {
        // Order that was cancelled, had shipped goods, and completed physical return certification
        $reconciledOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'returned',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0014',
            'shipping_name' => 'Reconciled Return Client',
            'payment_details' => [
                'inventory_decremented' => false,
                'inventory_restored' => true,
                'physical_return_confirmed' => true,
                'delivered_return_confirmed' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $reconciledOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 20,
            'unit_price' => 4.00,
            'line_total' => 80.00,
            'fulfillment_status' => 'returned',
        ]);

        $invBefore = $this->inventory->fresh()->quantity;

        // Reopening an order that has physical_return_confirmed or delivered_return_confirmed must be rejected (422)
        $reopenResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$reconciledOrder->id}/reopen", [
                'reason' => 'Attempting to reopen certified returned order',
            ]);

        $reopenResponse->assertStatus(422);
        $this->assertStringContainsString('Delivered or returned orders cannot be reopened', $reopenResponse->json('message'));

        // Inventory must remain unchanged
        $this->assertEquals($invBefore, $this->inventory->fresh()->quantity);

        // Now test requirement 5: Repeated reopening attempts do not duplicate inventory deductions
        // Using an active pending order that was already reopened
        $pendingOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'pending',
            'order_number' => 'ORD-TEST-0014-PENDING',
            'shipping_name' => 'Pending Client',
            'payment_details' => [
                'inventory_decremented' => true, // Already decremented
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $pendingOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 10,
            'unit_price' => 4.00,
            'line_total' => 40.00,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $invBeforeSecondReopen = $this->inventory->fresh()->quantity;

        // Reopen attempt on already pending order must fail with 422 (Only cancelled orders can be reopened)
        $secondReopenResponse = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$pendingOrder->id}/reopen", [
                'reason' => 'Reopening again',
            ]);

        $secondReopenResponse->assertStatus(422);
        $this->assertEquals($invBeforeSecondReopen, $this->inventory->fresh()->quantity, 'Inventory must not be deducted twice');
    }

    /**
     * Scenario 15: Physical return with quarantine or inspection disposition does not inflate sellable stock.
     */
    public function test_scenario_15_physical_return_quarantine_disposition_does_not_inflate_sellable_stock(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0015',
            'shipping_name' => 'Quarantine Return Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_partially_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
                'restored_item_ids' => [99999], // Dummy unshipped item already restored
            ],
        ]);

        $shippedItem = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 30,
            'unit_price' => 4.00,
            'line_total' => 120.00,
            'fulfillment_status' => 'shipped',
        ]);

        $invBefore = $this->inventory->fresh()->quantity; // 100

        // Submit physical return certification with quarantine disposition via dedicated endpoint alias
        $response = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/physical-return", [
                'reason' => 'Goods arrived water-damaged during ocean transit, held in quarantine',
                'confirm_physical_receipt' => true,
                'inventory_disposition' => 'quarantine_damaged',
            ]);

        $response->assertStatus(200);

        // Sellable inventory must NOT increase (+0, not +30)
        $this->assertEquals($invBefore, $this->inventory->fresh()->quantity, 'Quarantined goods must not be added to sellable stock');

        // Audit adjustment record must exist with adjustment_amount = 0
        $adjustment = AdminInventoryAdjustment::where('inventory_id', $this->inventory->id)
            ->where('reason', 'like', '%quarantine_damaged%')
            ->first();
        $this->assertNotNull($adjustment, 'Quarantine inventory adjustment record must be logged');
        $this->assertEquals(0, $adjustment->adjustment_amount);

        $order->refresh();
        $this->assertEquals('quarantine_damaged', $order->payment_details['inventory_disposition'] ?? null);
        $this->assertTrue(!empty($order->payment_details['physical_return_confirmed']));
        $this->assertEmpty($order->payment_details['inventory_partially_restored'] ?? null);

        $quarantineLedger = $order->payment_details['quarantine_ledger'] ?? [];
        $this->assertNotEmpty($quarantineLedger, 'Quarantine ledger entries must be preserved in payment details');
        $this->assertEquals($this->product->id, $quarantineLedger[0]['product_id']);
        $this->assertEquals($this->variant->id, $quarantineLedger[0]['product_variant_id']);
        $this->assertEquals(30, $quarantineLedger[0]['quantity']);
        $this->assertEquals('quarantine_damaged', $quarantineLedger[0]['disposition']);

        // Also test inspection_pending disposition on another partially restored order
        $order2 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0015-INSPECT',
            'shipping_name' => 'Inspection Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_partially_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        OrderItem::create([
            'order_id' => $order2->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 15,
            'unit_price' => 4.00,
            'line_total' => 60.00,
            'fulfillment_status' => 'shipped',
        ]);

        $invBeforeInspect = $this->inventory->fresh()->quantity;

        $responseInspect = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order2->id}/return", [
                'reason' => 'Goods returned for technical quality inspection',
                'confirm_physical_receipt' => true,
                'inventory_disposition' => 'inspection_pending',
            ]);

        $responseInspect->assertStatus(200);

        // Sellable inventory must NOT increase (+0, not +15)
        $this->assertEquals($invBeforeInspect, $this->inventory->fresh()->quantity, 'Inspection-pending goods must not be added to sellable stock');

        $order2->refresh();
        $this->assertEquals('inspection_pending', $order2->payment_details['inventory_disposition'] ?? null);
        $this->assertTrue(!empty($order2->payment_details['physical_return_confirmed']));
    }

    /**
     * Scenario 16: Repeated physical return certification is strictly idempotent.
     */
    public function test_scenario_16_repeated_physical_return_certification_is_strictly_idempotent(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'cancelled',
            'fulfillment_status' => 'partially_shipped',
            'payment_status' => 'paid',
            'order_number' => 'ORD-TEST-0016',
            'shipping_name' => 'Idempotent Return Client',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_partially_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        $item = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 20,
            'unit_price' => 4.00,
            'line_total' => 80.00,
            'fulfillment_status' => 'shipped',
        ]);

        $invBefore = $this->inventory->fresh()->quantity;

        // First certification: restores 20 PCS to warehouse
        $response1 = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/return", [
                'reason' => 'First return certification call',
                'confirm_physical_receipt' => true,
                'inventory_disposition' => 'restock_sellable',
            ]);
        $response1->assertStatus(200);

        $this->assertEquals($invBefore + 20, $this->inventory->fresh()->quantity);

        // Second certification: repeated request must be an idempotent no-op
        $response2 = $this->actingAs($this->orderAdmin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/return", [
                'reason' => 'Repeated return certification call',
                'confirm_physical_receipt' => true,
                'inventory_disposition' => 'restock_sellable',
            ]);
        $response2->assertStatus(200);

        // Inventory must NOT increase again
        $this->assertEquals($invBefore + 20, $this->inventory->fresh()->quantity, 'Second call must not duplicate stock restoration');
    }
}
