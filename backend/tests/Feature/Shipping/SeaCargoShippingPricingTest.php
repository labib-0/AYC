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
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Shipping\ProductShippingPricingService;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SeaCargoShippingPricingTest extends TestCase
{
    use DatabaseTransactions;

    protected Brand $brand;
    protected Category $category;
    protected User $admin;
    protected User $restrictedAdmin;
    protected User $customer;
    protected ProductShippingPricingService $pricingService;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        config(['mail.default' => 'array']);
        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->brand = Brand::firstOrCreate(
            ['slug' => 'ayc-sea-cargo-brand'],
            ['name' => 'AYC Sea Brand', 'is_active' => true]
        );
        $this->category = Category::firstOrCreate(
            ['slug' => 'ayc-sea-cargo-cat'],
            ['name' => 'AYC Sea Tees', 'is_active' => true]
        );
        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email' => 'sea-admin@ayaan.test',
            'email_verified_at' => now(),
        ]);
        $this->restrictedAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => false,
            'email' => 'sea-restricted@ayaan.test',
            'email_verified_at' => now(),
            'permissions' => ['product.view'],
        ]);
        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'email' => 'sea-buyer@ayaan.test',
            'email_verified_at' => now(),
        ]);

        $this->pricingService = app(ProductShippingPricingService::class);
    }

    private function createTestProduct(array $overrides = [], array $countryRates = []): Product
    {
        $product = Product::create(array_merge([
            'name' => 'Sea Cargo Test Garment',
            'slug' => 'sea-cargo-test-' . uniqid(),
            'sku' => 'AYN-SEA-' . strtoupper(uniqid()),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 10.00,
            'full_stock_price' => 8.50,
            'cost_price' => 5.00,
            'moq' => 20,
            'stock' => 500,
            'status' => 'published',
            'is_hidden_from_storefront' => false,
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_sea_cargo_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ], $overrides));

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => max(1, (int) $product->moq),
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 18.0,
            'net_weight' => 16.0,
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

    public function test_sea_cargo_rate_resolution_precedence_and_strict_isolation_from_courier_and_fob(): void
    {
        // Product A: Default Sea Cargo $0.80, US Sea Cargo $1.10 override, US Courier $2.50 override
        $productA = $this->createTestProduct([
            'name' => 'Product A Default + US Override',
            'shipping_door_to_door_default_usd' => 3.20,
            'shipping_sea_cargo_default_usd' => 0.80,
        ], [
            [
                'country_code' => 'US',
                'door_to_door_price_usd' => 2.50,
                'sea_cargo_price_usd' => 1.10,
            ],
        ]);

        // Product B: Null default Sea Cargo, US Sea Cargo $1.20 override only (no Courier rates)
        $productB = $this->createTestProduct([
            'name' => 'Product B Override Only',
            'shipping_door_to_door_default_usd' => null,
            'shipping_sea_cargo_default_usd' => null,
        ], [
            [
                'country_code' => 'US',
                'door_to_door_price_usd' => null,
                'sea_cargo_price_usd' => 1.20,
            ],
        ]);

        // Product C: Completely unconfigured Sea Cargo & Courier
        $productC = $this->createTestProduct([
            'name' => 'Product C Unconfigured',
            'shipping_door_to_door_default_usd' => null,
            'shipping_sea_cargo_default_usd' => null,
        ]);

        // Product A -> US uses country override ($1.10); DE uses default ($0.80)
        $aUsSea = $this->pricingService->resolveProductRate($productA, 'sea_cargo', 'US');
        $this->assertTrue($aUsSea['available']);
        $this->assertEquals(1.10, $aUsSea['rate_per_piece_usd']);
        $this->assertEquals('country_override', $aUsSea['source']);

        $aDeSea = $this->pricingService->resolveProductRate($productA, 'Door-to-Door by Sea Cargo', 'DE');
        $this->assertTrue($aDeSea['available']);
        $this->assertEquals(0.80, $aDeSea['rate_per_piece_usd']);
        $this->assertEquals('product_default', $aDeSea['source']);

        // Courier stays independent ($2.50 US / $3.20 DE)
        $aUsDoor = $this->pricingService->resolveProductRate($productA, 'door_to_door', 'US');
        $this->assertEquals(2.50, $aUsDoor['rate_per_piece_usd']);
        $aDeDoor = $this->pricingService->resolveProductRate($productA, 'door_to_door', 'DE');
        $this->assertEquals(3.20, $aDeDoor['rate_per_piece_usd']);

        // Product B -> US available ($1.20), DE unavailable
        $bUsSea = $this->pricingService->resolveProductRate($productB, 'sea_cargo', 'US');
        $this->assertTrue($bUsSea['available']);
        $this->assertEquals(1.20, $bUsSea['rate_per_piece_usd']);
        $bDeSea = $this->pricingService->resolveProductRate($productB, 'sea_cargo', 'DE');
        $this->assertFalse($bDeSea['available']);
        $this->assertNull($bDeSea['rate_per_piece_usd']);
        $this->assertEquals('unconfigured', $bDeSea['source']);

        // Product C -> Unavailable for Sea Cargo and Courier; FOB still available ($0)
        $cUsSea = $this->pricingService->resolveProductRate($productC, 'sea_cargo', 'US');
        $this->assertFalse($cUsSea['available']);
        $this->assertNull($cUsSea['rate_per_piece_usd']);
        $cUsFob = $this->pricingService->resolveProductRate($productC, 'fob', 'US');
        $this->assertTrue($cUsFob['available']);
        $this->assertNull($cUsFob['rate_per_piece_usd']);

        // Public rate resolution endpoint
        $this->getJson("/api/v1/products/{$productA->id}/shipping-rate?country_code=US&method=sea_cargo")
            ->assertStatus(200)
            ->assertJsonPath('resolved.available', true)
            ->assertJsonPath('resolved.rate_per_piece_usd', 1.1)
            ->assertJsonPath('resolved.source', 'country_override');

        $this->getJson("/api/v1/shipping/rate?product_id={$productB->id}&country_code=GB")
            ->assertStatus(200)
            ->assertJsonPath('modes.sea_cargo.available', false)
            ->assertJsonPath('modes.fob.available', true);
    }

    public function test_admin_crud_validation_duplicate_prevention_rbac_and_zero_rejection(): void
    {
        // 1. Unauthenticated / customer / restricted admin rejected
        $product = $this->createTestProduct(['shipping_sea_cargo_default_usd' => 0.80]);

        $this->getJson("/api/v1/products/{$product->id}/sea-cargo-rates")->assertStatus(401);
        Sanctum::actingAs($this->customer);
        $this->getJson("/api/v1/products/{$product->id}/sea-cargo-rates")->assertStatus(403);
        Sanctum::actingAs($this->restrictedAdmin);
        $this->putJson("/api/v1/products/{$product->id}/sea-cargo-rates", [
            'shipping_sea_cargo_default_usd' => 0.90,
        ])->assertStatus(403);

        // 2. Full Admin can create product with Sea Cargo default & US override, and zero/negative are rejected
        Sanctum::actingAs($this->admin);
        foreach ([0, '0.00', -1.5, 'not-a-number'] as $invalidRate) {
            $this->postJson('/api/v1/products', [
                'product_id' => 'AYC-SEA-INV-' . uniqid(),
                'name' => 'Invalid Sea Cargo Rate Product',
                'slug' => 'invalid-sea-rate-' . uniqid(),
                'sku' => 'AYN-SINV-' . strtoupper(uniqid()),
                'brand_id' => $this->brand->id,
                'category_id' => $this->category->id,
                'wholesale_price' => 10.00,
                'standard_price' => 10.00,
                'full_stock_price' => 8.50,
                'moq' => 10,
                'initial_stock' => 100,
                'shipping_sea_cargo_default_usd' => $invalidRate,
            ])->assertStatus(422);

            $this->putJson("/api/v1/products/{$product->id}/sea-cargo-rates/US", [
                'sea_cargo_price_usd' => $invalidRate,
            ])->assertStatus(422);
        }

        // Duplicate country override prevented
        $this->postJson('/api/v1/products', [
            'product_id' => 'AYC-SEA-DUP-1',
            'name' => 'Duplicate Sea Country Test',
            'slug' => 'dup-sea-country-' . uniqid(),
            'sku' => 'AYN-SDUP-' . strtoupper(uniqid()),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 10.00,
            'standard_price' => 10.00,
            'full_stock_price' => 8.50,
            'moq' => 10,
            'initial_stock' => 100,
            'shipping_country_rates' => [
                ['country_code' => 'US', 'sea_cargo_price_usd' => 1.10],
                ['country_code' => 'us', 'sea_cargo_price_usd' => 1.25],
            ],
        ])->assertStatus(422);

        // Create Product A with Courier ($2.50 US), Sea Cargo default ($0.80), and Sea Cargo US override ($1.10)
        $createRes = $this->postJson('/api/v1/products', [
            'product_id' => 'AYC-SEA-A1',
            'name' => 'Sea Cargo Polo A1',
            'slug' => 'sea-cargo-polo-a1',
            'sku' => 'AYN-SEA-A1',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 12.00,
            'standard_price' => 12.00,
            'full_stock_price' => 10.00,
            'moq' => 20,
            'initial_stock' => 200,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 3.00,
            'shipping_sea_cargo_default_usd' => 0.80,
            'shipping_package_profiles' => [[
                'package_quantity' => 20,
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'dimension_unit' => 'cm',
                'gross_weight' => 10.0,
                'weight_unit' => 'kg',
            ]],
            'shipping_country_rates' => [
                ['country_code' => 'US', 'door_to_door_price_usd' => 2.50, 'sea_cargo_price_usd' => 1.10],
            ],
        ]);
        $createRes->assertStatus(201)
            ->assertJsonPath('data.shipping_sea_cargo_default_usd', 0.8)
            ->assertJsonPath('data.has_sea_cargo_pricing', true)
            ->assertJsonPath('data.shipping_country_rates.0.sea_cargo_price_usd', 1.1)
            ->assertJsonPath('data.shipping_country_rates.0.door_to_door_price_usd', 2.5);

        $createdId = (int) $createRes->json('data.id');

        // Add CA override, then remove US Sea Cargo override -> US falls back to default $0.80 while US Courier $2.50 persists!
        $this->putJson("/api/v1/products/{$createdId}/sea-cargo-rates/CA", [
            'sea_cargo_price_usd' => 0.95,
        ])->assertStatus(200);

        $this->deleteJson("/api/v1/products/{$createdId}/sea-cargo-rates/US")
            ->assertStatus(200);

        $reloaded = Product::with('shippingCountryRates')->findOrFail($createdId);
        $usSeaAfterDelete = $this->pricingService->resolveProductRate($reloaded, 'sea_cargo', 'US');
        $usDoorAfterDelete = $this->pricingService->resolveProductRate($reloaded, 'door_to_door', 'US');
        $caSea = $this->pricingService->resolveProductRate($reloaded, 'sea_cargo', 'CA');

        $this->assertEquals('product_default', $usSeaAfterDelete['source']);
        $this->assertEquals(0.80, $usSeaAfterDelete['rate_per_piece_usd']);
        $this->assertEquals('country_override', $usDoorAfterDelete['source']);
        $this->assertEquals(2.50, $usDoorAfterDelete['rate_per_piece_usd']);
        $this->assertEquals('country_override', $caSea['source']);
        $this->assertEquals(0.95, $caSea['rate_per_piece_usd']);

        // Remove default Sea Cargo -> DE becomes unavailable while CA override stays available
        $this->deleteJson("/api/v1/products/{$createdId}/sea-cargo-rates/default")
            ->assertStatus(200)
            ->assertJsonPath('data.shipping_sea_cargo_default_usd', null);

        $afterDefaultRemoved = Product::with('shippingCountryRates')->findOrFail($createdId);
        $this->assertFalse($this->pricingService->resolveProductRate($afterDefaultRemoved, 'sea_cargo', 'DE')['available']);
        $this->assertTrue($this->pricingService->resolveProductRate($afterDefaultRemoved, 'sea_cargo', 'CA')['available']);
    }

    public function test_cart_quote_checkout_tamper_protection_historical_snapshot_and_commercial_documents(): void
    {
        $productA = $this->createTestProduct([
            'name' => 'Checkout Sea Tee A',
            'wholesale_price' => 10.00,
            'full_stock_price' => 8.00,
            'moq' => 20,
            'stock' => 200,
            'shipping_door_to_door_default_usd' => 3.50,
            'shipping_sea_cargo_default_usd' => 0.80,
        ], [
            ['country_code' => 'US', 'door_to_door_price_usd' => 2.50, 'sea_cargo_price_usd' => 1.10],
        ]);

        $productB = $this->createTestProduct([
            'name' => 'Checkout Sea Tee B',
            'wholesale_price' => 15.00,
            'full_stock_price' => 12.00,
            'moq' => 20,
            'stock' => 200,
            'shipping_door_to_door_default_usd' => null,
            'shipping_sea_cargo_default_usd' => null,
        ], [
            ['country_code' => 'US', 'door_to_door_price_usd' => null, 'sea_cargo_price_usd' => 1.20],
        ]);

        $productC = $this->createTestProduct([
            'name' => 'Checkout Unconfigured C',
            'moq' => 20,
            'stock' => 200,
            'shipping_door_to_door_default_usd' => null,
            'shipping_sea_cargo_default_usd' => null,
        ]);

        Sanctum::actingAs($this->customer);

        // Cart rejects Sea Cargo for unconfigured product C
        $this->postJson('/api/v1/cart/items', [
            'product_id' => $productC->id,
            'quantity' => 20,
            'shipping_method' => 'sea_cargo',
            'shipping_country_code' => 'US',
        ])->assertStatus(422);

        // Cart accepts Sea Cargo for Product A ($1.10) & Product B ($1.20)
        $this->postJson('/api/v1/cart/items', [
            'product_id' => $productA->id,
            'quantity' => 20,
            'shipping_method' => 'sea_cargo',
            'shipping_country_code' => 'US',
        ])->assertStatus(200)
            ->assertJsonPath('data.items.0.shipping_method', 'sea_cargo')
            ->assertJsonPath('data.items.0.applied_shipping_rate_usd', 1.1);

        $this->postJson('/api/v1/cart/items', [
            'product_id' => $productB->id,
            'quantity' => 20,
            'shipping_method' => 'sea_cargo',
            'shipping_country_code' => 'US',
        ])->assertStatus(200)
            ->assertJsonPath('data.shipping_reconciliation.status', 'auto_derived')
            ->assertJsonPath('data.shipping_reconciliation.derived_method', 'sea_cargo')
            ->assertJsonPath('data.shipping_reconciliation.derived_country_code', 'US');

        // Quote endpoint returns independent Sea Cargo sum: 20 * $1.10 + 20 * $1.20 = $46.00 (weight ignored)
        $quoteRes = $this->postJson('/api/v1/shipping/quote', [
            'items' => [
                ['product_id' => $productA->id, 'quantity' => 20],
                ['product_id' => $productB->id, 'quantity' => 20],
            ],
            'country_code' => 'US',
            'shipping_mode' => 'all',
        ])->assertStatus(200);

        $this->assertEquals(46.00, (float) $quoteRes->json('modes.sea_cargo.shipping_cost'));
        $this->assertFalse((bool) $quoteRes->json('modes.door_to_door.available'));
        $this->assertTrue((bool) $quoteRes->json('modes.fob.available'));

        // Order creation ignores tampered shipping_cost = 0.01 and stores authoritative $46.00 Sea Cargo fee
        // Goods value: 20 * $10 + 20 * $15 = $500.00; total = $500 + $46 = $546.00
        $orderRes = $this->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Buyer Sea Inc',
            'shipping_address1' => '100 Harbor Way',
            'shipping_city' => 'Savannah',
            'shipping_postal_code' => '31401',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'sea_cargo',
            'shipping_cost' => 0.01,
            'payment_method' => 'proforma_invoice',
        ]);
        $orderRes->assertStatus(201);

        $order = Order::with('items')->findOrFail($orderRes->json('data.id'));
        $this->assertEquals('sea_cargo', $order->shipping_delivery_mode);
        $this->assertEquals('SEA CARGO', $order->shipping_method);
        $this->assertEquals('per_piece_product', $order->shipping_pricing_model);
        $this->assertTrue((bool) $order->shipping_included_in_payable);
        $this->assertEquals(46.00, (float) $order->shipping_cost);
        $this->assertEquals(546.00, (float) $order->total_amount);

        // Verify historical immutability after changing product Sea Cargo rates
        $productA->update(['shipping_sea_cargo_default_usd' => 9.99]);
        ProductShippingCountryRate::where('product_id', $productB->id)->delete();

        $freshOrder = Order::with('items')->findOrFail($order->id);
        $this->assertEquals(46.00, (float) $freshOrder->shipping_cost);

        // Verify Offer Sheet, Proforma Invoice, Commercial Invoice & PDF rendering
        $offerDoc = app(OfferSheetService::class)->generateForOrder($freshOrder, 'OFFER_SHEET');
        $this->assertSame('Door-to-Door by Sea Cargo', $offerDoc['shippingTerms']);
        $this->assertEquals(46.00, (float) $offerDoc['shipping']);

        $piDoc = app(ProformaInvoiceService::class)->generateForOrder($freshOrder);
        $this->assertStringContainsString('Sea Cargo', $piDoc['shippingArrangement']);
        $this->assertEquals(46.00, (float) $piDoc['shipping']);
        $this->assertTrue((bool) $piDoc['shipping_included_in_payable']);

        $ciDoc = app(CommercialInvoiceService::class)->generateForOrder($freshOrder);
        $this->assertSame('AYAAN CLOTHING Door-to-Door Sea Cargo', $ciDoc['logistics']['carrier']);
        $this->assertNotSame('Akij Logistics', $ciDoc['logistics']['carrier']);
        $this->assertEquals(46.00, (float) $ciDoc['financials']['shipping_charge']);

        $pdf = app(CommercialPdfArtifactService::class)->getOrGenerateForOrder($freshOrder, 'PROFORMA_INVOICE', $piDoc, false);
        $this->assertStringStartsWith('%PDF-', $pdf['content']);
    }
}
