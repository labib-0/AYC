<?php

namespace Tests\Feature\Documents;

use App\Models\Order;
use App\Models\Quotation;
use App\Models\User;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DocumentMigrationUpgradeTest extends TestCase
{
    use RefreshDatabase;

    private $migration;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RbacPermissionCatalogSeeder::class);
        $this->migration = require database_path('migrations/2026_11_12_000002_add_tax_rate_and_document_snapshot_to_orders_and_quotations.php');
    }

    public function test_migration_upgrade_backfill_and_rollback(): void
    {
        // ────────────────────────────────────────────────────────────────────────────
        // STEP 1: Simulate Pre-Migration Database State
        // ────────────────────────────────────────────────────────────────────────────
        $this->migration->down();

        $this->assertFalse(Schema::hasColumn('orders', 'document_snapshot'), 'Pre-migration orders must not have document_snapshot');
        $this->assertFalse(Schema::hasColumn('orders', 'tax_rate'), 'Pre-migration orders must not have tax_rate');
        $this->assertFalse(Schema::hasColumn('quotations', 'document_snapshot'), 'Pre-migration quotations must not have document_snapshot');
        $this->assertFalse(Schema::hasColumn('quotations', 'tax_rate'), 'Pre-migration quotations must not have tax_rate');

        $user = User::factory()->create(['role' => 'customer']);

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 2: Seed Representative Historical Orders in Pre-Migration Schema
        // ────────────────────────────────────────────────────────────────────────────

        // Historical Case A: Demonstrably 5% order
        $order5pctId = DB::table('orders')->insertGetId([
            'order_number' => 'ORD-HIST-005',
            'user_id' => $user->id,
            'email' => 'buyer5@test.com',
            'shipping_name' => 'Historical Buyer 5',
            'shipping_address1' => '123 Test St',
            'shipping_city' => 'Test City',
            'shipping_postal_code' => '12345',
            'shipping_country_code' => 'US',
            'currency' => 'USD',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 50.00,
            'shipping_cost' => 20.00,
            'total_amount' => 1070.00,
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Historical Case B: Zero-tax order
        $order0pctId = DB::table('orders')->insertGetId([
            'order_number' => 'ORD-HIST-000',
            'user_id' => $user->id,
            'email' => 'buyer0@test.com',
            'shipping_name' => 'Historical Buyer 0',
            'shipping_address1' => '123 Test St',
            'shipping_city' => 'Test City',
            'shipping_postal_code' => '12345',
            'shipping_country_code' => 'US',
            'currency' => 'USD',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 1500.00,
            'discount_amount' => 100.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1400.00,
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Historical Case C: Non-zero order with non-standard / unproven rate (3.825%)
        $orderUnprovenId = DB::table('orders')->insertGetId([
            'order_number' => 'ORD-HIST-UNPROVEN',
            'user_id' => $user->id,
            'email' => 'buyerunproven@test.com',
            'shipping_name' => 'Historical Buyer Unproven',
            'shipping_address1' => '123 Test St',
            'shipping_city' => 'Test City',
            'shipping_postal_code' => '12345',
            'shipping_country_code' => 'US',
            'currency' => 'USD',
            'fulfillment_status' => 'unfulfilled',
            'subtotal' => 2000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 76.50,
            'shipping_cost' => 0.00,
            'total_amount' => 2076.50,
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Historical Case D: Quotation with 5% tax
        $quote5pctId = DB::table('quotations')->insertGetId([
            'quotation_number' => 'QUO-HIST-005',
            'user_id' => $user->id,
            'buyer_name' => 'Historical Buyer',
            'buyer_email' => 'buyer@test.com',
            'company_name' => 'Historical Corp',
            'subtotal' => 2000.00,
            'discount_total' => 200.00,
            'tax_amount' => 90.00,
            'shipping_fee' => 0.00,
            'grand_total' => 1890.00,
            'status' => 'sent',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Historical Case E: Quotation with 0% tax
        $quote0pctId = DB::table('quotations')->insertGetId([
            'quotation_number' => 'QUO-HIST-000',
            'user_id' => $user->id,
            'buyer_name' => 'Historical Buyer',
            'buyer_email' => 'buyer@test.com',
            'company_name' => 'Historical Corp',
            'subtotal' => 500.00,
            'discount_total' => 0.00,
            'tax_amount' => 0.00,
            'shipping_fee' => 0.00,
            'grand_total' => 500.00,
            'status' => 'sent',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 3: Run Migration Upgrade (up)
        // ────────────────────────────────────────────────────────────────────────────
        $this->migration->up();

        $this->assertTrue(Schema::hasColumn('orders', 'tax_rate'));
        $this->assertTrue(Schema::hasColumn('orders', 'document_snapshot'));
        $this->assertTrue(Schema::hasColumn('quotations', 'tax_rate'));
        $this->assertTrue(Schema::hasColumn('quotations', 'document_snapshot'));

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 4: Assert Backfill Precision & Invariants
        // ────────────────────────────────────────────────────────────────────────────

        // 1. Proven 5% order received tax_rate = 5.00
        $order5 = DB::table('orders')->where('id', $order5pctId)->first();
        $this->assertEquals(5.00, (float) $order5->tax_rate);
        $this->assertEquals(50.00, (float) $order5->tax_amount, 'Historical tax_amount must remain unchanged');
        $this->assertEquals(1070.00, (float) $order5->total_amount, 'Historical total_amount must remain unchanged');

        // 2. Zero-tax order received tax_rate = 0.00
        $order0 = DB::table('orders')->where('id', $order0pctId)->first();
        $this->assertEquals(0.00, (float) $order0->tax_rate);
        $this->assertEquals(0.00, (float) $order0->tax_amount);
        $this->assertEquals(1400.00, (float) $order0->total_amount);

        // 3. Unproven non-standard order remains tax_rate = NULL to avoid fake rates
        $orderUnproven = DB::table('orders')->where('id', $orderUnprovenId)->first();
        $this->assertNull($orderUnproven->tax_rate, 'Unproven historical tax rate must be NULL');
        $this->assertEquals(76.50, (float) $orderUnproven->tax_amount, 'Unproven tax_amount must be byte-for-byte preserved');
        $this->assertEquals(2076.50, (float) $orderUnproven->total_amount, 'Unproven total_amount must be byte-for-byte preserved');

        // 4. Proven 5% quotation received tax_rate = 5.00
        $quote5 = DB::table('quotations')->where('id', $quote5pctId)->first();
        $this->assertEquals(5.00, (float) $quote5->tax_rate);
        $this->assertEquals(90.00, (float) $quote5->tax_amount);
        $this->assertEquals(1890.00, (float) $quote5->grand_total);

        // 5. Zero-tax quotation received tax_rate = 0.00
        $quote0 = DB::table('quotations')->where('id', $quote0pctId)->first();
        $this->assertEquals(0.00, (float) $quote0->tax_rate);
        $this->assertEquals(0.00, (float) $quote0->tax_amount);
        $this->assertEquals(500.00, (float) $quote0->grand_total);

        // ────────────────────────────────────────────────────────────────────────────
        // STEP 5: Migration Rollback Safety (down)
        // ────────────────────────────────────────────────────────────────────────────
        $this->migration->down();

        $this->assertFalse(Schema::hasColumn('orders', 'tax_rate'));
        $this->assertFalse(Schema::hasColumn('orders', 'document_snapshot'));
        $this->assertFalse(Schema::hasColumn('quotations', 'tax_rate'));
        $this->assertFalse(Schema::hasColumn('quotations', 'document_snapshot'));

        // Restore schema for subsequent test suite execution
        $this->migration->up();
    }
}

