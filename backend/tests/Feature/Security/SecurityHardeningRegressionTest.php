<?php

namespace Tests\Feature\Security;

use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Quote;
use App\Models\QuoteItemAttachment;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Media\SvgSanitizer;
use App\Services\Security\NativeBotProtectionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class SecurityHardeningRegressionTest extends TestCase
{
    use RefreshDatabase;

    public function test_checkout_ignores_client_supplied_discount_amount_without_coupon(): void
    {
        SystemSetting::updateOrCreate(['key' => 'tax_rate_percent'], ['value' => '0', 'group' => 'financials']);
        SystemSetting::updateOrCreate(['key' => 'tax_is_enabled'], ['value' => 'false', 'group' => 'financials']);

        $user = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email_verified_at' => now(),
        ]);

        $product = Product::factory()->create([
            'wholesale_price' => 50.00,
            'msrp_price' => 50.00,
            'moq' => 1,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 0.00,
            'shipping_fob_default_usd' => 0.00,
        ]);
        ProductVariant::factory()->create(['product_id' => $product->id, 'size' => 'M', 'stock' => 50]);

        $this->actingAs($user, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $product->id,
            'size' => 'M',
            'quantity' => 2,
        ])->assertOk();

        // Attempt to tamper discount_amount directly without a valid coupon code
        $response = $this->actingAs($user, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $user->email,
            'shipping_name' => 'Buyer Tamper',
            'shipping_address1' => '123 Security Lane',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1230',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'card',
            'discount_amount' => 99.00,
        ]);

        $response->assertStatus(201);
        $this->assertEquals(0.00, (float) $response->json('data.discount_amount'));
        $this->assertEquals(100.00, (float) $response->json('data.total_amount'));
    }

    public function test_rfq_store_ignores_arbitrary_storage_path_injection_and_rejects_svg_base64(): void
    {
        $customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email_verified_at' => now(),
        ]);

        $issued = app(NativeBotProtectionService::class)->generateFormToken(
            'rfq-create',
            Request::create('/api/v1/rfq', 'POST', [], [], [], ['REMOTE_ADDR' => '127.0.0.1'])
        );
        // Backdate issued_at check implicitly by sleeping 1s for minSeconds=1 gate
        sleep(1);

        $response = $this->actingAs($customer, 'sanctum')->postJson('/api/v1/rfq', [
            'buyer_name' => 'Security Tester',
            'buyer_email' => $customer->email,
            'company_name' => 'Test Export Co',
            'form_token' => $issued['token'],
            'items' => [
                [
                    'product_name' => 'Custom Jersey',
                    'quantity' => 100,
                    'reference_images' => [
                        ['url' => '/storage/../../.env'],
                        ['url' => 'https://attacker.example/ssrf.png'],
                        ['url' => 'data:image/svg+xml;base64,' . base64_encode('<svg><script>alert(1)</script></svg>')],
                    ],
                ],
            ],
        ]);

        $response->assertStatus(201);
        $this->assertDatabaseCount('quote_item_attachments', 0);
        $this->assertSame(0, QuoteItemAttachment::count());
    }

    public function test_unclaimed_rfq_email_fallback_requires_verified_email_and_null_user_id(): void
    {
        $owner = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email' => 'buyer-owned@example.com',
            'email_verified_at' => now(),
        ]);

        $other = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'email' => 'unverified-other@example.com',
            'email_verified_at' => null,
        ]);

        $ownedRfq = Quote::create([
            'rfq_number' => 'RFQ-SEC-OWNED-01',
            'user_id' => $owner->id,
            'buyer_name' => 'Owned Buyer',
            'buyer_email' => 'unverified-other@example.com', // Owned by $owner despite matching $other->email
            'company_name' => 'Owned Co',
            'destination_country' => 'United States',
            'status' => 'SUBMITTED',
        ]);

        // Unverified / non-owner must be denied even if email string matches owned quote
        $this->actingAs($other, 'sanctum')
            ->getJson("/api/v1/rfq/{$ownedRfq->id}")
            ->assertStatus(403);

        $unclaimedRfq = Quote::create([
            'rfq_number' => 'RFQ-SEC-UNCLAIMED-01',
            'user_id' => null,
            'buyer_name' => 'Guest Buyer',
            'buyer_email' => 'unverified-other@example.com',
            'company_name' => 'Guest Co',
            'destination_country' => 'United States',
            'status' => 'SUBMITTED',
        ]);

        // Unverified user cannot claim unclaimed guest RFQ via email match
        $this->actingAs($other, 'sanctum')
            ->getJson("/api/v1/rfq/{$unclaimedRfq->id}")
            ->assertStatus(403);

        // Verified user can access unclaimed RFQ matching their verified email
        $other->forceFill(['email_verified_at' => now()])->save();
        $this->actingAs($other->fresh(), 'sanctum')
            ->getJson("/api/v1/rfq/{$unclaimedRfq->id}")
            ->assertStatus(200);
    }

    public function test_svg_sanitizer_strips_animation_use_feimage_and_data_uris(): void
    {
        $maliciousSvg = <<<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">
  <style>.bg { background: url(data:text/html,<script>alert(1)</script>); }</style>
  <rect x="0" y="0" width="100" height="100" fill="blue" onclick="alert(1)" />
  <animate attributeName="href" to="javascript:alert(1)" />
  <use xlink:href="https://evil.example/payload.svg#xss" />
  <filter id="f"><feImage xlink:href="https://evil.example/leak.png" /></filter>
</svg>
SVG;

        $sanitized = SvgSanitizer::sanitize($maliciousSvg);
        $this->assertNotNull($sanitized);
        $this->assertStringNotContainsString('<animate', strtolower($sanitized));
        $this->assertStringNotContainsString('<use', strtolower($sanitized));
        $this->assertStringNotContainsString('<feimage', strtolower($sanitized));
        $this->assertStringNotContainsString('onclick', strtolower($sanitized));
        $this->assertStringNotContainsString('javascript:', strtolower($sanitized));
        $this->assertStringNotContainsString('data:text/html', strtolower($sanitized));
        $this->assertStringContainsString('<rect', strtolower($sanitized));
    }

    public function test_cart_replaces_weak_or_malformed_session_id_with_csprng_token(): void
    {
        $response = $this->withHeader('X-Session-Id', 'weak!@#1')
            ->getJson('/api/v1/cart');

        $response->assertOk();
        $returnedSessionId = (string) $response->json('data.session_id');
        $this->assertMatchesRegularExpression('/^sess_[a-f0-9]{32}$/', $returnedSessionId);
        $this->assertNotSame('weak!@#1', $returnedSessionId);
    }

    public function test_admin_brand_endpoint_sanitizes_svg_logo_upload(): void
    {
        \Illuminate\Support\Facades\Storage::fake('public');

        $admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $dirtySvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><script>alert(9)</script><circle cx="25" cy="25" r="20"/></svg>';

        $res = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/v1/brands', [
                'name' => 'Safe SVG Brand',
                'logo' => 'data:image/svg+xml;base64,' . base64_encode($dirtySvg),
            ]);

        $res->assertStatus(201);
        $logoUrl = (string) ($res->json('data.logo_url') ?: $res->json('data.logo') ?: '');
        $this->assertStringEndsWith('.svg', $logoUrl);
        $parsedPath = (string) parse_url($logoUrl, PHP_URL_PATH);
        $relativePath = ltrim(preg_replace('#^/storage/#', '', $parsedPath), '/');
        $savedContent = \Illuminate\Support\Facades\Storage::disk('public')->get($relativePath);
        $this->assertStringNotContainsString('<script', strtolower((string) $savedContent));
        $this->assertStringContainsString('<circle', strtolower((string) $savedContent));
    }
}
