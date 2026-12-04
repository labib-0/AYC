<?php

namespace Tests\Feature\Shipping;

use App\Models\Coupon;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Shipping\WeightBasedShippingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\View;
use Tests\TestCase;

class Order116AndPackagingCalculationAuditTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private User $admin;
    private WeightBasedShippingService $weightShipping;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'name' => 'Audit Customer',
            'email' => 'audit-buyer@example.test',
            'role' => 'customer',
            'email_verified_at' => now(),
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Audit Admin',
            'email' => 'audit-admin@ayaanclothing.com',
            'role' => 'admin',
            'email_verified_at' => now(),
        ]);

        SystemSetting::set('weight_shipping_enabled', '1', 'shipping');
        SystemSetting::set('shipping_rate_per_kg_usd', '12.00', 'shipping');
        SystemSetting::set('tax_enabled', '0', 'tax');
        SystemSetting::set('tax_rate_percent', '0', 'tax');

        $this->weightShipping = app(WeightBasedShippingService::class);
    }

    /**
     * Exact Order 116 Scenario:
     * - SKU 1 (200 pcs ordered, profile pkg_qty=200, 2 ctn x 20kg, 13.5kg net): 40.00 kg
     * - SKU 2 (232 pcs ordered, profile pkg_qty=232, 3 ctn x 20kg): 60.00 kg
     * - SKU 3 (32 pcs ordered, profile pkg_qty=967, 7 ctn x 16kg, 13.5kg net):
     *   Line weight = (112/967)*32 = 3.706308 kg; proportional cartons = ceil((32/967)*7) = 1 ctn;
     *   proportional gross = 3.706308 kg; proportional CBM = 0.0720 m3.
     */
    private function createOrder116Products(): array
    {
        $p1 = Product::factory()->create([
            'name' => 'Puma Mens T-shirt',
            'sku' => 'PUM-TSH-PUM-9941-01',
            'wholesale_price' => 3.30,
            'full_stock_price' => 3.30,
            'stock' => 200,
            'moq' => 200,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'shipping_door_to_door_default_usd' => 3.00, // 200 * 3.00 = $600.00
            'shipping_fob_default_usd' => 1.00,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p1->id,
            'package_quantity' => 200,
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 20.00,
            'net_weight' => 13.50,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $p2 = Product::factory()->create([
            'name' => 'BOYS SHORT SLEEVE T-SHIRT',
            'sku' => 'ZAR-TSH-BOY-2563-01',
            'wholesale_price' => 1.40,
            'full_stock_price' => 1.40,
            'stock' => 232,
            'moq' => 232,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'shipping_door_to_door_default_usd' => 2.00, // 232 * 2.00 = $464.00
            'shipping_fob_default_usd' => 0.75,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p2->id,
            'package_quantity' => 232,
            'carton_count' => 3,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 20.00,
            'net_weight' => null,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $p3 = Product::factory()->create([
            'name' => 'GIRLS PRINT BARREL TROUSERS',
            'sku' => 'ZAR-TRO-GIR-1427-01',
            'wholesale_price' => 2.00,
            'full_stock_price' => 2.00,
            'stock' => 32,
            'moq' => 32,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'shipping_door_to_door_default_usd' => 5.64, // 32 * 5.64 = $180.48 (Sum = $1,244.48)
            'shipping_fob_default_usd' => 1.20,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p3->id,
            'package_quantity' => 967,
            'carton_count' => 7,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 16.00,
            'net_weight' => 13.50,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        return [$p1, $p2, $p3];
    }

    public function test_01_and_02_order_116_exact_multi_sku_reconciliation_and_proportional_packaging(): void
    {
        [$p1, $p2, $p3] = $this->createOrder116Products();

        // Checkout Preview Quote API must match persistence calculations
        $quoteRes = $this->actingAs($this->customer)->postJson('/api/v1/shipping/quote', [
            'country_code' => 'AF',
            'city' => 'Thakurgaon',
            'postal_code' => '5100',
            'address1' => '565 Gouripur Dailatpur',
            'shipping_mode' => 'all',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 200],
                ['product_id' => $p2->id, 'quantity' => 232],
                ['product_id' => $p3->id, 'quantity' => 32],
            ],
        ]);
        $quoteRes->assertStatus(200);
        $this->assertEquals(1048.80, (float) $quoteRes->json('goods_value'));
        $this->assertEquals(1244.48, (float) $quoteRes->json('modes.door_to_door.shipping_cost'));
        $this->assertEquals(2293.28, (float) $quoteRes->json('modes.door_to_door.total_payable'));
        $this->assertEquals(6, (int) $quoteRes->json('shipment_specs.carton_count'));
        $this->assertEquals(103.706308, (float) $quoteRes->json('shipment_specs.gross_weight'));
        $this->assertEquals(0.432, (float) $quoteRes->json('shipment_specs.total_cbm'));

        // Place actual Order through checkout endpoint
        $orderRes = $this->actingAs($this->customer)->postJson('/api/v1/orders', [
            'shipping_name' => 'asdad',
            'shipping_phone' => '05678395732',
            'email' => 'asd@asd.add',
            'shipping_address1' => '565 Gouripur Dailatpur',
            'shipping_city' => 'Thakurgaon',
            'shipping_postal_code' => '5100',
            'shipping_country_code' => 'AF',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 200, 'unit_price' => 3.30],
                ['product_id' => $p2->id, 'quantity' => 232, 'unit_price' => 1.40],
                ['product_id' => $p3->id, 'quantity' => 32, 'unit_price' => 2.00],
            ],
        ]);
        $orderRes->assertStatus(201);
        $orderId = $orderRes->json('data.id') ?? $orderRes->json('id');
        $order = Order::with(['items', 'payments'])->findOrFail($orderId);

        // Verify stored financial and physical figures under per-piece pricing
        $this->assertEquals(1048.80, (float) $order->subtotal);
        $this->assertEquals('per_piece_product', $order->shipping_pricing_model);
        $this->assertEquals(1244.48, (float) $order->shipping_cost);
        $this->assertEquals(2293.28, (float) $order->total_amount);

        // Critical Check: Physical packaging metadata retains exact Carton count = 6 (2+3+1), CBM = 0.4320, Gross Weight = 103.706308 kg
        $snap = $order->shipping_snapshot;
        $this->assertEquals(6, (int) $snap['carton_count']);
        $this->assertEqualsWithDelta(103.706308, (float) $snap['gross_weight'], 0.0001);
        $this->assertEqualsWithDelta(0.432, (float) $snap['cbm'], 0.0001);
        $this->assertTrue((bool) ($snap['packaging_scaled'] ?? false));
        $this->assertEquals('pending', $order->payment_status);

        // Per-line shipping snapshot verification
        $item3 = $order->items->firstWhere('product_id', $p3->id);
        $this->assertEquals(5.64, (float) $item3->shipping_rate_per_piece_usd);
        $this->assertEquals(180.48, (float) $item3->shipping_line_total_usd);

        // Documents Parity (PI, CI, Offer Sheet, Packing List, Order Summary API)
        $pi = app(ProformaInvoiceService::class)->generateForOrder($order);
        $ci = app(CommercialInvoiceService::class)->generateForOrder($order);
        $plDoc = $order->getCommercialDocument('PACKING_LIST');

        $this->assertEquals(6, (int) $pi['shipping_snapshot']['carton_count']);
        $this->assertEquals(103.71, (float) $pi['shipping_snapshot']['gross_weight']);
        $this->assertEquals(0.432, (float) $pi['shipping_snapshot']['cbm']);
        $this->assertEquals(1244.48, (float) $pi['shipping']);
        $this->assertEquals(2293.28, (float) $pi['grandTotal']);

        $this->assertEquals(6, (int) $ci['shipping_snapshot']['carton_count']);
        $this->assertEquals(103.71, (float) $ci['shipping_snapshot']['gross_weight']);
        $this->assertEquals(0.432, (float) $ci['shipping_snapshot']['cbm']);
        $this->assertEquals(2293.28, (float) $ci['financials']['grand_total']);
        $this->assertEquals(0.00, (float) $ci['financials']['paid_amount']);
        $this->assertEquals(2293.28, (float) $ci['financials']['balance_due']);
        $this->assertFalse($ci['is_payment_verified']);

        $this->assertEquals(6, (int) $plDoc['totals_summary']['total_cartons']);
        $this->assertEqualsWithDelta(103.706308, (float) $plDoc['totals_summary']['total_gross_weight'], 0.01);
        $this->assertEqualsWithDelta(0.432, (float) $plDoc['totals_summary']['total_cbm'], 0.0001);

        // Render Blade HTML to confirm zero regression on PI & CI templates
        $piHtml = View::make('pdf.proforma-invoice', ['doc' => $pi])->render();
        $ciHtml = View::make('pdf.commercial-invoice', ['doc' => $ci])->render();
        $this->assertStringContainsString('$2,293.28', $piHtml);
        $this->assertStringContainsString('103.71 KG', $piHtml);
        $this->assertStringContainsString('$2,293.28', $ciHtml);
        $this->assertStringContainsString('103.71 kg', $ciHtml);
    }

    public function test_03_to_07_weight_units_conversions_scaling_and_priority_hierarchy(): void
    {
        // Weight in grams (250g/pc * 40 pcs = 10.0 kg)
        $gramProd = Product::factory()->create([
            'wholesale_price' => 5.00,
            'weight_grams' => 250,
            'unit_weight_kg' => null,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $gramProd->id,
            'package_quantity' => 40,
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 11.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        // Weight in lbs (20.00 lbs per carton x 2 cartons = 40.00 lbs = 18.1436948 kg / 100 pcs = 0.181437 kg/pc)
        $lbsProd = Product::factory()->create([
            'wholesale_price' => 4.00,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $lbsProd->id,
            'package_quantity' => 100,
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 20.00, // lbs per carton
            'weight_unit' => 'lbs',
            'is_active' => true,
        ]);

        // Priority hierarchy: unit_weight_kg overrides weight_grams and profile
        $overrideProd = Product::factory()->create([
            'wholesale_price' => 10.00,
            'unit_weight_kg' => 0.75,
            'weight_grams' => 300,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $overrideProd->id,
            'package_quantity' => 50,
            'carton_count' => 1,
            'carton_length' => 50,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 10.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        // Test qty < package_quantity (10 pcs of lbsProd pkg_qty=100, 2 ctn) -> 1 ctn, 1.814369 kg
        $smallCalc = $this->weightShipping->calculateOrderShipping(
            [['product' => $lbsProd, 'quantity' => 10]],
            'door_to_door'
        );
        $this->assertEqualsWithDelta(1.814369, $smallCalc['total_weight_kg'], 0.0001);
        $this->assertEquals(1, $smallCalc['shipping_snapshot']['carton_count']);
        $this->assertEqualsWithDelta(1.814369, $smallCalc['shipping_snapshot']['gross_weight'], 0.0001);

        // Test qty > package_quantity (250 pcs of lbsProd pkg_qty=100, 2 ctn) -> ceil(2.5*2)=5 ctns, 45.359237 kg
        $largeCalc = $this->weightShipping->calculateOrderShipping(
            [['product' => $lbsProd, 'quantity' => 250]],
            'door_to_door'
        );
        $this->assertEqualsWithDelta(45.359237, $largeCalc['total_weight_kg'], 0.0001);
        $this->assertEquals(5, $largeCalc['shipping_snapshot']['carton_count']);

        // Grams & Unit Weight Priority verification
        $gramResolved = $this->weightShipping->resolveProductUnitWeight($gramProd, 40);
        $this->assertEquals('product_weight_grams', $gramResolved['source']);
        $this->assertEquals(0.25, $gramResolved['unit_weight_kg']);

        $overrideResolved = $this->weightShipping->resolveProductUnitWeight($overrideProd, 50);
        $this->assertEquals('product_unit_weight_kg', $overrideResolved['source']);
        $this->assertEquals(0.75, $overrideResolved['unit_weight_kg']);
    }

    public function test_08_to_13_dynamic_rate_discuss_directly_historical_immutability_and_tax_discount(): void
    {
        [$p1, $p2, $p3] = $this->createOrder116Products();

        // 8. Tax = 10% on net merchandise ONLY ($1,048.80 - $48.80 = $1,000.00 -> $100.00 tax);
        // Shipping = $1,244.48 -> Total = $1,000 + $100 + $1,244.48 = $2,344.48
        SystemSetting::set('tax_enabled', '1', 'tax');
        SystemSetting::set('tax_rate_percent', '10', 'tax');

        $coupon = Coupon::create([
            'code' => 'AUDIT4880',
            'discount_type' => Coupon::TYPE_FIXED,
            'discount_value' => 48.80,
            'min_spend' => 0,
            'is_active' => true,
        ]);

        $orderRes = $this->actingAs($this->customer)->postJson('/api/v1/orders', [
            'shipping_name' => 'Tax Discount Buyer',
            'shipping_phone' => '1234567890',
            'email' => 'tax@example.test',
            'shipping_address1' => 'Street 1',
            'shipping_city' => 'Berlin',
            'shipping_postal_code' => '10115',
            'shipping_country_code' => 'DE',
            'shipping_delivery_mode' => 'door_to_door',
            'coupon_code' => $coupon->code,
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 200, 'unit_price' => 3.30],
                ['product_id' => $p2->id, 'quantity' => 232, 'unit_price' => 1.40],
                ['product_id' => $p3->id, 'quantity' => 32, 'unit_price' => 2.00],
            ],
        ]);
        $orderRes->assertStatus(201);
        $orderId = $orderRes->json('data.id') ?? $orderRes->json('id');
        $order = Order::findOrFail($orderId);

        $this->assertEquals(100.00, (float) $order->tax_amount);
        $this->assertEquals(1244.48, (float) $order->shipping_cost);
        $this->assertEquals(2344.48, (float) $order->total_amount);

        // 11 & 12. Mutate product per-piece shipping rates AFTER order creation -> historical order MUST stay unchanged
        $p1->update(['shipping_door_to_door_default_usd' => 9.99]);
        $p3->shippingPackageProfiles()->update(['gross_weight' => 99.0, 'carton_count' => 20]);

        $order->refresh();
        $this->assertEquals(1244.48, (float) $order->shipping_cost);
        $this->assertEquals(2344.48, (float) $order->total_amount);
        $piHistorical = app(ProformaInvoiceService::class)->generateForOrder($order);
        $this->assertEquals(6, (int) $piHistorical['shipping_snapshot']['carton_count']);
        $this->assertEquals(103.71, (float) $piHistorical['shipping_snapshot']['gross_weight']);

        // 10. New customer checkout rejects discuss_directly, while historical discuss_directly orders stay immutable
        $this->actingAs($this->customer)->postJson('/api/v1/orders', [
            'shipping_name' => 'Discuss Buyer',
            'shipping_phone' => '1234567890',
            'email' => 'discuss@example.test',
            'shipping_address1' => 'Street 2',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'shipping_country_code' => 'BD',
            'shipping_delivery_mode' => 'discuss_directly',
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 200, 'unit_price' => 3.30],
            ],
        ])->assertStatus(422);

        $legacyDiscuss = Order::factory()->create([
            'user_id' => $this->customer->id,
            'email' => 'legacy-discuss@example.test',
            'subtotal' => 660.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 660.00,
            'shipping_delivery_mode' => 'discuss_directly',
            'shipping_included_in_payable' => false,
            'shipping_pricing_model' => null,
            'shipping_method' => 'Discuss Directly',
        ]);
        $dPiHtml = View::make('pdf.proforma-invoice', ['doc' => app(ProformaInvoiceService::class)->generateForOrder($legacyDiscuss)])->render();
        $this->assertStringContainsString('Excluded', $dPiHtml);
    }

    public function test_17_missing_weight_blocks_door_to_door_but_allows_discuss_directly(): void
    {
        $unconfiguredRateProduct = Product::factory()->withoutShippingPricing()->create([
            'name' => 'No Rate Product',
            'wholesale_price' => 15.00,
            'stock' => 200,
            'moq' => 10,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'status' => 'published',
        ]);

        // Door-to-Door is blocked when product Door-to-Door rate is missing, while FOB — Discuss Directly succeeds
        $failD2d = $this->actingAs($this->customer)->postJson('/api/v1/orders', [
            'shipping_name' => 'Blocked Buyer',
            'shipping_phone' => '1234567890',
            'email' => 'blocked@example.test',
            'shipping_address1' => '1 Main St',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'SW1A 1AA',
            'shipping_country_code' => 'GB',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $unconfiguredRateProduct->id, 'quantity' => 50, 'unit_price' => 15.00],
            ],
        ]);
        $this->assertContains($failD2d->status(), [422, 400]);

        $fobAllowed = $this->actingAs($this->customer)->postJson('/api/v1/orders', [
            'shipping_name' => 'Allowed FOB Buyer',
            'shipping_phone' => '1234567890',
            'email' => 'allowed-fob@example.test',
            'shipping_address1' => '1 Main St',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'SW1A 1AA',
            'shipping_country_code' => 'GB',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $unconfiguredRateProduct->id, 'quantity' => 50, 'unit_price' => 15.00],
            ],
        ]);
        $fobAllowed->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_pricing_model', 'fob_discuss_directly')
            ->assertJsonPath('data.shipping_cost', 0)
            ->assertJsonPath('data.shipping_included_in_payable', false);
    }

    public function test_18_pending_payment_not_treated_as_paid_while_confirmed_payment_settles_balance(): void
    {
        [$p1] = $this->createOrder116Products();

        $orderRes = $this->actingAs($this->customer)->postJson('/api/v1/orders', [
            'shipping_name' => 'Payment Parity Buyer',
            'shipping_phone' => '1234567890',
            'email' => 'pay@example.test',
            'shipping_address1' => '1 Main St',
            'shipping_city' => 'Paris',
            'shipping_postal_code' => '75001',
            'shipping_country_code' => 'FR',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 200, 'unit_price' => 3.30],
            ],
        ]);
        $orderRes->assertStatus(201);
        $orderId = $orderRes->json('data.id') ?? $orderRes->json('id');
        $order = Order::with('payments')->findOrFail($orderId);

        // Total = $660.00 goods + (200 * $3.00 = $600.00) shipping = $1,260.00; initial pending payment must leave paid=0
        $auth = $order->calculateAuthoritativeTotal();
        $this->assertEquals(1260.00, $auth['total_amount']);
        $this->assertEquals(1260.00, $auth['commercial_invoice_total']);
        $ciPending = app(CommercialInvoiceService::class)->generateForOrder($order);
        $this->assertEquals(0.00, (float) $ciPending['financials']['paid_amount']);
        $this->assertEquals(1260.00, (float) $ciPending['financials']['balance_due']);
        $this->assertFalse($ciPending['is_payment_verified']);

        // Confirm payment -> paid = 1260.00, balance = 0.00, is_payment_verified = true
        Payment::where('order_id', $order->id)->update(['status' => 'confirmed', 'confirmed_at' => now()]);
        $order->update(['payment_status' => 'paid', 'paid_amount' => 1260.00]);
        $order->load('payments');
        $ciPaid = app(CommercialInvoiceService::class)->generateForOrder($order);
        $this->assertEquals(1260.00, (float) $ciPaid['financials']['paid_amount']);
        $this->assertEquals(0.00, (float) $ciPaid['financials']['balance_due']);
        $this->assertTrue($ciPaid['is_payment_verified']);
    }
}
