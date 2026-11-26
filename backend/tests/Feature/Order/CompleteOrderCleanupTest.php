<?php

namespace Tests\Feature\Order;

use App\Models\Address;
use App\Models\AdminInventoryAdjustment;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CompleteOrderCleanupTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $customer;
    protected Warehouse $warehouse;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'email' => 'superadmin@ayaanclothing.com',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email' => 'customer@example.com',
            'name' => 'Test Customer',
        ]);

        $this->warehouse = Warehouse::create([
            'name' => 'Uttara Warehouse',
            'code' => 'WH-UTTARA-01',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Men Apparel',
            'slug' => 'men-apparel',
            'is_active' => true,
        ]);
    }

    /**
     * Helper to create test product with variant and inventory.
     */
    protected function createProductWithStock(string $name, int $stockQty): array
    {
        $product = Product::create([
            'category_id' => $this->category->id,
            'name' => $name,
            'slug' => \Illuminate\Support\Str::slug($name) . '-' . uniqid(),
            'sku' => 'SKU-' . strtoupper(uniqid()),
            'stock' => $stockQty,
            'price' => 25.00,
            'status' => 'published',
            'is_sold_out' => false,
        ]);

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'title' => 'Standard',
            'sku' => $product->sku . '-STD',
            'stock' => $stockQty,
            'price' => 25.00,
        ]);

        $inventory = Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => $stockQty,
        ]);

        return [$product, $variant, $inventory];
    }

    /**
     * Helper to create order item with proper schema columns.
     */
    protected function createOrderItem(Order $order, Product $product, ProductVariant $variant, int $quantity = 100, float $unitPrice = 25.00): OrderItem
    {
        return OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'product_slug' => $product->slug,
            'sku' => $variant->sku,
            'variant_title' => $variant->title,
            'quantity' => $quantity,
            'unit_price' => $unitPrice,
            'line_total' => $quantity * $unitPrice,
            'fulfillment_status' => 'unfulfilled',
        ]);
    }

    public function test_dry_run_does_not_mutate_orders_or_inventory(): void
    {
        [$product, $variant, $inventory] = $this->createProductWithStock('Dry Run Boxer', 800);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'AYN-DRYRUN-001',
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 5000,
            'total_amount' => 5000,
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        $this->createOrderItem($order, $product, $variant, 200, 25.00);

        $exitCode = $this->artisan('ayc:complete-order-cleanup', [
            '--dry-run' => true,
            '--batch-id' => 'TEST_DRY_RUN_BATCH',
        ])->run();

        $this->assertSame(0, $exitCode);

        // Orders must remain untouched
        $this->assertDatabaseHas('orders', ['id' => $order->id]);
        $this->assertDatabaseCount('orders', 1);

        // Stock must remain unchanged
        $this->assertSame(800, (int) $inventory->fresh()->quantity);
        $this->assertSame(800, (int) $product->fresh()->stock);
        $this->assertSame(800, (int) $variant->fresh()->stock);

        // No inventory adjustment logs created
        $this->assertDatabaseCount('admin_inventory_adjustments', 0);
    }

    public function test_decremented_order_is_restored_and_cleaned_up(): void
    {
        [$product, $variant, $inventory] = $this->createProductWithStock('Restoration Shirt', 800);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'AYN-RESTORE-001',
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 5000,
            'total_amount' => 5000,
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        $this->createOrderItem($order, $product, $variant, 200, 25.00);

        $exitCode = $this->artisan('ayc:complete-order-cleanup', [
            '--execute' => true,
            '--batch-id' => 'TEST_RESTORE_BATCH_001',
        ])->run();

        $this->assertSame(0, $exitCode);

        // Stock must be restored: 800 + 200 = 1000
        $this->assertSame(1000, (int) $inventory->fresh()->quantity);
        $this->assertSame(1000, (int) $product->fresh()->stock);
        $this->assertSame(1000, (int) $variant->fresh()->stock);

        // Audit adjustment log must exist with batch id
        $this->assertDatabaseHas('admin_inventory_adjustments', [
            'inventory_id' => $inventory->id,
            'adjustment_amount' => 200,
            'resulting_quantity' => 1000,
        ]);
        $adj = AdminInventoryAdjustment::first();
        $this->assertStringContainsString('TEST_RESTORE_BATCH_001', $adj->reason);

        // Orders table must be empty
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
    }

    public function test_already_restored_order_is_not_restored_again(): void
    {
        [$product, $variant, $inventory] = $this->createProductWithStock('Already Restored Hoodie', 1000);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'AYN-ALREADY-RESTORED-001',
            'status' => 'cancelled',
            'payment_status' => 'refunded',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 2500,
            'total_amount' => 2500,
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
            ],
        ]);

        $this->createOrderItem($order, $product, $variant, 100, 25.00);

        $exitCode = $this->artisan('ayc:complete-order-cleanup', [
            '--execute' => true,
            '--batch-id' => 'TEST_ALREADY_RESTORED_BATCH',
        ])->run();

        $this->assertSame(0, $exitCode);

        // Stock must remain 1000 (no double restoration)
        $this->assertSame(1000, (int) $inventory->fresh()->quantity);
        $this->assertSame(1000, (int) $product->fresh()->stock);

        // Zero adjustments made
        $this->assertDatabaseCount('admin_inventory_adjustments', 0);

        // Order is cleaned up
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_unpaid_order_is_cleaned_up_without_stock_increment(): void
    {
        [$product, $variant, $inventory] = $this->createProductWithStock('Pending Polo', 500);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'AYN-PENDING-001',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 2500,
            'total_amount' => 2500,
            'payment_details' => [
                'inventory_decremented' => false,
            ],
        ]);

        $this->createOrderItem($order, $product, $variant, 100, 25.00);

        $exitCode = $this->artisan('ayc:complete-order-cleanup', [
            '--execute' => true,
            '--batch-id' => 'TEST_PENDING_BATCH',
        ])->run();

        $this->assertSame(0, $exitCode);

        // Stock remains 500
        $this->assertSame(500, (int) $inventory->fresh()->quantity);
        $this->assertSame(500, (int) $product->fresh()->stock);

        // Orders table empty
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_partially_restored_order_only_restores_remaining_eligible_items(): void
    {
        [$product1, $variant1, $inv1] = $this->createProductWithStock('Item 1 (Already Restored)', 1000);
        [$product2, $variant2, $inv2] = $this->createProductWithStock('Item 2 (To Restore)', 900);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'AYN-PARTIAL-001',
            'status' => 'processing',
            'payment_status' => 'paid',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 5000,
            'total_amount' => 5000,
            'payment_details' => [
                'inventory_decremented' => true,
                'inventory_partially_restored' => true,
                'inventory_warehouse_id' => $this->warehouse->id,
                'restored_item_ids' => [], // Will update with item1's id
            ],
        ]);

        $item1 = $this->createOrderItem($order, $product1, $variant1, 100, 25.00);
        $item2 = $this->createOrderItem($order, $product2, $variant2, 100, 25.00);

        // Mark item1 as already restored
        $order->payment_details = [
            'inventory_decremented' => true,
            'inventory_partially_restored' => true,
            'inventory_warehouse_id' => $this->warehouse->id,
            'restored_item_ids' => [$item1->id],
        ];
        $order->save();

        $exitCode = $this->artisan('ayc:complete-order-cleanup', [
            '--execute' => true,
            '--batch-id' => 'TEST_PARTIAL_BATCH',
        ])->run();

        $this->assertSame(0, $exitCode);

        // Item 1 was already restored, so inv1 remains 1000
        $this->assertSame(1000, (int) $inv1->fresh()->quantity);

        // Item 2 was NOT restored previously, so inv2 is incremented: 900 + 100 = 1000
        $this->assertSame(1000, (int) $inv2->fresh()->quantity);
        $this->assertSame(1000, (int) $product2->fresh()->stock);

        $this->assertDatabaseCount('orders', 0);
    }

    public function test_customer_accounts_addresses_and_catalogs_are_preserved(): void
    {
        $address = Address::create([
            'user_id' => $this->customer->id,
            'address_type' => 'shipping',
            'name' => 'Test Customer',
            'phone' => '+1234567890',
            'country_code' => 'US',
            'city' => 'New York',
            'postal_code' => '10001',
            'address_line_1' => '123 Main Street',
            'is_default' => true,
        ]);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'AYN-CUST-PRESERVE-001',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 100,
            'total_amount' => 100,
            'payment_details' => [],
        ]);

        $this->artisan('ayc:complete-order-cleanup', [
            '--execute' => true,
            '--batch-id' => 'TEST_PRESERVE_BATCH',
        ])->assertSuccessful();

        // Customer account is intact
        $this->assertDatabaseHas('users', [
            'id' => $this->customer->id,
            'email' => 'customer@example.com',
            'role' => User::ROLE_CUSTOMER,
        ]);

        // Customer address is intact
        $this->assertDatabaseHas('addresses', [
            'id' => $address->id,
            'user_id' => $this->customer->id,
            'address_line_1' => '123 Main Street',
        ]);

        // Super Admin account is intact
        $this->assertDatabaseHas('users', [
            'id' => $this->superAdmin->id,
            'email' => 'superadmin@ayaanclothing.com',
        ]);
    }

    public function test_customer_documents_endpoint_returns_empty_after_cleanup(): void
    {
        Sanctum::actingAs($this->customer);

        $response = $this->getJson('/api/v1/customer/documents');

        $response->assertStatus(200);
        $data = $response->json();

        // After all orders are cleaned up, customer has 0 documents
        $documents = $data['documents'] ?? $data['data'] ?? $data;
        $this->assertIsArray($documents);
        $this->assertCount(0, $documents);
    }

    public function test_idempotent_rerun_on_empty_orders_table_succeeds(): void
    {
        $this->assertDatabaseCount('orders', 0);

        $exitCode = $this->artisan('ayc:complete-order-cleanup', [
            '--execute' => true,
            '--batch-id' => 'TEST_IDEMPOTENT_BATCH',
        ])->run();

        $this->assertSame(0, $exitCode);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_cleanup_removes_order_notifications_while_preserving_rfq_notifications(): void
    {
        DB::table('notifications')->insert([
            [
                'id' => (string) \Illuminate\Support\Str::uuid(),
                'type' => 'App\\Notifications\\OrderLifecycleNotification',
                'notifiable_type' => User::class,
                'notifiable_id' => $this->customer->id,
                'data' => json_encode(['order_number' => 'AYN-TEST-001']),
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => (string) \Illuminate\Support\Str::uuid(),
                'type' => 'App\\Notifications\\RfqCreatedNotification',
                'notifiable_type' => User::class,
                'notifiable_id' => $this->customer->id,
                'data' => json_encode(['rfq_number' => 'RFQ-TEST-001']),
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        $exitCode = $this->artisan('ayaan:cleanup-test-orders', [
            '--execute' => true,
            '--batch-id' => 'TEST_NOTIF_CLEANUP',
        ])->run();

        $this->assertSame(0, $exitCode);
        $this->assertDatabaseMissing('notifications', [
            'type' => 'App\\Notifications\\OrderLifecycleNotification',
        ]);
        $this->assertDatabaseHas('notifications', [
            'type' => 'App\\Notifications\\RfqCreatedNotification',
        ]);
    }
}
