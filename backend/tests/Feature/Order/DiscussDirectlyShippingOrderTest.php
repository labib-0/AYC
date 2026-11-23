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

    public function test_order_creation_with_discuss_directly_shipping_persists_unconfirmed_freight_and_exact_carrier(): void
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
            'shipping_snapshot' => [
                'provider' => 'ayaan_logistics',
                'mode' => 'air',
                'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
                'carrier' => 'AYAAN CLOTHING Export Desk',
                'quoted_shipping_charge' => null,
                'currency' => 'USD',
                'package_quantity' => 50,
                'carton_count' => 1,
                'gross_weight' => 12.5,
                'weight_unit' => 'kg',
                'notes' => 'Freight to be confirmed separately by AYAAN CLOTHING export team.',
            ],
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'quantity' => 50,
                ],
            ],
        ];

        $response = $this->actingAs($this->customer)
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(201);
        $orderData = $response->json('data');

        $this->assertNotEmpty($orderData['id']);
        $this->assertEquals('Discuss Directly — Freight Arranged by Export Team', $orderData['shipping_method']);
        $this->assertEquals('AYAAN CLOTHING Export Desk', $orderData['carrier']);
        $this->assertEquals(0.00, (float) $orderData['shipping_cost']);

        // Check database record
        $order = Order::find($orderData['id']);
        $this->assertNotNull($order);
        $this->assertEquals(0.00, (float) $order->shipping_cost);
        $this->assertEquals('Discuss Directly — Freight Arranged by Export Team', $order->shipping_method);
        $this->assertEquals('AYAAN CLOTHING Export Desk', $order->carrier);

        // Subtotal = 50 * $12.00 = $600.00
        $subtotal = 600.00;
        $expectedTotal = $subtotal; // $600.00 (Zero fabricated freight charge, zero export VAT)
        $this->assertEquals($expectedTotal, (float) $order->total_amount);

        // Verify customer details endpoint returns exact shipping values
        $customerRes = $this->actingAs($this->customer)
            ->getJson("/api/v1/orders/{$order->id}");
        $customerRes->assertStatus(200);
        $this->assertEquals('Discuss Directly — Freight Arranged by Export Team', $customerRes->json('data.shipping_method'));
        $this->assertEquals('AYAAN CLOTHING Export Desk', $customerRes->json('data.carrier'));
        $this->assertEquals(0.00, (float) $customerRes->json('data.shipping_cost'));

        // Verify admin details endpoint returns exact shipping values
        $adminRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/v1/admin/orders/{$order->id}");
        $adminRes->assertStatus(200);
        $this->assertEquals('Discuss Directly — Freight Arranged by Export Team', $adminRes->json('data.shipping_method'));
        $this->assertEquals('AYAAN CLOTHING Export Desk', $adminRes->json('data.carrier'));
        $this->assertEquals(0.00, (float) $adminRes->json('data.shipping_cost'));
    }
}
