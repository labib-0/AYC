<?php

namespace Tests\Feature\Order;

use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderRefund;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderRefundAndInventoryReconciliationTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private Warehouse $warehouse;
    private Product $product;
    private ProductVariant $variant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
            'email' => 'consignee@example.com',
            'b2b_approval_status' => 'approved',
        ]);

        $this->warehouse = Warehouse::create([
            'code' => 'WH-RECON-01',
            'name' => 'Reconciliation Central Depot',
            'country_code' => 'BD',
            'is_active' => true,
        ]);

        $this->product = Product::create([
            'name' => 'Executive Twill Export Shirt',
            'slug' => 'executive-twill-export-shirt',
            'sku' => 'SHIRT-TWILL-BLU',
            'price' => 30.00,
            'unit_price' => 30.00,
            'wholesale_price' => 30.00,
            'stock' => 500,
            'status' => 'published',
            'moq' => 10,
            'package_quantity' => 10,
        ]);

        $this->variant = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'SHIRT-TWILL-BLU-L',
            'title' => 'Blue / L',
            'stock' => 500,
        ]);

        Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 500,
        ]);
    }

    private function createPaidOrder(float $amount = 600.00, int $quantity = 20): Order
    {
        $order = Order::create([
            'order_number' => 'ORD-EXP-' . strtoupper(uniqid()),
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => $amount,
            'total_amount' => $amount,
            'paid_amount' => $amount,
            'shipping_name' => 'Atlantic Retail Group',
            'shipping_address1' => '400 Commerce Way',
            'shipping_city' => 'Boston',
            'shipping_postal_code' => '02101',
            'shipping_country_code' => 'US',
            'payment_method' => 'bank_transfer',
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
            'sku' => $this->variant->sku,
            'quantity' => $quantity,
            'unit_price' => 30.00,
            'line_total' => $amount,
        ]);

        Payment::create([
            'order_id' => $order->id,
            'user_id' => $this->customer->id,
            'amount' => $amount,
            'status' => 'succeeded',
            'payment_method' => 'bank_transfer',
        ]);

        return $order;
    }

    /**
     * Test 1: Full refund updates payment_status, status, customer_status, and NEVER unpublishes product.
     */
    public function test_full_refund_transitions_to_refunded_and_preserves_product_publication(): void
    {
        $order = $this->createPaidOrder(600.00, 20);

        $initialProductStatus = $this->product->fresh()->status;
        $this->assertEquals('published', $initialProductStatus);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/refund", [
                'amount' => 600.00,
                'refund_method' => 'bank_wire',
                'transaction_id' => 'WIRE-REF-9901',
                'reason' => 'Export cancellation prior to shipment',
                'status' => 'completed',
                'restock_inventory' => true,
                'customer_notes' => 'Full refund credited to buyer business account.',
            ]);

        $response->assertStatus(200);
        $order->refresh();

        // 1. Order and Payment status must both be 'refunded'
        $this->assertEquals('refunded', $order->payment_status);
        $this->assertEquals('refunded', $order->status);

        // 2. Authoritative customer_status must be 'REFUNDED'
        $this->assertEquals(Order::CUSTOMER_STATUS_REFUNDED, $order->customer_status);

        // 3. Product publication status must remain 'published'
        $this->assertEquals('published', $this->product->fresh()->status);
        $this->assertTrue($this->product->fresh()->isStorefrontVisible());

        // 4. Inventory was decremented in paid order and restored on restock
        $this->assertTrue((bool) $order->payment_details['inventory_restored']);

        // 5. Customer API retrieves order with REFUNDED status and refund record
        $custResponse = $this->actingAs($this->customer, 'sanctum')->getJson("/api/v1/orders/{$order->id}");
        $custResponse->assertOk()
            ->assertJsonPath('data.customer_status', Order::CUSTOMER_STATUS_REFUNDED)
            ->assertJsonPath('data.payment_status', 'refunded')
            ->assertJsonPath('data.status', 'refunded');

        $this->assertCount(1, $custResponse->json('data.refunds'));
        $this->assertEquals(600.00, $custResponse->json('data.total_refunded'));
    }

    /**
     * Test 2: Partial refund sets payment_status to partially_refunded and tracks balance.
     */
    public function test_partial_refund_sets_partially_refunded_status_and_tracks_balance(): void
    {
        $order = $this->createPaidOrder(1000.00, 30);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/refund", [
                'amount' => 400.00,
                'refund_method' => 'bank_wire',
                'transaction_id' => 'WIRE-PART-01',
                'reason' => 'Partial adjustment for freight credit',
                'status' => 'completed',
            ]);

        $response->assertStatus(200);
        $order->refresh();

        // 1. Payment status must be partially_refunded
        $this->assertEquals('partially_refunded', $order->payment_status);

        // 2. Order status remains confirmed (production continues for the rest)
        $this->assertEquals('confirmed', $order->status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ORDER_CONFIRMED, $order->customer_status);

        // 3. Balance tracking
        $this->assertEquals(400.00, (float) $order->payment_details['refunded_amount']);

        // 4. Product publication unchanged
        $this->assertEquals('published', $this->product->fresh()->status);
    }

    /**
     * Test 3: Rejected / failed refund preserves existing order and payment status.
     */
    public function test_rejected_refund_preserves_existing_payment_and_order_state(): void
    {
        $order = $this->createPaidOrder(500.00, 15);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$order->id}/refund", [
                'amount' => 500.00,
                'refund_method' => 'bank_wire',
                'reason' => 'Disputed chargeback documentation rejected',
                'status' => 'rejected',
            ]);

        $response->assertStatus(200);
        $order->refresh();

        // 1. Payment status and order status must remain paid and confirmed
        $this->assertEquals('paid', $order->payment_status);
        $this->assertEquals('confirmed', $order->status);
        $this->assertEquals(Order::CUSTOMER_STATUS_ORDER_CONFIRMED, $order->customer_status);

        // 2. Refund record exists with status 'rejected'
        $refund = OrderRefund::where('order_id', $order->id)->first();
        $this->assertNotNull($refund);
        $this->assertEquals('rejected', $refund->status);

        // 3. Total refunded must be 0
        $this->assertEquals(0.00, (float) ($order->payment_details['refunded_amount'] ?? 0));
    }

    /**
     * Test 4: Inventory restoration is idempotent and does not double-restore stock.
     */
    public function test_inventory_restoration_is_idempotent(): void
    {
        $order = $this->createPaidOrder(600.00, 20);

        $initialStock = $this->variant->fresh()->stock;

        // First restock call
        $firstResult = $order->restoreInventory($this->admin->id, 'Initial restock test');
        $this->assertTrue($firstResult);
        $stockAfterFirst = $this->variant->fresh()->stock;
        $this->assertEquals($initialStock + 20, $stockAfterFirst);

        // Second restock call should safely no-op (idempotent)
        $secondResult = $order->restoreInventory($this->admin->id, 'Duplicate restock attempt');
        $this->assertFalse($secondResult);
        $stockAfterSecond = $this->variant->fresh()->stock;
        $this->assertEquals($stockAfterFirst, $stockAfterSecond);
    }
}
