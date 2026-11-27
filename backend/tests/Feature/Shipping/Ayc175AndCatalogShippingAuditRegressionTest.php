<?php

namespace Tests\Feature\Shipping;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Shipping\PackageCalculatorService;
use App\Services\Shipping\WeightBasedShippingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class Ayc175AndCatalogShippingAuditRegressionTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private Brand $brand;
    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create([
            'name' => 'G.Q.C',
            'slug' => 'gqc',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'T-Shirts',
            'slug' => 't-shirts',
            'is_active' => true,
        ]);

        SystemSetting::updateOrCreate(['key' => 'shipping_rate_per_kg_usd'], ['value' => '12.00', 'type' => 'float', 'group' => 'shipping']);
        SystemSetting::updateOrCreate(['key' => 'weight_shipping_enabled'], ['value' => '1', 'type' => 'boolean', 'group' => 'shipping']);
        SystemSetting::updateOrCreate(['key' => 'tax_is_enabled'], ['value' => 'false', 'type' => 'boolean', 'group' => 'financials']);
        SystemSetting::updateOrCreate(['key' => 'tax_rate_percent'], ['value' => '0.00', 'type' => 'float', 'group' => 'financials']);
    }

    public function test_ayc_175_and_affected_skus_clear_stale_unit_weight_and_quote_exact_carton_weight(): void
    {
        $p175 = Product::create([
            'name' => "G.Q.C Men's Solid Short Sleeve T-Shirt",
            'slug' => 'gqc-mens-solid-short-sleeve-t-shirt-02',
            'sku' => 'AYC-175',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 100,
            'stock' => 1450,
            'wholesale_price' => 1.00,
            'bulk_pricing_enabled' => true,
            'bulk_threshold' => 500,
            'bulk_price' => 1.00,
            'full_stock_price' => 1.00,
            'unit_weight_kg' => 1.833333, // pre-fix stale bug cleared by migration 000004
            'shipping_door_to_door_default_usd' => 2.64,
            'shipping_fob_default_usd' => 0.90,
        ]);
        ProductVariant::create([
            'product_id' => $p175->id,
            'title' => 'Standard',
            'stock' => 1450,
            'sku' => 'AYC-175-STD',
            'is_active' => true,
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p175->id,
            'package_quantity' => 100,
            'carton_count' => 1,
            'carton_length' => 60.00,
            'carton_width' => 40.00,
            'carton_height' => 30.00,
            'dimension_unit' => 'cm',
            'gross_weight' => 22.00,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $p172 = Product::create([
            'name' => "Best Choice Men's Solid Short Sleeve T-Shirt",
            'slug' => 'best-choice-mens-t-shirt',
            'sku' => 'AYC-172',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 100,
            'stock' => 1000,
            'wholesale_price' => 1.40,
            'full_stock_price' => 1.40,
            'unit_weight_kg' => 5.000000,
            'shipping_door_to_door_default_usd' => 2.40,
            'shipping_fob_default_usd' => 0.80,
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p172->id,
            'package_quantity' => 100,
            'carton_count' => 1,
            'carton_length' => 60.00,
            'carton_width' => 40.00,
            'carton_height' => 30.00,
            'dimension_unit' => 'cm',
            'gross_weight' => 20.00,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        // Run the cleanup migration up() directly and confirm deterministic clearing of stale unit_weight_kg
        $migration = require database_path('migrations/2026_11_26_000004_clear_stale_unit_weight_on_ayc_tshirts_with_carton_profiles.php');
        $migration->up();

        $this->assertNull($p175->fresh()->unit_weight_kg);
        $this->assertNull($p172->fresh()->unit_weight_kg);

        // Verify AYC-175 at qty 100: physical packaging = 22 kg / 0.072 CBM; per-piece shipping = $2.64/pc Door-to-Door & $0.90/pc FOB
        $quote175 = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $p175->id, 'quantity' => 100, 'pricing_mode' => 'standard']],
            'country_code' => 'US',
        ]);
        $quote175->assertStatus(200)
            ->assertJsonPath('shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('goods_value', 100)
            ->assertJsonPath('shipment_specs.gross_weight', 22)
            ->assertJsonPath('shipment_specs.total_cbm', 0.072)
            ->assertJsonPath('modes.door_to_door.available', true)
            ->assertJsonPath('modes.door_to_door.shipping_cost', 264)
            ->assertJsonPath('modes.door_to_door.shipping_per_piece', 2.64)
            ->assertJsonPath('modes.door_to_door.effective_unit_price_with_shipping', 3.64)
            ->assertJsonPath('modes.door_to_door.total_payable', 364)
            ->assertJsonPath('modes.fob.available', true)
            ->assertJsonPath('modes.fob.shipping_cost', 0)
            ->assertJsonPath('modes.fob.shipping_per_piece', null)
            ->assertJsonPath('modes.fob.shipping_included_in_payable', false)
            ->assertJsonPath('modes.fob.total_payable', 100);
        $this->assertEquals(22.0, (float) $quote175->json('shipment_specs.gross_weight'));

        // Verify full stock (1450 pcs) scales proportionally: 1450 * $2.64 = $3,828.00 shipping, $5,278.00 total
        $quoteFull = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $p175->id, 'quantity' => 1450, 'pricing_mode' => 'full_stock']],
            'country_code' => 'US',
        ]);
        $quoteFull->assertStatus(200)
            ->assertJsonPath('modes.door_to_door.shipping_cost', 3828)
            ->assertJsonPath('modes.door_to_door.total_payable', 5278);

        // Verify AYC-172 at qty 100: 100 * $2.40 = $240.00
        $quote172 = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $p172->id, 'quantity' => 100]],
            'country_code' => 'US',
        ]);
        $quote172->assertStatus(200)
            ->assertJsonPath('modes.door_to_door.shipping_cost', 240);
    }

    public function test_range_profile_multi_carton_conversion_and_order_level_fob_vs_door_to_door(): void
    {
        // Multi-carton range profile (100-500 pcs, base 100 pcs = 2 cartons x 15 lbs)
        $prod = Product::create([
            'name' => 'Range Scaled Cotton Polo',
            'slug' => 'range-scaled-polo',
            'sku' => 'RNG-POLO-1',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 50,
            'stock' => 600,
            'wholesale_price' => 5.00,
            'shipping_door_to_door_default_usd' => 1.63,
            'shipping_fob_default_usd' => 0.75,
        ]);
        ProductVariant::create([
            'product_id' => $prod->id,
            'title' => 'Assorted',
            'stock' => 600,
            'sku' => 'RNG-POLO-1-A',
            'is_active' => true,
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $prod->id,
            'package_quantity' => 100,
            'quantity_max' => 500,
            'carton_count' => 2,
            'carton_length' => 24.0,
            'carton_width' => 16.0,
            'carton_height' => 12.0,
            'dimension_unit' => 'in',
            'gross_weight' => 15.0,
            'weight_unit' => 'lbs',
            'is_active' => true,
        ]);

        // For 250 pcs: 2.5x of 100 pcs -> 2.5 * (30 lbs * 0.45359237) = 34.019428 kg physical weight
        $svc = app(WeightBasedShippingService::class);
        $specs250 = $svc->calculateLinePackagingSpecs($prod, 250);
        $expectedKg250 = round(2.5 * PackageCalculatorService::convertWeightToKg(30.0, 'lbs', 10), 6);
        $this->assertEquals(5, $specs250['carton_count']);
        $this->assertEqualsWithDelta($expectedKg250, $specs250['gross_weight_kg'], 0.0001);

        // Place FOB order -> buyer-arranged Discuss Directly ($0 shipping, excluded from payable total = $500.00)
        $fobOrderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'FOB Buyer',
            'shipping_address1' => '10 Port Way',
            'shipping_city' => 'Hamburg',
            'shipping_postal_code' => '20457',
            'shipping_country_code' => 'DE',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $prod->id, 'quantity' => 100]],
        ]);
        $fobOrderRes->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_pricing_model', 'fob_discuss_directly')
            ->assertJsonPath('data.shipping_cost', 0)
            ->assertJsonPath('data.total_amount', 500)
            ->assertJsonPath('data.shipping_included_in_payable', false);

        // Place Door-to-Door order -> $1.63/pc * 100 = $163.00 shipping, $663.00 total
        $d2dOrderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'D2D Buyer',
            'shipping_address1' => '10 Port Way',
            'shipping_city' => 'Hamburg',
            'shipping_postal_code' => '20457',
            'shipping_country_code' => 'DE',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $prod->id, 'quantity' => 100]],
        ]);
        $d2dOrderRes->assertStatus(201);
        $d2dOrder = Order::findOrFail($d2dOrderRes->json('data.id'));
        $this->assertEquals('door_to_door', $d2dOrder->shipping_delivery_mode);
        $this->assertEquals(163.00, (float) $d2dOrder->shipping_cost);
        $this->assertEquals(663.00, (float) $d2dOrder->total_amount);
    }
}
