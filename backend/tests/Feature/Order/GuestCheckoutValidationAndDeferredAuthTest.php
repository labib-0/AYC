<?php

namespace Tests\Feature\Order;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Inventory;
use App\Models\OrderIdempotencyKey;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class GuestCheckoutValidationAndDeferredAuthTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $admin;
    protected Product $product;
    protected ProductVariant $variant;
    protected Coupon $coupon;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email' => 'synthetic.customer@example.com',
            'email_verified_at' => now(),
        ]);

        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'email' => 'admin@example.com',
        ]);

        $this->product = Product::factory()->create([
            'name' => "Men's Premium Polo",
            'wholesale_price' => 10.00,
            'moq' => 10,
            'status' => 'published',
            'is_sold_out' => false,
        ]);

        $this->variant = ProductVariant::factory()->create([
            'product_id' => $this->product->id,
            'sku' => 'POLO-BLK-M',
            'title' => 'Black / M',
            'stock' => 1000,
        ]);

        $warehouse = Warehouse::firstOrCreate(['code' => 'WH-MAIN'], [
            'name' => 'Dhaka Central Warehouse',
            'country_code' => 'BD',
            'is_active' => true,
        ]);

        Inventory::create([
            'product_id' => $this->product->id,
            'product_variant_id' => $this->variant->id,
            'warehouse_id' => $warehouse->id,
            'quantity' => 1000,
        ]);

        $this->coupon = Coupon::create([
            'code' => 'GUESTSAVE10',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'is_active' => true,
            'starts_at' => now()->subDay(),
            'expires_at' => now()->addDays(30),
            'min_spend' => 50.00,
        ]);
    }

    /**
     * 1. Public Coupon Validation allows unauthenticated guests to validate promo codes.
     */
    public function test_guest_can_validate_public_coupon_without_authentication(): void
    {
        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'GUESTSAVE10',
            'subtotal' => 200.00,
        ]);

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
            'data' => [
                'isValid' => true,
                'code' => 'GUESTSAVE10',
                'discountType' => 'percentage',
                'discountValue' => 10.00,
                'discountAmount' => 20.00,
            ],
        ]);
    }

    /**
     * 2. Unauthenticated guest can calculate checkout totals via /api/v1/checkout/validate.
     */
    public function test_guest_can_validate_checkout_inputs_and_calculate_totals(): void
    {
        $response = $this->postJson('/api/v1/checkout/validate', [
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 50,
                    'size' => 'M',
                ],
            ],
            'coupon_code' => 'GUESTSAVE10',
            'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
            'carrier' => 'AYAAN CLOTHING Export Desk',
        ]);

        $response->assertStatus(200);
        $response->assertJsonStructure([
            'success',
            'data' => [
                'lines',
                'subtotal',
                'discount_amount',
                'total_amount',
            ],
        ]);

        $data = $response->json('data');
        $this->assertEquals(500.00, (float) $data['subtotal']);
        $this->assertEquals(50.00, (float) $data['discount_amount']);
        $this->assertEquals(450.00, (float) $data['total_amount']);
    }

    /**
     * 3. Final order creation strictly rejects unauthenticated guest requests.
     */
    public function test_unauthenticated_order_creation_is_strictly_rejected(): void
    {
        $response = $this->postJson('/api/v1/orders', [
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 50,
                    'size' => 'M',
                ],
            ],
            'shipping_name' => 'John Guest',
            'shipping_phone' => '+15551234567',
            'shipping_address1' => '123 Market St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ]);

        $response->assertStatus(401);
    }

    /**
     * 4. Final order creation strictly rejects administrative role accounts.
     */
    public function test_admin_cannot_place_customer_order(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/orders', [
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 50,
                    'size' => 'M',
                ],
            ],
            'shipping_name' => 'Admin User',
            'shipping_phone' => '+15551234567',
            'shipping_address1' => '123 Admin Way',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ]);

        $response->assertStatus(403);
    }

    /**
     * 5. Customer registration automatically authenticates the user and provides a Sanctum token.
     */
    public function test_customer_registration_automatically_authenticates_with_sanctum_token(): void
    {
        $email = 'new.customer.' . Str::random(5) . '@example.com';

        $response = $this->postJson('/api/v1/auth/register', [
            'name' => 'New Customer',
            'email' => $email,
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'phone' => '+15559876543',
        ]);

        $response->assertStatus(201);
        $response->assertJsonStructure([
            'success',
            'data' => [
                'user' => ['id', 'email', 'name', 'role'],
                'token',
            ],
        ]);
        $this->assertNotEmpty($response->json('data.token'));
        $this->assertEquals(User::ROLE_CUSTOMER, $response->json('data.user.role'));
    }

    /**
     * 6. Authenticated customer can place order with full consignee details and coupon.
     */
    public function test_authenticated_customer_can_successfully_place_order(): void
    {
        $idempotencyKey = (string) Str::uuid();

        $response = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'idempotency_key' => $idempotencyKey,
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 20,
                    'size' => 'M',
                ],
            ],
            'shipping_name' => 'Jane Customer',
            'shipping_company' => 'Customer Wholesale Inc',
            'shipping_phone' => '+15552345678',
            'email' => 'jane.customer@example.com',
            'shipping_address1' => '456 Commerce Blvd',
            'shipping_city' => 'Los Angeles',
            'shipping_region' => 'CA',
            'shipping_postal_code' => '90001',
            'shipping_country_code' => 'US',
            'shipping_method' => 'Discuss Directly — Freight Arranged by Export Team',
            'carrier' => 'AYAAN CLOTHING Export Desk',
            'shipping_cost' => 0,
            'coupon_code' => 'GUESTSAVE10',
            'payment_method' => 'proforma_invoice',
            'special_instructions' => 'Please notify 24 hours prior to delivery.',
        ]);

        $response->assertStatus(201);
        $response->assertJson([
            'success' => true,
        ]);

        $orderId = $response->json('data.id');
        $this->assertNotNull($orderId);

        // Verify database persistence
        $this->assertDatabaseHas('orders', [
            'id' => $orderId,
            'user_id' => $this->customer->id,
            'shipping_name' => 'Jane Customer',
            'shipping_city' => 'Los Angeles',
            'shipping_country_code' => 'US',
            'coupon_code' => 'GUESTSAVE10',
        ]);
    }

    /**
     * 7. Duplicate order submission with identical idempotency key is safely deduplicated.
     */
    public function test_duplicate_order_submission_with_same_idempotency_key_is_deduplicated(): void
    {
        $idempotencyKey = (string) Str::uuid();
        $payload = [
            'idempotency_key' => $idempotencyKey,
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 10,
                    'size' => 'M',
                ],
            ],
            'shipping_name' => 'Jane Customer',
            'shipping_phone' => '+15552345678',
            'shipping_address1' => '456 Commerce Blvd',
            'shipping_city' => 'Los Angeles',
            'shipping_postal_code' => '90001',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ];

        $first = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', $payload);
        $first->assertStatus(201);
        $firstOrderId = $first->json('data.id');

        $second = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', $payload);
        $second->assertStatus(201);
        $secondOrderId = $second->json('data.id');

        $this->assertEquals($firstOrderId, $secondOrderId, 'Idempotent retry must return the original order without duplicating.');
    }
}
