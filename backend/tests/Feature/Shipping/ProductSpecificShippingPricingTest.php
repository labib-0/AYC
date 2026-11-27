<?php

namespace Tests\Feature\Shipping;

use App\Mail\CustomerOrderConfirmationMail;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductShippingCountryRate;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Shipping\ProductShippingPricingService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\View;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductSpecificShippingPricingTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private Brand $brand;
    private Category $category;
    private ProductShippingPricingService $pricingService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        SystemSetting::updateOrCreate(
            ['key' => 'tax_is_enabled'],
            ['value' => 'false', 'type' => 'boolean', 'group' => 'financials']
        );
        SystemSetting::updateOrCreate(
            ['key' => 'tax_rate_percent'],
            ['value' => '0.00', 'type' => 'float', 'group' => 'financials']
        );

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create(['name' => 'Ayaan Export Line', 'slug' => 'ayaan-export-line', 'is_active' => true]);
        $this->category = Category::create(['name' => 'T-Shirts', 'slug' => 't-shirts', 'is_active' => true]);
        $this->pricingService = app(ProductShippingPricingService::class);
    }

    private function createConfiguredProduct(array $attrs = [], array $countryRates = []): Product
    {
        $product = Product::create(array_merge([
            'product_id' => 'AYC-PSP-' . random_int(100, 999),
            'name' => 'Export Cotton Crewneck',
            'slug' => 'export-cotton-crewneck-' . uniqid(),
            'sku' => 'AYN-PSP-' . strtoupper(uniqid()),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 10,
            'stock' => 2000,
            'wholesale_price' => 5.00,
            'full_stock_price' => 4.20,
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 0.75,
        ], $attrs));

        ProductVariant::create([
            'product_id' => $product->id,
            'title' => 'Standard / M',
            'size' => 'M',
            'color_name' => 'Black',
            'stock' => $attrs['stock'] ?? 2000,
            'sku' => $product->sku . '-M',
            'is_active' => true,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 100,
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 22.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        foreach ($countryRates as $row) {
            ProductShippingCountryRate::create(array_merge([
                'product_id' => $product->id,
            ], $row));
        }

        return $product->fresh(['shippingCountryRates', 'shippingPackageProfiles']);
    }

    public function test_scenario_1_2_no_assumed_global_12_usd_and_strictly_two_customer_methods(): void
    {
        $unconfigured = $this->createConfiguredProduct([
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ]);

        // Even if legacy setting exists in DB, quote & checkout NEVER fall back to $12/kg or $0
        SystemSetting::updateOrCreate(['key' => 'shipping_rate_per_kg_usd'], ['value' => '12.00', 'type' => 'float', 'group' => 'shipping']);
        SystemSetting::updateOrCreate(['key' => 'weight_shipping_enabled'], ['value' => '1', 'type' => 'boolean', 'group' => 'shipping']);

        $quote = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $unconfigured->id, 'quantity' => 50]],
            'country_code' => 'US',
        ]);
        $quote->assertStatus(200)
            ->assertJsonPath('shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('rate_per_kg_usd', null)
            ->assertJsonPath('weight_shipping_enabled', false)
            ->assertJsonPath('modes.door_to_door.available', false)
            ->assertJsonPath('modes.fob.available', true)
            ->assertJsonPath('modes.fob.shipping_cost', 0)
            ->assertJsonPath('modes.fob.shipping_included_in_payable', false)
            ->assertJsonMissingPath('modes.discuss_directly');

        // Reject discuss_directly, manual, and aramex across orders and checkout/validate
        $configured = $this->createConfiguredProduct();
        foreach (['discuss_directly', 'manual', 'aramex'] as $invalidMode) {
            $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
                'email' => $this->customer->email,
                'shipping_name' => 'Buyer',
                'shipping_address1' => '1 Export Way',
                'shipping_city' => 'Austin',
                'shipping_postal_code' => '78701',
                'shipping_country_code' => 'US',
                'shipping_delivery_mode' => $invalidMode,
                'payment_method' => 'proforma_invoice',
                'items' => [['product_id' => $configured->id, 'quantity' => 10]],
            ])->assertStatus(422);

            $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/checkout/validate', [
                'shipping_delivery_mode' => $invalidMode,
                'shipping_country_code' => 'US',
                'items' => [['product_id' => $configured->id, 'quantity' => 10]],
            ])->assertStatus(422);
        }
    }

    public function test_scenario_3_to_7_country_override_precedence_independence_crud_and_explicit_zero(): void
    {
        // Admin creates product with default D2D $2.50 (legacy FOB default ignored & cleared to null),
        // US override (D2D = $1.90), DE override (D2D = $0.45), AE override (D2D = $0.00 explicit zero)
        Sanctum::actingAs($this->admin);
        $createRes = $this->postJson('/api/v1/products', [
            'product_id' => 'AYC-OVR-101',
            'name' => 'Country Override Polo',
            'slug' => 'country-override-polo',
            'sku' => 'AYN-OVR-101',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 10.00,
            'standard_price' => 10.00,
            'full_stock_price' => 8.50,
            'moq' => 10,
            'initial_stock' => 50,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 0.75,
            'shipping_package_profiles' => [[
                'package_quantity' => 10,
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'dimension_unit' => 'cm',
                'gross_weight' => 8.0,
                'weight_unit' => 'kg',
            ]],
            'shipping_country_rates' => [
                ['country_code' => 'US', 'door_to_door_price_usd' => 1.90, 'fob_price_usd' => 0.80],
                ['country_code' => 'de', 'door_to_door_price_usd' => 0.45, 'fob_price_usd' => null],
                ['country_code' => 'AE', 'door_to_door_price_usd' => 0.00, 'fob_price_usd' => null],
            ],
        ]);
        $createRes->assertStatus(201);
        $product = Product::with('shippingCountryRates')->findOrFail($createRes->json('data.id'));
        $this->assertNull($product->shipping_fob_default_usd);

        // US: D2D = $1.90 override; FOB is always Discuss Directly (available = true, null rate, $0)
        $usD2d = $this->pricingService->resolveProductRate($product, 'door_to_door', 'US');
        $usFob = $this->pricingService->resolveProductRate($product, 'fob', 'US');
        $this->assertEquals(1.90, $usD2d['rate_per_piece_usd']);
        $this->assertEquals('country_override', $usD2d['source']);
        $this->assertTrue($usFob['available']);
        $this->assertNull($usFob['rate_per_piece_usd']);
        $this->assertEquals('fob_discuss_directly', $usFob['source']);

        // DE: D2D = $0.45 override
        $deD2d = $this->pricingService->resolveProductRate($product, 'door_to_door', 'DE');
        $this->assertEquals(0.45, $deD2d['rate_per_piece_usd']);
        $this->assertEquals('country_override', $deD2d['source']);

        // GB (unlisted country): uses Door-to-Door default $2.50
        $gbD2d = $this->pricingService->resolveProductRate($product, 'door_to_door', 'GB');
        $this->assertEquals(2.50, $gbD2d['rate_per_piece_usd']);
        $this->assertEquals('product_default', $gbD2d['source']);

        // AE: explicit 0.00 override respected without falling back to default
        $aeD2d = $this->pricingService->resolveProductRate($product, 'door_to_door', 'AE');
        $this->assertTrue($aeD2d['available']);
        $this->assertSame(0.0, $aeD2d['rate_per_piece_usd']);
        $this->assertEquals('country_override', $aeD2d['source']);

        // Duplicate country code rejected
        $dupRes = $this->putJson("/api/v1/products/{$product->id}", [
            'shipping_country_rates' => [
                ['country_code' => 'US', 'door_to_door_price_usd' => 1.90],
                ['country_code' => 'US', 'door_to_door_price_usd' => 2.10],
            ],
        ]);
        $dupRes->assertStatus(422);

        // Negative override rejected
        $negRes = $this->putJson("/api/v1/products/{$product->id}", [
            'shipping_country_rates' => [
                ['country_code' => 'US', 'door_to_door_price_usd' => -0.50],
            ],
        ]);
        $negRes->assertStatus(422);

        // Null Door-to-Door override row rejected
        $nullD2dRes = $this->putJson("/api/v1/products/{$product->id}", [
            'shipping_country_rates' => [
                ['country_code' => 'IN', 'door_to_door_price_usd' => null, 'fob_price_usd' => 0.85],
            ],
        ]);
        $nullD2dRes->assertStatus(422);

        // Removing US override reverts US D2D cleanly back to product default $2.50
        $rmRes = $this->putJson("/api/v1/products/{$product->id}", [
            'shipping_country_rates' => [
                ['country_code' => 'DE', 'door_to_door_price_usd' => 0.45],
            ],
        ]);
        $rmRes->assertStatus(200);
        $product->refresh()->load('shippingCountryRates');
        $revertedUs = $this->pricingService->resolveProductRate($product, 'door_to_door', 'US');
        $this->assertEquals(2.50, $revertedUs['rate_per_piece_usd']);
        $this->assertEquals('product_default', $revertedUs['source']);
    }

    public function test_scenario_12_to_15_multi_product_priced_fob_order_tax_documents_and_historical_preservation(): void
    {
        SystemSetting::updateOrCreate(['key' => 'tax_is_enabled'], ['value' => 'true', 'type' => 'boolean', 'group' => 'financials']);
        SystemSetting::updateOrCreate(['key' => 'tax_rate_percent'], ['value' => '10.0', 'type' => 'float', 'group' => 'financials']);

        $p1 = $this->createConfiguredProduct([
            'name' => 'Hoodie Alpha',
            'wholesale_price' => 20.00,
            'shipping_door_to_door_default_usd' => 3.00,
            'shipping_fob_default_usd' => null,
        ], [
            ['country_code' => 'US', 'door_to_door_price_usd' => 2.20, 'fob_price_usd' => null],
        ]);

        $p2 = $this->createConfiguredProduct([
            'name' => 'Polo Beta',
            'wholesale_price' => 10.00,
            'shipping_door_to_door_default_usd' => 2.00,
            'shipping_fob_default_usd' => null,
        ]);

        // Part A: New FOB order -> Buyer arranged ($0 shipping, excluded from payable total):
        // Merchandise = $400; Tax (10% of merchandise only) = $40; Shipping = $0.00; Total = $440.00
        $fobRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'FOB Commercial Buyer',
            'shipping_address1' => '200 Harbor Ave',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'fob',
            'shipping_cost' => 999.00, // tampered client shipping must be ignored
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 10],
                ['product_id' => $p2->id, 'quantity' => 20],
            ],
        ]);

        $fobRes->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_pricing_model', 'fob_discuss_directly')
            ->assertJsonPath('data.shipping_country_code', 'US')
            ->assertJsonPath('data.shipping_included_in_payable', false);

        $fobOrder = Order::with(['items', 'payments'])->findOrFail($fobRes->json('data.id'));
        $this->assertEquals(400.00, (float) $fobOrder->subtotal);
        $this->assertEquals(40.00, (float) $fobOrder->tax_amount);
        $this->assertEquals(0.00, (float) $fobOrder->shipping_cost);
        $this->assertEquals(440.00, (float) $fobOrder->total_amount);

        $fobPiDoc = app(ProformaInvoiceService::class)->generateForOrder($fobOrder);
        $fobCiDoc = app(CommercialInvoiceService::class)->generateForOrder($fobOrder);
        $this->assertEquals(0.00, (float) $fobPiDoc['shipping']);
        $this->assertEquals(440.00, (float) $fobPiDoc['grandTotal']);
        $this->assertEquals(440.00, (float) $fobCiDoc['financials']['grand_total']);
        $fobPiHtml = View::make('pdf.proforma-invoice', ['doc' => $fobPiDoc])->render();
        $this->assertStringContainsString('Shipping &amp; Delivery (FOB):', $fobPiHtml);
        $this->assertStringContainsString('International shipping arranged by buyer.', $fobPiHtml);
        $this->assertStringNotContainsString('FOB — Discuss Directly', $fobPiHtml);
        $this->assertStringContainsString('$0.00 (FOB)', $fobPiHtml);

        // Part B: Door-to-Door multi-product order -> country override + default, immutable snapshot, SHA-256 PDF parity
        // p1: 10 * $2.20 (US D2D override) = $22.00; p2: 20 * $2.00 (default D2D) = $40.00 => Shipping = $62.00
        // Merchandise = $400; Tax = $40; Total = $502.00
        $res = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'D2D Commercial Buyer',
            'shipping_address1' => '200 Harbor Ave',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'shipping_cost' => 0.00, // tampered $0 must be ignored
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 10],
                ['product_id' => $p2->id, 'quantity' => 20],
            ],
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'door_to_door')
            ->assertJsonPath('data.shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('data.shipping_country_code', 'US')
            ->assertJsonPath('data.shipping_included_in_payable', true);

        $order = Order::with(['items', 'payments'])->findOrFail($res->json('data.id'));
        $this->assertEquals(400.00, (float) $order->subtotal);
        $this->assertEquals(40.00, (float) $order->tax_amount);
        $this->assertEquals(62.00, (float) $order->shipping_cost);
        $this->assertEquals(502.00, (float) $order->total_amount);

        // Order item snapshots match US override ($2.20) and default ($2.00)
        $item1 = $order->items->firstWhere('product_id', $p1->id);
        $item2 = $order->items->firstWhere('product_id', $p2->id);
        $this->assertEquals(2.20, (float) $item1->shipping_rate_per_piece_usd);
        $this->assertEquals(22.00, (float) $item1->shipping_line_total_usd);
        $this->assertEquals(2.00, (float) $item2->shipping_rate_per_piece_usd);
        $this->assertEquals(40.00, (float) $item2->shipping_line_total_usd);

        // Admin changes product D2D prices AFTER order placement -> placed order stays immutable
        $p1->shippingCountryRates()->where('country_code', 'US')->update(['door_to_door_price_usd' => 9.00]);
        $p2->update(['shipping_door_to_door_default_usd' => 7.00]);

        $fresh = $order->fresh(['items', 'payments']);
        $this->assertEquals(62.00, (float) $fresh->shipping_cost);
        $this->assertEquals(502.00, (float) $fresh->total_amount);

        // Commercial documents (PI, CI, Offer Sheet) + Email + SHA-256 PDF parity
        $piDoc = app(ProformaInvoiceService::class)->generateForOrder($fresh);
        $ciDoc = app(CommercialInvoiceService::class)->generateForOrder($fresh);
        $offerDoc = app(OfferSheetService::class)->generateForOrder($fresh, 'OFFER_SHEET');

        $this->assertEquals('per_piece_product', $piDoc['shipping_pricing_model']);
        $this->assertEquals(62.00, (float) $piDoc['shipping']);
        $this->assertEquals(502.00, (float) $piDoc['grandTotal']);
        $this->assertEquals(502.00, (float) $ciDoc['financials']['grand_total']);

        $piHtml = View::make('pdf.proforma-invoice', ['doc' => $piDoc])->render();
        $ciHtml = View::make('pdf.commercial-invoice', ['doc' => $ciDoc])->render();
        $this->assertStringContainsString('$62.00', $piHtml);
        $this->assertStringContainsString('$502.00', $piHtml);
        $this->assertStringContainsString('$62.00', $ciHtml);
        $this->assertStringContainsString('$502.00', $ciHtml);

        $pdfDownload = $this->actingAs($this->customer, 'sanctum')
            ->get("/api/v1/orders/{$order->id}/documents/PROFORMA_INVOICE/pdf");
        $pdfDownload->assertStatus(200);
        $artifact = app(CommercialPdfArtifactService::class)
            ->getOrGenerateForOrder($fresh, 'PROFORMA_INVOICE', $piDoc, false);
        $this->assertSame(hash('sha256', $pdfDownload->getContent()), $artifact['hash']);

        $mail = new CustomerOrderConfirmationMail($fresh, '%PDF-PI', 'pi.pdf', '%PDF-OS', 'os.pdf');
        $emailHtml = $mail->render();
        $this->assertStringContainsString('USD 62.00', $emailHtml);
        $this->assertStringContainsString('USD 502.00', $emailHtml);
        $this->assertStringContainsString('Door-to-Door', $emailHtml);
        $this->assertNotEmpty($offerDoc['items']);
    }
}
