<?php

namespace Tests\Feature\Order;

use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class GenuineOrderRecoveryTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $recreatedCustomer;
    protected User $otherCustomer;
    protected string $snapshotPath;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);
        Storage::fake('local');
        Mail::fake();
        Notification::fake();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'email' => 'superadmin@ayaanclothing.com',
        ]);

        $this->recreatedCustomer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'name' => 'Sumon Prodhan',
            'email' => 'sumonpro.dev@gmail.com',
            'email_verified_at' => now(),
        ]);

        $this->otherCustomer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'name' => 'Unrelated Buyer',
            'email' => 'unrelated@example.com',
            'email_verified_at' => now(),
        ]);

        $this->snapshotPath = sys_get_temp_dir() . '/test_genuine_recovery_' . uniqid() . '.json';
    }

    protected function tearDown(): void
    {
        if (is_file($this->snapshotPath)) {
            @unlink($this->snapshotPath);
        }
        parent::tearDown();
    }

    protected function createCatalogProduct(string $sku, string $name, int $stock = 500): array
    {
        $brand = Brand::factory()->create(['name' => 'Brand ' . $sku]);
        $product = Product::factory()->create([
            'brand_id' => $brand->id,
            'name' => $name,
            'sku' => $sku,
            'wholesale_price' => 4.00,
            'moq' => 100,
            'stock' => $stock,
            'status' => 'published',
        ]);
        ProductImage::create([
            'product_id' => $product->id,
            'image_url' => 'https://example.com/garment.jpg',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
        $inv = Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => $stock,
        ]);

        return [$product, $inv];
    }

    public function test_dry_run_and_recovery_restore_orders_remapped_customer_documents_and_idempotency(): void
    {
        [$productA, $invA] = $this->createCatalogProduct('REC-SKU-001', 'Heavy Denim Jacket', 1000);
        [$productB, $invB] = $this->createCatalogProduct('REC-SKU-002', 'Combed Cotton Tee', 2000);

        $snapshot = [
            'old_user_id' => 180,
            'target_user_id' => $this->recreatedCustomer->id,
            'expected_customer_email' => 'sumonpro.dev@gmail.com',
            'orders' => [
                [
                    'id' => 110,
                    'order_number' => 'AYN-20261125-CUESLB',
                    'user_id' => 180,
                    'status' => 'pending',
                    'payment_status' => 'pending',
                    'fulfillment_status' => 'unfulfilled',
                    'currency' => 'USD',
                    'subtotal' => 800.00,
                    'shipping_cost' => 0.00,
                    'tax_amount' => 0.00,
                    'discount_amount' => 0.00,
                    'total_amount' => 800.00,
                    'email' => 'sumonpro.dev@gmail.com',
                    'shipping_name' => 'Sumon Prodhan',
                    'shipping_phone' => '01402042826',
                    'shipping_address1' => 'Dhaka 1212',
                    'shipping_city' => 'Dhaka',
                    'shipping_postal_code' => '1212',
                    'shipping_country_code' => 'BD',
                    'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
                    'carrier' => 'AYAAN CLOTHING Export Desk',
                    'payment_method' => 'proforma_invoice',
                    'placed_at' => '2026-11-25 12:59:32',
                    'created_at' => '2026-11-25 12:59:32',
                    'updated_at' => '2026-11-25 12:59:32',
                ],
                [
                    'id' => 115,
                    'order_number' => 'AYN-20261125-59CF5V',
                    'user_id' => 180,
                    'status' => 'pending',
                    'payment_status' => 'pending',
                    'fulfillment_status' => 'unfulfilled',
                    'currency' => 'USD',
                    'subtotal' => 1200.00,
                    'shipping_cost' => 0.00,
                    'tax_amount' => 0.00,
                    'discount_amount' => 0.00,
                    'total_amount' => 1200.00,
                    'email' => 'ferarriaga5@hotmail.com',
                    'shipping_name' => 'Fernando Arriaga',
                    'shipping_phone' => '6862098168',
                    'shipping_address1' => '389 ROOD RD. SUITE #10',
                    'shipping_city' => 'Calexico',
                    'shipping_region' => 'California',
                    'shipping_postal_code' => '92231',
                    'shipping_country_code' => 'US',
                    'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
                    'carrier' => 'AYAAN CLOTHING Export Desk',
                    'payment_method' => 'proforma_invoice',
                    'placed_at' => '2026-11-25 14:51:45',
                    'created_at' => '2026-11-25 14:51:45',
                    'updated_at' => '2026-11-25 14:51:46',
                ],
            ],
            'order_items' => [
                [
                    'id' => 307,
                    'order_id' => 110,
                    'product_id' => $productA->id,
                    'product_variant_id' => null,
                    'product_name' => $productA->name,
                    'product_slug' => $productA->slug,
                    'sku' => $productA->sku,
                    'quantity' => 200,
                    'unit_price' => 4.00,
                    'line_total' => 800.00,
                    'fulfillment_status' => 'unfulfilled',
                    'created_at' => '2026-11-25 12:59:32',
                    'updated_at' => '2026-11-25 12:59:32',
                ],
                [
                    'id' => 327,
                    'order_id' => 115,
                    'product_id' => $productB->id,
                    'product_variant_id' => null,
                    'product_name' => $productB->name,
                    'product_slug' => $productB->slug,
                    'sku' => $productB->sku,
                    'quantity' => 300,
                    'unit_price' => 4.00,
                    'line_total' => 1200.00,
                    'fulfillment_status' => 'unfulfilled',
                    'created_at' => '2026-11-25 14:51:45',
                    'updated_at' => '2026-11-25 14:51:45',
                ],
            ],
            'payments' => [
                [
                    'id' => 119,
                    'order_id' => 110,
                    'transaction_id' => 'txn_h1dw4ybcvlldb0bp',
                    'provider' => 'proforma_invoice',
                    'amount' => 800.00,
                    'currency' => 'USD',
                    'status' => 'pending',
                    'created_at' => '2026-11-25 12:59:32',
                    'updated_at' => '2026-11-25 12:59:32',
                ],
                [
                    'id' => 124,
                    'order_id' => 115,
                    'transaction_id' => 'txn_lhvcuqs7qi2dbxyo',
                    'provider' => 'proforma_invoice',
                    'amount' => 1200.00,
                    'currency' => 'USD',
                    'status' => 'pending',
                    'created_at' => '2026-11-25 14:51:45',
                    'updated_at' => '2026-11-25 14:51:45',
                ],
            ],
            'order_status_events' => [
                [
                    'id' => 182,
                    'order_id' => 110,
                    'user_id' => 180,
                    'event_type' => 'order_placed',
                    'message' => 'Order #AYN-20261125-CUESLB placed successfully.',
                    'created_at' => '2026-11-25 12:59:32',
                    'updated_at' => '2026-11-25 12:59:32',
                ],
                [
                    'id' => 187,
                    'order_id' => 115,
                    'user_id' => 180,
                    'event_type' => 'order_placed',
                    'message' => 'Order #AYN-20261125-59CF5V placed successfully.',
                    'created_at' => '2026-11-25 14:51:45',
                    'updated_at' => '2026-11-25 14:51:45',
                ],
            ],
        ];

        file_put_contents($this->snapshotPath, json_encode($snapshot));

        // 1. Dry-run mutates nothing
        $this->artisan('ayaan:recover-genuine-order', [
            '--source-file' => $this->snapshotPath,
            '--dry-run' => true,
        ])->assertExitCode(0);

        $this->assertDatabaseCount('orders', 0);

        // 2. Execute recovers both orders linked to recreated customer ID without touching inventory (pending orders)
        $this->artisan('ayaan:recover-genuine-order', [
            '--source-file' => $this->snapshotPath,
            '--execute' => true,
        ])->assertExitCode(0);

        $this->assertDatabaseCount('orders', 2);
        $this->assertDatabaseHas('orders', [
            'id' => 110,
            'order_number' => 'AYN-20261125-CUESLB',
            'user_id' => $this->recreatedCustomer->id,
            'total_amount' => 800.00,
        ]);
        $this->assertDatabaseHas('orders', [
            'id' => 115,
            'order_number' => 'AYN-20261125-59CF5V',
            'user_id' => $this->recreatedCustomer->id,
            'shipping_name' => 'Fernando Arriaga',
        ]);
        $this->assertSame(1000, (int) $invA->fresh()->quantity);
        $this->assertSame(2000, (int) $invB->fresh()->quantity);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseCount('order_items', 2);

        // Zero customer notifications or mails dispatched during recovery
        Mail::assertNothingSent();
        Notification::assertNothingSent();

        // 3. Idempotent rerun creates zero duplicates
        $this->artisan('ayaan:recover-genuine-order', [
            '--source-file' => $this->snapshotPath,
            '--execute' => true,
        ])->assertExitCode(0);

        $this->assertDatabaseCount('orders', 2);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseCount('order_items', 2);

        // 4. Customer Portal API sees both restored orders; unrelated customer sees zero
        Sanctum::actingAs($this->recreatedCustomer);
        $custList = $this->getJson('/api/v1/orders')->assertStatus(200);
        $this->assertCount(2, $custList->json('data'));

        Sanctum::actingAs($this->otherCustomer);
        $otherList = $this->getJson('/api/v1/orders')->assertStatus(200);
        $this->assertCount(0, $otherList->json('data'));

        // Customer cannot view unrelated; owner can view PI and Offer Sheet without cover summary page
        $this->getJson('/api/v1/orders/110')->assertStatus(403);
        Sanctum::actingAs($this->recreatedCustomer);
        $piRes = $this->get('/api/v1/orders/110/documents/PROFORMA_INVOICE?format=pdf')->assertStatus(200);
        $this->assertStringStartsWith('%PDF-', $piRes->getContent());

        $osRes = $this->get('/api/v1/orders/110/documents/OFFER_SHEET?format=pdf')->assertStatus(200);
        $this->assertStringStartsWith('%PDF-', $osRes->getContent());
        $this->assertStringNotContainsString('ORDER COMMERCIAL OFFER SUMMARY', $osRes->getContent());

        // 5. Admin Order Management API sees both restored orders and search works
        Sanctum::actingAs($this->superAdmin);
        $adminList = $this->getJson('/api/v1/admin/orders?search=AYN-20261125-CUESLB')->assertStatus(200);
        $this->assertCount(1, $adminList->json('data.data'));
    }

    public function test_decremented_genuine_order_reapplies_inventory_deduction_once_and_blocks_conflicts(): void
    {
        [$product, $inv] = $this->createCatalogProduct('DEC-SKU-003', 'Fleece Pullover', 900);

        $snapshot = [
            'old_user_id' => 180,
            'target_user_id' => $this->recreatedCustomer->id,
            'orders' => [[
                'id' => 111,
                'order_number' => 'AYN-20261125-PAID01',
                'user_id' => 180,
                'status' => 'confirmed',
                'payment_status' => 'paid',
                'fulfillment_status' => 'unfulfilled',
                'currency' => 'USD',
                'subtotal' => 400.00,
                'total_amount' => 400.00,
                'shipping_name' => 'Sumon Prodhan',
                'shipping_address1' => 'Dhaka 1212',
                'shipping_city' => 'Dhaka',
                'shipping_postal_code' => '1212',
                'shipping_country_code' => 'BD',
                'payment_method' => 'proforma_invoice',
                'payment_details' => ['inventory_decremented' => true],
                'created_at' => '2026-11-25 13:00:00',
                'updated_at' => '2026-11-25 13:05:00',
            ]],
            'order_items' => [[
                'id' => 399,
                'order_id' => 111,
                'product_id' => $product->id,
                'product_name' => $product->name,
                'product_slug' => $product->slug,
                'sku' => $product->sku,
                'quantity' => 100,
                'unit_price' => 4.00,
                'line_total' => 400.00,
            ]],
        ];

        file_put_contents($this->snapshotPath, json_encode($snapshot));

        // First execute deducts 100 units once (900 -> 800)
        $exit = \Illuminate\Support\Facades\Artisan::call('ayaan:recover-genuine-order', [
            '--source-file' => $this->snapshotPath,
            '--execute' => true,
        ]);
        $this->assertSame(0, $exit, \Illuminate\Support\Facades\Artisan::output());

        $this->assertSame(800, (int) $inv->fresh()->quantity);
        $this->assertSame(1, AdminInventoryAdjustment::where('inventory_id', $inv->id)->count());

        // Second execute is strictly idempotent: stock stays 800
        $this->artisan('ayaan:recover-genuine-order', [
            '--source-file' => $this->snapshotPath,
            '--execute' => true,
        ])->assertExitCode(0);

        $this->assertSame(800, (int) $inv->fresh()->quantity);
        $this->assertSame(1, AdminInventoryAdjustment::where('inventory_id', $inv->id)->count());

        // Conflicting order ID (same ID 111, different order_number) aborts cleanly without overwriting
        $conflictSnapshot = $snapshot;
        $conflictSnapshot['orders'][0]['order_number'] = 'AYN-CONFLICT-999';
        file_put_contents($this->snapshotPath, json_encode($conflictSnapshot));

        $this->artisan('ayaan:recover-genuine-order', [
            '--source-file' => $this->snapshotPath,
            '--execute' => true,
        ])->assertExitCode(1);

        $this->assertSame('AYN-20261125-PAID01', Order::find(111)->order_number);
    }
}
