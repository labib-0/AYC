<?php

namespace Tests\Feature\Order;

use App\Models\AdminInventoryAdjustment;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class OrderInventoryLifecycleAndRestorationTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $customerB;
    protected User $admin;
    protected Warehouse $warehouse;
    protected Product $product;
    protected ProductVariant $variantM;
    protected ProductVariant $variantL;
    protected Inventory $inventoryM;
    protected Inventory $inventoryL;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'buyer1@testapparel.com',
        ]);

        $this->customerB = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'buyer2@testapparel.com',
        ]);

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'name' => 'Operations Admin',
            'email' => 'admin@ayaanclothing.com',
        ]);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-UTTARA-01'],
            [
                'name' => 'Uttara Warehouse',
                'address' => 'House #33, Road #12, Sector #11, Uttara',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
            ]
        );

        $this->product = Product::factory()->create([
            'name' => 'Export Poplin Garment Shirt',
            'moq' => 10,
            'stock' => 500,
            'is_sold_out' => false,
        ]);

        $this->variantM = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'EXP-POP-SHT-M',
            'title' => 'White / M',
            'size' => 'M',
            'color' => 'White',
            'stock' => 250,
        ]);

        $this->variantL = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'EXP-POP-SHT-L',
            'title' => 'White / L',
            'size' => 'L',
            'color' => 'White',
            'stock' => 250,
        ]);

        $this->inventoryM = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variantM->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 250,
        ]);

        $this->inventoryL = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variantL->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 250,
        ]);
    }

    protected function createOrder(
        int $quantity = 50,
        string $paymentStatus = 'pending',
        string $status = 'pending',
        ?string $orderSource = 'storefront'
    ): Order {
        $order = Order::factory()->create([
            'order_number' => 'AYN-2026-TEST-' . strtoupper(\Illuminate\Support\Str::random(6)),
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'order_source' => $orderSource,
            'status' => $status,
            'payment_status' => $paymentStatus,
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 25.00 * $quantity,
            'shipping_cost' => 50.00,
            'tax_amount' => 10.00,
            'total_amount' => (25.00 * $quantity) + 60.00,
            'payment_method' => $paymentStatus === 'paid' ? 'card' : 'bank_transfer',
            'shipping_name' => 'Wholesale Imports Inc',
            'shipping_phone' => '+15551234567',
            'shipping_address1' => '100 Seventh Ave',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variantM->id,
            'product_name' => $this->product->name,
            'sku' => $this->variantM->sku,
            'size' => 'M',
            'color' => 'White',
            'quantity' => $quantity,
            'unit_price' => 25.00,
            'line_total' => 25.00 * $quantity,
        ]);

        return $order;
    }

    /**
     * Requirement 05: Unpaid order cancellation must NOT restore stock that was never deducted.
     */
    public function test_01_unpaid_order_cancellation_does_not_restore_stock_that_was_never_deducted(): void
    {
        $initialVariantStock = (int) $this->variantM->fresh()->stock;
        $initialInvQuantity = (int) $this->inventoryM->fresh()->quantity;
        $initialAdjustments = AdminInventoryAdjustment::count();

        $order = $this->createOrder(quantity: 50, paymentStatus: 'pending', status: 'pending');

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/cancel", [
                'reason' => 'Changed order quantity before wire payment',
            ]);

        $response->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_CANCELLED);

        // Assert physical inventory is completely untouched
        $this->assertEquals($initialVariantStock, (int) $this->variantM->fresh()->stock);
        $this->assertEquals($initialInvQuantity, (int) $this->inventoryM->fresh()->quantity);
        $this->assertEquals($initialAdjustments, AdminInventoryAdjustment::count());
    }

    /**
     * Requirement 05: Eligible confirmed order cancellation restores exact deducted quantity and logs audit trail.
     */
    public function test_02_eligible_confirmed_order_cancellation_restores_exact_deducted_quantity(): void
    {
        $order = $this->createOrder(quantity: 50, paymentStatus: 'paid', status: 'processing');

        // Deduct inventory as happens upon payment approval
        $deducted = $order->decrementInventory($this->admin->id, "Payment approved for order #{$order->order_number}");
        $this->assertTrue($deducted);

        $this->assertEquals(200, (int) $this->variantM->fresh()->stock);
        $this->assertEquals(200, (int) $this->inventoryM->fresh()->quantity);

        // Cancel order via customer cancellation endpoint
        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/v1/orders/{$order->id}/cancel", [
                'reason' => 'Consignee export license delay',
            ]);

        $response->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_CANCELLED);

        // Assert physical inventory is restored
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);
        $this->assertEquals(250, (int) $this->inventoryM->fresh()->quantity);

        // Assert audit trail logged positive adjustment
        $latestAdjustment = AdminInventoryAdjustment::latest('id')->first();
        $this->assertNotNull($latestAdjustment);
        $this->assertEquals(50, $latestAdjustment->adjustment_amount);
        $this->assertEquals(250, $latestAdjustment->resulting_quantity);
    }

    /**
     * Requirement 05: Admin cancellation correctly restores wholesale package allocation lines.
     */
    public function test_03_admin_cancellation_restores_wholesale_package_allocations_correctly(): void
    {
        $order = Order::factory()->create([
            'order_number' => 'AYN-PKG-' . strtoupper(\Illuminate\Support\Str::random(5)),
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'order_source' => 'storefront',
            'status' => 'processing',
            'payment_status' => 'paid',
            'total_amount' => 2500.00,
        ]);

        // Package allocation line item: product_variant_id is null, variants specified in package_breakdown
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => null,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 25.00,
            'line_total' => 2500.00,
            'package_breakdown' => [
                ['product_variant_id' => $this->variantM->id, 'size' => 'M', 'color' => 'White', 'quantity' => 40],
                ['product_variant_id' => $this->variantL->id, 'size' => 'L', 'color' => 'White', 'quantity' => 60],
            ],
        ]);

        $order->decrementInventory($this->admin->id, "Wholesale package confirmed");

        $this->assertEquals(210, (int) $this->variantM->fresh()->stock); // 250 - 40
        $this->assertEquals(190, (int) $this->variantL->fresh()->stock); // 250 - 60

        // Admin cancels order
        $response = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'note' => 'Buyer requested cancellation due to destination port strike',
            ]);

        $response->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_CANCELLED);

        // Assert both package variants were restored individually
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);
        $this->assertEquals(250, (int) $this->variantL->fresh()->stock);
    }

    /**
     * Requirement 05: Repeated cancellation requests must NOT double-restore inventory (idempotency).
     */
    public function test_04_repeated_cancellation_does_not_restore_stock_twice_idempotency(): void
    {
        $order = $this->createOrder(quantity: 50, paymentStatus: 'paid', status: 'processing');
        $order->decrementInventory($this->admin->id, "Payment approved");

        $this->assertEquals(200, (int) $this->variantM->fresh()->stock);

        // First cancellation restores stock
        $restoredFirst = $order->restoreInventory($this->admin->id, "Initial cancellation");
        $this->assertTrue($restoredFirst);
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);

        // Second cancellation safely no-ops without double-incrementing
        $restoredSecond = $order->restoreInventory($this->admin->id, "Second call");
        $this->assertFalse($restoredSecond);
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);
    }

    /**
     * Requirement 05: Cancellation followed by deletion must NOT restore stock twice.
     */
    public function test_05_cancellation_followed_by_deletion_does_not_restore_stock_twice(): void
    {
        $order = $this->createOrder(quantity: 50, paymentStatus: 'paid', status: 'processing');
        $order->decrementInventory($this->admin->id, "Payment approved");

        $this->assertEquals(200, (int) $this->variantM->fresh()->stock);

        // Cancellation restores stock to 250
        $order->restoreInventory($this->admin->id, "Cancelled");
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);

        // Subsequent deletion must not restore stock again
        $order->delete();
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);
    }

    /**
     * Requirement 05: Direct soft-delete of confirmed order restores inventory.
     */
    public function test_06_direct_soft_delete_of_confirmed_order_restores_inventory(): void
    {
        $order = $this->createOrder(quantity: 50, paymentStatus: 'paid', status: 'processing');
        $order->decrementInventory($this->admin->id, "Payment approved");

        $this->assertEquals(200, (int) $this->variantM->fresh()->stock);

        // Direct model deletion
        $order->delete();

        // Stock restored via deleting model hook
        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);
        $this->assertEquals(250, (int) $this->inventoryM->fresh()->quantity);
    }

    /**
     * Requirement 05: Restoring stock unsets is_sold_out flag if product was previously sold out.
     */
    public function test_07_restoring_stock_unsets_is_sold_out_flag(): void
    {
        // Reduce stock to exact quantity so that decrement causes 0 available
        $this->variantM->update(['stock' => 50]);
        $this->inventoryM->update(['quantity' => 50]);
        $this->variantL->update(['stock' => 0]);
        $this->inventoryL->update(['quantity' => 0]);

        $order = $this->createOrder(quantity: 50, paymentStatus: 'paid', status: 'processing');
        $order->decrementInventory($this->admin->id, "Payment approved");

        $this->assertTrue((bool) $this->product->fresh()->is_sold_out);

        // Cancel and restore
        $order->restoreInventory($this->admin->id, "Restored");

        $this->assertFalse((bool) $this->product->fresh()->is_sold_out);
    }

    /**
     * Requirement 07: POS counter sales deduct immediately, and cancellation restores correctly.
     */
    public function test_08_pos_sale_deducts_immediately_and_admin_cancellation_restores_stock(): void
    {
        $posOrder = $this->createOrder(quantity: 30, paymentStatus: 'paid', status: 'processing', orderSource: 'pos');
        $posOrder->decrementInventory($this->admin->id, "POS counter cash sale", $this->warehouse->id);

        $this->assertEquals(220, (int) $this->variantM->fresh()->stock);

        // Admin cancels POS order
        $response = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$posOrder->id}/status", [
                'status' => 'cancelled',
                'note' => 'Customer returned merchandise at counter',
            ]);

        $response->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        $this->assertEquals(250, (int) $this->variantM->fresh()->stock);
    }

    /**
     * Requirement 11: Admin shipment confirmation to delivered.
     */
    public function test_09_admin_shipment_to_delivered_transition(): void
    {
        $order = $this->createOrder(quantity: 20, paymentStatus: 'paid', status: 'processing');
        $order->decrementInventory($this->admin->id, "Payment approved");

        // Advance to shipped
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'shipped',
                'note' => 'Dispatched with carrier',
            ])->assertOk();

        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $order->fresh()->customer_status);

        // Advance to delivered via status
        $resDelivered = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'delivered',
                'note' => 'Signed by consignee',
            ]);

        $resDelivered->assertOk()
            ->assertJsonPath('data.status', 'delivered')
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_DELIVERED);

        // Fulfillment status update to delivered also accepted
        $resFulfillment = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/fulfillment", [
                'fulfillment_status' => 'delivered',
                'tracking_number' => 'AWB-123456789',
                'carrier' => 'Aramex',
            ]);

        $resFulfillment->assertOk()
            ->assertJsonPath('data.fulfillment_status', 'delivered')
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_DELIVERED);
    }

    /**
     * Requirement 06: Dashboard metrics include accurate cancelled orders counts with storefront vs POS breakdown.
     */
    public function test_10_dashboard_metrics_include_cancelled_orders_breakdown(): void
    {
        // 1 online cancelled order, 1 POS cancelled order, 1 processing order
        $this->createOrder(quantity: 10, paymentStatus: 'pending', status: 'cancelled', orderSource: 'storefront');
        $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'cancelled', orderSource: 'pos');
        $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'processing', orderSource: 'storefront');

        $response = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertOk()
            ->assertJsonPath('data.cancelled_orders', 2)
            ->assertJsonPath('data.cancelled_online_orders', 1)
            ->assertJsonPath('data.cancelled_pos_orders', 1);
    }

    /**
     * Requirement 06: Admin orders listing filters by order_source and customer_status.
     */
    public function test_11_admin_orders_filter_by_order_source_and_cancelled_status(): void
    {
        $onlineCancelled = $this->createOrder(quantity: 10, paymentStatus: 'pending', status: 'cancelled', orderSource: 'storefront');
        $posCancelled = $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'cancelled', orderSource: 'pos');

        // Filter by POS
        $resPos = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/admin/orders?status=cancelled&order_source=pos');
        $resPos->assertOk();
        $posIds = collect($resPos->json('data.data'))->pluck('id')->map('strval')->toArray();
        $this->assertContains((string) $posCancelled->id, $posIds);
        $this->assertNotContains((string) $onlineCancelled->id, $posIds);

        // Filter by Online / Storefront
        $resOnline = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/admin/orders?status=cancelled&order_source=storefront');
        $resOnline->assertOk();
        $onlineIds = collect($resOnline->json('data.data'))->pluck('id')->map('strval')->toArray();
        $this->assertContains((string) $onlineCancelled->id, $onlineIds);
        $this->assertNotContains((string) $posCancelled->id, $onlineIds);

        // Filter by canonical CANCELLED status
        $resStatus = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/admin/orders?customer_status=CANCELLED');
        $resStatus->assertOk();
        $statusIds = collect($resStatus->json('data.data'))->pluck('id')->map('strval')->toArray();
        $this->assertContains((string) $onlineCancelled->id, $statusIds);
        $this->assertContains((string) $posCancelled->id, $statusIds);
    }

    /**
     * Requirement 13: Bulk cart deletion deletes selected items in a single atomic request.
     */
    public function test_12_bulk_cart_deletion_deletes_selected_items_in_single_request(): void
    {
        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);

        $item1 = CartItem::create([
            'cart_id' => $cart->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variantM->id,
            'size' => 'M',
            'quantity' => 10,
        ]);

        $item2 = CartItem::create([
            'cart_id' => $cart->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variantL->id,
            'size' => 'L',
            'quantity' => 20,
        ]);

        $item3 = CartItem::create([
            'cart_id' => $cart->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variantM->id,
            'size' => 'M',
            'quantity' => 30,
        ]);

        // Bulk delete item 1 and item 2
        $response = $this->actingAs($this->customer, 'sanctum')
            ->deleteJson('/api/v1/cart/items/bulk', [
                'item_ids' => [$item1->id, $item2->id],
            ]);

        $response->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.total_items', 30);

        $this->assertDatabaseMissing('cart_items', ['id' => $item1->id]);
        $this->assertDatabaseMissing('cart_items', ['id' => $item2->id]);
        $this->assertDatabaseHas('cart_items', ['id' => $item3->id]);
    }

    /**
     * Requirement 13: Bulk cart deletion ownership isolation: customer cannot delete another customer's cart items.
     */
    public function test_13_bulk_cart_deletion_ownership_isolation(): void
    {
        $cartA = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        $cartB = Cart::create(['user_id' => $this->customerB->id, 'status' => 'active']);

        $itemA = CartItem::create([
            'cart_id' => $cartA->id,
            'product_id' => $this->product->id,
            'quantity' => 10,
        ]);

        $itemB = CartItem::create([
            'cart_id' => $cartB->id,
            'product_id' => $this->product->id,
            'quantity' => 15,
        ]);

        // Customer A attempts to delete Customer B's item
        $response = $this->actingAs($this->customer, 'sanctum')
            ->deleteJson('/api/v1/cart/items/bulk', [
                'item_ids' => [$itemB->id],
            ]);

        $response->assertOk();

        // Customer B's cart item must still exist untouched
        $this->assertDatabaseHas('cart_items', ['id' => $itemB->id]);
    }

    /**
     * Requirement 13: Bulk cart deletion validates required array.
     */
    public function test_14_bulk_cart_deletion_validates_required_array(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->deleteJson('/api/v1/cart/items/bulk', [
                'item_ids' => [],
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['item_ids']);
    }

    /**
     * Requirement 19: Customer order status mappings.
     */
    public function test_15_customer_order_status_mappings(): void
    {
        // Confirmed order
        $oConfirmed = $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'confirmed');
        $this->assertEquals(Order::CUSTOMER_STATUS_ORDER_CONFIRMED, $oConfirmed->customer_status);

        // Cancelled order
        $oCancelled = $this->createOrder(quantity: 10, paymentStatus: 'pending', status: 'cancelled');
        $this->assertEquals(Order::CUSTOMER_STATUS_CANCELLED, $oCancelled->customer_status);

        // Paid but Cancelled order must still return CANCELLED
        $oPaidCancelled = $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'cancelled');
        $this->assertEquals(Order::CUSTOMER_STATUS_CANCELLED, $oPaidCancelled->customer_status);

        // Delivered order
        $oDelivered = $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'delivered');
        $this->assertEquals(Order::CUSTOMER_STATUS_DELIVERED, $oDelivered->customer_status);

        // Shipped order
        $oShipped = $this->createOrder(quantity: 10, paymentStatus: 'paid', status: 'shipped');
        $this->assertEquals(Order::CUSTOMER_STATUS_ON_SHIPMENT, $oShipped->customer_status);

        // Unpaid order
        $oUnpaid = $this->createOrder(quantity: 10, paymentStatus: 'pending', status: 'pending');
        $this->assertEquals(Order::CUSTOMER_STATUS_PAYMENT_PENDING, $oUnpaid->customer_status);
    }
}
