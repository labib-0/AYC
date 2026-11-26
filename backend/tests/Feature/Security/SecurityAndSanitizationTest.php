<?php

namespace Tests\Feature\Security;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SecurityAndSanitizationTest extends TestCase
{
    use RefreshDatabase;

    private User $adminUser;
    private User $customerA;
    private User $customerB;
    private User $wholesaleCustomer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->adminUser = User::factory()->create(['role' => 'admin']);
        $this->customerA = User::factory()->create(['role' => 'customer']);
        $this->customerB = User::factory()->create(['role' => 'customer']);
        $this->wholesaleCustomer = User::factory()->create(['role' => 'customer', 'b2b_approval_status' => 'approved']);
    }

    public function test_unauthenticated_request_to_admin_is_rejected(): void
    {
        $response = $this->getJson('/api/v1/admin/dashboard');
        $response->assertStatus(401);
    }

    public function test_standard_customer_cannot_access_any_admin_endpoint(): void
    {
        $endpoints = [
            ['GET', '/api/v1/admin/dashboard'],
            ['GET', '/api/v1/admin/inventory'],
            ['GET', '/api/v1/admin/customers'],
            ['GET', '/api/v1/admin/orders'],
            ['GET', '/api/v1/admin/coupons'],
        ];

        foreach ($endpoints as [$method, $url]) {
            $response = $this->actingAs($this->customerA, 'sanctum')->json($method, $url);
            $response->assertStatus(403);
        }

        // Verify removed promotion endpoint is 404
        $this->actingAs($this->customerA, 'sanctum')
            ->getJson('/api/v1/admin/promotions')
            ->assertStatus(404);
    }

    public function test_wholesale_customer_cannot_access_admin_endpoints(): void
    {
        $response = $this->actingAs($this->wholesaleCustomer, 'sanctum')->getJson('/api/v1/admin/dashboard');
        $response->assertStatus(403);
    }

    public function test_customer_cannot_view_or_cancel_another_customers_order(): void
    {
        $orderB = Order::create([
            'order_number' => 'AYN-2026-TEST-ORD-B',
            'user_id' => $this->customerB->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'currency' => 'USD',
            'subtotal' => 100.00,
            'total_amount' => 105.00,
            'email' => $this->customerB->email,
            'shipping_name' => 'Customer B',
            'shipping_address1' => '456 Elm St',
            'shipping_city' => 'Boston',
            'shipping_postal_code' => '02108',
            'shipping_country_code' => 'US',
            'payment_method' => 'card',
        ]);

        // Customer A attempts viewing Customer B's order -> 403
        $showResponse = $this->actingAs($this->customerA, 'sanctum')
            ->getJson("/api/v1/orders/{$orderB->id}");
        $showResponse->assertStatus(403);

        // Customer A attempts cancelling Customer B's order -> 403
        $cancelResponse = $this->actingAs($this->customerA, 'sanctum')
            ->postJson("/api/v1/orders/{$orderB->id}/cancel");
        $cancelResponse->assertStatus(403);

        // Admin CAN view Customer B's order -> 200
        $adminResponse = $this->actingAs($this->adminUser, 'sanctum')
            ->getJson("/api/v1/orders/{$orderB->id}");
        $adminResponse->assertOk();
    }

    public function test_payment_webhook_fails_closed_with_503_when_secret_is_unset(): void
    {
        config()->set('services.stripe.webhook_secret', null);
        config()->set('services.payment_webhook.secret', null);

        $order = Order::create([
            'order_number' => 'AYN-2026-SEC01-UNSET',
            'user_id' => $this->customerA->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'currency' => 'USD',
            'subtotal' => 200.00,
            'shipping_cost' => 0.00,
            'tax_amount' => 0.00,
            'total_amount' => 200.00,
            'email' => $this->customerA->email,
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ]);

        $response = $this->postJson('/api/v1/payments/webhook', [
            'event' => 'payment.succeeded',
            'order_number' => 'AYN-2026-SEC01-UNSET',
            'transaction_id' => 'txn_unsigned_attack',
            'currency' => 'USD',
            'amount' => 200.00,
        ]);

        $response->assertStatus(503);
        $this->assertEquals('pending', $order->fresh()->payment_status);
        $this->assertEquals(0, \App\Models\Payment::where('order_id', $order->id)->count());
    }

    public function test_payment_webhook_rejects_missing_or_invalid_signature_with_403(): void
    {
        config()->set('services.stripe.webhook_secret', 'whsec_test_secret_12345');

        $order = Order::create([
            'order_number' => 'AYN-2026-SEC01-SIG',
            'user_id' => $this->customerA->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'currency' => 'USD',
            'subtotal' => 150.00,
            'shipping_cost' => 0.00,
            'tax_amount' => 0.00,
            'total_amount' => 150.00,
            'email' => $this->customerA->email,
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ]);

        $payload = [
            'event' => 'payment.succeeded',
            'order_number' => 'AYN-2026-SEC01-SIG',
            'transaction_id' => 'txn_sig_test_1',
            'currency' => 'USD',
            'amount' => 150.00,
        ];

        $this->postJson('/api/v1/payments/webhook', $payload)->assertStatus(403);

        $this->postJson('/api/v1/payments/webhook', $payload, [
            'X-Webhook-Signature' => str_repeat('0', 64),
        ])->assertStatus(403);

        // Old expired Stripe timestamp (> 300s) must fail closed.
        $rawBody = json_encode($payload, JSON_THROW_ON_ERROR);
        $expiredTs = time() - 600;
        $expiredHmac = hash_hmac('sha256', "{$expiredTs}.{$rawBody}", 'whsec_test_secret_12345');
        $this->call('POST', '/api/v1/payments/webhook', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_STRIPE_SIGNATURE' => "t={$expiredTs},v1={$expiredHmac}",
        ], $rawBody)->assertStatus(403);

        $this->assertEquals('pending', $order->fresh()->payment_status);
    }

    public function test_payment_webhook_rejects_missing_payload_identifiers(): void
    {
        $secret = 'whsec_test_secret_12345';
        config()->set('services.stripe.webhook_secret', $secret);

        $rawBody = json_encode(['type' => 'payment.succeeded'], JSON_THROW_ON_ERROR);
        $sig = hash_hmac('sha256', $rawBody, $secret);

        $response = $this->call('POST', '/api/v1/payments/webhook', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_WEBHOOK_SIGNATURE' => "sha256={$sig}",
        ], $rawBody);

        $response->assertStatus(400)
            ->assertJsonPath('message', 'Missing order or transaction identifier');
    }

    public function test_payment_webhook_rejects_wrong_amount_wrong_currency_and_cross_order_replay(): void
    {
        $secret = 'whsec_test_secret_12345';
        config()->set('services.stripe.webhook_secret', $secret);

        $orderOne = Order::create([
            'order_number' => 'AYN-2026-SEC01-ORD1',
            'user_id' => $this->customerA->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'currency' => 'USD',
            'subtotal' => 250.00,
            'shipping_cost' => 50.00,
            'shipping_included_in_payable' => true,
            'tax_amount' => 0.00,
            'total_amount' => 300.00,
            'email' => $this->customerA->email,
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ]);

        $orderTwo = Order::create([
            'order_number' => 'AYN-2026-SEC01-ORD2',
            'user_id' => $this->customerB->id,
            'status' => 'pending',
            'payment_status' => 'pending',
            'currency' => 'USD',
            'subtotal' => 300.00,
            'shipping_cost' => 0.00,
            'tax_amount' => 0.00,
            'total_amount' => 300.00,
            'email' => $this->customerB->email,
            'shipping_name' => 'Buyer Two',
            'shipping_address1' => '200 Elm St',
            'shipping_city' => 'Boston',
            'shipping_postal_code' => '02108',
            'shipping_country_code' => 'US',
            'payment_method' => 'proforma_invoice',
        ]);

        $postSignedStripe = function (array $payload) use ($secret) {
            $rawBody = json_encode($payload, JSON_THROW_ON_ERROR);
            $ts = time();
            $v1 = hash_hmac('sha256', "{$ts}.{$rawBody}", $secret);

            return $this->call('POST', '/api/v1/payments/webhook', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_ACCEPT' => 'application/json',
                'HTTP_STRIPE_SIGNATURE' => "t={$ts},v1={$v1}",
            ], $rawBody);
        };

        // Wrong currency -> 422, no mutation
        $postSignedStripe([
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => [
                'id' => 'pi_wrong_currency',
                'amount' => 30000,
                'currency' => 'eur',
                'metadata' => ['order_number' => 'AYN-2026-SEC01-ORD1'],
            ]],
        ])->assertStatus(422);

        // Underpayment / wrong amount -> 422, no mutation
        $postSignedStripe([
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => [
                'id' => 'pi_short_paid',
                'amount' => 25000, // Missing shipping included in payable ($300.00 required)
                'currency' => 'usd',
                'metadata' => ['order_number' => 'AYN-2026-SEC01-ORD1'],
            ]],
        ])->assertStatus(422);
        $this->assertEquals('pending', $orderOne->fresh()->payment_status);

        // Exact authoritative Stripe amount -> 200 settles Order 1
        $postSignedStripe([
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => [
                'id' => 'pi_valid_300',
                'amount' => 30000,
                'currency' => 'usd',
                'metadata' => ['order_number' => 'AYN-2026-SEC01-ORD1'],
            ]],
        ])->assertStatus(200);
        $this->assertEquals('paid', $orderOne->fresh()->payment_status);

        // Cross-order replay using the same transaction_id against Order 2 -> 422 rejected
        $postSignedStripe([
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => [
                'id' => 'pi_valid_300',
                'amount' => 30000,
                'currency' => 'usd',
                'metadata' => ['order_number' => 'AYN-2026-SEC01-ORD2'],
            ]],
        ])->assertStatus(422);
        $this->assertEquals('pending', $orderTwo->fresh()->payment_status);

        // Delayed payment.failed event on already paid Order 1 never downgrades paid state
        $postSignedStripe([
            'type' => 'payment_intent.payment_failed',
            'data' => ['object' => [
                'id' => 'pi_late_fail_300',
                'amount' => 30000,
                'currency' => 'usd',
                'metadata' => ['order_number' => 'AYN-2026-SEC01-ORD1'],
            ]],
        ])->assertStatus(200);
        $this->assertEquals('paid', $orderOne->fresh()->payment_status);
    }

    public function test_all_order_currencies_remain_strictly_usd(): void
    {
        $brand = Brand::create(['name' => 'Ayaan', 'slug' => 'ayaan']);
        $product = Product::create([
            'brand_id' => $brand->id,
            'name' => 'Test Crewneck',
            'slug' => 'test-crewneck',
            'sku' => 'AYN-TEST-001',
            'wholesale_price' => 20.00,
            'msrp_price' => 45.00,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 1.00,
        ]);
        $variant = \App\Models\ProductVariant::create([
            'product_id' => $product->id,
            'sku' => 'AYN-TEST-001-M',
            'title' => 'Size M',
            'size' => 'M',
            'stock' => 100,
        ]);

        $response = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customerA->email,
            'shipping_name' => 'John A',
            'shipping_address1' => '123 Main St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'card',
            'items' => [
                [
                    'product_id' => $product->id,
                    'variant_id' => $variant->id,
                    'size' => 'M',
                    'quantity' => 1,
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.currency', 'USD');
    }

}
