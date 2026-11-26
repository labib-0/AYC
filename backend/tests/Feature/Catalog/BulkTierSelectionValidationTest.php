<?php

namespace Tests\Feature\Catalog;

use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BulkTierSelectionValidationTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private Product $noBulkProduct;
    private Product $bulkEnabledProduct;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'email_verified_at' => now(),
        ]);

        SystemSetting::set('weight_shipping_enabled', '1', 'shipping');
        SystemSetting::set('shipping_rate_per_kg_usd', '12.00', 'shipping');

        $this->noBulkProduct = Product::factory()->create([
            'name' => 'No Bulk Jacket',
            'wholesale_price' => 10.00,
            'full_stock_price' => 9.00,
            'stock' => 200,
            'moq' => 20,
            'bulk_pricing_enabled' => false,
            'bulk_threshold' => 100, // stale value while disabled
            'bulk_price' => 7.00,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $this->noBulkProduct->id,
            'package_quantity' => 20,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 10.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $this->bulkEnabledProduct = Product::factory()->create([
            'name' => 'Configured Bulk Coat',
            'wholesale_price' => 15.00,
            'full_stock_price' => 10.00,
            'stock' => 300,
            'moq' => 20,
            'bulk_pricing_enabled' => true,
            'bulk_threshold' => 100,
            'bulk_price' => 12.00,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $this->bulkEnabledProduct->id,
            'package_quantity' => 20,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 10.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);
    }

    public function test_cart_order_preview_and_shipping_quote_reject_disabled_or_unconfigured_bulk_mode(): void
    {
        // 1. Cart Add rejects disabled bulk mode even at quantity >= stale threshold
        $cartRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->noBulkProduct->id,
            'quantity' => 100,
            'pricing_mode' => 'bulk',
        ]);
        $cartRes->assertStatus(422);
        $this->assertEquals('INVALID_PRICING_TIER', $cartRes->json('error_code'));

        // 2. Shipping quote rejects disabled bulk mode
        $quoteRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/shipping/quote', [
            'country_code' => 'US',
            'items' => [
                ['product_id' => $this->noBulkProduct->id, 'quantity' => 100, 'pricing_mode' => 'bulk'],
            ],
        ]);
        $quoteRes->assertStatus(422);
        $this->assertEquals('INVALID_PRICING_TIER', $quoteRes->json('error_code'));

        // 3. Checkout Validate endpoint rejects disabled bulk mode
        $previewRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/checkout/validate', [
            'shipping_delivery_mode' => 'door_to_door',
            'items' => [
                ['product_id' => $this->noBulkProduct->id, 'quantity' => 100, 'pricing_mode' => 'bulk'],
            ],
        ]);
        $previewRes->assertStatus(422);

        // 4. Direct Order store rejects disabled bulk mode
        $orderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'shipping_name' => 'Test Buyer',
            'shipping_phone' => '1234567890',
            'email' => 'buyer@example.test',
            'shipping_address1' => '123 Way',
            'shipping_city' => 'Austin',
            'shipping_postal_code' => '78701',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [
                [
                    'product_id' => $this->noBulkProduct->id,
                    'quantity' => 100,
                    'pricing_mode' => 'bulk',
                    'unit_price' => 10.00,
                ],
            ],
        ]);
        $orderRes->assertStatus(422);
    }

    public function test_below_threshold_or_unknown_pricing_mode_is_rejected_while_valid_bulk_succeeds(): void
    {
        // Below bulk_threshold (40 < 100) with pricing_mode=bulk is rejected
        $belowRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->bulkEnabledProduct->id,
            'quantity' => 40,
            'pricing_mode' => 'bulk',
        ]);
        $belowRes->assertStatus(422);
        $this->assertEquals('INVALID_PRICING_TIER', $belowRes->json('error_code'));

        // Valid configured bulk (100 >= 100) succeeds with $12.00 unit price
        $okRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->bulkEnabledProduct->id,
            'quantity' => 100,
            'pricing_mode' => 'bulk',
        ]);
        $okRes->assertStatus(200);
        $this->assertEquals('bulk', $okRes->json('data.items.0.pricing_mode'));
        $this->assertEquals(12.00, (float) $okRes->json('data.items.0.unit_price'));

        // Update item with lowered qty + tampered pricing_mode=bulk is rejected
        $itemId = $okRes->json('data.items.0.id');
        $updRes = $this->actingAs($this->customer, 'sanctum')->putJson("/api/v1/cart/{$itemId}", [
            'quantity' => 40,
            'pricing_mode' => 'bulk',
        ]);
        $updRes->assertStatus(422);
        $this->assertEquals('INVALID_PRICING_TIER', $updRes->json('error_code'));

        // Normal update without tampering cleanly falls back to standard $15.00
        $cleanUpd = $this->actingAs($this->customer, 'sanctum')->putJson("/api/v1/cart/{$itemId}", [
            'quantity' => 40,
        ]);
        $cleanUpd->assertStatus(200);
        $this->assertEquals('standard', $cleanUpd->json('data.items.0.pricing_mode'));
        $this->assertEquals(15.00, (float) $cleanUpd->json('data.items.0.unit_price'));
    }
}
