<?php

namespace Tests\Feature\Order;

use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderEmailDispatch;
use App\Models\OrderItem;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CleanupSpecificDemoOrdersTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $sumonCustomer;
    protected User $otherCustomer;
    protected array $createdArtifactPaths = [];

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);
        Mail::fake();
        Notification::fake();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'name' => 'Ayaan Super Admin',
            'email' => 'superadmin@ayaanclothing.com',
            'email_verified_at' => now(),
        ]);

        $this->sumonCustomer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'name' => 'Sumon Prodhan',
            'email' => 'sumonpro.dev@gmail.com',
            'email_verified_at' => now(),
        ]);

        $this->otherCustomer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'name' => 'Other Customer',
            'email' => 'otherbuyer@example.com',
            'email_verified_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        foreach ($this->createdArtifactPaths as $path) {
            if (File::isDirectory($path)) {
                File::deleteDirectory($path);
            } elseif (File::isFile($path)) {
                File::delete($path);
            }
        }
        parent::tearDown();
    }

    protected function createProductWithSinglePoolStock(string $sku, string $name, int $stock = 5000): array
    {
        $brand = Brand::factory()->create(['name' => 'Brand ' . $sku]);
        $product = Product::factory()->create([
            'brand_id' => $brand->id,
            'name' => $name,
            'sku' => $sku,
            'wholesale_price' => 1.30,
            'moq' => 100,
            'stock' => $stock,
            'status' => 'published',
            'is_sold_out' => false,
        ]);

        ProductImage::create([
            'product_id' => $product->id,
            'image_url' => 'https://example.com/item.jpg',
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

    protected function createOrderGraph(
        User $owner,
        string $orderNumber,
        Product $product,
        int $qty,
        float $unitPrice,
        array $overrides = []
    ): Order {
        $total = round($qty * $unitPrice, 2);

        $order = Order::factory()->create(array_merge([
            'user_id' => $owner->id,
            'order_number' => $orderNumber,
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => $total,
            'shipping_cost' => 0.00,
            'tax_amount' => 0.00,
            'discount_amount' => 0.00,
            'total_amount' => $total,
            'email' => $owner->email,
            'shipping_name' => $owner->name,
            'payment_method' => 'proforma_invoice',
            'payment_details' => null,
        ], $overrides));

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => null,
            'product_name' => $product->name,
            'product_slug' => $product->slug,
            'sku' => $product->sku,
            'quantity' => $qty,
            'unit_price' => $unitPrice,
            'line_total' => $total,
            'fulfillment_status' => 'unfulfilled',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'transaction_id' => 'txn_' . strtolower(Str::random(12)),
            'provider' => 'proforma_invoice',
            'amount' => $total,
            'currency' => 'USD',
            'status' => $order->payment_status,
        ]);

        OrderStatusEvent::create([
            'order_id' => $order->id,
            'user_id' => $owner->id,
            'event_type' => 'order_placed',
            'message' => "Order #{$orderNumber} placed successfully.",
        ]);

        OrderEmailDispatch::create([
            'order_id' => $order->id,
            'email_type' => 'order_placed',
            'recipient_email' => $owner->email,
            'idempotency_key' => 'dispatch_' . strtolower(Str::random(16)),
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        return $order;
    }

    protected function createFakeOrderPdfArtifact(Order $order, string $filename): string
    {
        $dir = storage_path("app/private/documents_cache/order_{$order->id}");
        File::ensureDirectoryExists($dir);
        $file = "{$dir}/{$filename}";
        File::put($file, "%PDF-1.4\n%Mock cached order document\n%%EOF\n");
        $this->createdArtifactPaths[] = $dir;
        return $file;
    }

    protected function createFakeProductOfferSheet(Product $product): string
    {
        $dir = storage_path("app/private/product_offer_sheets/{$product->id}");
        File::ensureDirectoryExists($dir);
        $file = "{$dir}/OFFER_SHEET_canonical.pdf";
        File::put($file, "%PDF-1.4\n%Product Offer Sheet\n%%EOF\n");
        $this->createdArtifactPaths[] = $dir;
        return $file;
    }

    public function test_dry_run_audits_without_mutating_database_inventory_or_cached_documents(): void
    {
        [$product, $inv] = $this->createProductWithSinglePoolStock('SIN-TSH-BOY-4803-01', "Boy's Short Sleeve T-Shirt", 10856);

        $demo1 = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-CUESLB', $product, 500, 1.30);
        $demo2 = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-RQNO0R', $product, 500, 1.30);
        $demo3 = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-MPRNA3', $product, 1000, 1.30);
        $genuine = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-59CF5V', $product, 5100, 2.00, [
            'email' => 'ferarriaga5@hotmail.com',
            'shipping_name' => 'Fernando Arriaga',
        ]);

        $demoPdf = $this->createFakeOrderPdfArtifact($demo1, 'PROFORMA_INVOICE_demo.pdf');
        $genuinePdf = $this->createFakeOrderPdfArtifact($genuine, 'PROFORMA_INVOICE_genuine.pdf');
        $productPdf = $this->createFakeProductOfferSheet($product);

        $exitCode = Artisan::call('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--customer-email' => 'sumonpro.dev@gmail.com',
            '--order-number' => ['AYN-20261125-CUESLB', 'AYN-20261125-RQNO0R', 'AYN-20261125-MPRNA3'],
            '--preserve-order-number' => ['AYN-20261125-59CF5V'],
            '--dry-run' => true,
        ]);

        $this->assertSame(0, $exitCode, Artisan::output());
        $this->assertDatabaseCount('orders', 4);
        $this->assertSame(10856, (int) $inv->fresh()->quantity);
        $this->assertDatabaseCount('admin_inventory_adjustments', 0);
        $this->assertFileExists($demoPdf);
        $this->assertFileExists($genuinePdf);
        $this->assertFileExists($productPdf);
    }

    public function test_executes_targeted_deletion_for_exact_three_demo_orders_case_d_and_preserves_genuine_order(): void
    {
        [$product, $inv] = $this->createProductWithSinglePoolStock('SIN-TSH-BOY-4803-01', "Boy's Short Sleeve T-Shirt", 10856);

        $demo1 = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-CUESLB', $product, 500, 1.30);
        $demo2 = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-RQNO0R', $product, 500, 1.30);
        $demo3 = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-MPRNA3', $product, 1000, 1.30);
        $genuine = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-59CF5V', $product, 5100, 2.00, [
            'email' => 'ferarriaga5@hotmail.com',
            'shipping_name' => 'Fernando Arriaga',
        ]);

        $demoPdf1 = $this->createFakeOrderPdfArtifact($demo1, 'PROFORMA_INVOICE_110.pdf');
        $demoPdf2 = $this->createFakeOrderPdfArtifact($demo2, 'PROFORMA_INVOICE_111.pdf');
        $demoPdf3 = $this->createFakeOrderPdfArtifact($demo3, 'PROFORMA_INVOICE_112.pdf');
        $genuinePdf = $this->createFakeOrderPdfArtifact($genuine, 'PROFORMA_INVOICE_115.pdf');
        $productPdf = $this->createFakeProductOfferSheet($product);

        // Scoped receipt files in public/order-receipts
        $receiptDir = storage_path('app/public/order-receipts');
        File::ensureDirectoryExists($receiptDir);
        $demoReceipt = "{$receiptDir}/demo_{$demo1->id}.pdf";
        $genuineReceipt = "{$receiptDir}/genuine_{$genuine->id}.pdf";
        File::put($demoReceipt, '%PDF-1.4 demo receipt');
        File::put($genuineReceipt, '%PDF-1.4 genuine receipt');
        $this->createdArtifactPaths[] = $demoReceipt;
        $this->createdArtifactPaths[] = $genuineReceipt;
        $demo1->payments()->first()->update(['receipt_path' => "order-receipts/demo_{$demo1->id}.pdf"]);
        $genuine->payments()->first()->update(['receipt_path' => "order-receipts/genuine_{$genuine->id}.pdf"]);

        // Seed scoped + genuine notifications
        DB::table('notifications')->insert([
            [
                'id' => (string) Str::uuid(),
                'type' => 'App\\Notifications\\OrderLifecycleNotification',
                'notifiable_type' => User::class,
                'notifiable_id' => $this->sumonCustomer->id,
                'data' => json_encode(['order_id' => $demo1->id, 'order_number' => $demo1->order_number]),
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => (string) Str::uuid(),
                'type' => 'App\\Notifications\\OrderLifecycleNotification',
                'notifiable_type' => User::class,
                'notifiable_id' => $this->sumonCustomer->id,
                'data' => json_encode(['order_id' => $genuine->id, 'order_number' => $genuine->order_number]),
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        // Execute cleanup
        $exitCode = Artisan::call('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--customer-email' => 'sumonpro.dev@gmail.com',
            '--order-number' => ['AYN-20261125-CUESLB', 'AYN-20261125-RQNO0R', 'AYN-20261125-MPRNA3'],
            '--preserve-order-number' => ['AYN-20261125-59CF5V'],
            '--execute' => true,
        ]);

        $this->assertSame(0, $exitCode, Artisan::output());

        // Only the genuine order remains in DB and all children for demo orders are gone
        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseMissing('orders', ['order_number' => 'AYN-20261125-CUESLB']);
        $this->assertDatabaseMissing('orders', ['order_number' => 'AYN-20261125-RQNO0R']);
        $this->assertDatabaseMissing('orders', ['order_number' => 'AYN-20261125-MPRNA3']);
        $this->assertDatabaseHas('orders', [
            'id' => $genuine->id,
            'order_number' => 'AYN-20261125-59CF5V',
            'user_id' => $this->sumonCustomer->id,
            'shipping_name' => 'Fernando Arriaga',
            'total_amount' => 10200.00,
        ]);

        $this->assertDatabaseCount('order_items', 1);
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseCount('order_status_events', 1);
        $this->assertDatabaseCount('order_email_dispatches', 1);
        $this->assertDatabaseCount('notifications', 1);

        // Case D: stock MUST NOT be inflated for unpaid pending orders that never decremented stock
        $this->assertSame(10856, (int) $inv->fresh()->quantity);
        $this->assertSame(10856, (int) $product->fresh()->stock);
        $this->assertDatabaseCount('admin_inventory_adjustments', 0);

        // Order-specific artifacts removed while genuine order PDF, genuine receipt, and product Offer Sheet stay intact
        $this->assertFileDoesNotExist($demoPdf1);
        $this->assertFileDoesNotExist($demoPdf2);
        $this->assertFileDoesNotExist($demoPdf3);
        $this->assertFileDoesNotExist($demoReceipt);
        $this->assertFileExists($genuinePdf);
        $this->assertFileExists($genuineReceipt);
        $this->assertFileExists($productPdf);

        // Zero customer notifications or emails fired
        Mail::assertNothingSent();
        Notification::assertNothingSent();

        // API visibility checks: Customer Portal & Admin Orders see ONLY genuine order; deleted order returns 404; preserved PI downloads clean PDF
        Sanctum::actingAs($this->sumonCustomer);
        $custOrders = $this->getJson('/api/v1/orders')->assertStatus(200);
        $this->assertCount(1, $custOrders->json('data'));
        $this->assertSame('AYN-20261125-59CF5V', $custOrders->json('data.0.order_number'));
        $this->getJson("/api/v1/orders/{$demo1->id}")->assertStatus(404);
        $this->get("/api/v1/orders/{$demo1->id}/documents/PROFORMA_INVOICE?format=pdf")->assertStatus(404);
        $genuinePiRes = $this->get("/api/v1/orders/{$genuine->id}/documents/PROFORMA_INVOICE?format=pdf")->assertStatus(200);
        $this->assertStringStartsWith('%PDF-', $genuinePiRes->getContent());

        Sanctum::actingAs($this->superAdmin);
        $adminOrders = $this->getJson('/api/v1/admin/orders')->assertStatus(200);
        $this->assertCount(1, $adminOrders->json('data.data'));
        $this->assertSame('AYN-20261125-59CF5V', $adminOrders->json('data.data.0.order_number'));

        // Idempotent second run exits cleanly with zero side effects
        $secondExit = Artisan::call('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--customer-email' => 'sumonpro.dev@gmail.com',
            '--order-number' => ['AYN-20261125-CUESLB', 'AYN-20261125-RQNO0R', 'AYN-20261125-MPRNA3'],
            '--preserve-order-number' => ['AYN-20261125-59CF5V'],
            '--execute' => true,
        ]);
        $this->assertSame(0, $secondExit, Artisan::output());
        $this->assertDatabaseCount('orders', 1);
        $this->assertSame(10856, (int) $inv->fresh()->quantity);
    }

    public function test_exact_reference_matching_never_fuzzy_matches_rqn00r_to_rqno0r(): void
    {
        [$product, $inv] = $this->createProductWithSinglePoolStock('SKU-EXACT-1', 'Exact Match Shirt', 1000);
        $rqno0r = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-RQNO0R', $product, 200, 2.00);

        $exit = Artisan::call('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--order-number' => ['AYN-20261125-RQN00R'],
            '--execute' => true,
        ]);

        $this->assertSame(0, $exit, Artisan::output());
        $this->assertDatabaseHas('orders', [
            'id' => $rqno0r->id,
            'order_number' => 'AYN-20261125-RQNO0R',
        ]);
        $this->assertSame(1000, (int) $inv->fresh()->quantity);
    }

    public function test_restores_decremented_order_inventory_once_and_skips_already_restored_order(): void
    {
        [$productA, $invA] = $this->createProductWithSinglePoolStock('SKU-RESTORE-1', 'Confirmed Demo Hoodie', 850);
        [$productB, $invB] = $this->createProductWithSinglePoolStock('SKU-RESTORE-2', 'Cancelled Demo Tee', 1000);

        $decrementedOrder = $this->createOrderGraph($this->sumonCustomer, 'AYN-DEMO-PAID-001', $productA, 150, 5.00, [
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'payment_details' => ['inventory_decremented' => true],
        ]);

        $alreadyRestoredOrder = $this->createOrderGraph($this->sumonCustomer, 'AYN-DEMO-CANCEL-002', $productB, 250, 4.00, [
            'status' => 'cancelled',
            'payment_status' => 'refunded',
            'payment_details' => ['inventory_decremented' => true, 'inventory_restored' => true],
        ]);

        $exit = Artisan::call('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--order-number' => [$decrementedOrder->order_number, $alreadyRestoredOrder->order_number],
            '--execute' => true,
        ]);

        $this->assertSame(0, $exit, Artisan::output());
        $this->assertDatabaseCount('orders', 0);

        // Order A restored +150 (850 -> 1000); Order B stayed 1000 (no double restoration)
        $this->assertSame(1000, (int) $invA->fresh()->quantity);
        $this->assertSame(1000, (int) $invB->fresh()->quantity);
        $this->assertSame(1, AdminInventoryAdjustment::where('inventory_id', $invA->id)->count());
        $this->assertSame(0, AdminInventoryAdjustment::where('inventory_id', $invB->id)->count());
    }

    public function test_aborts_with_zero_mutations_on_wrong_owner_delivered_status_or_preserve_overlap(): void
    {
        [$product, $inv] = $this->createProductWithSinglePoolStock('SKU-GUARD-1', 'Guarded Tee', 900);

        $foreignOrder = $this->createOrderGraph($this->otherCustomer, 'AYN-FOREIGN-001', $product, 100, 3.00);
        $deliveredOrder = $this->createOrderGraph($this->sumonCustomer, 'AYN-DELIVERED-002', $product, 100, 3.00, [
            'status' => 'delivered',
            'fulfillment_status' => 'delivered',
        ]);
        $preservedOrder = $this->createOrderGraph($this->sumonCustomer, 'AYN-20261125-59CF5V', $product, 100, 3.00);

        $pdfForeign = $this->createFakeOrderPdfArtifact($foreignOrder, 'PI.pdf');
        $pdfDelivered = $this->createFakeOrderPdfArtifact($deliveredOrder, 'PI.pdf');

        // 1. Foreign owner rejected
        $this->artisan('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--order-number' => [$foreignOrder->order_number],
            '--execute' => true,
        ])->assertExitCode(1);

        // 2. Delivered status rejected
        $this->artisan('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--order-number' => [$deliveredOrder->order_number],
            '--execute' => true,
        ])->assertExitCode(1);

        // 3. Preserved overlap rejected
        $this->artisan('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--order-number' => [$preservedOrder->order_number],
            '--preserve-order-number' => [$preservedOrder->order_number],
            '--execute' => true,
        ])->assertExitCode(1);

        // 4. Customer email mismatch rejected
        $this->artisan('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--customer-email' => $this->otherCustomer->email,
            '--order-number' => [$preservedOrder->order_number],
            '--execute' => true,
        ])->assertExitCode(1);

        // 5. Conflicting dry-run + execute flags rejected
        $this->artisan('ayaan:cleanup-specific-demo-orders', [
            '--customer-id' => (string) $this->sumonCustomer->id,
            '--order-number' => [$deliveredOrder->order_number],
            '--dry-run' => true,
            '--execute' => true,
        ])->assertExitCode(1);

        $this->assertDatabaseCount('orders', 3);
        $this->assertSame(900, (int) $inv->fresh()->quantity);
        $this->assertFileExists($pdfForeign);
        $this->assertFileExists($pdfDelivered);
    }
}
