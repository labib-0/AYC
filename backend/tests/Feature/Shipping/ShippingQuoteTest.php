<?php

namespace Tests\Feature\Shipping;

use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ShippingQuoteTest extends TestCase
{
    use RefreshDatabase;

    protected Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        $this->product = Product::create([
            'name' => 'Premium Polo Wholesale Shirt',
            'slug' => 'premium-polo-wholesale-shirt',
            'sku' => 'AYN-POLO-001',
            'brand' => 'Ayaan Classic',
            'audience' => 'MEN',
            'category_id' => null,
            'wholesale_price' => 22.40,
            'price' => 22.40,
            'bulk_threshold' => 200,
            'bulk_price' => 22.40,
            'moq' => 50,
            'stock' => 1000,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 3.10,
            'shipping_fob_default_usd' => 1.05,
        ]);

        ProductVariant::create([
            'product_id' => $this->product->id,
            'title' => 'Standard / L',
            'size' => 'L',
            'color_name' => 'Navy',
            'stock' => 500,
            'sku' => 'AYN-POLO-001-L',
        ]);

        // Define Authoritative Physical Packaging Profile: 200 pcs = 4 cartons (60x40x30 cm), 88 kg gross (metadata only)
        ProductShippingPackageProfile::create([
            'product_id' => $this->product->id,
            'package_quantity' => 200,
            'quantity_max' => null,
            'carton_count' => 4,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 22.0, // per carton (4 cartons * 22.0 = 88.0 kg total)
            'net_weight' => 20.0,   // per carton (4 cartons * 20.0 = 80.0 kg total)
            'weight_unit' => 'kg',
            'notes' => '4 Master Export Cartons',
            'is_active' => true,
        ]);
    }

    public function test_shipping_quote_calculates_authoritative_packaging_and_per_piece_rates_without_external_calls(): void
    {
        Http::fake();

        $payload = [
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'quantity' => 200,
                ],
            ],
            'country_code' => 'US',
            'city' => 'New York',
            'postal_code' => '10001',
            'address1' => '123 Fashion Ave',
            'shipping_mode' => 'all',
        ];

        $response = $this->postJson('/api/v1/shipping/quote', $payload);

        $response->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('currency', 'USD')
            ->assertJsonPath('shipment_specs.carton_count', 4);

        $this->assertEquals(4480.00, (float) $response->json('goods_value'));
        $this->assertEquals(88.0, (float) $response->json('shipment_specs.gross_weight'));
        $this->assertEquals(0.288, (float) $response->json('shipment_specs.cbm'));

        // Zero outbound SOAP calls to legacy Aramex calculator
        Http::assertNothingSent();

        // 200 pcs * $3.10 = $620.00 Door-to-Door; Sea Cargo = unavailable; FOB = $0.00 (Buyer Arranged)
        $quotes = $response->json('quotes');
        $this->assertCount(3, $quotes);

        $d2dQuote = $quotes[0];
        $this->assertEquals('door_to_door', $d2dQuote['delivery_mode']);
        $this->assertEquals(620.00, (float) $d2dQuote['amount']);
        $this->assertEquals('USD', $d2dQuote['currency']);
        $this->assertTrue($d2dQuote['is_available']);

        $seaQuote = $quotes[1];
        $this->assertEquals('sea_cargo', $seaQuote['delivery_mode']);
        $this->assertNull($seaQuote['amount']);
        $this->assertFalse((bool) $seaQuote['is_available']);

        $fobQuote = $quotes[2];
        $this->assertEquals('fob', $fobQuote['delivery_mode']);
        $this->assertEquals(0.00, (float) $fobQuote['amount']);
        $this->assertEquals('USD', $fobQuote['currency']);
        $this->assertTrue($fobQuote['is_available']);
        $this->assertFalse((bool) $fobQuote['shipping_included_in_payable']);
    }

    public function test_shipping_quote_reports_unavailable_when_product_lacks_per_piece_rates(): void
    {
        $unconfigured = Product::create([
            'name' => 'Draft Rate Polo',
            'slug' => 'draft-rate-polo',
            'sku' => 'AYN-DRAFT-01',
            'wholesale_price' => 10.00,
            'moq' => 10,
            'stock' => 100,
            'status' => 'published',
        ]);

        $response = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $unconfigured->id, 'quantity' => 50]],
            'country_code' => 'US',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('modes.door_to_door.available', false)
            ->assertJsonPath('modes.fob.available', true)
            ->assertJsonPath('modes.fob.shipping_cost', 0);
    }

    public function test_client_cannot_override_shipment_specs_or_rates_with_tampered_values(): void
    {
        $tamperedPayload = [
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'quantity' => 200,
                ],
            ],
            'country_code' => 'US',
            // Attempt to inject fake client values
            'carton_count' => 1,
            'gross_weight' => 0.1,
            'cbm' => 0.001,
            'shipping_cost' => 5.0,
        ];

        $response = $this->postJson('/api/v1/shipping/quote', $tamperedPayload);

        $response->assertStatus(200)
            ->assertJsonPath('shipment_specs.carton_count', 4)
            ->assertJsonPath('modes.door_to_door.shipping_cost', 620);

        $this->assertEquals(88.0, (float) $response->json('shipment_specs.gross_weight'));
        $this->assertEquals(0.288, (float) $response->json('shipment_specs.cbm'));
    }

    public function test_shipping_quote_never_calls_external_carrier_api_across_repeated_queries(): void
    {
        Http::fake();

        $payload = [
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'quantity' => 200,
                ],
            ],
            'country_code' => 'US',
            'city' => 'New York',
            'postal_code' => '10001',
        ];

        $res1 = $this->postJson('/api/v1/shipping/quote', $payload);
        $res1->assertStatus(200)->assertJsonPath('modes.door_to_door.shipping_cost', 620);

        $res2 = $this->postJson('/api/v1/shipping/quote', $payload);
        $res2->assertStatus(200)->assertJsonPath('modes.door_to_door.shipping_cost', 620);

        Http::assertNothingSent();
    }

    public function test_shipping_quote_validates_input_fields(): void
    {
        $response = $this->postJson('/api/v1/shipping/quote', [
            'items' => [],
            'country_code' => 'INVALID_CODE',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonValidationErrors(['items', 'country_code']);
    }
}
