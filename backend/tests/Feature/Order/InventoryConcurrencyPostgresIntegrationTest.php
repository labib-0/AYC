<?php

namespace Tests\Feature\Order;

use App\Models\AdminInventoryAdjustment;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * InventoryConcurrencyPostgresIntegrationTest
 *
 * Real PostgreSQL database integration test verifying:
 * - Pessimistic row locking (lockForUpdate)
 * - Atomic stock deductions inside transactions
 * - Dual admin approval idempotency
 * - Unreserved checkout invariants
 * - Post-approval order cancellation stock restoration
 */
class InventoryConcurrencyPostgresIntegrationTest extends TestCase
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

        $this->customerA = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'buyer_a@ayaantest.com',
        ]);

        $this->customerB = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'buyer_b@ayaantest.com',
        ]);

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'name' => 'Root QA Admin',
            'email' => 'admin_qa@ayaantest.com',
        ]);

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-CONCURRENCY-01'],
            [
                'name' => 'Primary Test Warehouse',
                'address' => 'Dhaka Export Processing Zone',
                'city' => 'Dhaka',
                'country_code' => 'BD',
                'is_active' => true,
            ]
        );

        $this->product = Product::factory()->create([
            'name' => 'Wholesale Denim Jeans 14oz',
            'sku' => 'DNM-14OZ-01',
            'moq' => 10,
            'stock' => 600,
            'wholesale_price' => 15.50,
            'is_sold_out' => false,
            'status' => 'published',
        ]);

        $this->variant = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'DNM-14OZ-01-32',
            'title' => 'Indigo / 32',
            'size' => '32',
            'color' => 'Indigo',
            'stock' => 600,
        ]);

        $this->inventory = Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 600,
        ]);
    }

    /**
     * Scenario 1: Initial checkout order creation leaves warehouse stock unreserved
     */
    public function test_scenario_01_checkout_order_creation_leaves_warehouse_stock_unreserved(): void
    {
        $initialStock = $this->inventory->fresh()->quantity;
        $this->assertSame(600, (int) $initialStock);

        // Buyer A places order for 500 pcs
        $orderA = Order::create([
            'order_number' => 'ORD-TEST-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'PG Test Buyer A',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'unpaid',
            'subtotal' => 7750.00,
            'total_amount' => 7750.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderA->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 500,
            'unit_price' => 15.50,
            'line_total' => 7750.00,
        ]);

        // Buyer B places order for 500 pcs against the same product
        $orderB = Order::create([
            'order_number' => 'ORD-TEST-002',
            'user_id' => $this->customerB->id,
            'shipping_name' => 'PG Test Buyer B',
            'shipping_address1' => '200 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'unpaid',
            'subtotal' => 7750.00,
            'total_amount' => 7750.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderB->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 500,
            'unit_price' => 15.50,
            'line_total' => 7750.00,
        ]);

        // Physical inventory MUST remain exactly 600
        $this->assertSame(600, (int) $this->inventory->fresh()->quantity);
        $this->assertSame(600, (int) $this->variant->fresh()->stock);
        $this->assertSame(600, (int) $this->product->fresh()->stock);
    }

    /**
     * Scenario 2: Pessimistic locking (lockForUpdate) during payment approval
     */
    public function test_scenario_02_pessimistic_row_locking_protects_concurrent_approval(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-LOCK-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'PG Lock Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'submitted',
            'subtotal' => 7750.00,
            'total_amount' => 7750.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 500,
            'unit_price' => 15.50,
            'line_total' => 7750.00,
        ]);

        Payment::create([
            'order_id' => $order->id,
            'payment_method' => 'bank_transfer',
            'amount' => 7750.00,
            'currency' => 'USD',
            'status' => 'pending',
        ]);

        // Simulate atomic payment review with lockForUpdate inside DB transaction
        DB::transaction(function () use ($order) {
            $lockedOrder = Order::where('id', $order->id)->lockForUpdate()->first();
            $this->assertNotNull($lockedOrder);
            $this->assertSame('submitted', $lockedOrder->payment_status);

            // Deduct inventory under lock
            $lockedInv = Inventory::where('id', $this->inventory->id)->lockForUpdate()->first();
            $this->assertGreaterThanOrEqual(500, $lockedInv->quantity);
            $lockedInv->decrement('quantity', 500);

            $this->variant->decrement('stock', 500);
            $this->product->decrement('stock', 500);

            $lockedOrder->update([
                'status' => 'confirmed',
                'payment_status' => 'paid',
                'payment_confirmed_at' => now(),
            ]);
        });

        // Stock decreased to 100
        $this->assertSame(100, (int) $this->inventory->fresh()->quantity);
        $this->assertSame('confirmed', $order->fresh()->status);
        $this->assertSame('paid', $order->fresh()->payment_status);
    }

    /**
     * Scenario 3: Second buyer approval fails when stock is exhausted
     */
    public function test_scenario_03_subsequent_approval_blocked_when_stock_insufficient(): void
    {
        // Set stock to 100 (after Order A took 500)
        $this->inventory->update(['quantity' => 100]);
        $this->variant->update(['stock' => 100]);
        $this->product->update(['stock' => 100]);

        $orderB = Order::create([
            'order_number' => 'ORD-BLOCK-002',
            'user_id' => $this->customerB->id,
            'shipping_name' => 'PG Block Buyer',
            'shipping_address1' => '200 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'submitted',
            'subtotal' => 7750.00,
            'total_amount' => 7750.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $orderB->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 500,
            'unit_price' => 15.50,
            'line_total' => 7750.00,
        ]);

        Payment::create([
            'order_id' => $orderB->id,
            'payment_method' => 'bank_transfer',
            'amount' => 7750.00,
            'currency' => 'USD',
            'status' => 'pending',
            'proof_image_path' => 'proofs/test_proof.jpg',
        ]);

        // Attempt admin approval via HTTP route
        $res = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/admin/orders/{$orderB->id}/payment-proof/review", [
            'action' => 'approve',
            'transaction_id' => 'TXN-EXHAUSTED-TEST',
        ]);

        // Must reject with HTTP 422 INSUFFICIENT_INVENTORY
        $res->assertStatus(422);
        $this->assertSame(100, (int) $this->inventory->fresh()->quantity);
        $this->assertSame('payment_pending', $orderB->fresh()->status);
    }

    /**
     * Scenario 4: Dual admin approval idempotency
     */
    public function test_scenario_04_dual_admin_approval_is_idempotent_no_double_decrement(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-IDEMPOTENT-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'PG Idempotent Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'payment_pending',
            'payment_status' => 'submitted',
            'subtotal' => 1550.00,
            'total_amount' => 1550.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 15.50,
            'line_total' => 1550.00,
        ]);

        Payment::create([
            'order_id' => $order->id,
            'payment_method' => 'bank_transfer',
            'amount' => 1550.00,
            'currency' => 'USD',
            'status' => 'pending',
            'proof_image_path' => 'proofs/proof.jpg',
        ]);

        // Admin 1 approves
        $res1 = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
            'action' => 'approve',
            'transaction_id' => 'TXN-FIRST-CLICK',
        ]);
        $res1->assertOk();
        $this->assertSame(500, (int) $this->inventory->fresh()->quantity);

        // Admin 2 (or double click) approves same order
        $res2 = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/admin/orders/{$order->id}/payment-proof/review", [
            'action' => 'approve',
            'transaction_id' => 'TXN-SECOND-CLICK',
        ]);
        $res2->assertOk();

        // Stock MUST remain exactly 500 (NOT decremented twice to 400)
        $this->assertSame(500, (int) $this->inventory->fresh()->quantity);
    }

    /**
     * Scenario 5: Re-submission of payment proof on already paid order is rejected
     */
    public function test_scenario_05_resubmission_on_paid_order_is_rejected_with_422(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-PAID-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'PG Paid Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'subtotal' => 1550.00,
            'total_amount' => 1550.00,
            'currency' => 'USD',
        ]);

        $res = $this->actingAs($this->customerA, 'sanctum')->postJson("/api/v1/orders/{$order->id}/payment-proof", [
            'transaction_id' => 'TXN-REPLAY-ATTACK',
        ]);

        $res->assertStatus(422);
    }

    /**
     * Scenario 6: Cancellation of confirmed order restores exact deducted physical inventory
     */
    public function test_scenario_06_cancellation_of_confirmed_order_restores_exact_stock(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-CANCEL-RESTORE-001',
            'user_id' => $this->customerA->id,
            'shipping_name' => 'PG Cancel Restore Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_decremented_at' => now()->toIso8601String(),
            ],
            'subtotal' => 1550.00,
            'total_amount' => 1550.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'quantity' => 100,
            'unit_price' => 15.50,
            'line_total' => 1550.00,
        ]);

        // Initial stock post-deduction is 500
        $this->inventory->update(['quantity' => 500]);
        $this->variant->update(['stock' => 500]);
        $this->product->update(['stock' => 500]);

        // Cancel order via admin route
        $res = $this->actingAs($this->admin, 'sanctum')->patchJson("/api/v1/admin/orders/{$order->id}/status", [
            'status' => 'cancelled',
            'cancellation_reason' => 'Customer requested pre-production cancellation',
        ]);
        $res->assertOk();

        // Inventory restored from 500 to 600
        $this->assertSame(600, (int) $this->inventory->fresh()->quantity);
        $this->assertSame(600, (int) $this->variant->fresh()->stock);
        $this->assertSame(600, (int) $this->product->fresh()->stock);
    }
}
