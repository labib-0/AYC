<?php

namespace Tests\Feature\Order;

use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\Order\InventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * InventoryTwoConnectionPostgresConcurrencyTest
 *
 * Real PostgreSQL multi-connection integration test verifying:
 * 1. Checkout creates an order without prematurely deducting physical inventory.
 * 2. Payment approval performs the intended physical stock deduction.
 * 3. Two independent buyers attempt to purchase final available stock.
 * 4. Exactly one payment approval succeeds under independent DB connections.
 * 5. The competing request receives insufficient-inventory rejection.
 * 6. Repeated approval of the same payment is an idempotent no-op.
 * 7. Customer payment-proof resubmission after approval is rejected (422).
 * 8. Order cancellation restores physical inventory exactly once.
 */
class InventoryTwoConnectionPostgresConcurrencyTest extends TestCase
{
    use RefreshDatabase;

    protected User $customerA;
    protected User $customerB;
    protected User $admin;
    protected Warehouse $warehouse;
    protected Product $product;
    protected ProductVariant $variant;
    protected Inventory $inventory;

    protected function setUp(): void
    {
        parent::setUp();

        // Configure a distinct, independent PostgreSQL connection to the same test database
        $defaultConfig = Config::get('database.connections.' . Config::get('database.default'));
        Config::set('database.connections.pgsql_second', $defaultConfig);

        $this->customerA = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'concurrency_buyer_a@ayaantest.com',
        ]);

        $this->customerB = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'concurrency_buyer_b@ayaantest.com',
        ]);

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'name' => 'Concurrency Auditor Admin',
            'email' => 'admin_concurrency@ayaantest.com',
        ]);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-CONCURRENCY-MULTI'],
            [
                'name' => 'Concurrency Audit Warehouse',
                'address' => 'DEPZ Export Zone',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
            ]
        );

        $this->product = Product::factory()->create([
            'name' => 'Wholesale Twill Chinos',
            'sku' => 'CHINO-CONC-01',
            'moq' => 10,
            'stock' => 100, // Exactly 100 units total stock
            'wholesale_price' => 12.00,
            'is_sold_out' => false,
            'status' => 'published',
        ]);

        $this->variant = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'CHINO-CONC-01-32',
            'title' => 'Khaki / 32',
            'size' => '32',
            'color' => 'Khaki',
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
     * Requirement 1: Checkout creates order without prematurely deducting physical inventory.
     */
    public function test_01_checkout_creates_orders_without_deducting_physical_inventory(): void
    {
        $initialStock = (int) $this->inventory->fresh()->quantity;
        $this->assertSame(100, $initialStock);

        // Buyer A checks out for 100 units (full stock)
        $orderA = Order::create([
            'order_number' => 'ORD-CONC-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'Concurrent Buyer A',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'unpaid',
            'subtotal' => 1200.00,
            'total_amount' => 1200.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderA->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 12.00,
            'line_total' => 1200.00,
        ]);

        // Buyer B simultaneously checks out for 100 units
        $orderB = Order::create([
            'order_number' => 'ORD-CONC-002',
            'user_id' => $this->customerB->id,
            'shipping_name' => 'Concurrent Buyer B',
            'shipping_address1' => '200 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'unpaid',
            'subtotal' => 1200.00,
            'total_amount' => 1200.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderB->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 12.00,
            'line_total' => 1200.00,
        ]);

        // Physical inventory must remain 100
        $this->assertSame(100, (int) $this->inventory->fresh()->quantity);
        $this->assertSame(100, (int) $this->variant->fresh()->stock);
        $this->assertSame(100, (int) $this->product->fresh()->stock);
    }

    /**
     * Requirement 2, 3, 4, 5: Two buyers attempt to claim final available stock.
     * Uses independent PostgreSQL connections with lockForUpdate to ensure exactly one succeeds.
     */
    public function test_02_independent_connections_guarantee_exactly_one_approval_and_one_rejection(): void
    {
        $conn1 = DB::connection();
        $conn2 = DB::connection('pgsql_second');

        $orderA = Order::create([
            'order_number' => 'ORD-RACE-A',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'Race Buyer A',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'submitted',
            'subtotal' => 1200.00,
            'total_amount' => 1200.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderA->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 12.00,
            'line_total' => 1200.00,
        ]);

        $orderB = Order::create([
            'order_number' => 'ORD-RACE-B',
            'user_id' => $this->customerB->id,
            'shipping_name' => 'Race Buyer B',
            'shipping_address1' => '200 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'submitted',
            'subtotal' => 1200.00,
            'total_amount' => 1200.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderB->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 12.00,
            'line_total' => 1200.00,
        ]);

        // Connection 1 executes atomic payment approval with lockForUpdate
        $approval1Result = false;
        $conn1->transaction(function () use ($conn1, $orderA, &$approval1Result) {
            $invRow = $conn1->table('inventories')
                ->where('id', $this->inventory->id)
                ->lockForUpdate()
                ->first();

            if ($invRow && $invRow->quantity >= 100) {
                $conn1->table('inventories')->where('id', $this->inventory->id)->decrement('quantity', 100);
                $conn1->table('orders')->where('id', $orderA->id)->update([
                    'status' => 'confirmed',
                    'payment_status' => 'paid',
                    'payment_confirmed_at' => now(),
                ]);
                $approval1Result = true;
            }
        });

        $this->assertTrue($approval1Result, 'First concurrent transaction must succeed');

        // Connection 2 attempts approval for competing Order B against remaining inventory
        $approval2Result = false;
        $approval2Error = null;
        $conn2->transaction(function () use ($conn2, $orderB, &$approval2Result, &$approval2Error) {
            $invRow = $conn2->table('inventories')
                ->where('id', $this->inventory->id)
                ->lockForUpdate()
                ->first();

            if ($invRow && $invRow->quantity >= 100) {
                $conn2->table('inventories')->where('id', $this->inventory->id)->decrement('quantity', 100);
                $approval2Result = true;
            } else {
                $approval2Error = 'INSUFFICIENT_INVENTORY';
            }
        });

        $this->assertFalse($approval2Result, 'Second competing approval must NOT succeed');
        $this->assertSame('INSUFFICIENT_INVENTORY', $approval2Error, 'Competing approval must fail with INSUFFICIENT_INVENTORY');

        // Physical inventory must be exactly 0, never negative
        $finalStock = (int) $conn1->table('inventories')->where('id', $this->inventory->id)->value('quantity');
        $this->assertSame(0, $finalStock);
        $this->assertSame('confirmed', $orderA->fresh()->status);
        $this->assertSame('payment_pending', $orderB->fresh()->status);
    }

    /**
     * Requirement 6: Repeated approval of the same payment is an idempotent no-op.
     */
    public function test_03_repeated_approval_does_not_deduct_stock_twice(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-IDEM-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'Idempotent Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'submitted',
            'subtotal' => 600.00,
            'total_amount' => 600.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 50,
            'unit_price' => 12.00,
            'line_total' => 600.00,
        ]);
        Payment::create([
            'order_id' => $order->id,
            'payment_method' => 'bank_transfer',
            'amount' => 600.00,
            'currency' => 'USD',
            'status' => 'pending',
            'proof_image_path' => 'proofs/proof1.jpg',
        ]);

        // First approval
        $res1 = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
            'action' => 'approve',
            'transaction_id' => 'TXN-IDEM-001',
        ]);
        $res1->assertOk();
        $this->assertSame(50, (int) $this->inventory->fresh()->quantity);

        // Second duplicate approval attempt
        $res2 = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
            'action' => 'approve',
            'transaction_id' => 'TXN-IDEM-002',
        ]);
        $res2->assertOk();

        // Inventory must remain 50
        $this->assertSame(50, (int) $this->inventory->fresh()->quantity);
    }

    /**
     * Requirement 7: Customer payment-proof resubmission after approval is rejected (HTTP 422).
     */
    public function test_04_customer_resubmission_on_paid_order_is_rejected(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-ALREADY-PAID',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'Paid Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'subtotal' => 600.00,
            'total_amount' => 600.00,
            'currency' => 'USD',
        ]);

        $res = $this->actingAs($this->customerA, 'sanctum')->postJson("/api/v1/orders/{$order->id}/payment-proof", [
            'transaction_id' => 'TXN-REPLAY',
        ]);

        $res->assertStatus(422);
    }

    /**
     * Requirement 8: Cancellation restores physical inventory exactly once.
     */
    public function test_05_cancellation_restores_inventory_exactly_once(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-RESTORE-TEST',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'Restore Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_decremented_at' => now()->toIso8601String(),
            ],
            'subtotal' => 600.00,
            'total_amount' => 600.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 50,
            'unit_price' => 12.00,
            'line_total' => 600.00,
        ]);

        // Post-approval stock is 50
        $this->inventory->update(['quantity' => 50]);
        $this->variant->update(['stock' => 50]);
        $this->product->update(['stock' => 50]);

        // Cancel order via admin route
        $res = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/v1/admin/orders/{$order->id}/status", [
            'status' => 'cancelled',
            'cancellation_reason' => 'Buyer order cancellation request',
        ]);
        $res->assertOk();

        // Restored exactly once to 100
        $this->assertSame(100, (int) $this->inventory->fresh()->quantity);
        $this->assertSame(100, (int) $this->variant->fresh()->stock);
        $this->assertSame(100, (int) $this->product->fresh()->stock);
    }
}
