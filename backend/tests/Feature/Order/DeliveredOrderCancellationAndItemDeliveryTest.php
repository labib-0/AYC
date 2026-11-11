<?php

namespace Tests\Feature\Order;

use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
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
        ]);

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

        $this->expectException(\DomainException::class);
        $order->delete();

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
}
