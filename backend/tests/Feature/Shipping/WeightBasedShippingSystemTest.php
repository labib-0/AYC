<?php

namespace Tests\Feature\Shipping;

use App\Mail\OrderConfirmationMail;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\ProductOfferSheetService;
use App\Services\Shipping\PackageCalculatorService;
use App\Services\Shipping\WeightBasedShippingService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use InvalidArgumentException;
use Tests\TestCase;

class WeightBasedShippingSystemTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private User $superAdmin;
    private Brand $brand;
    private Category $category;
    private WeightBasedShippingService $weightShipping;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        SystemSetting::updateOrCreate(
            ['key' => 'shipping_rate_per_kg_usd'],
            ['value' => '12.00', 'type' => 'float', 'group' => 'shipping']
        );
        SystemSetting::updateOrCreate(
            ['key' => 'weight_shipping_enabled'],
            ['value' => '1', 'type' => 'boolean', 'group' => 'shipping']
        );
        SystemSetting::updateOrCreate(
            ['key' => 'tax_is_enabled'],
            ['value' => 'false', 'type' => 'boolean', 'group' => 'financials']
        );
        SystemSetting::updateOrCreate(
            ['key' => 'tax_rate_percent'],
            ['value' => '0.00', 'type' => 'float', 'group' => 'financials']
        );

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'company_name' => 'Global Apparel Importers LLC',
            'email_verified_at' => now(),
        ]);

        $this->superAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->brand = Brand::create([
            'name' => 'Ayaan Export Line',
            'slug' => 'ayaan-export-line',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Wholesale Tops',
            'slug' => 'wholesale-tops',
            'is_active' => true,
        ]);

        $this->weightShipping = app(WeightBasedShippingService::class);
    }

    private function createProductWithStock(array $attrs = []): Product
    {
        $product = Product::create(array_merge([
            'name' => 'Export Wholesale Tee',
            'slug' => 'export-wholesale-tee-' . uniqid(),
            'sku' => 'AYN-' . strtoupper(uniqid()),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 1,
            'wholesale_price' => 10.00,
            'stock' => 1000,
            'is_hidden_from_storefront' => false,
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 0.85,
        ], $attrs));

        ProductVariant::create([
            'product_id' => $product->id,
            'title' => 'Assorted / Standard',
            'size' => 'M',
            'color_name' => 'Navy',
            'stock' => $attrs['stock'] ?? 1000,
            'sku' => $product->sku . '-M',
            'is_active' => true,
        ]);

        return $product;
    }

    public function test_weight_unit_conversion_rejects_invalid_and_converts_exact_factors(): void
    {
        $this->assertEquals(1.0, PackageCalculatorService::convertWeightToKg(1.0, 'kg'));
        $this->assertEquals(0.25, PackageCalculatorService::convertWeightToKg(250, 'g'));
        $this->assertEquals(14.061363, PackageCalculatorService::convertWeightToKg(31.0, 'lbs', 6));

        $this->expectException(InvalidArgumentException::class);
        PackageCalculatorService::convertWeightToKg(10.0, 'oz');
    }

    public function test_worked_reference_example_reconciles_232_pcs_45_kg_at_12_usd_per_kg(): void
    {
        // Product-specific per-piece quote API + legacy WeightBasedShippingService unit parity
        $product = $this->createProductWithStock([
            'name' => 'Boys Cotton Tee Batch',
            'wholesale_price' => 1.40,
            'moq' => 232,
            'stock' => 464,
            'shipping_door_to_door_default_usd' => 2.33,
            'shipping_fob_default_usd' => 0.75,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 232,
            'carton_count' => 3,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 15.0, // 3 cartons * 15 kg = 45.0 kg (physical metadata only)
            'net_weight' => 14.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        // Legacy weight-based service unit method still calculates accurately for historical compatibility
        $legacySummary = $this->weightShipping->buildShippingQuoteSummary([
            ['product' => $product, 'quantity' => 232],
        ], goodsValue: 324.80);
        $this->assertEquals(45.0, (float) $legacySummary['total_weight_kg']);
        $this->assertEquals(540.0, (float) $legacySummary['modes']['door_to_door']['shipping_cost']);

        // Storefront quote endpoint strictly uses product-specific USD/piece rates & retains physical specs
        $quoteRes = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $product->id, 'quantity' => 232]],
            'country_code' => 'US',
        ]);

        // 232 * $2.33 = $540.56 Door-to-Door; FOB = $0.00 (Discuss Directly, Buyer Arranged)
        $quoteRes->assertStatus(200)
            ->assertJsonPath('shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('weight_based.enabled', false)
            ->assertJsonPath('weight_based.rate_per_kg_usd', null)
            ->assertJsonPath('modes.door_to_door.available', true)
            ->assertJsonPath('modes.door_to_door.shipping_cost', 540.56)
            ->assertJsonPath('modes.door_to_door.total_payable', 865.36)
            ->assertJsonPath('modes.door_to_door.shipping_included_in_payable', true)
            ->assertJsonPath('modes.fob.available', true)
            ->assertJsonPath('modes.fob.shipping_cost', 0)
            ->assertJsonPath('modes.fob.shipping_per_piece', null)
            ->assertJsonPath('modes.fob.total_payable', 324.8)
            ->assertJsonPath('modes.fob.shipping_included_in_payable', false)
            ->assertJsonMissingPath('modes.discuss_directly');

        $this->assertEquals(45.0, (float) $quoteRes->json('shipment_specs.gross_weight'));
    }

    public function test_unrounded_multi_line_weight_aggregation_avoids_ceil_and_single_round(): void
    {
        // 5 pcs * 0.6 kg = 3.0 kg @ $12/kg = $36.00 (no ceil, no 1kg minimum floor)
        // Mixed SKU: 3 pcs * 0.25 kg (250g) + 5 pcs * 0.6 kg = 0.75 + 3.0 = 3.75 kg * $12/kg = $45.00
        $p1 = $this->createProductWithStock([
            'name' => 'Light Knit Shirt',
            'wholesale_price' => 5.00,
            'unit_weight_kg' => 0.600000,
        ]);
        $p2 = $this->createProductWithStock([
            'name' => 'Light Tank Top',
            'wholesale_price' => 3.00,
            'weight_grams' => 250, // 0.25 kg
        ]);

        $summary = $this->weightShipping->buildShippingQuoteSummary([
            ['product' => $p1, 'quantity' => 5],
            ['product' => $p2, 'quantity' => 3],
        ], goodsValue: 34.00);

        $this->assertEquals(3.75, (float) $summary['total_weight_kg']);
        $this->assertEquals(45.00, (float) $summary['modes']['door_to_door']['shipping_cost']);
        $this->assertEquals(79.00, (float) $summary['modes']['door_to_door']['total_payable']);
    }

    public function test_missing_weight_blocks_door_to_door_but_allows_fob_and_discuss_directly(): void
    {
        // Unconfigured product (null Door-to-Door default) blocks Door-to-Door while FOB — Discuss Directly stays always available
        $unconfigured = $this->createProductWithStock([
            'name' => 'No Rate Linen Trouser',
            'wholesale_price' => 15.00,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ]);

        $quoteRes = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $unconfigured->id, 'quantity' => 10]],
            'country_code' => 'GB',
        ]);
        $quoteRes->assertStatus(200)
            ->assertJsonPath('modes.door_to_door.available', false)
            ->assertJsonPath('modes.fob.available', true)
            ->assertJsonPath('modes.fob.shipping_cost', 0)
            ->assertJsonMissingPath('modes.discuss_directly');

        // Checkout fails for unconfigured Door-to-Door rate
        $failRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Downing St',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'SW1A 2AA',
            'shipping_country_code' => 'GB',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $unconfigured->id, 'quantity' => 10]],
        ]);
        $failRes->assertStatus(422);

        // Unconfigured product STILL succeeds under FOB — Discuss Directly ($0 shipping, excluded from total)
        $unconfiguredFobRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Downing St',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'SW1A 2AA',
            'shipping_country_code' => 'GB',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $unconfigured->id, 'quantity' => 10]],
        ]);
        $unconfiguredFobRes->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_pricing_model', 'fob_discuss_directly')
            ->assertJsonPath('data.shipping_included_in_payable', false);
        $this->assertEquals(0.00, (float) $unconfiguredFobRes->json('data.shipping_cost'));
        $this->assertEquals(150.00, (float) $unconfiguredFobRes->json('data.total_amount'));

        // Weightless product WITH Door-to-Door rate succeeds for Door-to-Door and ignores legacy FOB fee
        $configured = $this->createProductWithStock([
            'name' => 'Configured Per-Piece Trouser',
            'wholesale_price' => 15.00,
            'unit_weight_kg' => null,
            'weight_grams' => null,
            'shipping_door_to_door_default_usd' => 3.50,
            'shipping_fob_default_usd' => 1.25,
        ]);

        $fobRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Downing St',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'SW1A 2AA',
            'shipping_country_code' => 'GB',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $configured->id, 'quantity' => 10]],
        ]);
        $fobRes->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_pricing_model', 'fob_discuss_directly')
            ->assertJsonPath('data.shipping_included_in_payable', false);
        $this->assertEquals(0.00, (float) $fobRes->json('data.shipping_cost'));
        $this->assertEquals(150.00, (float) $fobRes->json('data.total_amount'));

        // Customer checkout strictly rejects aramex and discuss_directly
        foreach (['aramex', 'discuss_directly'] as $rejectedMode) {
            $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
                'email' => $this->customer->email,
                'shipping_name' => 'Buyer One',
                'shipping_address1' => '100 Downing St',
                'shipping_city' => 'London',
                'shipping_postal_code' => 'SW1A 2AA',
                'shipping_country_code' => 'GB',
                'shipping_delivery_mode' => $rejectedMode,
                'payment_method' => 'proforma_invoice',
                'items' => [['product_id' => $configured->id, 'quantity' => 10]],
            ])->assertStatus(422);
        }
    }

    public function test_door_to_door_checkout_ignores_tampering_keeps_tax_on_merchandise_and_prevents_phantom_payments(): void
    {
        SystemSetting::updateOrCreate(['key' => 'tax_is_enabled'], ['value' => 'true', 'type' => 'boolean', 'group' => 'financials']);
        SystemSetting::updateOrCreate(['key' => 'tax_rate_percent'], ['value' => '5.0', 'type' => 'float', 'group' => 'financials']);

        $product = $this->createProductWithStock([
            'name' => 'Heavyweight Fleece Hoodie',
            'wholesale_price' => 20.00,
            'unit_weight_kg' => 0.500000,
            'shipping_door_to_door_default_usd' => 6.00,
            'shipping_fob_default_usd' => 2.00,
        ]);

        // 10 pcs @ $20.00 = $200 merchandise; tax = 5% of $200 = $10.00 (never taxes shipping);
        // 10 pcs * $6.00/pc = $60.00 shipping; total payable = $270.00.
        // Client sends tampered unit_price ($1), shipping_cost ($0)
        $res = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Tamper Guard Buyer',
            'shipping_address1' => '500 Trade Blvd',
            'shipping_city' => 'Toronto',
            'shipping_postal_code' => 'M5V 2T6',
            'shipping_country_code' => 'CA',
            'shipping_delivery_mode' => 'door_to_door',
            'shipping_cost' => 0.00,
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 10, 'unit_price' => 1.00],
            ],
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'door_to_door')
            ->assertJsonPath('data.shipping_pricing_model', 'per_piece_product')
            ->assertJsonPath('data.shipping_included_in_payable', true)
            ->assertJsonPath('data.payment_status', 'pending');

        $order = Order::with(['items', 'payments'])->findOrFail($res->json('data.id'));
        $this->assertEquals(200.00, (float) $order->subtotal);
        $this->assertEquals(10.00, (float) $order->tax_amount); // strictly 5% of $200 merchandise
        $this->assertEquals(60.00, (float) $order->shipping_cost);
        $this->assertEquals(270.00, (float) $order->total_amount);
        $this->assertEquals(6.00, (float) $order->items->first()->shipping_rate_per_piece_usd);
        $this->assertEquals(60.00, (float) $order->items->first()->shipping_line_total_usd);

        // Zero Phantom Payment on Commercial Invoice when unpaid!
        $ciService = app(CommercialInvoiceService::class);
        $ciUnpaid = $ciService->generateForOrder($order);
        $this->assertEquals(0.00, (float) $ciUnpaid['financials']['commercial_invoice_shipping_settled_amount']);
        $this->assertEquals(0.00, (float) $ciUnpaid['financials']['amount_paid']);
        $this->assertEquals(270.00, (float) $ciUnpaid['financials']['balance_due']);
        $this->assertEquals(270.00, (float) $ciUnpaid['financials']['customer_collectible_total']);

        // Partial verified payment $120.00 -> Balance due must equal $150.00
        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $this->customer->id,
            'amount' => 120.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'transaction_id' => 'TT-PARTIAL-120',
            'confirmed_at' => now(),
        ]);
        $order->update(['paid_amount' => 120.00, 'balance_due' => 150.00, 'payment_status' => 'partial']);
        $ciPartial = $ciService->generateForOrder($order->fresh(['items', 'payments']));
        $this->assertEquals(0.00, (float) $ciPartial['financials']['commercial_invoice_shipping_settled_amount']);
        $this->assertEquals(120.00, (float) $ciPartial['financials']['amount_paid']);
        $this->assertEquals(150.00, (float) $ciPartial['financials']['balance_due']);
    }

    public function test_historical_order_immutability_on_rate_change_and_pdf_email_byte_parity(): void
    {
        Mail::fake();

        $product = $this->createProductWithStock([
            'name' => 'Boys Cotton Tee',
            'wholesale_price' => 1.40,
            'unit_weight_kg' => 0.1939655,
            'moq' => 232,
            'stock' => 1000,
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 0.90,
        ]);

        // Place Door-to-Door order under $2.50/pc product rate (232 * 2.50 = $580.00)
        $orderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Parity Buyer',
            'shipping_address1' => '10 Broadway',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [['product_id' => $product->id, 'quantity' => 232]],
        ]);
        $orderRes->assertStatus(201);
        $order = Order::with('items')->findOrFail($orderRes->json('data.id'));
        $origShip = (float) $order->shipping_cost;
        $origTotal = (float) $order->total_amount;
        $this->assertEquals(580.00, $origShip);

        // Admin increases product Door-to-Door rate to $5.00/pc
        $product->update(['shipping_door_to_door_default_usd' => 5.00]);

        // Historical order preserves original $2.50/pc rate and totals
        $freshOrder = $order->fresh(['items']);
        $this->assertEquals(2.50, (float) $freshOrder->items->first()->shipping_rate_per_piece_usd);
        $this->assertEquals($origShip, (float) $freshOrder->shipping_cost);
        $this->assertEquals($origTotal, (float) $freshOrder->total_amount);

        // Future quotes reflect new $5.00/pc rate (232 * 5.00 = $1,160.00)
        $futureQuote = $this->postJson('/api/v1/shipping/quote', [
            'items' => [['product_id' => $product->id, 'quantity' => 232]],
            'country_code' => 'US',
        ]);
        $futureQuote->assertStatus(200)
            ->assertJsonPath('modes.door_to_door.shipping_cost', 1160);

        // Verify SHA-256 parity between API PDF download and email attachment generation
        $pdfRes = $this->actingAs($this->customer, 'sanctum')
            ->get("/api/v1/orders/{$order->id}/documents/PROFORMA_INVOICE/pdf");
        $pdfRes->assertStatus(200);
        $downloadHash = hash('sha256', $pdfRes->getContent());

        $artifactService = app(CommercialPdfArtifactService::class);
        $piService = app(\App\Services\Documents\ProformaInvoiceService::class);
        $piDoc = $piService->generateForOrder($freshOrder);
        $piArtifact = $artifactService->getOrGenerateForOrder($freshOrder, 'PROFORMA_INVOICE', $piDoc, false);
        $this->assertSame($downloadHash, $piArtifact['hash']);

        $offerService = app(ProductOfferSheetService::class);
        $offerArtifact = $offerService->getOrGenerateForOrder($freshOrder);
        $this->assertNotEmpty($offerArtifact['content']);
        $this->assertStringStartsWith('%PDF-', $offerArtifact['content']);
    }

    public function test_rbac_enforcement_for_shipping_rate_manage(): void
    {
        $rateManager = User::factory()->create(['role' => 'admin', 'is_super_admin' => false]);
        $viewerAdmin = User::factory()->create(['role' => 'admin', 'is_super_admin' => false]);

        $ratePerm = Permission::where('slug', 'shipping.rate.manage')->firstOrFail();
        $viewPerm = Permission::where('slug', 'settings.view')->firstOrFail();

        $rateRole = Role::create(['name' => 'Shipping Rate Manager', 'slug' => 'shipping_rate_mgr_' . uniqid(), 'is_system' => false]);
        $rateRole->permissions()->attach([$ratePerm->id, $viewPerm->id]);
        $rateManager->rbacRoles()->attach($rateRole->id);

        $viewRole = Role::create(['name' => 'Settings Viewer', 'slug' => 'settings_viewer_' . uniqid(), 'is_system' => false]);
        $viewRole->permissions()->attach([$viewPerm->id]);
        $viewerAdmin->rbacRoles()->attach($viewRole->id);

        // Authorized via shipping.rate.manage
        $this->actingAs($rateManager, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', ['shipping_rate_per_kg_usd' => 14.50])
            ->assertStatus(200)
            ->assertJsonPath('data.shipping_rate_per_kg_usd', 14.5);

        // Unauthorized (only settings.view) receives 403
        $this->actingAs($viewerAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', ['shipping_rate_per_kg_usd' => 99.00])
            ->assertStatus(403);

        // Negative rate validation returns 422
        $this->actingAs($rateManager, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', ['shipping_rate_per_kg_usd' => -5])
            ->assertStatus(422);
    }
}
