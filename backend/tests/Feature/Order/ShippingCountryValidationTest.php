<?php

namespace Tests\Feature\Order;

use App\Models\Inventory;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ShippingCountryValidationTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected Warehouse $warehouse;
    protected Product $product;
    protected ProductVariant $variant;
    protected Inventory $inventory;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Cache::flush();

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'b2b_approval_status' => 'approved',
            'email' => 'buyer@export-direct.com',
            'name' => 'Commercial Buyer',
        ]);

        $this->warehouse = Warehouse::create([
            'name' => 'Dhaka Central Warehouse',
            'code' => 'DHK-01',
            'is_active' => true,
        ]);

        $this->product = Product::factory()->create([
            'name' => 'Test Cotton Shirt',
            'slug' => 'test-cotton-shirt',
            'sku' => 'TCS-001',
            'stock' => 500,
            'is_sold_out' => false,
            'is_preorder' => false,
        ]);

        $this->variant = ProductVariant::create([
            'product_id' => $this->product->id,
            'title' => 'Assorted / Standard',
            'sku' => 'TCS-001-STD',
            'stock' => 500,
        ]);

        $this->inventory = Inventory::create([
            'product_variant_id' => $this->variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => 500,
        ]);
    }

    protected function baseOrderPayload(array $overrides = []): array
    {
        return array_merge([
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 10,
                    'unit_price' => 5.00,
                ],
            ],
            'shipping_name' => 'Global Garment Importer',
            'shipping_phone' => '+8801700000000',
            'shipping_address1' => 'Road 12, Sector 4, Uttara',
            'shipping_city' => 'Thakurgaon',
            'shipping_postal_code' => '5100',
            'shipping_method' => 'manual',
            'carrier' => 'Discuss Directly',
            'payment_method' => 'bank_transfer',
        ], $overrides);
    }

    public function test_missing_country_fails_with_422(): void
    {
        $payload = $this->baseOrderPayload([
            'shipping_country_code' => null,
            'shipping_country' => null,
            'country_code' => null,
            'country' => null,
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(422);
        $response->assertJson([
            'success' => false,
            'error_code' => 'SHIPPING_COUNTRY_REQUIRED',
        ]);
    }

    public function test_invalid_country_code_fails_with_422(): void
    {
        $payload = $this->baseOrderPayload([
            'shipping_country_code' => 'XX',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(422);
        $response->assertJson([
            'success' => false,
            'error_code' => 'INVALID_SHIPPING_COUNTRY',
        ]);
    }

    public function test_valid_bangladesh_country_code_persists_bd(): void
    {
        $payload = $this->baseOrderPayload([
            'shipping_country_code' => 'BD',
            'shipping_city' => 'Thakurgaon',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(201);
        $order = Order::latest('id')->first();
        $this->assertEquals('BD', $order->shipping_country_code);
        $this->assertEquals('Thakurgaon', $order->shipping_city);
    }

    public function test_valid_bangladesh_country_name_resolves_to_bd(): void
    {
        $payload = $this->baseOrderPayload([
            'shipping_country' => 'Bangladesh',
            'shipping_city' => 'Dhaka',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(201);
        $order = Order::latest('id')->first();
        $this->assertEquals('BD', $order->shipping_country_code);
    }

    public function test_valid_united_kingdom_country_name_resolves_to_gb(): void
    {
        $payload = $this->baseOrderPayload([
            'shipping_country' => 'United Kingdom',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'EC1A 1BB',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(201);
        $order = Order::latest('id')->first();
        $this->assertEquals('GB', $order->shipping_country_code);
    }

    public function test_valid_united_states_country_code_persists_us(): void
    {
        $payload = $this->baseOrderPayload([
            'shipping_country_code' => 'US',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(201);
        $order = Order::latest('id')->first();
        $this->assertEquals('US', $order->shipping_country_code);
    }
}
