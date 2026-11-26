<?php

namespace Tests\Feature\Order;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DiscussDirectlyShippingOrderTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $admin;
    protected Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'company_name' => 'Atlantic Apparel Group',
        ]);

        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $brand = Brand::create([
            'name' => 'Ayaan Signature',
            'slug' => 'ayaan-signature',
            'is_active' => true,
        ]);

        $category = Category::create([
            'name' => 'Basics',
            'slug' => 'basics',
            'is_active' => true,
        ]);

        $this->product = Product::create([
            'name' => 'Organic Cotton Crewneck',
            'slug' => 'organic-cotton-crewneck',
            'sku' => 'AYN-OCC-001',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'status' => 'published',
            'weight_grams' => 250,
            'moq' => 50,
            'cost_price' => 6.00,
            'wholesale_price' => 12.00,
            'bulk_threshold' => 100,
            'bulk_price' => 10.00,
            'full_stock_price' => 8.50,
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 1.00,
        ]);

        ProductVariant::create([
            'product_id' => $this->product->id,
            'title' => 'L / Navy',
            'size' => 'L',
            'color_name' => 'Navy',
            'stock' => 500,
            'sku' => 'AYN-OCC-001-L',
        ]);
    }

    public function test_new_customer_checkout_rejects_discuss_directly_while_preserving_legacy_historical_orders(): void
    {
        $payload = [
            'email' => 'procurement@atlanticapparel.com',
            'shipping_name' => 'Sophia Martinez',
            'shipping_phone' => '+1 415 555 0192',
            'shipping_address1' => '100 Market Street, Suite 400',
            'shipping_city' => 'San Francisco',
            'shipping_region' => 'CA',
            'shipping_postal_code' => '94105',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
            'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
            'carrier' => 'AYAAN CLOTHING Export Desk',
            'shipping_cost' => 0.00,
            'other_charges' => 0.00,
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'quantity' => 50,
                ],
            ],
        ];

        $response = $this->actingAs($this->customer)
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(422);

        // Historical discuss_directly orders already in database remain completely readable & immutable
        $legacyOrder = Order::create([
            'order_number' => 'AYN-HIST-DISCUSS-01',
            'user_id' => $this->customer->id,
            'email' => 'procurement@atlanticapparel.com',
            'shipping_name' => 'Sophia Martinez',
            'shipping_phone' => '+1 415 555 0192',
            'shipping_address1' => '100 Market Street, Suite 400',
            'shipping_city' => 'San Francisco',
            'shipping_region' => 'CA',
            'shipping_postal_code' => '94105',
            'shipping_country_code' => 'US',
            'status' => 'confirmed',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'payment_method' => 'proforma_invoice',
            'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
            'shipping_delivery_mode' => 'discuss_directly',
            'shipping_included_in_payable' => false,
            'shipping_pricing_model' => null,
            'carrier' => 'AYAAN CLOTHING Export Desk',
            'subtotal' => 600.00,
            'shipping_cost' => 0.00,
            'other_charges' => 0.00,
            'total_amount' => 600.00,
            'shipping_snapshot' => [
                'provider' => 'ayaan_logistics',
                'mode' => 'air',
                'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
                'carrier' => 'AYAAN CLOTHING Export Desk',
                'quoted_shipping_charge' => null,
                'currency' => 'USD',
                'notes' => 'Freight to be confirmed separately by AYAAN CLOTHING export team.',
            ],
        ]);

        // Verify customer details endpoint preserves exact legacy shipping values
        $customerRes = $this->actingAs($this->customer)
            ->getJson("/api/v1/orders/{$legacyOrder->id}");
        $customerRes->assertStatus(200);
        $this->assertEquals('Discuss Directly — Freight Arranged by Export Team', $customerRes->json('data.shipping_method'));
        $this->assertEquals('AYAAN CLOTHING Export Desk', $customerRes->json('data.carrier'));
        $this->assertEquals(0.00, (float) $customerRes->json('data.shipping_cost'));

        // Verify admin details endpoint preserves exact legacy shipping values
        $adminRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/v1/admin/orders/{$legacyOrder->id}");
        $adminRes->assertStatus(200);
        $this->assertEquals('Discuss Directly — Freight Arranged by Export Team', $adminRes->json('data.shipping_method'));
        $this->assertEquals('AYAAN CLOTHING Export Desk', $adminRes->json('data.carrier'));
        $this->assertEquals(0.00, (float) $adminRes->json('data.shipping_cost'));
    }
}
