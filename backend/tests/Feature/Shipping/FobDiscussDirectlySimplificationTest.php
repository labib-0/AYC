<?php

namespace Tests\Feature\Shipping;

use App\Mail\CustomerOrderConfirmationMail;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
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
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\View;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FobDiscussDirectlySimplificationTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private Brand $brand;
    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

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

        $this->brand = Brand::create(['name' => 'Ayaan Simplify Brand', 'slug' => 'ayaan-simplify-brand', 'is_active' => true]);
        $this->category = Category::create(['name' => 'Knitwear', 'slug' => 'knitwear-' . Str::random(4), 'is_active' => true]);
    }

    private function createPackagedProduct(array $attrs = [], array $countryRates = []): Product
    {
        $rand = strtoupper(Str::random(6));
        $product = Product::create(array_merge([
            'product_id' => 'AYC-FOB-' . $rand,
            'name' => 'Simplify Tee ' . $rand,
            'slug' => 'simplify-tee-' . strtolower($rand),
            'sku' => 'SMPL-' . $rand,
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 10,
            'stock' => 2000,
            'wholesale_price' => 10.00,
            'full_stock_price' => 9.00,
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ], $attrs));

        ProductVariant::create([
            'product_id' => $product->id,
            'title' => 'Default / M',
            'size' => 'M',
            'color_name' => 'Black',
            'stock' => $attrs['stock'] ?? 2000,
            'sku' => $product->sku . '-M',
            'is_active' => true,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 10,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 6.0,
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

    public function test_admin_can_publish_without_door_to_door_rate_and_fob_inputs_are_never_stored(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Complete packaging + price + MOQ, zero shipping rates -> publishes cleanly
        $createRes = $this->postJson('/api/v1/products', [
            'product_id' => 'AYC-FOB-PUB1',
            'name' => 'FOB Only Ready Polo',
            'slug' => 'fob-only-ready-polo',
            'sku' => 'AYN-FOB-PUB1',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 12.00,
            'standard_price' => 12.00,
            'full_stock_price' => 10.50,
            'moq' => 10,
            'initial_stock' => 100,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => 1.50, // legacy input must be ignored/nulled
            'shipping_package_profiles' => [[
                'package_quantity' => 10,
                'carton_count' => 1,
                'carton_length' => 50,
                'carton_width' => 40,
                'carton_height' => 30,
                'gross_weight' => 7.5,
            ]],
        ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.shipping_pricing_complete', true)
            ->assertJsonPath('data.has_door_to_door_pricing', false)
            ->assertJsonPath('data.shipping_fob_default_usd', null);

        $product = Product::findOrFail($createRes->json('data.id'));
        $this->assertNull($product->shipping_fob_default_usd);

        // 2. Country override without door_to_door_price_usd (FOB-only attempt) is rejected 422
        $this->putJson("/api/v1/products/{$product->id}", [
            'shipping_country_rates' => [
                ['country_code' => 'US', 'door_to_door_price_usd' => null, 'fob_price_usd' => 0.90],
            ],
        ])->assertStatus(422)
          ->assertJsonValidationErrors(['shipping_country_rates']);

        // 3. Mandatory packaging rules still enforce publish readiness (422)
        $missingPkgRes = $this->postJson('/api/v1/products', [
            'product_id' => 'AYC-FOB-NOPKG',
            'name' => 'Missing Packaging Tee',
            'slug' => 'missing-packaging-tee',
            'sku' => 'AYN-FOB-NOPKG',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 12.00,
            'moq' => 10,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 2.50,
        ]);
        $missingPkgRes->assertStatus(422);
    }

    public function test_legacy_fob_database_columns_are_masked_in_api_and_ignored_in_quotes_cart_and_checkout(): void
    {
        $legacyProduct = $this->createPackagedProduct([
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => 1.95, // pre-existing DB value
        ], [
            [
                'country_code' => 'US',
                'door_to_door_price_usd' => null,
                'fob_price_usd' => 1.25, // pre-existing FOB-only country row
                'is_active' => true,
            ],
        ]);

        // Product API masks legacy FOB default & omits FOB-only country row
        $productRes = $this->getJson("/api/v1/products/{$legacyProduct->id}");
        $productRes->assertStatus(200)
            ->assertJsonPath('data.shipping_fob_default_usd', null)
            ->assertJsonPath('data.has_door_to_door_pricing', false)
            ->assertJsonPath('data.shipping_pricing_complete', true)
            ->assertJsonCount(0, 'data.shipping_country_rates');

        // Quote endpoint reports Door-to-Door unavailable, FOB Discuss Directly always available at $0
        $quoteRes = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $legacyProduct->id, 'quantity' => 20]],
            'country_code' => 'US',
        ]);
        $quoteRes->assertStatus(200)
            ->assertJsonPath('modes.door_to_door.available', false)
            ->assertJsonPath('modes.fob.available', true)
            ->assertJsonPath('modes.fob.shipping_per_piece', null)
            ->assertJsonPath('modes.fob.shipping_cost', 0)
            ->assertJsonPath('modes.fob.shipping_included_in_payable', false)
            ->assertJsonPath('modes.fob.total_payable', 200);

        // Cart & Order placement strictly ignore $1.25/$1.95 legacy FOB rates and keep $0 shipping
        Sanctum::actingAs($this->customer);
        $cartRes = $this->postJson('/api/v1/cart/items', [
            'product_id' => $legacyProduct->id,
            'quantity' => 20,
            'shipping_method' => 'fob',
            'shipping_country_code' => 'US',
        ]);
        $cartRes->assertStatus(200)
            ->assertJsonPath('data.items.0.shipping_method', 'fob')
            ->assertJsonPath('data.items.0.applied_shipping_rate_usd', null)
            ->assertJsonPath('data.items.0.shipping_line_total_usd', null);

        $orderRes = $this->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Legacy Masked FOB Buyer',
            'shipping_address1' => '1 Harbor Way',
            'shipping_city' => 'Miami',
            'shipping_postal_code' => '33101',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'FOB — DISCUSS DIRECTLY',
            'payment_method' => 'proforma_invoice',
        ]);
        $orderRes->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_pricing_model', 'fob_discuss_directly')
            ->assertJsonPath('data.shipping_cost', 0)
            ->assertJsonPath('data.total_amount', 200)
            ->assertJsonPath('data.shipping_included_in_payable', false);
    }

    public function test_checkout_disables_door_to_door_if_any_cart_item_lacks_rate_and_preserves_precision(): void
    {
        $globalD2d = $this->createPackagedProduct([
            'wholesale_price' => 2.00,
            'moq' => 100,
            'shipping_door_to_door_default_usd' => '0.00032',
        ]);
        $deOnlyD2d = $this->createPackagedProduct([
            'wholesale_price' => 10.00,
            'moq' => 10,
            'shipping_door_to_door_default_usd' => null,
        ], [
            ['country_code' => 'DE', 'door_to_door_price_usd' => '0.80', 'is_active' => true],
        ]);

        Sanctum::actingAs($this->customer);
        $this->postJson('/api/v1/cart/items', [
            'product_id' => $globalD2d->id,
            'quantity' => 1000,
            'shipping_method' => 'fob',
            'shipping_country_code' => 'US',
        ])->assertStatus(200);
        $this->postJson('/api/v1/cart/items', [
            'product_id' => $deOnlyD2d->id,
            'quantity' => 100,
            'shipping_method' => 'fob',
            'shipping_country_code' => 'US',
        ])->assertStatus(200);

        // Door-to-Door to US fails 422 because second item has no US D2D rate
        $this->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Mixed Cart Buyer',
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
        ])->assertStatus(422);

        // Door-to-Door to DE succeeds: (1000 * 0.00032 = $0.32) + (100 * 0.80 = $80.00) = $80.32 shipping
        // Merchandise = $2,000 + $1,000 = $3,000 -> Total = $3,080.32
        $deOrder = $this->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Mixed Cart Buyer',
            'shipping_address1' => '10 Konigstr',
            'shipping_city' => 'Berlin',
            'shipping_postal_code' => '10117',
            'shipping_country_code' => 'DE',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
        ]);
        $deOrder->assertStatus(201)
            ->assertJsonPath('data.shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('data.shipping_included_in_payable', true)
            ->assertJsonPath('data.shipping_cost', 80.32)
            ->assertJsonPath('data.total_amount', 3080.32);
    }

    public function test_new_fob_documents_and_historical_priced_fob_orders_render_accurately(): void
    {
        $product = $this->createPackagedProduct(['wholesale_price' => 5.00]);

        // 1. Historical priced FOB order preserved untouched
        $historicalFob = Order::factory()->create([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-HIST-FOB-01',
            'shipping_delivery_mode' => 'fob',
            'shipping_pricing_model' => 'per_piece_product',
            'shipping_included_in_payable' => true,
            'shipping_country_code' => 'US',
            'shipping_cost' => 45.00,
            'tax_amount' => 0.00,
            'discount_amount' => 0.00,
            'subtotal' => 500.00,
            'total_amount' => 545.00,
        ]);
        OrderItem::create([
            'order_id' => $historicalFob->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'sku' => $product->sku,
            'quantity' => 100,
            'unit_price' => 5.00,
            'line_total' => 500.00,
            'shipping_method' => 'fob',
            'shipping_country_code' => 'US',
            'shipping_rate_per_piece_usd' => 0.45,
            'shipping_line_total_usd' => 45.00,
        ]);
        $historicalFob->load(['items.product', 'user']);

        $histPi = app(ProformaInvoiceService::class)->generateForOrder($historicalFob);
        $histCi = app(CommercialInvoiceService::class)->generateForOrder($historicalFob);
        $this->assertEquals(45.00, (float) $histPi['shipping']);
        $this->assertEquals(545.00, (float) $histPi['grandTotal']);
        $this->assertEquals(545.00, (float) $histCi['financials']['grand_total']);

        // 2. New FOB — Discuss Directly order excludes shipping & renders buyer-arranged copy + SHA-256 PDF parity
        Sanctum::actingAs($this->customer);
        $newOrderRes = $this->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'New FOB Buyer',
            'shipping_address1' => '55 Port Plaza',
            'shipping_city' => 'Rotterdam',
            'shipping_postal_code' => '3011AA',
            'shipping_country_code' => 'NL',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $product->id, 'quantity' => 100]],
        ])->assertStatus(201);

        $newOrder = Order::with(['items.product', 'user'])->findOrFail($newOrderRes->json('data.id'));
        $newPi = app(ProformaInvoiceService::class)->generateForOrder($newOrder);
        $newCi = app(CommercialInvoiceService::class)->generateForOrder($newOrder);
        $newOffer = app(OfferSheetService::class)->generateForOrder($newOrder, 'OFFER_SHEET');

        $this->assertEquals('FOB', $newPi['incoterm']);
        $this->assertEquals(0.00, (float) $newPi['shipping']);
        $this->assertEquals(500.00, (float) $newPi['grandTotal']);
        $this->assertFalse($newPi['shipping_included_in_payable']);
        $this->assertEquals(500.00, (float) $newCi['financials']['grand_total']);
        $this->assertNotEmpty($newOffer['items']);

        $piHtml = View::make('pdf.proforma-invoice', ['doc' => $newPi])->render();
        $this->assertStringContainsString('Shipping &amp; Delivery (FOB):', $piHtml);
        $this->assertStringContainsString('International shipping arranged by buyer.', $piHtml);
        $this->assertStringNotContainsString('FOB — Discuss Directly', $piHtml);
        $this->assertStringContainsString('$0.00 (FOB)', $piHtml);
        $this->assertStringContainsString('$500.00 USD', $piHtml);

        $mailHtml = (new CustomerOrderConfirmationMail($newOrder, '%PDF', 'pi.pdf', '%PDF', 'os.pdf'))->render();
        $this->assertStringContainsString('(FOB', $mailHtml);
        $this->assertStringNotContainsString('FOB — Discuss Directly', $mailHtml);
        $this->assertStringContainsString('Buyer Arranged Freight', $mailHtml);

        $pdfDownload = $this->get("/api/v1/orders/{$newOrder->id}/documents/PROFORMA_INVOICE/pdf")->assertStatus(200);
        $artifact = app(CommercialPdfArtifactService::class)->getOrGenerateForOrder($newOrder, 'PROFORMA_INVOICE', $newPi, false);
        $this->assertSame(hash('sha256', $pdfDownload->getContent()), $artifact['hash']);
    }
}
