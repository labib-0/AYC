<?php

namespace Tests\Feature\Order;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Services\Order\OrderCalculationService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CouponValidationTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private Product $product;
    private ProductVariant $variant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'name' => 'Elena Buyer',
            'email' => 'buyer@ayaan.local',
            'role' => User::ROLE_CUSTOMER,
        ]);

        $brand = Brand::create(['name' => 'Ayaan Core', 'slug' => 'ayaan-core']);
        $category = Category::create(['name' => 'Tops', 'slug' => 'tops']);

        $this->product = Product::create([
            'brand_id' => $brand->id,
            'name' => 'Heavyweight Pique Polo',
            'slug' => 'heavyweight-pique-polo',
            'sku' => 'AYN-POLO-001',
            'wholesale_price' => 20.00,
            'msrp_price' => 45.00,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 0.00,
            'shipping_fob_default_usd' => 0.00,
        ]);
        $this->product->categories()->attach($category->id);

        $this->variant = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'AYN-POLO-001-BLK-L',
            'title' => 'Black / L',
            'size' => 'L',
            'color' => 'Black',
            'stock' => 500,
        ]);
    }

    /**
     * 1. Existing active percentage coupon validates successfully.
     */
    public function test_existing_active_percentage_coupon_validates_successfully(): void
    {
        Coupon::create([
            'code' => 'ACTIVE15',
            'discount_type' => 'percentage',
            'discount_value' => 15.00,
            'min_spend' => 100.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'ACTIVE15',
            'subtotal' => 200.00,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.isValid', true)
            ->assertJsonPath('data.code', 'ACTIVE15')
            ->assertJsonPath('data.discount_type', 'percentage');
        $this->assertEquals(15.0, (float) $response->json('data.discount_value'));
        $this->assertEquals(30.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 2. Coupon validation is case-insensitive.
     */
    public function test_coupon_validation_is_case_insensitive(): void
    {
        Coupon::create([
            'code' => 'WHOLESALE10',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'min_spend' => 50.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'wholesale10',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.isValid', true)
            ->assertJsonPath('data.code', 'WHOLESALE10');
        $this->assertEquals(50.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 3. Leading and trailing whitespace is handled cleanly.
     */
    public function test_coupon_validation_handles_leading_and_trailing_whitespace(): void
    {
        Coupon::create([
            'code' => 'TRIMME20',
            'discount_type' => 'percentage',
            'discount_value' => 20.00,
            'min_spend' => 50.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => '   trimme20   ',
            'subtotal' => 100.00,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.isValid', true)
            ->assertJsonPath('data.code', 'TRIMME20');
        $this->assertEquals(20.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 4. Unknown coupon returns 422 with 'Invalid promo code.'.
     */
    public function test_unknown_coupon_returns_422(): void
    {
        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'NONEXISTENT',
            'subtotal' => 1000.00,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'Invalid promo code.');
    }

    /**
     * 5. Inactive coupon returns correct rejection message.
     */
    public function test_inactive_coupon_returns_422(): void
    {
        Coupon::create([
            'code' => 'INACTIVE50',
            'discount_type' => 'percentage',
            'discount_value' => 50.00,
            'is_active' => false,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'INACTIVE50',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'This promo code is currently inactive.');
    }

    /**
     * 6. Future start date coupon returns correct rejection.
     */
    public function test_future_start_coupon_returns_422(): void
    {
        Coupon::create([
            'code' => 'FUTURE10',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'starts_at' => Carbon::now()->addDays(5),
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'FUTURE10',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'This promo code is not active yet.');
    }

    /**
     * 7. Expired coupon returns correct rejection.
     */
    public function test_expired_coupon_returns_422(): void
    {
        Coupon::create([
            'code' => 'EXPIRED25',
            'discount_type' => 'percentage',
            'discount_value' => 25.00,
            'expires_at' => Carbon::now()->subDays(2),
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'EXPIRED25',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Promo code has expired.');
    }

    /**
     * 8. Exhausted usage limit returns correct rejection.
     */
    public function test_exhausted_usage_limit_returns_422(): void
    {
        Coupon::create([
            'code' => 'MAXEDOUT',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'usage_limit' => 10,
            'usage_count' => 10,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'MAXEDOUT',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'This promo code has reached its usage limit.');
    }

    /**
     * 9. Subtotal below minimum spend returns 422 with requirement.
     */
    public function test_below_minimum_spend_returns_422(): void
    {
        Coupon::create([
            'code' => 'BIGSPENDER',
            'discount_type' => 'percentage',
            'discount_value' => 20.00,
            'min_spend' => 1000.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'BIGSPENDER',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Minimum order of $1000 is required for this promo code.');
    }

    /**
     * 10. Exact minimum spend subtotal is accepted.
     */
    public function test_exact_minimum_spend_is_accepted(): void
    {
        Coupon::create([
            'code' => 'EXACTMIN',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'min_spend' => 250.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'EXACTMIN',
            'subtotal' => 250.00,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.isValid', true);
        $this->assertEquals(25.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 11. Percentage discount calculates correctly.
     */
    public function test_percentage_discount_calculates_correctly(): void
    {
        Coupon::create([
            'code' => 'PERCENT12',
            'discount_type' => 'percentage',
            'discount_value' => 12.50,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'PERCENT12',
            'subtotal' => 800.00,
        ]);

        $response->assertStatus(200);
        $this->assertEquals(100.0, (float) $response->json('data.discount_amount')); // 12.5% of 800 = 100
    }

    /**
     * 12. Flat discount calculates correctly.
     */
    public function test_flat_discount_calculates_correctly(): void
    {
        Coupon::create([
            'code' => 'FLAT75',
            'discount_type' => 'flat',
            'discount_value' => 75.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'FLAT75',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(200);
        $this->assertEquals(75.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 13. Maximum discount cap is applied on percentage coupons.
     */
    public function test_maximum_discount_cap_is_applied(): void
    {
        Coupon::create([
            'code' => 'CAPPED20',
            'discount_type' => 'percentage',
            'discount_value' => 20.00,
            'max_discount' => 150.00,
            'is_active' => true,
        ]);

        // 20% on $1000 would be $200, capped at $150
        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'CAPPED20',
            'subtotal' => 1000.00,
        ]);

        $response->assertStatus(200);
        $this->assertEquals(150.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 14. Discount never exceeds subtotal.
     */
    public function test_discount_never_exceeds_subtotal(): void
    {
        Coupon::create([
            'code' => 'HUGEFLAT',
            'discount_type' => 'flat',
            'discount_value' => 500.00,
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'HUGEFLAT',
            'subtotal' => 200.00,
        ]);

        $response->assertStatus(200);
        $this->assertEquals(200.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 15. Date-only expiration boundary: 2026-12-01 remains usable through end of that day.
     */
    public function test_date_only_expiration_boundary_remains_valid_through_end_of_day(): void
    {
        // Set expiry at start of day in the future
        $expiryDate = Carbon::now()->addDays(10)->startOfDay();

        Coupon::create([
            'code' => 'BOUNDARYTEST',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'expires_at' => $expiryDate, // 00:00:00 timestamp
            'is_active' => true,
        ]);

        // Simulate request during that day (e.g. at noon on expiration date)
        Carbon::setTestNow($expiryDate->copy()->addHours(12));

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'BOUNDARYTEST',
            'subtotal' => 500.00,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.isValid', true);

        // Advance to next day: must be expired
        Carbon::setTestNow($expiryDate->copy()->addDay()->addMinute());

        $expiredResponse = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'BOUNDARYTEST',
            'subtotal' => 500.00,
        ]);

        $expiredResponse->assertStatus(422)
            ->assertJsonPath('message', 'Promo code has expired.');

        Carbon::setTestNow(); // Reset mock time
    }

    /**
     * 16. Validation endpoint does NOT mutate usage_count.
     */
    public function test_validation_endpoint_does_not_mutate_usage_count(): void
    {
        $coupon = Coupon::create([
            'code' => 'NOCOUNTMUTATION',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'usage_count' => 0,
            'is_active' => true,
        ]);

        $this->postJson('/api/v1/coupons/validate', [
            'code' => 'NOCOUNTMUTATION',
            'subtotal' => 500.00,
        ])->assertStatus(200);

        $this->assertEquals(0, $coupon->fresh()->usage_count);
    }

    /**
     * 17. Production-code regression scenario: EJMULTEST.
     * Fixture replicates production configuration:
     * - Active: true
     * - Discount: 10%
     * - Min spend: $10.00
     * - Subtotal: $3,440.00
     * Expected discount: $344.00
     */
    public function test_production_code_regression_ejmultest_scenario(): void
    {
        Coupon::create([
            'code' => 'EJMULTEST',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'min_spend' => 10.00,
            'usage_count' => 0,
            'usage_limit' => 100,
            'expires_at' => Carbon::create(2026, 12, 1, 23, 59, 59),
            'is_active' => true,
        ]);

        $response = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'EJMULTEST',
            'subtotal' => 3440.00,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.isValid', true)
            ->assertJsonPath('data.code', 'EJMULTEST')
            ->assertJsonPath('data.discount_type', 'percentage')
            ->assertJsonPath('data.formattedDiscount', '$344.00');
        $this->assertEquals(10.0, (float) $response->json('data.discount_value'));
        $this->assertEquals(344.0, (float) $response->json('data.discount_amount'));
    }

    /**
     * 18. OrderCalculationService uses database coupon and ignores client tampering.
     */
    public function test_order_calculation_service_uses_authoritative_database_coupon(): void
    {
        Coupon::create([
            'code' => 'EJMULTEST',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'min_spend' => 10.00,
            'is_active' => true,
        ]);

        $calcService = app(OrderCalculationService::class);

        // 25 items @ $20.00 = $500.00 subtotal
        // Even if client tampered discount, service calculates 10% of $500 = $50.00
        $result = $calcService->calculate(
            itemsInput: [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 25,
                ],
            ],
            couponCode: 'EJMULTEST',
            shippingMethod: 'fob',
            shippingCountryCode: 'US'
        );

        $this->assertEquals(500.00, $result['subtotal']);
        $this->assertEquals(50.00, $result['discount_amount']);
        $this->assertEquals('EJMULTEST', $result['applied_coupon']->code);
    }

    /**
     * 19. Final order placement increments usage_count only on success.
     */
    public function test_order_placement_increments_coupon_usage_count(): void
    {
        $coupon = Coupon::create([
            'code' => 'CHECKOUTUSAGE',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'min_spend' => 100.00,
            'usage_count' => 0,
            'is_active' => true,
        ]);

        $payload = [
            'shipping_name' => 'Elena Buyer',
            'email' => 'buyer@ayaan.local',
            'shipping_phone' => '+1 555-9988',
            'shipping_address1' => '123 Market St',
            'shipping_city' => 'Chicago',
            'shipping_region' => 'IL',
            'shipping_postal_code' => '60601',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'fob',
            'coupon_code' => 'CHECKOUTUSAGE',
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'size' => 'L',
                    'quantity' => 10, // 10 * 20 = $200
                ],
            ],
        ];

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/orders', $payload);

        $response->assertStatus(201);
        $this->assertEquals(1, $coupon->fresh()->usage_count);
    }
}
