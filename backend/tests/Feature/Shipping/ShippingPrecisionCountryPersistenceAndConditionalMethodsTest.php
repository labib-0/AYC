<?php

namespace Tests\Feature\Shipping;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductShippingCountryRate;
use App\Models\ProductShippingPackageProfile;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\DocumentHelper;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Shipping\ProductShippingPricingService;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShippingPrecisionCountryPersistenceAndConditionalMethodsTest extends TestCase
{
    use DatabaseTransactions;

    protected User $admin;
    protected User $customer;
    protected Brand $brand;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email_verified_at' => now(),
            'password' => Hash::make('password123'),
        ]);

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'email_verified_at' => now(),
            'password' => Hash::make('password123'),
        ]);

        $this->brand = Brand::create([
            'name' => 'Precision Apparel ' . Str::random(5),
            'slug' => 'precision-apparel-' . strtolower(Str::random(5)),
        ]);

        $this->category = Category::create([
            'name' => 'Precision Knitwear ' . Str::random(5),
            'slug' => 'precision-knitwear-' . strtolower(Str::random(5)),
        ]);
    }

    private function baseProductPayload(array $overrides = []): array
    {
        $rand = strtoupper(Str::random(6));
        return array_merge([
            'product_id' => 'AYC-PRC-' . $rand,
            'name' => 'Precision Test Sweater ' . $rand,
            'slug' => 'precision-test-sweater-' . strtolower($rand),
            'sku' => 'PRC-SWE-' . $rand,
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 1.50,
            'standard_price' => 1.50,
            'full_stock_price' => 1.40,
            'moq' => 10,
            'initial_stock' => 1000,
            'status' => 'draft',
            'shipping_package_profiles' => [[
                'package_quantity' => 10,
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'gross_weight' => 4.5,
            ]],
        ], $overrides);
    }

    public function test_7_1_high_precision_decimal_rates_persist_and_calculate_correctly(): void
    {
        Sanctum::actingAs($this->admin);

        // Save 0.00032, 0.00001, 0.00000125, 0.35, 1.7, 12.00, 0.00, null across defaults and countries
        $createRes = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'status' => 'published',
            'shipping_door_to_door_default_usd' => '0.00032',
            'shipping_fob_default_usd' => null,
            'shipping_country_rates' => [
                [
                    'country_code' => 'GB',
                    'door_to_door_price_usd' => '0.00000125',
                    'fob_price_usd' => null,
                ],
                [
                    'country_code' => 'DE',
                    'door_to_door_price_usd' => '0.00001',
                    'fob_price_usd' => '0.35',
                ],
                [
                    'country_code' => 'JP',
                    'door_to_door_price_usd' => '1.7',
                    'fob_price_usd' => '12.00',
                ],
                [
                    'country_code' => 'AE',
                    'door_to_door_price_usd' => '0.00',
                    'fob_price_usd' => null,
                ],
            ],
        ]));

        $createRes->assertStatus(201);
        $productId = (int) $createRes->json('data.id');

        $loaded = $this->getJson("/api/v1/products/{$productId}")->assertStatus(200);
        $this->assertEquals(0.00032, $loaded->json('data.shipping_door_to_door_default_usd'));
        $this->assertNull($loaded->json('data.shipping_fob_default_usd'));

        $product = Product::with(['shippingCountryRates', 'shippingPackageProfiles'])->findOrFail($productId);
        $this->assertSame('0.00032000', (string) $product->shipping_door_to_door_default_usd);
        $this->assertNull($product->shipping_fob_default_usd);

        $ratesByCode = $product->shippingCountryRates->keyBy('country_code');
        $this->assertSame('0.00000125', (string) $ratesByCode['GB']->door_to_door_price_usd);
        $this->assertNull($ratesByCode['GB']->fob_price_usd);
        $this->assertSame('0.00001000', (string) $ratesByCode['DE']->door_to_door_price_usd);
        $this->assertNull($ratesByCode['DE']->fob_price_usd);
        $this->assertSame('1.70000000', (string) $ratesByCode['JP']->door_to_door_price_usd);
        $this->assertNull($ratesByCode['JP']->fob_price_usd);
        $this->assertSame('0.00000000', (string) $ratesByCode['AE']->door_to_door_price_usd);
        $this->assertNull($ratesByCode['AE']->fob_price_usd);

        // Verify Part 1.4 calculation example:
        // Product $1.50/pc, shipping $0.00032/pc (US falls back to D2D default), quantity 200 pcs
        // Subtotal = $300.00, shipping before rounding = 0.064, shipping after rounding = $0.06, total = $300.06
        $pricingService = app(ProductShippingPricingService::class);
        $calc = $pricingService->calculateOrderShipping(
            [['product' => $product, 'quantity' => 200]],
            'door_to_door',
            'US'
        );
        $this->assertTrue($calc['available']);
        $this->assertEquals(0.00032, $calc['line_items'][0]['rate_per_piece_usd']);
        $this->assertEquals(0.064, $calc['line_items'][0]['line_shipping_total_usd']);
        $this->assertEquals(0.064, $calc['shipping_cost_unrounded']);
        $this->assertEquals(0.06, $calc['shipping_cost']);

        $summary = $pricingService->buildQuoteSummary(
            [['product' => $product, 'quantity' => 200]],
            'US',
            300.00
        );
        $this->assertTrue($summary['modes']['door_to_door']['available']);
        $this->assertEquals(0.00032, $summary['modes']['door_to_door']['shipping_per_piece']);
        $this->assertEquals(0.06, $summary['modes']['door_to_door']['shipping_cost']);
        $this->assertEquals(300.06, $summary['modes']['door_to_door']['total_payable']);
        $this->assertTrue($summary['modes']['fob']['available']);
        $this->assertEquals(0.00, $summary['modes']['fob']['shipping_cost']);
        $this->assertEquals(300.00, $summary['modes']['fob']['total_payable']);
        $this->assertFalse($summary['modes']['fob']['shipping_included_in_payable']);

        // Customer cart + order checkout + document precision formatting
        Sanctum::actingAs($this->customer);
        $this->postJson('/api/v1/cart/items', [
            'product_id' => $product->id,
            'quantity' => 200,
            'shipping_method' => 'door_to_door',
            'shipping_country_code' => 'US',
        ])->assertStatus(200);

        $orderRes = $this->postJson('/api/v1/orders', [
            'shipping_name' => 'Buyer Precision',
            'shipping_email' => $this->customer->email,
            'shipping_phone' => '+15551234567',
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'Austin',
            'shipping_region' => 'TX',
            'shipping_postal_code' => '78701',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'shipping_method' => 'door_to_door',
            'payment_method' => 'bank_transfer',
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 200,
            ]],
        ]);
        $orderRes->assertStatus(201);
        $order = Order::with('items')->findOrFail((int) $orderRes->json('data.id'));
        $this->assertEquals(300.00, (float) $order->subtotal);
        $this->assertEquals(0.06, (float) $order->shipping_cost);
        $this->assertEquals(300.06, (float) $order->total_amount);
        $this->assertSame('0.00032000', (string) $order->items->first()->shipping_rate_per_piece_usd);

        $this->assertSame('$0.00032', DocumentHelper::formatPrecisionUsd(0.00032));
        $this->assertSame('$0.00000125', DocumentHelper::formatPrecisionUsd(0.00000125));
        $this->assertSame('$1.50', DocumentHelper::formatPrecisionUsd(1.5));
        $this->assertSame('$0.35', DocumentHelper::formatPrecisionUsd(0.35));

        $piDoc = app(ProformaInvoiceService::class)->generateForOrder($order);
        $this->assertEquals(0.00032, $piDoc['items'][0]['shipping_rate_per_piece_usd']);
        $ciDoc = app(CommercialInvoiceService::class)->generateForOrder($order);
        $this->assertEquals(0.00032, $ciDoc['items'][0]['shipping_rate_per_piece_usd']);

        $piHtml = view('pdf.proforma-invoice', ['doc' => $piDoc, 'order' => $order])->render();
        $this->assertStringContainsString('$0.00032/pc', $piHtml);
        $ciHtml = view('pdf.commercial-invoice', ['doc' => $ciDoc, 'order' => $order])->render();
        $this->assertStringContainsString('$0.00032/pc', $ciHtml);

        // Changing product rate later never alters historical order snapshot
        Sanctum::actingAs($this->admin);
        $this->putJson("/api/v1/products/{$product->id}", [
            'shipping_door_to_door_default_usd' => 9.99,
        ])->assertStatus(200);
        $this->assertSame('0.00032000', (string) $order->fresh()->items->first()->shipping_rate_per_piece_usd);
    }

    public function test_7_2_and_7_3_conditional_publishing_and_country_persistence_lifecycle(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Neither Door-to-Door default nor country override -> Draft allowed, Publish ALSO succeeds (FOB — Discuss Directly always available)
        $draftRes = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ]))->assertStatus(201);
        $pid = (int) $draftRes->json('data.id');

        $this->putJson("/api/v1/products/{$pid}", [
            'status' => 'published',
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'published')
          ->assertJsonPath('data.shipping_pricing_complete', true)
          ->assertJsonPath('data.has_door_to_door_pricing', false);

        // 2. Door-to-Door default ONLY (FOB null) -> Publish succeeds (200)
        $this->putJson("/api/v1/products/{$pid}", [
            'status' => 'published',
            'shipping_door_to_door_default_usd' => '1.70',
            'shipping_fob_default_usd' => null,
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'published')
          ->assertJsonPath('data.shipping_pricing_complete', true)
          ->assertJsonPath('data.has_door_to_door_pricing', true);

        // 3. Clearing Door-to-Door even with legacy FOB input nulls FOB and keeps product published
        $this->putJson("/api/v1/products/{$pid}", [
            'status' => 'published',
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => '0.85',
        ])->assertStatus(200)
          ->assertJsonPath('data.status', 'published')
          ->assertJsonPath('data.shipping_pricing_complete', true)
          ->assertJsonPath('data.shipping_fob_default_usd', null)
          ->assertJsonPath('data.has_door_to_door_pricing', false);

        // 4. Country override lifecycle:
        //    Clear defaults, add GB Door 0.00032 + DE Door 0.00001
        $this->putJson("/api/v1/products/{$pid}", [
            'status' => 'published',
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
            'shipping_country_rates' => [
                ['country_code' => 'GB', 'door_to_door_price_usd' => '0.00032'],
                ['country_code' => 'DE', 'door_to_door_price_usd' => '0.00001'],
            ],
        ])->assertStatus(200)
          ->assertJsonPath('data.shipping_pricing_complete', true)
          ->assertJsonPath('data.has_door_to_door_pricing', true);

        $reloaded = Product::with('shippingCountryRates')->findOrFail($pid);
        $this->assertCount(2, $reloaded->shippingCountryRates);
        $gbBefore = $reloaded->shippingCountryRates->firstWhere('country_code', 'GB');
        $deBefore = $reloaded->shippingCountryRates->firstWhere('country_code', 'DE');
        $this->assertSame('0.00032000', (string) $gbBefore->door_to_door_price_usd);
        $this->assertNull($gbBefore->fob_price_usd);
        $this->assertSame('0.00001000', (string) $deBefore->door_to_door_price_usd);
        $this->assertNull($deBefore->fob_price_usd);

        // Edit GB Door-to-Door rate in place preserving FOB null and record ID, no duplicates
        $this->putJson("/api/v1/products/{$pid}", [
            'shipping_country_rates' => [
                ['country_code' => 'GB', 'door_to_door_price_usd' => '0.00045'],
                ['country_code' => 'DE', 'door_to_door_price_usd' => '0.00001'],
            ],
        ])->assertStatus(200);

        $afterEdit = ProductShippingCountryRate::where('product_id', $pid)->orderBy('country_code')->get();
        $this->assertCount(2, $afterEdit);
        $gbAfter = $afterEdit->firstWhere('country_code', 'GB');
        $this->assertSame($gbBefore->id, $gbAfter->id);
        $this->assertSame('0.00045000', (string) $gbAfter->door_to_door_price_usd);
        $this->assertNull($gbAfter->fob_price_usd);

        // Reject duplicate country code in payload
        $this->putJson("/api/v1/products/{$pid}", [
            'shipping_country_rates' => [
                ['country_code' => 'GB', 'door_to_door_price_usd' => '0.50'],
                ['country_code' => 'gb', 'door_to_door_price_usd' => '0.60'],
            ],
        ])->assertStatus(422);

        // Delete DE override while keeping GB override & product integrity
        $this->putJson("/api/v1/products/{$pid}", [
            'shipping_country_rates' => [
                ['country_code' => 'GB', 'door_to_door_price_usd' => '0.00045'],
            ],
        ])->assertStatus(200);
        $remaining = ProductShippingCountryRate::where('product_id', $pid)->get();
        $this->assertCount(1, $remaining);
        $this->assertSame('GB', $remaining->first()->country_code);
    }
}
