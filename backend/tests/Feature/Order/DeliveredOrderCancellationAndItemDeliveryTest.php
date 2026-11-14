<?php

namespace Tests\Feature\Order;

use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class DeliveredOrderCancellationAndItemDeliveryTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $superAdmin;
    protected User $regularAdmin;
    protected Warehouse $warehouse;
    protected Product $productA;
    protected Product $productB;
    protected ProductVariant $variantA;
    protected ProductVariant $variantB;
    protected Inventory $inventoryA;
    protected Inventory $inventoryB;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'client@global-apparel.com',
        ]);

        $this->superAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'name' => 'Super Administrator',
            'email' => 'superadmin@ayaanclothing.com',
        ]);

        $this->regularAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => false,
            'name' => 'Operations Officer',
            'email' => 'operations@ayaanclothing.com',
            'status' => 'active',
        ]);

        $permissions = [
            'order.view' => ['name' => 'View Orders', 'module' => 'Orders', 'action' => 'view'],
            'order.update_status' => ['name' => 'Update Status', 'module' => 'Orders', 'action' => 'update_status'],
            'order.update_fulfillment' => ['name' => 'Update Fulfillment', 'module' => 'Orders', 'action' => 'update_fulfillment'],
        ];

        $permissionIds = [];
        foreach ($permissions as $slug => $data) {
            $p = Permission::firstOrCreate(['slug' => $slug], array_merge($data, ['is_system' => true]));
            $permissionIds[] = $p->id;
        }

        $opsRole = Role::firstOrCreate(
            ['slug' => 'operations_manager'],
            ['name' => 'Operations Manager', 'description' => 'Operations Officer Role', 'is_system' => false]
        );
        $opsRole->permissions()->sync($permissionIds);
        $this->regularAdmin->rbacRoles()->attach($opsRole->id);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-MAIN-01'],
            [
                'name' => 'Central Hub Warehouse',
                'address' => 'Plot #12, Road #4, Sector #3, Uttara',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
            ]
        );

        $this->productA = Product::factory()->create([
            'name' => 'Export Poplin Garment Shirt',
            'moq' => 10,
            'stock' => 500,
            'is_sold_out' => false,
        ]);

        $this->variantA = ProductVariant::factory()->create([
            'product_id' => $this->productA->id,
            'sku' => 'EXP-POP-SHT-WHT-M',
            'title' => 'White / M',
            'size' => 'M',
            'color' => 'White',
            'stock' => 250,
        ]);

        $this->inventoryA = Inventory::create([
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 250,
        ]);

        $this->productB = Product::factory()->create([
            'name' => 'Cotton Chino Pant',
            'moq' => 10,
            'stock' => 400,
            'is_sold_out' => false,
        ]);

        $this->variantB = ProductVariant::factory()->create([
            'product_id' => $this->productB->id,
            'sku' => 'CHN-PNT-NVY-32',
            'title' => 'Navy / 32',
            'size' => '32',
            'color' => 'Navy',
            'stock' => 200,
        ]);

        $this->inventoryB = Inventory::create([
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 200,
        ]);
    }

    /**
     * Requirement A: Non-super admin cannot cancel a delivered order.
     */
    public function test_regular_admin_cannot_cancel_delivered_order(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => [
                'inventory_decremented' => true,
            ],
        ]);

        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Defective lot return requested by client',
                'confirm_physical_receipt' => true,
            ]);

        $response->assertStatus(403);
        $order->refresh();
        $this->assertEquals('delivered', $order->status);
    }

    /**
     * Requirement A: Super Admin must provide confirm_physical_receipt to cancel a delivered order.
     */
    public function test_super_admin_delivered_cancellation_requires_physical_receipt_confirmation(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => [
                'inventory_decremented' => true,
            ],
        ]);

        // Attempt without confirm_physical_receipt
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Defective lot return requested by client',
                'confirm_physical_receipt' => false,
            ]);

        $response->assertStatus(422);
        $order->refresh();
        $this->assertEquals('delivered', $order->status);
    }

    /**
     * Requirement A: Super Admin can cancel delivered order with confirmation and restore inventory.
     */
    public function test_super_admin_can_cancel_delivered_order_and_restore_inventory(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => [
                'inventory_decremented' => true,
            ],
        ]);

        $itemA = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 50,
            'unit_price' => 20,
            'line_total' => 1000,
            'fulfillment_status' => 'delivered',
        ]);

        $itemB = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'quantity' => 30,
            'unit_price' => 30,
            'line_total' => 900,
            'fulfillment_status' => 'delivered',
        ]);

        $initialProductStockA = $this->productA->stock;
        $initialVariantStockA = $this->variantA->stock;
        $initialWarehouseStockA = $this->inventoryA->quantity;

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Client returned order after physical inspection at warehouse',
                'confirm_physical_receipt' => true,
            ]);

        $response->assertOk();
        $order->refresh();
        $this->assertEquals('cancelled', $order->status);
        $this->assertTrue($order->payment_details['inventory_restored'] ?? false);
        $this->assertTrue($order->payment_details['delivered_return_confirmed'] ?? false);

        // Verify stock restored
        $this->productA->refresh();
        $this->variantA->refresh();
        $this->inventoryA->refresh();

        $this->assertEquals($initialProductStockA + 50, $this->productA->stock);
        $this->assertEquals($initialVariantStockA + 50, $this->variantA->stock);
        $this->assertEquals($initialWarehouseStockA + 50, $this->inventoryA->quantity);
    }

    /**
     * Requirement A (Adversarial): Direct deletion of delivered order must be strictly blocked.
     */
    public function test_delivered_order_cannot_be_deleted_directly_bypassing_super_admin(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
        ]);

        try {
            $order->delete();
            $this->fail('Expected DomainException was not thrown on delivered order deletion');
        } catch (\DomainException $e) {
            $this->assertStringContainsString('cannot be deleted', $e->getMessage());
        }

        // Ensure record still exists
        $this->assertDatabaseHas('orders', ['id' => $order->id]);
    }

    /**
     * Requirement B (Adversarial): Unshipped item cannot be marked Delivered.
     */
    public function test_unshipped_item_cannot_be_marked_delivered(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $item = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 20,
            'fulfillment_status' => 'unfulfilled', // Unshipped
        ]);

        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery", [
                'note' => 'Premature delivery attempt',
            ]);

        $response->assertStatus(422);
        $item->refresh();
        $this->assertEquals('unfulfilled', $item->fulfillment_status);
    }

    /**
     * Requirement B: Deliver individual order line item and verify parent partial state.
     */
    public function test_deliver_individual_item_sets_partial_fulfillment_and_preserves_shipped_status(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $item1 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 40,
            'fulfillment_status' => 'shipped',
        ]);

        $item2 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'quantity' => 60,
            'fulfillment_status' => 'shipped',
        ]);

        // Deliver item 1
        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item1->id}/delivery", [
                'note' => 'Parcel 1 delivered via DHL Express',
            ]);

        $response->assertOk();

        $item1->refresh();
        $this->assertEquals('delivered', $item1->fulfillment_status);
        $this->assertNotNull($item1->delivered_at);
        $this->assertEquals($this->regularAdmin->id, $item1->delivered_by_admin_id);

        $order->refresh();
        $this->assertEquals('partial', $order->fulfillment_status);
        $this->assertEquals('shipped', $order->status);
        $this->assertEquals('ON_SHIPMENT', $order->customer_status);

        // Check delivery summary (both styles and units)
        $summary = $order->delivery_summary;
        $this->assertEquals(2, $summary['total_items']);
        $this->assertEquals(1, $summary['delivered_items']);
        $this->assertEquals(1, $summary['remaining_items']);
        $this->assertEquals(100, $summary['total_units']);
        $this->assertEquals(40, $summary['delivered_units']);
        $this->assertEquals(60, $summary['remaining_units']);
        $this->assertTrue($summary['is_partially_delivered']);
        $this->assertFalse($summary['all_delivered']);
    }

    /**
     * Requirement B: When all items are delivered, parent order auto-transitions to delivered.
     */
    public function test_when_all_items_delivered_parent_order_transitions_to_delivered(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'partial',
            'payment_status' => 'paid',
        ]);

        $item1 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 40,
            'fulfillment_status' => 'delivered',
            'delivered_at' => now(),
        ]);

        $item2 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'quantity' => 60,
            'fulfillment_status' => 'shipped',
        ]);

        // Deliver the remaining item
        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item2->id}/delivery", [
                'note' => 'Parcel 2 delivered via DHL Express - all consignments completed',
            ]);

        $response->assertOk();

        $item2->refresh();
        $this->assertEquals('delivered', $item2->fulfillment_status);
        $this->assertNotNull($item2->delivered_at);

        $order->refresh();
        $this->assertEquals('delivered', $order->fulfillment_status);
        $this->assertEquals('delivered', $order->status);
        $this->assertEquals('DELIVERED', $order->customer_status);

        $summary = $order->delivery_summary;
        $this->assertEquals(2, $summary['total_items']);
        $this->assertEquals(2, $summary['delivered_items']);
        $this->assertEquals(0, $summary['remaining_items']);
        $this->assertEquals(100, $summary['total_units']);
        $this->assertEquals(100, $summary['delivered_units']);
        $this->assertEquals(0, $summary['remaining_units']);
        $this->assertFalse($summary['is_partially_delivered']);
        $this->assertTrue($summary['all_delivered']);
    }

    /**
     * Requirement B (Adversarial): Updating parent order to shipped synchronizes unfulfilled items to shipped.
     */
    public function test_updating_parent_to_shipped_synchronizes_unfulfilled_items(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
        ]);

        $itemA = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 50,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $itemB = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'quantity' => 50,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'shipped',
                'note' => 'Consignment dispatched via air cargo',
            ]);

        $response->assertOk();
        $itemA->refresh();
        $itemB->refresh();
        $this->assertEquals('shipped', $itemA->fulfillment_status);
        $this->assertEquals('shipped', $itemB->fulfillment_status);
    }

    /**
     * Section 5: Customer cannot cancel a delivered order.
     */
    public function test_customer_cannot_cancel_delivered_order(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/cancel", [
                'reason' => 'Customer trying to cancel after delivery',
            ]);

        $response->assertStatus(422);
        $order->refresh();
        $this->assertEquals('delivered', $order->status);
    }

    /**
     * Section 5: Delivered cancellation without reason is rejected.
     */
    public function test_delivered_cancellation_without_reason_is_rejected(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'confirm_physical_receipt' => true,
                'reason' => '',
            ]);

        $response->assertStatus(422);
        $order->refresh();
        $this->assertEquals('delivered', $order->status);
    }

    /**
     * Section 5: Inventory is unchanged when physical receipt is not confirmed.
     */
    public function test_inventory_is_unchanged_when_physical_receipt_is_not_confirmed(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => ['inventory_decremented' => true],
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 20,
            'fulfillment_status' => 'delivered',
        ]);

        $initialProductStock = $this->productA->stock;
        $initialVariantStock = $this->variantA->stock;
        $initialWarehouseStock = $this->inventoryA->quantity;

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Testing missing physical receipt',
                'confirm_physical_receipt' => false,
            ]);

        $response->assertStatus(422);

        $this->assertEquals($initialProductStock, $this->productA->fresh()->stock);
        $this->assertEquals($initialVariantStock, $this->variantA->fresh()->stock);
        $this->assertEquals($initialWarehouseStock, $this->inventoryA->fresh()->quantity);
    }

    /**
     * Section 5: Wholesale package_breakdown allocations restored correctly to warehouse with admin adjustment.
     */
    public function test_delivered_cancellation_restores_wholesale_package_allocations_correctly(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => ['inventory_decremented' => true],
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => null,
            'product_name' => $this->productA->name,
            'quantity' => 100,
            'unit_price' => 25.00,
            'line_total' => 2500.00,
            'fulfillment_status' => 'delivered',
            'package_breakdown' => [
                ['product_variant_id' => $this->variantA->id, 'size' => 'M', 'color' => 'White', 'quantity' => 40],
                ['product_variant_id' => $this->variantB->id, 'size' => '32', 'color' => 'Navy', 'quantity' => 60],
            ],
        ]);

        $initialVariantA = $this->variantA->stock;
        $initialVariantB = $this->variantB->stock;
        $initialInvA = $this->inventoryA->quantity;
        $initialInvB = $this->inventoryB->quantity;

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Wholesale package carton returned after customs rejection',
                'confirm_physical_receipt' => true,
            ]);

        $response->assertOk();

        $this->assertEquals($initialVariantA + 40, $this->variantA->fresh()->stock);
        $this->assertEquals($initialVariantB + 60, $this->variantB->fresh()->stock);
        $this->assertEquals($initialInvA + 40, $this->inventoryA->fresh()->quantity);
        $this->assertEquals($initialInvB + 60, $this->inventoryB->fresh()->quantity);

        // Verify AdminInventoryAdjustment audit records
        $adjustments = \App\Models\AdminInventoryAdjustment::where('admin_user_id', $this->superAdmin->id)
            ->latest('id')
            ->take(2)
            ->get();
        $this->assertNotEmpty($adjustments);
    }

    /**
     * Section 5: Delivered order cancellation does NOT automatically trigger financial refund (decoupled).
     */
    public function test_delivered_cancellation_does_not_automatically_trigger_financial_refund(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => ['inventory_decremented' => true],
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'fulfillment_status' => 'delivered',
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Merchandise returned; pending finance verification for manual credit memo',
                'confirm_physical_receipt' => true,
            ]);

        $response->assertOk();
        $order->refresh();
        $this->assertEquals('cancelled', $order->status);
        $this->assertEquals('paid', $order->payment_status, 'Payment status must remain paid; refunds are decoupled and require explicit financial workflow');
    }

    /**
     * Section 5: Repeated delivered cancellation does NOT duplicate inventory restoration (idempotent).
     */
    public function test_repeated_delivered_cancellation_does_not_restore_stock_twice(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
            'payment_details' => ['inventory_decremented' => true],
        ]);

        OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 15,
            'fulfillment_status' => 'delivered',
        ]);

        // First cancellation restores 15
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'First return call',
                'confirm_physical_receipt' => true,
            ])->assertOk();

        $stockAfterFirst = $this->variantA->fresh()->stock;

        // Second cancellation attempt
        $resSecond = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'reason' => 'Duplicate return call',
                'confirm_physical_receipt' => true,
            ]);

        $resSecond->assertOk();
        $this->assertEquals($stockAfterFirst, $this->variantA->fresh()->stock, 'Stock must not be restored twice');
    }

    /**
     * Section 6: Item belonging to another order is rejected with HTTP 404.
     */
    public function test_item_belonging_to_another_order_is_rejected(): void
    {
        $order1 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $order2 = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $itemOrder2 = OrderItem::factory()->create([
            'order_id' => $order2->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'fulfillment_status' => 'shipped',
        ]);

        // Attempt to deliver Order 2's item via Order 1's route
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order1->id}/items/{$itemOrder2->id}/delivery", [
                'note' => 'Mismatched order item delivery attempt',
            ]);

        $response->assertStatus(404);
        $this->assertEquals('shipped', $itemOrder2->fresh()->fulfillment_status);
    }

    /**
     * Section 6: Repeated item delivery is safe and does not modify inventory.
     */
    public function test_repeated_item_delivery_is_safe_and_does_not_deduct_inventory(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $item = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 20,
            'fulfillment_status' => 'shipped',
        ]);

        $stockBefore = $this->variantA->fresh()->stock;

        // Deliver item first time
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery")
            ->assertOk();

        $this->assertEquals('delivered', $item->fresh()->fulfillment_status);
        $this->assertEquals($stockBefore, $this->variantA->fresh()->stock);

        // Deliver item second time (idempotent call)
        $resSecond = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery");

        $resSecond->assertOk();
        $this->assertEquals($stockBefore, $this->variantA->fresh()->stock, 'Inventory must never be deducted or altered on item delivery');
    }

    /**
     * Section 6: Vacuous truth guard - empty order cannot transition to delivered through aggregation.
     */
    public function test_empty_order_cannot_become_delivered_through_vacuous_aggregation(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        // Order has 0 items
        $this->assertEquals(0, $order->items()->count());

        $summary = $order->delivery_summary;
        $this->assertFalse($summary['all_delivered']);
        $this->assertFalse($summary['is_partially_delivered']);
        $this->assertEquals(0, $summary['total_items']);
    }

    /**
     * Section 6 & 7: Customer API reflects updated item delivery statuses and summary metrics.
     */
    public function test_customer_api_reflects_updated_item_delivery_statuses(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $item1 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 30,
            'fulfillment_status' => 'shipped',
        ]);

        $item2 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'quantity' => 50,
            'fulfillment_status' => 'shipped',
        ]);

        // Admin delivers item 1
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item1->id}/delivery")
            ->assertOk();

        // Customer queries order
        $response = $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}");

        $response->assertOk()
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_ON_SHIPMENT)
            ->assertJsonPath('data.delivery_summary.delivered_items', 1)
            ->assertJsonPath('data.delivery_summary.total_items', 2)
            ->assertJsonPath('data.delivery_summary.delivered_units', 30)
            ->assertJsonPath('data.delivery_summary.total_units', 80)
            ->assertJsonPath('data.delivery_summary.is_partially_delivered', true)
            ->assertJsonPath('data.delivery_summary.all_delivered', false);
    }

    /**
     * Section 7: Complete End-to-End Lifecycle Sequence
     *
     * 1. Confirmed multi-item order.
     * 2. Parent transitioned to shipped via API -> items auto-synchronized to 'shipped'.
     * 3. Deliver item 1 -> other items remain 'shipped', parent remains ON_SHIPMENT.
     * 4. Deliver item 2 -> parent auto-transitions to DELIVERED.
     * 5. Customer view reflects DELIVERED.
     */
    public function test_complete_parent_shipment_to_item_deliveries_lifecycle_sequence(): void
    {
        // 1. Confirmed order with 2 items
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
        ]);

        $item1 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 100,
            'fulfillment_status' => 'unfulfilled',
        ]);

        $item2 = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productB->id,
            'product_variant_id' => $this->variantB->id,
            'quantity' => 150,
            'fulfillment_status' => 'unfulfilled',
        ]);

        // 2. Transition parent order to shipped
        $shipResponse = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'shipped',
                'note' => 'Full batch dispatched with freight carrier',
            ]);
        $shipResponse->assertOk();

        $item1->refresh();
        $item2->refresh();
        $this->assertEquals('shipped', $item1->fulfillment_status);
        $this->assertEquals('shipped', $item2->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->fresh()->customer_status);

        // 3. Deliver item 1
        $deliverItem1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item1->id}/delivery", [
                'note' => 'Air cargo pallet 1 arrived at destination',
            ]);
        $deliverItem1->assertOk();

        $item1->refresh();
        $item2->refresh();
        $this->assertEquals('delivered', $item1->fulfillment_status);
        $this->assertEquals('shipped', $item2->fulfillment_status, 'Item 2 must remain shipped');

        $order->refresh();
        $this->assertEquals('shipped', $order->status);
        $this->assertEquals('partial', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->customer_status);

        // 4. Deliver item 2 (last remaining item)
        $deliverItem2 = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item2->id}/delivery", [
                'note' => 'Air cargo pallet 2 arrived at destination - order complete',
            ]);
        $deliverItem2->assertOk();

        $item2->refresh();
        $this->assertEquals('delivered', $item2->fulfillment_status);

        $order->refresh();
        $this->assertEquals('delivered', $order->status);
        $this->assertEquals('delivered', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_DELIVERED, $order->customer_status);

        // 5. Customer view reflects final DELIVERED state
        $customerView = $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}");

        $customerView->assertOk()
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_DELIVERED)
            ->assertJsonPath('data.delivery_summary.all_delivered', true)
            ->assertJsonPath('data.delivery_summary.is_partially_delivered', false)
            ->assertJsonPath('data.delivery_summary.delivered_lines', 2)
            ->assertJsonPath('data.delivery_summary.delivered_units', 250);
    }

    /**
     * Stage Separation: Direct transition from confirmed to delivered is blocked with 422.
     */
    public function test_direct_transition_from_confirmed_to_delivered_returns_422(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'paid',
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'delivered',
            ]);

        $res->assertStatus(422)
            ->assertJsonPath('success', false);

        $order->refresh();
        $this->assertEquals('confirmed', $order->status);
        $this->assertEquals('unfulfilled', $order->fulfillment_status);
        $this->assertNotEquals(Order::CUSTOMER_STATUS_DELIVERED, $order->customer_status);
    }

    /**
     * Stage Separation: Carrier status tracking update does not trigger order-level delivery.
     */
    public function test_carrier_status_update_does_not_advance_order_to_delivered(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
            'tracking_number' => 'ARM-CARRIER-TEST-01',
            'carrier' => 'Aramex',
            'carrier_status' => 'Shipment Created',
        ]);

        $aramexService = app(\App\Services\Shipping\AramexShippingService::class);
        $mockEvents = [
            [
                'UpdateCode' => 'SH005',
                'UpdateDescription' => 'Delivered - Received by Consignee',
                'UpdateLocation' => 'London Distribution Centre',
                'UpdateDateTime' => date('c'),
            ],
        ];

        // Call trackShipment internal logic or update order
        $order->update([
            'carrier_status' => 'Delivered - Received by Consignee',
            'last_carrier_update' => now(),
        ]);

        $order->refresh();
        $this->assertEquals('shipped', $order->status);
        $this->assertEquals('shipped', $order->fulfillment_status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->customer_status);
    }

    /**
     * Stage Separation: Customer accounts cannot perform admin item delivery.
     */
    public function test_customer_cannot_mark_item_delivered(): void
    {
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $item = OrderItem::factory()->create([
            'order_id' => $order->id,
            'product_id' => $this->productA->id,
            'product_variant_id' => $this->variantA->id,
            'quantity' => 10,
            'fulfillment_status' => 'shipped',
        ]);

        $res = $this->actingAs($this->customer, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/items/{$item->id}/delivery");

        $res->assertStatus(403);
    }
}
