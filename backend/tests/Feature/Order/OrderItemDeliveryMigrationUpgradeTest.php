<?php

namespace Tests\Feature\Order;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class OrderItemDeliveryMigrationUpgradeTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;
    protected User $customer;
    protected Product $product;
    protected ProductVariant $variant;
    protected $migration;

    protected function setUp(): void
    {
        parent::setUp();

        $this->migration = require database_path('migrations/2026_11_12_000001_add_delivery_fields_to_order_items_table.php');

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email' => 'migration-admin@ayaanclothing.com',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email' => 'migration-buyer@globalapparel.com',
        ]);

        $this->product = Product::factory()->create([
            'name' => 'Migration Test Garment',
            'moq' => 10,
        ]);

        $this->variant = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'MIG-SHT-BLK-M',
            'stock' => 500,
        ]);
    }

    /**
     * Comprehensive Historical Migration Upgrade & Backfill Verification
     *
     * Validates:
     * A. Existing delivered orders (with & without authentic status events)
     * B. Existing shipped orders (backfilled to 'shipped' and deliverable)
     * C. Existing partially fulfilled orders (uncertainty preserved, not falsely marked shipped)
     * D. Existing unfulfilled orders (remain 'unfulfilled')
     * E. New order items (default to 'unfulfilled')
     * F. Migration rollback safety
     */
    public function test_migration_upgrade_and_historical_backfill(): void
    {
        // ────────────────────────────────────────────────────────────────────────────
        // STEP 1: Simulate Pre-Migration Database State
        // ────────────────────────────────────────────────────────────────────────────
        $this->migration->down();

        $this->assertFalse(Schema::hasColumn('order_items', 'fulfillment_status'), 'Pre-migration schema must not have fulfillment_status');
        $this->assertFalse(Schema::hasColumn('order_items', 'delivered_at'), 'Pre-migration schema must not have delivered_at');
        $this->assertFalse(Schema::hasColumn('order_items', 'delivered_by_admin_id'), 'Pre-migration schema must not have delivered_by_admin_id');

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 2: Seed Representative Historical Records in Pre-Migration State
        // ────────────────────────────────────────────────────────────────────────────

        // A1. Delivered Order WITH authentic status event
        $deliveredOrderWithEvent = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
        ]);

        $itemDeliveredWithEventId = DB::table('order_items')->insertGetId([
            'order_id' => $deliveredOrderWithEvent->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'sku' => $this->variant->sku,
            'quantity' => 50,
            'unit_price' => 20.00,
            'line_total' => 1000.00,
            'created_at' => '2026-10-10 10:00:00',
            'updated_at' => '2026-10-10 10:00:00',
        ]);

        // Insert authentic historical event into order_status_events if table exists
        if (Schema::hasTable('order_status_events')) {
            DB::table('order_status_events')->insert([
                'order_id' => $deliveredOrderWithEvent->id,
                'event_type' => 'status_delivered',
                'from_status' => 'shipped',
                'to_status' => 'delivered',
                'user_id' => $this->admin->id,
                'note' => 'Authentic carrier delivery confirmed',
                'created_at' => '2026-10-15 14:35:00',
                'updated_at' => '2026-10-15 14:35:00',
            ]);
        }

        // A2. Delivered Order WITHOUT status event (legacy record)
        $deliveredOrderNoEvent = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
            'payment_status' => 'paid',
        ]);

        $itemDeliveredNoEventId = DB::table('order_items')->insertGetId([
            'order_id' => $deliveredOrderNoEvent->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'sku' => $this->variant->sku,
            'quantity' => 25,
            'unit_price' => 20.00,
            'line_total' => 500.00,
            'created_at' => '2026-09-01 10:00:00',
            'updated_at' => '2026-09-05 12:00:00',
        ]);

        // B. Shipped Order (should backfill items to 'shipped' so they are deliverable)
        $shippedOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'shipped',
            'fulfillment_status' => 'shipped',
            'payment_status' => 'paid',
        ]);

        $itemShippedId = DB::table('order_items')->insertGetId([
            'order_id' => $shippedOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'sku' => $this->variant->sku,
            'quantity' => 100,
            'unit_price' => 20.00,
            'line_total' => 2000.00,
            'created_at' => '2026-10-20 09:00:00',
            'updated_at' => '2026-10-20 09:00:00',
        ]);

        // C. Partially Fulfilled Order (must NOT blindly mark items as shipped)
        $partialOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'processing',
            'fulfillment_status' => 'partial',
            'payment_status' => 'paid',
        ]);

        $itemPartialId = DB::table('order_items')->insertGetId([
            'order_id' => $partialOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'sku' => $this->variant->sku,
            'quantity' => 40,
            'unit_price' => 20.00,
            'line_total' => 800.00,
            'created_at' => '2026-10-22 11:00:00',
            'updated_at' => '2026-10-22 11:00:00',
        ]);

        // D. Unfulfilled Order
        $unfulfilledOrder = Order::factory()->create([
            'user_id' => $this->customer->id,
            'status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'payment_status' => 'pending',
        ]);

        $itemUnfulfilledId = DB::table('order_items')->insertGetId([
            'order_id' => $unfulfilledOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'sku' => $this->variant->sku,
            'quantity' => 30,
            'unit_price' => 20.00,
            'line_total' => 600.00,
            'created_at' => '2026-10-25 08:00:00',
            'updated_at' => '2026-10-25 08:00:00',
        ]);

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 3: Execute Target Migration Upgrade
        // ────────────────────────────────────────────────────────────────────────────
        $this->migration->up();

        $this->assertTrue(Schema::hasColumn('order_items', 'fulfillment_status'), 'Post-upgrade schema must have fulfillment_status');
        $this->assertTrue(Schema::hasColumn('order_items', 'delivered_at'), 'Post-upgrade schema must have delivered_at');
        $this->assertTrue(Schema::hasColumn('order_items', 'delivered_by_admin_id'), 'Post-upgrade schema must have delivered_by_admin_id');

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 4: Assert Authentic Backfill State
        // ────────────────────────────────────────────────────────────────────────────

        // Assertion A1: Delivered Order WITH Event
        $dbItemDeliveredWithEvent = DB::table('order_items')->where('id', $itemDeliveredWithEventId)->first();
        $this->assertEquals('delivered', $dbItemDeliveredWithEvent->fulfillment_status);
        if (Schema::hasTable('order_status_events')) {
            $this->assertStringStartsWith('2026-10-15 14:35:00', (string) $dbItemDeliveredWithEvent->delivered_at);
            $this->assertEquals($this->admin->id, $dbItemDeliveredWithEvent->delivered_by_admin_id);
        }

        // Assertion A2: Delivered Order WITHOUT Event (NO fabrication of timestamps or identities!)
        $dbItemDeliveredNoEvent = DB::table('order_items')->where('id', $itemDeliveredNoEventId)->first();
        $this->assertEquals('delivered', $dbItemDeliveredNoEvent->fulfillment_status);
        $this->assertNull($dbItemDeliveredNoEvent->delivered_at, 'Delivered order without event must have NULL delivered_at (zero fabrication)');
        $this->assertNull($dbItemDeliveredNoEvent->delivered_by_admin_id, 'Delivered order without event must have NULL delivered_by_admin_id');

        // Assertion B: Shipped Order (backfilled to 'shipped')
        $dbItemShipped = DB::table('order_items')->where('id', $itemShippedId)->first();
        $this->assertEquals('shipped', $dbItemShipped->fulfillment_status);
        $this->assertNull($dbItemShipped->delivered_at);
        $this->assertNull($dbItemShipped->delivered_by_admin_id);

        // Assertion C: Partially Fulfilled Order (remains unfulfilled, preserving uncertainty)
        $dbItemPartial = DB::table('order_items')->where('id', $itemPartialId)->first();
        $this->assertEquals('unfulfilled', $dbItemPartial->fulfillment_status, 'Partially fulfilled order item must NOT be blindly marked shipped');

        // Assertion D: Unfulfilled Order (remains unfulfilled)
        $dbItemUnfulfilled = DB::table('order_items')->where('id', $itemUnfulfilledId)->first();
        $this->assertEquals('unfulfilled', $dbItemUnfulfilled->fulfillment_status);

        // Assertion E: Newly inserted items default to 'unfulfilled'
        $newItemId = DB::table('order_items')->insertGetId([
            'order_id' => $unfulfilledOrder->id,
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'product_name' => $this->product->name,
            'sku' => $this->variant->sku,
            'quantity' => 15,
            'unit_price' => 20.00,
            'line_total' => 300.00,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $dbNewItem = DB::table('order_items')->where('id', $newItemId)->first();
        $this->assertEquals('unfulfilled', $dbNewItem->fulfillment_status);
        $this->assertNull($dbNewItem->delivered_at);
        $this->assertNull($dbNewItem->delivered_by_admin_id);

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 5: Verify That Shipped Backfilled Item is Immediately Deliverable via API
        // ────────────────────────────────────────────────────────────────────────────
        $deliveryResponse = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$shippedOrder->id}/items/{$itemShippedId}/delivery", [
                'note' => 'Backfilled historical shipped item delivery confirmation',
            ]);

        $deliveryResponse->assertOk()
            ->assertJsonPath('data.fulfillment_status', 'delivered');

        $shippedItemAfterDelivery = DB::table('order_items')->where('id', $itemShippedId)->first();
        $this->assertEquals('delivered', $shippedItemAfterDelivery->fulfillment_status);
        $this->assertNotNull($shippedItemAfterDelivery->delivered_at);
        $this->assertEquals($this->admin->id, $shippedItemAfterDelivery->delivered_by_admin_id);

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 6: Verify Migration Rollback Safety
        // ────────────────────────────────────────────────────────────────────────────
        $this->migration->down();

        $this->assertFalse(Schema::hasColumn('order_items', 'fulfillment_status'));
        $this->assertFalse(Schema::hasColumn('order_items', 'delivered_at'));
        $this->assertFalse(Schema::hasColumn('order_items', 'delivered_by_admin_id'));

        // Verify underlying order and item records remain fully intact after rollback
        $this->assertDatabaseHas('orders', ['id' => $shippedOrder->id]);
        $this->assertDatabaseHas('order_items', ['id' => $itemShippedId]);

        // Re-apply migration up so testing environment remains in consistent migrated state
        $this->migration->up();
        $this->assertTrue(Schema::hasColumn('order_items', 'fulfillment_status'));
    }
}
