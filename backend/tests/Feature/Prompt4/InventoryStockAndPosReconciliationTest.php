<?php

namespace Tests\Feature\Prompt4;

use App\Models\Inventory;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use App\Models\AdminInventoryAdjustment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class InventoryStockAndPosReconciliationTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $customer;
    private Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
            'email' => 'pos.buyer@example.com',
        ]);

        $this->warehouse = Warehouse::create([
            'code' => 'WH-POS-01',
            'name' => 'Main Fulfilment Center',
            'country_code' => 'BD',
            'is_active' => true,
        ]);
    }

    /**
     * Test stock increment (+50) and decrement (-50) updates inventory quantity and parent stock.
     */
    public function test_inventory_stock_increment_and_decrement(): void
    {
        $product = Product::create([
            'name' => 'Premium Oxford Shirt',
            'slug' => 'premium-oxford-shirt',
            'sku' => 'OXF-SHIRT-01',
            'price' => 20.00,
            'unit_price' => 20.00,
            'stock' => 100,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);

        $inv = Inventory::create([
            'product_id' => $product->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 100,
        ]);

        // 1. Increment by 50 (from 100 to 150)
        $incResponse = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inv->id,
            'adjustment_amount' => 50,
            'reason' => 'Restock shipment received from factory',
        ]);

        $incResponse->assertOk();
        $this->assertEquals(150, $inv->fresh()->quantity);
        $this->assertEquals(150, $product->fresh()->stock);

        // Verify adjustment log
        $this->assertDatabaseHas('admin_inventory_adjustments', [
            'inventory_id' => $inv->id,
            'previous_quantity' => 100,
            'resulting_quantity' => 150,
            'adjustment_amount' => 50,
        ]);

        // 2. Decrement by 50 (from 150 back to 100)
        $decResponse = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inv->id,
            'adjustment_amount' => -50,
            'reason' => 'Damaged items written off',
        ]);

        $decResponse->assertOk();
        $this->assertEquals(100, $inv->fresh()->quantity);
        $this->assertEquals(100, $product->fresh()->stock);
    }

    /**
     * Test realistic 2,850 to 2,800 deduction scenario and negative stock protection.
     */
    public function test_inventory_2850_to_2800_deduction_and_negative_stock_rejection(): void
    {
        $product = Product::create([
            'name' => 'Denim Export Jeans',
            'slug' => 'denim-export-jeans',
            'sku' => 'JEANS-EXP-2850',
            'price' => 18.00,
            'unit_price' => 18.00,
            'stock' => 2850,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);

        $inv = Inventory::create([
            'product_id' => $product->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 2850,
        ]);

        // Deduct 50 units
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inv->id,
            'adjustment_amount' => -50,
            'reason' => 'Bulk sample distribution',
        ]);

        $response->assertOk();
        $this->assertEquals(2800, $inv->fresh()->quantity);
        $this->assertEquals(2800, $product->fresh()->stock);

        // Attempt to deduct 3,000 units (more than 2,800 available) - must be rejected
        $negativeResponse = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inv->id,
            'adjustment_amount' => -3000,
            'reason' => 'Invalid bulk transfer',
        ]);

        $negativeResponse->assertStatus(422);
        // Quantity remains unchanged
        $this->assertEquals(2800, $inv->fresh()->quantity);
    }

    /**
     * Test source-of-truth reconciliation rule:
     * Reconciles parent product stock ONLY when product has single variant or no variant,
     * and total warehouse inventory across all records is zero.
     * Never blindly reconciles parent stock when multiple variants exist.
     */
    public function test_inventory_source_of_truth_reconciliation_multi_variant_protection(): void
    {
        // 1. Single variant product with 0 inventory but 500 catalog stock -> reconciles
        $singleProd = Product::create([
            'name' => 'Single Variant Cap',
            'slug' => 'single-variant-cap',
            'sku' => 'CAP-001',
            'price' => 10.00,
            'stock' => 500,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);

        $singleVariant = ProductVariant::create([
            'product_id' => $singleProd->id,
            'title' => 'Universal',
            'sku' => 'CAP-001-UNI',
            'color' => 'Navy',
            'size' => 'Universal',
            'stock' => 0,
            'price' => 10.00,
        ]);

        $singleInv = Inventory::create([
            'product_id' => $singleProd->id,
            'product_variant_id' => $singleVariant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 0,
        ]);

        // Adjust +10 on single variant -> reconciles base 500 + 10 = 510
        $resSingle = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $singleInv->id,
            'adjustment_amount' => 10,
            'reason' => 'Initial stock intake',
        ]);
        $resSingle->assertOk();
        $this->assertEquals(510, $singleInv->fresh()->quantity);

        // 2. Multi-variant product: parent stock 1000, two variants with 0 inventory.
        // It must NOT assign the parent 1000 stock to the first variant!
        $multiProd = Product::create([
            'name' => 'Multi Variant Polo',
            'slug' => 'multi-variant-polo',
            'sku' => 'POLO-MULTI',
            'price' => 15.00,
            'stock' => 1000,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);

        $varS = ProductVariant::create([
            'product_id' => $multiProd->id,
            'title' => 'Small White',
            'sku' => 'POLO-S',
            'color' => 'White',
            'size' => 'S',
            'stock' => 0,
            'price' => 15.00,
        ]);

        $varM = ProductVariant::create([
            'product_id' => $multiProd->id,
            'title' => 'Medium White',
            'sku' => 'POLO-M',
            'color' => 'White',
            'size' => 'M',
            'stock' => 0,
            'price' => 15.00,
        ]);

        $invS = Inventory::create([
            'product_id' => $multiProd->id,
            'product_variant_id' => $varS->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 0,
        ]);

        // Adjust +20 on Small variant -> must NOT become 1020! Must be exactly 0 + 20 = 20!
        $resMulti = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $invS->id,
            'adjustment_amount' => 20,
            'reason' => 'Receiving Small polo batch',
        ]);
        $resMulti->assertOk();
        $this->assertEquals(20, $invS->fresh()->quantity, 'Multi-variant inventory must not inherit total parent stock');
    }

    /**
     * Test POS manual tax amount persistence and calculation.
     */
    public function test_pos_manual_tax_amount_persistence(): void
    {
        $product = Product::create([
            'name' => 'Retail Cashmere Scarf',
            'slug' => 'retail-cashmere-scarf',
            'sku' => 'SCARF-01',
            'price' => 40.00,
            'unit_price' => 40.00,
            'wholesale_price' => 40.00,
            'stock' => 50,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);

        Inventory::create([
            'product_id' => $product->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 50,
        ]);

        // Submit POS order with item total $80 (2 * $40) and manual tax of $12.50
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/pos/orders', [
            'customer_id' => $this->customer->id,
            'warehouse_id' => $this->warehouse->id,
            'items' => [
                [
                    'product_id' => $product->id,
                    'quantity' => 2,
                ],
            ],
            'tax_amount' => 12.50,
            'payment_method' => 'pos_cash',
            'paid_amount' => 92.50,
            'tendered_amount' => 100.00,
        ]);

        $response->assertStatus(201);
        $orderData = $response->json('data');

        $this->assertNotNull($orderData);
        $this->assertEquals(12.50, (float) $orderData['tax_amount']);
        $this->assertEquals(92.50, (float) $orderData['total_amount']);

        // Verify database persistence
        $this->assertDatabaseHas('orders', [
            'id' => $orderData['id'],
            'tax_amount' => 12.50,
            'total_amount' => 92.50,
        ]);
    }

    /**
     * Test zero adjustment amount is rejected with 422 error.
     */
    public function test_inventory_zero_adjustment_rejection(): void
    {
        $product = Product::create([
            'name' => 'Zero Adjustment Shirt',
            'slug' => 'zero-adj-shirt',
            'sku' => 'ZERO-ADJ-01',
            'price' => 15.00,
            'unit_price' => 15.00,
            'stock' => 100,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);

        $inv = Inventory::create([
            'product_id' => $product->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 100,
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson('/api/v1/admin/inventory/adjust', [
            'inventory_id' => $inv->id,
            'adjustment_amount' => 0,
            'reason' => 'Zero amount test',
        ]);

        $response->assertStatus(422);
        $this->assertStringContainsString('cannot be zero', strtolower($response->json('message') ?? ''));
        $this->assertEquals(100, $inv->fresh()->quantity);
    }
}
