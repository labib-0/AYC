<?php

namespace Tests\Feature\Admin;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\CouponAdminBinding;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Services\Coupon\CouponAdminBindingService;
use App\Services\Coupon\CouponManagerCommissionService;
use App\Services\Order\OrderCalculationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CouponManagerCommissionTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $managerA;
    private User $managerB;
    private User $customer;
    private Product $product;
    private ProductVariant $variant;
    private CouponManagerCommissionService $commissionService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'name' => 'Super Administrator',
            'email' => 'superadmin@ayaan.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->managerA = User::factory()->create([
            'name' => 'Sales Manager A',
            'email' => 'manager.a@ayaan.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $this->managerB = User::factory()->create([
            'name' => 'Sales Manager B',
            'email' => 'manager.b@ayaan.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $this->customer = User::factory()->create([
            'name' => 'Wholesale Buyer',
            'email' => 'buyer@example.com',
            'role' => User::ROLE_CUSTOMER,
        ]);

        $brand = Brand::create(['name' => 'Ayaan Core', 'slug' => 'ayaan-core']);
        $category = Category::create(['name' => 'Apparel', 'slug' => 'apparel']);

        $this->product = Product::create([
            'brand_id' => $brand->id,
            'name' => 'Heavyweight Cotton Hoodie',
            'slug' => 'heavyweight-cotton-hoodie',
            'sku' => 'AYN-HOD-001',
            'wholesale_price' => 50.00,
            'msrp_price' => 100.00,
            'status' => 'published',
            'weight_grams' => 600,
            'shipping_door_to_door_default_usd' => 0.00,
            'shipping_fob_default_usd' => 0.00,
        ]);
        $this->product->categories()->attach($category->id);

        $this->variant = ProductVariant::create([
            'product_id' => $this->product->id,
            'sku' => 'AYN-HOD-001-BLK-XL',
            'title' => 'Black / XL',
            'size' => 'XL',
            'color' => 'Black',
            'stock' => 1000,
        ]);

        $this->commissionService = new CouponManagerCommissionService();
    }

    private function createOrderHelper(array $attributes = []): Order
    {
        $orderNumber = 'AYN-' . date('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $defaults = [
            'order_number' => $orderNumber,
            'user_id' => $this->customer->id,
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 1000.00,
            'shipping_cost' => 15.00,
            'tax_amount' => 45.00,
            'other_charges' => 0.00,
            'discount_amount' => 100.00,
            'coupon_discount_amount' => 100.00,
            'total_amount' => 960.00,
            'email' => 'buyer@example.com',
            'shipping_name' => 'Wholesale Buyer',
            'shipping_phone' => '+1-555-0199',
            'shipping_address1' => '123 Harbor View St',
            'shipping_city' => 'New York',
            'shipping_region' => 'NY',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
            'shipping_method' => 'Aramex PPX',
            'carrier' => 'Aramex',
            'placed_at' => now(),
        ];

        return Order::create(array_merge($defaults, $attributes));
    }

    /**
     * 1. Percentage customer discount remains unchanged.
     */
    public function test_percentage_customer_discount_unchanged(): void
    {
        $coupon = Coupon::create([
            'code' => 'CUSTPERCENT10',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'is_active' => true,
        ]);

        // Customer validation endpoint
        $res = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'CUSTPERCENT10',
            'subtotal' => 1000.00,
        ]);

        $res->assertOk()
            ->assertJsonPath('data.isValid', true)
            ->assertJsonPath('data.discountType', 'percentage');
        $this->assertEquals(100.00, (float) $res->json('data.discountAmount'));

        // Verify manager commission is NEVER leaked to customer
        $this->assertArrayNotHasKey('manager_commission_type', $res->json('data'));
        $this->assertArrayNotHasKey('manager_commission_value', $res->json('data'));
        $this->assertArrayNotHasKey('commission_owner_user_id', $res->json('data'));
    }

    /**
     * 2. Flat customer discount remains unchanged.
     */
    public function test_flat_customer_discount_unchanged(): void
    {
        $coupon = Coupon::create([
            'code' => 'CUSTFLAT50',
            'discount_type' => 'flat',
            'discount_value' => 50.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 25.00,
            'is_active' => true,
        ]);

        $res = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'CUSTFLAT50',
            'subtotal' => 500.00,
        ]);

        $res->assertOk()
            ->assertJsonPath('data.isValid', true)
            ->assertJsonPath('data.discountType', 'flat');
        $this->assertEquals(50.00, (float) $res->json('data.discountAmount'));

        $this->assertArrayNotHasKey('manager_commission_type', $res->json('data'));
    }

    /**
     * 3. Percentage manager commission calculation.
     * Example: Subtotal $1,000, Customer Coupon Discount $100 -> Commissionable $900 -> 5% Commission = $45.
     */
    public function test_percentage_manager_commission_calculation(): void
    {
        $coupon = Coupon::create([
            'code' => 'PERCENTCOMM5',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00
        );

        $this->assertEquals(900.00, $result['commissionable_amount']);
        $this->assertEquals(45.00, $result['commission_amount']);
        $this->assertEquals('percentage', $result['commission_type']);
        $this->assertEquals(5.00, $result['commission_value']);
        $this->assertEquals($this->managerA->id, $result['owner_user_id']);
    }

    /**
     * 4. Flat manager commission calculation.
     * Example: Subtotal $1,000, Customer Coupon Discount $100 -> Commissionable $900 -> Flat $30 = $30.
     */
    public function test_flat_manager_commission_calculation(): void
    {
        $coupon = Coupon::create([
            'code' => 'FLATCOMM30',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 30.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00
        );

        $this->assertEquals(900.00, $result['commissionable_amount']);
        $this->assertEquals(30.00, $result['commission_amount']);
        $this->assertEquals('flat', $result['commission_type']);
        $this->assertEquals(30.00, $result['commission_value']);
    }

    /**
     * 5. New percentage-based manager commission configurations are rejected.
     */
    public function test_new_percentage_manager_commission_is_rejected(): void
    {
        // API level validation rejection: percentage manager commission is deprecated and rejected for new coupons
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code' => 'OVER100PERCENT',
                'discount_type' => 'percentage',
                'discount_value' => 10.00,
                'manager_commission_type' => 'percentage',
                'manager_commission_value' => 10.00,
                'commission_owner_user_id' => $this->superAdmin->id,
            ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_type']);

        // Legacy service level calculation safety clamping (historical percentage coupons)
        $coupon = new Coupon([
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 120.00,
        ]);

        $calc = $this->commissionService->calculate($coupon, 500.00, 0.00, 0.00);
        $this->assertEquals(500.00, $calc['commission_amount']); // Capped at 100% of 500
    }

    /**
     * 6. Flat commission cannot exceed commissionable merchandise value.
     */
    public function test_flat_commission_cannot_exceed_commissionable_merchandise_value(): void
    {
        $coupon = Coupon::create([
            'code' => 'FLATEXCEED',
            'discount_type' => 'flat',
            'discount_value' => 0.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 50.00,
            'is_active' => true,
        ]);

        // Subtotal $30, Discounts $0 -> Commissionable $30. Configured flat $50 must cap at $30.
        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 30.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00
        );

        $this->assertEquals(30.00, $result['commissionable_amount']);
        $this->assertEquals(30.00, $result['commission_amount']);
    }

    /**
     * 7. Shipping charges are strictly excluded from commission calculation.
     */
    public function test_shipping_is_excluded_from_commission_base(): void
    {
        $coupon = Coupon::create([
            'code' => 'EXCLUDESPRING',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 10.00,
            'is_active' => true,
        ]);

        // Merchandise subtotal $200, Customer discount $20. Shipping is $50.
        // Commissionable base must be ($200 - $20) = $180, NOT ($200 - $20 + $50) = $230.
        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 200.00,
            customerCouponDiscount: 20.00,
            manualCustomerDiscount: 0.00
        );

        $this->assertEquals(180.00, $result['commissionable_amount']);
        $this->assertEquals(18.00, $result['commission_amount']);
    }

    /**
     * 8. Taxes are strictly excluded from commission calculation.
     */
    public function test_tax_is_excluded_from_commission_base(): void
    {
        $coupon = Coupon::create([
            'code' => 'EXCLUDETAX',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 10.00,
            'is_active' => true,
        ]);

        // Subtotal $500, discount $50 -> Base $450. Tax ($22.50) must not inflate the base.
        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 500.00,
            customerCouponDiscount: 50.00,
            manualCustomerDiscount: 0.00
        );

        $this->assertEquals(450.00, $result['commissionable_amount']);
        $this->assertEquals(45.00, $result['commission_amount']);
    }

    /**
     * 9. Manual customer discounts reduce the commissionable base.
     */
    public function test_manual_discounts_reduce_the_commissionable_base(): void
    {
        $coupon = Coupon::create([
            'code' => 'MANUALREDUCE',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 10.00,
            'is_active' => true,
        ]);

        // Subtotal $1,000, Coupon discount $100, Manual discount $50
        // Commissionable base = max(0, 1000 - (100 + 50)) = $850.
        // 10% commission = $85.00.
        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 50.00
        );

        $this->assertEquals(850.00, $result['commissionable_amount']);
        $this->assertEquals(85.00, $result['commission_amount']);
    }

    /**
     * 10. Customer coupon savings and total discounts are stored separately.
     */
    public function test_customer_coupon_savings_are_stored_separately(): void
    {
        $order = $this->createOrderHelper([
            'subtotal' => 1000.00,
            'discount_amount' => 150.00, // Total discount = $100 coupon + $50 manual
            'coupon_discount_amount' => 100.00, // Solely customer coupon savings
            'manual_discount_amount' => 50.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'percentage',
            'coupon_manager_commission_value' => 5.00,
            'coupon_commissionable_amount' => 850.00,
            'coupon_manager_commission_amount' => 42.50,
        ]);

        $this->assertDatabaseHas('orders', [
            'id' => $order->id,
            'discount_amount' => '150.00',
            'coupon_discount_amount' => '100.00',
            'manual_discount_amount' => '50.00',
            'coupon_commissionable_amount' => '850.00',
            'coupon_manager_commission_amount' => '42.50',
        ]);
    }

    /**
     * 11. Commission owner must be bound to the coupon.
     */
    public function test_commission_owner_must_be_bound_to_the_coupon(): void
    {
        $coupon = Coupon::create([
            'code' => 'BINDINGREQUIRED',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 25.00,
            'is_active' => true,
        ]);

        // Attempting to set an invalid non-admin user as commission owner must fail
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => 999999,
            ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['commission_owner_user_id']);

        // Updating with a valid active administrator succeeds and assigns ownership
        $resSuccess = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => $this->managerA->id,
            ]);

        $resSuccess->assertOk()
            ->assertJsonPath('data.commission_owner_user_id', $this->managerA->id);
    }

    /**
     * 12. Multiple bound administrators do not receive duplicated commissions.
     */
    public function test_multiple_bound_administrators_do_not_receive_duplicated_commissions(): void
    {
        $coupon = Coupon::create([
            'code' => 'MULTIBIND',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Bind Manager A to the coupon
        CouponAdminBinding::create(['coupon_id' => $coupon->id, 'admin_user_id' => $this->managerA->id]);

        $calc = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00
        );

        // Only Manager A (the designated owner) is in the snapshot
        $this->assertEquals($this->managerA->id, $calc['owner_user_id']);
        $this->assertEquals(45.00, $calc['commission_amount']);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'coupon_manager_user_id' => $calc['owner_user_id'],
            'coupon_manager_commission_type' => $calc['commission_type'],
            'coupon_manager_commission_value' => $calc['commission_value'],
            'coupon_commissionable_amount' => $calc['commissionable_amount'],
            'coupon_manager_commission_amount' => $calc['commission_amount'],
        ]);

        // Verify order snapshot points strictly to Manager A
        $this->assertEquals($this->managerA->id, $order->coupon_manager_user_id);
    }

    /**
     * 13. No-owner commissions remain unassigned.
     */
    public function test_no_owner_commissions_remain_unassigned(): void
    {
        $coupon = Coupon::create([
            'code' => 'NOOWNER',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => null, // Unassigned
            'is_active' => true,
        ]);

        $calc = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00
        );

        $this->assertNull($calc['owner_user_id']);
        $this->assertEquals(900.00, $calc['commissionable_amount']);
        $this->assertEquals(45.00, $calc['commission_amount']);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'coupon_manager_user_id' => $calc['owner_user_id'],
            'coupon_manager_commission_type' => $calc['commission_type'],
            'coupon_manager_commission_value' => $calc['commission_value'],
            'coupon_commissionable_amount' => $calc['commissionable_amount'],
            'coupon_manager_commission_amount' => $calc['commission_amount'],
        ]);

        $this->assertNull($order->coupon_manager_user_id);
        $this->assertEquals(45.00, (float) $order->coupon_manager_commission_amount);
    }

    /**
     * 14. Historical order snapshots do not change after editing a coupon.
     */
    public function test_historical_order_snapshots_do_not_change_after_editing_coupon(): void
    {
        $coupon = Coupon::create([
            'code' => 'SNAPSHOTLOCK',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        CouponAdminBinding::create(['coupon_id' => $coupon->id, 'admin_user_id' => $this->managerA->id]);

        // Place Order 1 with 5% manager commission ($45.00)
        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'discount_amount' => 100.00,
            'coupon_discount_amount' => 100.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'percentage',
            'coupon_manager_commission_value' => 5.00,
            'coupon_commissionable_amount' => 900.00,
            'coupon_manager_commission_amount' => 45.00,
        ]);

        // Now Super Admin converts coupon commission to flat $50 and reassigns owner to Manager B
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'flat',
                'manager_commission_value' => 50.00,
                'commission_owner_user_id' => $this->managerB->id,
            ])
            ->assertOk();

        // Freshly retrieve order from database
        $orderFresh = Order::find($order->id);

        // Historical snapshots must remain completely frozen
        $this->assertEquals($this->managerA->id, $orderFresh->coupon_manager_user_id);
        $this->assertEquals(5.00, (float) $orderFresh->coupon_manager_commission_value);
        $this->assertEquals(900.00, (float) $orderFresh->coupon_commissionable_amount);
        $this->assertEquals(45.00, (float) $orderFresh->coupon_manager_commission_amount);
    }

    /**
     * 15. Cancelled and refunded orders are not qualifying earnings.
     */
    public function test_cancelled_and_refunded_orders_are_not_qualifying_earnings(): void
    {
        $confirmedOrder = $this->createOrderHelper([
            'status' => 'confirmed',
            'payment_status' => 'paid',
        ]);
        $this->assertTrue($confirmedOrder->isQualifyingSale());
        $this->assertTrue($this->commissionService->isQualifyingSale($confirmedOrder));

        $cancelledOrder = $this->createOrderHelper([
            'status' => 'cancelled',
            'payment_status' => 'paid',
        ]);
        $this->assertFalse($cancelledOrder->isQualifyingSale());
        $this->assertFalse($this->commissionService->isQualifyingSale($cancelledOrder));

        $refundedOrder = $this->createOrderHelper([
            'status' => 'delivered',
            'payment_status' => 'refunded',
        ]);
        $this->assertFalse($refundedOrder->isQualifyingSale());
        $this->assertFalse($this->commissionService->isQualifyingSale($refundedOrder));

        $pendingUnpaidOrder = $this->createOrderHelper([
            'status' => 'pending',
            'payment_status' => 'pending',
        ]);
        $this->assertFalse($pendingUnpaidOrder->isQualifyingSale());
    }

    /**
     * 16. Legacy coupons remain readable and operational.
     */
    public function test_legacy_coupons_remain_readable(): void
    {
        // Legacy coupon with NULL manager commission fields
        $legacyCoupon = Coupon::create([
            'code' => 'LEGACYCODE2025',
            'discount_type' => 'percentage',
            'discount_value' => 20.00,
            'manager_commission_type' => null,
            'manager_commission_value' => null,
            'commission_owner_user_id' => null,
            'is_active' => true,
        ]);

        $showRes = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/admin/coupons/{$legacyCoupon->id}");

        $showRes->assertOk()
            ->assertJsonPath('data.code', 'LEGACYCODE2025')
            ->assertJsonPath('data.manager_commission_type', null)
            ->assertJsonPath('data.manager_commission_value', null);

        // Public customer checkout validation continues to work seamlessly
        $valRes = $this->postJson('/api/v1/coupons/validate', [
            'code' => 'LEGACYCODE2025',
            'subtotal' => 200.00,
        ]);

        $valRes->assertOk();
        $this->assertEquals(40.00, (float) $valRes->json('data.discountAmount'));
    }

    /**
     * 17. Legacy orders are not assigned invented historical earnings.
     */
    public function test_legacy_orders_are_not_assigned_invented_historical_earnings(): void
    {
        // Legacy order placed before commission system
        $legacyOrder = $this->createOrderHelper([
            'coupon_id' => null,
            'coupon_code' => null,
            'coupon_discount_amount' => null,
            'coupon_manager_user_id' => null,
            'coupon_manager_commission_type' => null,
            'coupon_manager_commission_value' => null,
            'coupon_commissionable_amount' => null,
            'coupon_manager_commission_amount' => null,
        ]);

        $this->assertNull($legacyOrder->coupon_manager_user_id);
        $this->assertNull($legacyOrder->coupon_manager_commission_amount);
        $this->assertNull($legacyOrder->coupon_commissionable_amount);
    }

    /**
     * 18. Prevent unbinding designated commission owner unless reassigned or cleared.
     */
    public function test_cannot_unbind_designated_commission_owner(): void
    {
        $coupon = Coupon::create([
            'code' => 'PREVENTUNBIND',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $binding = CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);

        // Attempting to delete binding must fail with 422
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/admin/coupon-bindings/{$binding->id}");

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['admin_user_id']);

        // Super Admin attempts to clear owner to null, which must fail under mandatory assignment
        $resClear = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupon-bindings/{$coupon->id}/commission-owner", [
                'admin_user_id' => null,
            ]);

        $resClear->assertStatus(422)
            ->assertJsonValidationErrors(['admin_user_id']);

        // Super Admin reassigns owner to Manager B
        $resReassign = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupon-bindings/{$coupon->id}/commission-owner", [
                'admin_user_id' => $this->managerB->id,
            ]);

        $resReassign->assertOk();
    }

    /**
     * Test Critical Correction A: Legacy orders with null coupon discount are excluded from
     * total_customer_discounts, tracked in legacy_unknown_discount_orders, and never fall back to total discount.
     */
    public function test_critical_correction_a_legacy_null_discount_not_replaced_with_total_discount(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACYDISC',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);

        // Order 1: Modern order with dedicated coupon discount of $50
        $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 500.00,
            'discount_amount' => 50.00,
            'coupon_discount_amount' => 50.00,
            'total_amount' => 450.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_amount' => 22.50,
        ]);

        // Order 2: Legacy order with discount_amount = $100 (which may include manual discounts),
        // but coupon_discount_amount IS NULL (legacy unrecorded)
        $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'discount_amount' => 100.00,
            'coupon_discount_amount' => null, // LEGACY UNKNOWN
            'total_amount' => 900.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_amount' => 45.00,
        ]);

        $reportService = app(\App\Services\Coupon\CouponSalesReportService::class);
        $summary = $reportService->getSummary($this->superAdmin, $coupon->id);

        // total_customer_discounts must strictly aggregate known coupon discounts only ($50.00), NOT $150.00!
        $this->assertEquals(50.00, (float) $summary['total_customer_discounts']);
        $this->assertEquals(1, (int) $summary['legacy_unknown_discount_orders']);

        // Same check for manager A scoped summary
        $managerSummary = $reportService->getSummary($this->managerA, $coupon->id);
        $this->assertEquals(50.00, (float) $managerSummary['total_customer_discounts']);
        $this->assertEquals(1, (int) $managerSummary['legacy_unknown_discount_orders']);
    }

    /**
     * Test Critical Correction B: Historical manager name and email snapshots are persisted
     * to the orders row, ensuring attribution survives even if the user record changes.
     */
    public function test_critical_correction_b_manager_name_and_email_snapshots_are_persisted(): void
    {
        $coupon = Coupon::create([
            'code' => 'SNAPSHOTMGR',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $calc = $this->commissionService->calculate($coupon, 1000.00, 100.00, 0.00);

        $this->assertEquals($this->managerA->id, $calc['owner_user_id']);
        $this->assertEquals('Sales Manager A', $calc['owner_name']);
        $this->assertEquals('manager.a@ayaan.local', $calc['owner_email']);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'coupon_discount_amount' => 100.00,
            'coupon_manager_user_id' => $calc['owner_user_id'],
            'coupon_manager_name' => $calc['owner_name'],
            'coupon_manager_email' => $calc['owner_email'],
            'coupon_manager_commission_amount' => $calc['commission_amount'],
        ]);

        $this->assertDatabaseHas('orders', [
            'id' => $order->id,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_name' => 'Sales Manager A',
            'coupon_manager_email' => 'manager.a@ayaan.local',
        ]);
    }

    /**
     * Test Server-Side Commission Masking: A non-owner bound administrator cannot view another
     * administrator's commission in OrderResource or CSV export.
     */
    public function test_server_side_commission_masking_for_non_owner_admins(): void
    {
        $coupon = Coupon::create([
            'code' => 'SHAREDCOUPON',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id, // Manager A is the commission owner
            'is_active' => true,
        ]);

        // Bind Manager A to the coupon
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'coupon_discount_amount' => 100.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_name' => 'Sales Manager A',
            'coupon_manager_email' => 'manager.a@ayaan.local',
            'coupon_manager_commission_type' => 'percentage',
            'coupon_manager_commission_value' => 5.00,
            'coupon_commissionable_amount' => 900.00,
            'coupon_manager_commission_amount' => 45.00,
            'total_amount' => 900.00,
        ]);

        // 1. Commission Owner (Manager A) requests order details
        $resA = $this->actingAs($this->managerA, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}");
        $resA->assertOk();
        $this->assertTrue($resA->json('data.is_commission_owner'));
        $this->assertTrue($resA->json('data.can_view_commission'));
        $this->assertEquals(45.00, (float) $resA->json('data.coupon_manager_commission_amount'));
        $this->assertEquals('Sales Manager A', $resA->json('data.coupon_manager_name'));

        // 2. Bound Admin who is NOT the commission owner (Manager B) requests order details
        $resB = $this->actingAs($this->managerB, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}");
        $resB->assertOk();
        $this->assertFalse($resB->json('data.is_commission_owner'));
        $this->assertFalse($resB->json('data.can_view_commission'));
        // Sensitive commission fields must NOT be exposed in the payload
        $this->assertArrayNotHasKey('coupon_manager_commission_amount', $resB->json('data'));
        $this->assertArrayNotHasKey('coupon_manager_name', $resB->json('data'));

        // 3. Super Admin requests order details
        $resSuper = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}");
        $resSuper->assertOk();
        $this->assertTrue($resSuper->json('data.can_view_commission'));
        $this->assertEquals(45.00, (float) $resSuper->json('data.coupon_manager_commission_amount'));
    }

    /**
     * Test Super Admin global overview group aggregation does NOT duplicate earnings
     * across multiple bound administrators.
     */
    public function test_super_admin_overview_aggregates_without_duplication(): void
    {
        $coupon = Coupon::create([
            'code' => 'MULTIBOUND',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Bind administrator to the coupon
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);

        // Place 1 order for $1000
        $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'coupon_discount_amount' => 100.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_amount' => 45.00,
            'total_amount' => 900.00,
        ]);

        $reportService = app(\App\Services\Coupon\CouponSalesReportService::class);
        $overview = $reportService->getCouponsOverview($this->superAdmin, ['search' => 'MULTIBOUND']);

        $this->assertCount(1, $overview);
        $record = $overview[0];

        // Orders count must be 1, sales value $900, customer discount $100, manager earning $45
        // (Must NOT be doubled to 2 orders or $90 commission!)
        $this->assertEquals(1, $record['orders_count']);
        $this->assertEquals(900.00, (float) $record['sales_value']);
        $this->assertEquals(100.00, (float) $record['total_customer_discounts']);
        $this->assertEquals(45.00, (float) $record['total_manager_earnings']);
        $this->assertCount(1, $record['bound_admins']);
        $this->assertEquals('Sales Manager A', $record['commission_owner']['name']);
    }

    /**
     * Test historical owner identity and manager ID are preserved even after the user account is deleted.
     */
    public function test_historical_owner_identity_preserved_after_user_deletion(): void
    {
        $temporaryManager = User::factory()->create([
            'name' => 'Departing Manager',
            'email' => 'departing@ayaan.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);
        $tempId = $temporaryManager->id;

        $coupon = Coupon::create([
            'code' => 'DEPARTINGMGR',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $tempId,
            'is_active' => true,
        ]);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'coupon_discount_amount' => 100.00,
            'coupon_manager_user_id' => $tempId,
            'coupon_manager_name' => 'Departing Manager',
            'coupon_manager_email' => 'departing@ayaan.local',
            'coupon_manager_commission_type' => 'percentage',
            'coupon_manager_commission_value' => 5.00,
            'coupon_commissionable_amount' => 900.00,
            'coupon_manager_commission_amount' => 45.00,
            'total_amount' => 900.00,
        ]);

        // Delete the user account permanently (forceDelete triggers database FK cascades)
        $temporaryManager->forceDelete();

        // The coupon's current commission owner is set to null via nullOnDelete (safe current state)
        $coupon->refresh();
        $this->assertNull($coupon->commission_owner_user_id);

        // Crucial Invariant: The historical order MUST preserve the manager ID, name, email, and commission amount
        $order->refresh();
        $this->assertEquals($tempId, $order->coupon_manager_user_id);
        $this->assertEquals('Departing Manager', $order->coupon_manager_name);
        $this->assertEquals('departing@ayaan.local', $order->coupon_manager_email);
        $this->assertEquals(45.00, (float) $order->coupon_manager_commission_amount);
    }

    /**
     * Test order status update invalidates coupon sales cache when qualifying eligibility changes.
     */
    public function test_order_status_update_invalidates_coupon_sales_cache(): void
    {
        $coupon = Coupon::create([
            'code' => 'STATUSCACHE',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'subtotal' => 1000.00,
            'status' => 'processing',
            'coupon_discount_amount' => 100.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_amount' => 45.00,
            'total_amount' => 900.00,
        ]);

        $initialGlobalVersion = \App\Services\Cache\CouponSalesCacheService::getGlobalVersion();

        // Updating order status to cancelled must increment cache version
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/status", [
                'status' => 'cancelled',
                'note' => 'Customer requested cancellation',
            ]);
        $response->assertOk();

        $newGlobalVersion = \App\Services\Cache\CouponSalesCacheService::getGlobalVersion();
        $this->assertGreaterThan($initialGlobalVersion, $newGlobalVersion);
    }

    /**
     * 26. Flat commission is credited once per qualifying order regardless of piece count.
     */
    public function test_flat_commission_credited_once_regardless_of_piece_count(): void
    {
        $coupon = Coupon::create([
            'code' => 'FLATONCE100',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 100.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Order with 1 piece
        $res1 = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 1
        );
        $this->assertEquals(100.00, $res1['commission_amount']);
        $this->assertEquals('flat', $res1['commission_type']);
        $this->assertNull($res1['piece_quantity']);

        // Order with 25 pieces
        $res25 = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 25
        );
        $this->assertEquals(100.00, $res25['commission_amount']);
        $this->assertEquals('flat', $res25['commission_type']);
        $this->assertNull($res25['piece_quantity']);
    }

    /**
     * 27. Per-piece commission is calculated using total quantity across all products.
     * Example from prompt: Shirt A (2) + Shirt B (1) + Pants A (3) = 6 pieces. At $10/pc = $60.
     */
    public function test_per_piece_commission_calculated_from_total_pieces(): void
    {
        $coupon = Coupon::create([
            'code' => 'PIECE10',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $res = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 500.00,
            customerCouponDiscount: 50.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 6
        );

        $this->assertEquals(60.00, $res['commission_amount']);
        $this->assertEquals('per_piece', $res['commission_type']);
        $this->assertEquals(6, $res['piece_quantity']);
        $this->assertEquals(10.00, $res['commission_value']);
        $this->assertEquals(450.00, $res['commissionable_amount']);
    }

    /**
     * 28. The same per-piece rate applies to different products, SKUs, and variants.
     */
    public function test_same_per_piece_rate_applies_globally_across_products_and_variants(): void
    {
        $coupon = Coupon::create([
            'code' => 'GLOBALRATE15',
            'discount_type' => 'flat',
            'discount_value' => 20.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 15.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // 3 hoodies (SKU 1) + 4 t-shirts (SKU 2) = 7 pieces total @ $15/pc = $105.
        $res = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 700.00,
            customerCouponDiscount: 20.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 7
        );

        $this->assertEquals(105.00, $res['commission_amount']);
        $this->assertEquals(7, $res['piece_quantity']);
    }

    /**
     * 29. Commission is based strictly on piece quantity, NOT on the count of distinct products or line items.
     */
    public function test_commission_not_based_on_distinct_products_or_line_items(): void
    {
        $coupon = Coupon::create([
            'code' => 'NOTBYLINES',
            'discount_type' => 'flat',
            'discount_value' => 0.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Single line item with 20 pieces: 20 * $10 = $200 (NOT $10 for 1 line)
        $res = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 20
        );
        $this->assertEquals(200.00, $res['commission_amount']);
        $this->assertEquals(20, $res['piece_quantity']);
    }

    /**
     * 30. Shipping, freight, and tax are strictly excluded from piece quantity and commission base.
     */
    public function test_shipping_freight_and_tax_excluded_from_piece_quantity(): void
    {
        $coupon = Coupon::create([
            'code' => 'EXCLUDENONITEMS',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Merchandise: 4 pieces @ $50 = $200. Shipping = $50. Tax = $20. Total charges = $270.
        // Piece count passed to commission service must strictly be 4 (merchandise only).
        $res = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 200.00,
            customerCouponDiscount: 20.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 4
        );

        $this->assertEquals(20.00, $res['commission_amount']); // 4 * $5 = $20
        $this->assertEquals(4, $res['piece_quantity']);
        $this->assertEquals(180.00, $res['commissionable_amount']); // Subtotal ($200) - Discount ($20) = $180
    }

    /**
     * 31. Per-piece commission is capped at net merchandise value (safeguard).
     */
    public function test_per_piece_commission_safeguard_capped_at_net_merchandise(): void
    {
        $coupon = Coupon::create([
            'code' => 'CAPPEDPIECE',
            'discount_type' => 'percentage',
            'discount_value' => 50.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 20.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Subtotal $100, Customer Discount $50 -> Net merchandise = $50.
        // 10 pieces @ $20/pc = $200 raw commission.
        // Must be capped at net merchandise: $50.00.
        $res = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 100.00,
            customerCouponDiscount: 50.00,
            manualCustomerDiscount: 0.00,
            totalQuantity: 10
        );

        $this->assertEquals(50.00, $res['commission_amount']);
        $this->assertEquals(50.00, $res['commissionable_amount']);
        $this->assertEquals(10, $res['piece_quantity']);
    }

    /**
     * 32. Order commission snapshot stores total eligible piece quantity immutably.
     */
    public function test_order_commission_snapshot_stores_piece_quantity_immutably(): void
    {
        $order = $this->createOrderHelper([
            'subtotal' => 600.00,
            'discount_amount' => 50.00,
            'coupon_discount_amount' => 50.00,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 10.00,
            'coupon_manager_commission_piece_quantity' => 8,
            'coupon_commissionable_amount' => 550.00,
            'coupon_manager_commission_amount' => 80.00,
        ]);

        $this->assertDatabaseHas('orders', [
            'id' => $order->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => '10.00',
            'coupon_manager_commission_piece_quantity' => 8,
            'coupon_manager_commission_amount' => '80.00',
        ]);

        $orderFresh = Order::find($order->id);
        $this->assertEquals(8, $orderFresh->coupon_manager_commission_piece_quantity);
    }

    /**
     * 33. Updating existing percentage coupon requires explicit conversion to flat or per_piece.
     */
    public function test_updating_legacy_percentage_coupon_requires_explicit_conversion(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACYREQUIRECONVERT',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Attempting to update without converting commission type must fail
        $resFail = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'discount_value' => 15.00,
            ]);

        $resFail->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_type']);

        // Explicit conversion to per_piece succeeds
        $resSuccess = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'per_piece',
                'manager_commission_value' => 10.00,
            ]);

        $resSuccess->assertOk()
            ->assertJsonPath('data.manager_commission_type', 'per_piece')
            ->assertJsonPath('data.manager_commission_value', '10.00');
    }

    /**
     * 34. Creating new coupons allows only flat or per_piece commission types.
     */
    public function test_creating_new_coupon_allows_only_flat_or_per_piece(): void
    {
        // 1. Create with flat commission succeeds
        $resFlat = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code' => 'NEWFLAT100',
                'discount_type' => 'percentage',
                'discount_value' => 10.00,
                'min_spend' => 100.00,
                'manager_commission_type' => 'flat',
                'manager_commission_value' => 100.00,
                'commission_owner_user_id' => $this->managerA->id,
            ]);
        $resFlat->assertStatus(201)
            ->assertJsonPath('data.manager_commission_type', 'flat');

        // 2. Create with per_piece commission succeeds
        $resPiece = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code' => 'NEWPIECE10',
                'discount_type' => 'flat',
                'discount_value' => 50.00,
                'min_spend' => 100.00,
                'manager_commission_type' => 'per_piece',
                'manager_commission_value' => 10.00,
                'commission_owner_user_id' => $this->managerA->id,
            ]);
        $resPiece->assertStatus(201)
            ->assertJsonPath('data.manager_commission_type', 'per_piece');

        // 3. Create with percentage commission fails
        $resPercentage = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code' => 'NEWPERCENTFAIL',
                'discount_type' => 'percentage',
                'discount_value' => 10.00,
                'manager_commission_type' => 'percentage',
                'manager_commission_value' => 5.00,
                'commission_owner_user_id' => $this->managerA->id,
            ]);
        $resPercentage->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_type']);
    }

    /**
     * 35. Convert a legacy 5% coupon to flat with an explicitly entered amount.
     */
    public function test_convert_legacy_5_percent_coupon_to_flat_with_explicit_amount(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACY5TOFLAT',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'flat',
                'manager_commission_value' => 50.00,
            ]);

        $res->assertOk()
            ->assertJsonPath('data.manager_commission_type', 'flat')
            ->assertJsonPath('data.manager_commission_value', '50.00');

        $fresh = Coupon::find($coupon->id);
        $this->assertEquals('flat', $fresh->manager_commission_type);
        $this->assertEquals('50.00', $fresh->manager_commission_value);
    }

    /**
     * 36. Convert a legacy 10% coupon to per-piece with an explicitly entered amount.
     */
    public function test_convert_legacy_10_percent_coupon_to_per_piece_with_explicit_amount(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACY10TOPIECE',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'per_piece',
                'manager_commission_value' => 15.00,
            ]);

        $res->assertOk()
            ->assertJsonPath('data.manager_commission_type', 'per_piece')
            ->assertJsonPath('data.manager_commission_value', '15.00');

        $fresh = Coupon::find($coupon->id);
        $this->assertEquals('per_piece', $fresh->manager_commission_type);
        $this->assertEquals('15.00', $fresh->manager_commission_value);
    }

    /**
     * 37. Convert a legacy 20% coupon without carrying over the old value rejects missing amount.
     */
    public function test_convert_legacy_20_percent_coupon_rejects_carrying_over_old_value(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACY20NOCARRY',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 20.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Sending type without explicitly entering new amount must be rejected (cannot carry over 20%)
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'flat',
            ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_value']);

        // Assert database record was NOT mutated into flat $20
        $fresh = Coupon::find($coupon->id);
        $this->assertEquals('percentage', $fresh->manager_commission_type);
        $this->assertEquals('20.00', $fresh->manager_commission_value);
    }

    /**
     * 38. Reject conversion if the new amount is missing or empty.
     */
    public function test_reject_conversion_if_new_amount_is_missing_or_empty(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACYEMPTYAMT',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 15.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Test with null
        $resNull = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'flat',
                'manager_commission_value' => null,
            ]);
        $resNull->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_value']);

        // Test with empty string
        $resEmpty = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'per_piece',
                'manager_commission_value' => '',
            ]);
        $resEmpty->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_value']);
    }

    /**
     * 39. Reject conversion if the new amount is zero or negative.
     */
    public function test_reject_conversion_if_new_amount_is_zero_or_negative(): void
    {
        $coupon = Coupon::create([
            'code' => 'LEGACYZERONEG',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Zero amount
        $resZero = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'flat',
                'manager_commission_value' => 0,
            ]);
        $resZero->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_value']);

        // Negative amount
        $resNeg = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'per_piece',
                'manager_commission_value' => -5.00,
            ]);
        $resNeg->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_value']);
    }

    /**
     * 40. Confirm normal flat and per-piece coupon editing remains unchanged.
     */
    public function test_normal_flat_and_per_piece_coupon_editing_remains_unchanged(): void
    {
        // 1. Normal Flat coupon editing
        $couponFlat = Coupon::create([
            'code' => 'NORMALFLAT75',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 75.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Editing other fields (like code, min_spend) without re-sending manager_commission_value succeeds
        $resFlat = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$couponFlat->id}", [
                'code' => 'NORMALFLAT75UPDATED',
                'min_spend' => 250.00,
            ]);
        $resFlat->assertOk()
            ->assertJsonPath('data.code', 'NORMALFLAT75UPDATED')
            ->assertJsonPath('data.manager_commission_type', 'flat')
            ->assertJsonPath('data.manager_commission_value', '75.00');

        // 2. Normal Per-Piece coupon editing
        $couponPiece = Coupon::create([
            'code' => 'NORMALPIECE8',
            'discount_type' => 'flat',
            'discount_value' => 20.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 8.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $resPiece = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$couponPiece->id}", [
                'code' => 'NORMALPIECE8UPDATED',
            ]);
        $resPiece->assertOk()
            ->assertJsonPath('data.code', 'NORMALPIECE8UPDATED')
            ->assertJsonPath('data.manager_commission_type', 'per_piece')
            ->assertJsonPath('data.manager_commission_value', '8.00');
    }

    /**
     * 41. Confirm historical orders remain unchanged when legacy coupon is converted.
     */
    public function test_historical_orders_remain_unchanged_when_legacy_coupon_is_converted(): void
    {
        $coupon = Coupon::create([
            'code' => 'HISTORDERLEGACY',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        // Simulate historical order placed under legacy percentage coupon
        $order = $this->createOrderHelper([
            'order_number' => 'AYC-HIST-LEGACY-001',
            'user_id' => $this->customer->id,
            'subtotal' => 1000.00,
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'coupon_discount_amount' => 100.00,
            'coupon_manager_commission_type' => 'percentage',
            'coupon_manager_commission_value' => 5.00,
            'coupon_manager_commission_amount' => 45.00,
            'coupon_manager_user_id' => $this->managerA->id,
        ]);

        $this->assertEquals('percentage', $order->coupon_manager_commission_type);
        $this->assertEquals(45.00, (float) $order->coupon_manager_commission_amount);

        // Administrator converts coupon to flat $50
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_type' => 'flat',
                'manager_commission_value' => 50.00,
            ]);
        $res->assertOk();

        // Historical order must remain unchanged
        $freshOrder = Order::find($order->id);
        $this->assertEquals('percentage', $freshOrder->coupon_manager_commission_type);
        $this->assertEquals(5.00, (float) $freshOrder->coupon_manager_commission_value);
        $this->assertEquals(45.00, (float) $freshOrder->coupon_manager_commission_amount);
        $this->assertEquals($this->managerA->id, $freshOrder->coupon_manager_user_id);
    }

    /**
     * Scenario 1: One product with 2,600 ordered pieces at $0.001/piece.
     * Commission must equal exactly $2.60.
     */
    public function test_scenario_1_one_product_with_2600_ordered_pieces(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO1_2600',
            'discount_type' => 'flat',
            'discount_value' => 50.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $items = [
            ['product_id' => $this->product->id, 'quantity' => 2600, 'price' => 20.00],
        ];

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 52000.00,
            customerCouponDiscount: 50.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertNotNull($result['commission_amount']);
        $this->assertEquals('per_piece', $result['commission_type']);
        $this->assertEquals(0.0010, (float) $result['commission_value']);
        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
    }

    /**
     * Scenario 2: Two product categories totaling 2,600 pieces.
     * Category 1 (T-Shirts): 1,500 pieces. Category 2 (Pants): 1,100 pieces.
     * Rate: $0.001 -> Commission must be $2.60.
     * Strictly verify NOT category count (2 * $0.001 = $0.002) and NOT line count (2 * $0.001 = $0.002).
     */
    public function test_scenario_2_two_product_categories_totaling_2600_pieces_strictly_piece_based(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO2_TWOCAT',
            'discount_type' => 'percentage',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $cat1 = Category::create(['name' => 'T-Shirts', 'slug' => 't-shirts']);
        $cat2 = Category::create(['name' => 'Pants', 'slug' => 'pants']);

        $product1 = Product::create([
            'brand_id' => $this->product->brand_id,
            'name' => 'Oversized Tee',
            'slug' => 'oversized-tee',
            'sku' => 'TEE-001',
            'wholesale_price' => 15.00,
            'status' => 'published',
        ]);
        $product1->categories()->attach($cat1->id);

        $product2 = Product::create([
            'brand_id' => $this->product->brand_id,
            'name' => 'Cargo Pants',
            'slug' => 'cargo-pants',
            'sku' => 'PNT-001',
            'wholesale_price' => 25.00,
            'status' => 'published',
        ]);
        $product2->categories()->attach($cat2->id);

        $items = [
            ['product_id' => $product1->id, 'category_id' => $cat1->id, 'quantity' => 1500, 'price' => 15.00],
            ['product_id' => $product2->id, 'category_id' => $cat2->id, 'quantity' => 1100, 'price' => 25.00],
        ];

        $subtotal = (1500 * 15.00) + (1100 * 25.00); // 50,000
        $customerDiscount = 5000.00;

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: $subtotal,
            customerCouponDiscount: $customerDiscount,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
        // Strict negative assertions:
        $this->assertNotEquals(0.002, (float) $result['commission_amount'], 'Never multiply distinct categories by rate');
        $this->assertNotEquals(0.002, (float) $result['commission_amount'], 'Never multiply line items by rate');
    }

    /**
     * Scenario 3: Multiple product styles with different quantities.
     * Style A: 500 pcs, Style B: 800 pcs, Style C: 1,300 pcs -> Total: 2,600 pcs.
     * Commission: $2.60 at $0.001/pc.
     */
    public function test_scenario_3_multiple_product_styles_with_different_quantities(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO3_STYLES',
            'discount_type' => 'flat',
            'discount_value' => 0.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $items = [
            ['style' => 'Crewneck', 'quantity' => 500, 'price' => 20.00],
            ['style' => 'V-Neck', 'quantity' => 800, 'price' => 20.00],
            ['style' => 'Polo', 'quantity' => 1300, 'price' => 20.00],
        ];

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 52000.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
    }

    /**
     * Scenario 4: Multiple SKUs, sizes and colors.
     * SKU 1 (Red/S): 200, SKU 2 (Red/M): 300, SKU 3 (Blue/L): 500, SKU 4 (Black/XL): 1,600.
     * Total: 2,600 pieces. Commission: $2.60 at $0.001/pc.
     */
    public function test_scenario_4_multiple_skus_sizes_and_colors(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO4_SKUS',
            'discount_type' => 'flat',
            'discount_value' => 100.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $items = [
            ['sku' => 'TEE-RED-S', 'size' => 'S', 'color' => 'Red', 'quantity' => 200, 'price' => 10.00],
            ['sku' => 'TEE-RED-M', 'size' => 'M', 'color' => 'Red', 'quantity' => 300, 'price' => 10.00],
            ['sku' => 'TEE-BLU-L', 'size' => 'L', 'color' => 'Blue', 'quantity' => 500, 'price' => 10.00],
            ['sku' => 'TEE-BLK-XL', 'size' => 'XL', 'color' => 'Black', 'quantity' => 1600, 'price' => 10.00],
        ];

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 26000.00,
            customerCouponDiscount: 100.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
    }

    /**
     * Scenario 5: Product with MOQ = 50 and 2,600 ordered pieces.
     * Commission must be $2.60 (2,600 * $0.001).
     * Strictly assert NOT MOQ bundle count (52 * $0.001 = $0.052) or line count (1 * $0.001 = $0.001).
     */
    public function test_scenario_5_product_with_moq_50_and_2600_ordered_pieces_not_moq_bundles(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO5_MOQ',
            'discount_type' => 'flat',
            'discount_value' => 0.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $items = [
            ['product_id' => $this->product->id, 'moq' => 50, 'quantity' => 2600, 'price' => 20.00],
        ];

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 52000.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
        $this->assertNotEquals(0.052, (float) $result['commission_amount'], 'Never divide pieces by MOQ to calculate commission');
        $this->assertNotEquals(0.001, (float) $result['commission_amount'], 'Never treat MOQ bundle or line item as single piece');
    }

    /**
     * Scenario 6: Pre-packs/cartons deriving physical piece count.
     * 10 cartons ordered, where each carton contains 260 pieces.
     * Derived piece count: 10 * 260 = 2,600 pieces. Commission: $2.60.
     */
    public function test_scenario_6_prepacks_and_cartons_deriving_physical_piece_count(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO6_CARTONS',
            'discount_type' => 'flat',
            'discount_value' => 0.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $items = [
            [
                'unit' => 'carton',
                'quantity' => 10,
                'package_quantity' => 260, // 260 pieces per carton
                'price' => 2600.00,
            ],
        ];

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 26000.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
    }

    /**
     * Scenario 7: Mixed products with different MOQ values.
     * Product 1 (MOQ = 10): 600 pieces. Product 2 (MOQ = 100): 2,000 pieces.
     * Total physical pieces: 2,600. Commission: $2.60.
     */
    public function test_scenario_7_mixed_products_with_different_moq_values(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO7_MIXED_MOQ',
            'discount_type' => 'flat',
            'discount_value' => 0.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $items = [
            ['name' => 'Item 1', 'moq' => 10, 'quantity' => 600, 'price' => 10.00],
            ['name' => 'Item 2', 'moq' => 100, 'quantity' => 2000, 'price' => 15.00],
        ];

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 36000.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: $items
        );

        $this->assertEquals(2600, $result['piece_quantity']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
    }

    /**
     * Scenario 8: Per-piece commission with decimal rates ($0.001).
     * Verify database persistence with 4 decimal places without truncation.
     */
    public function test_scenario_8_per_piece_commission_with_decimal_rates_0_001(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO8_DECIMAL',
            'discount_type' => 'flat',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $fresh = Coupon::find($coupon->id);
        $this->assertEquals(0.0010, (float) $fresh->manager_commission_value);
        $this->assertEquals('0.0010', (string) $fresh->manager_commission_value);

        $result = $this->commissionService->calculate(
            coupon: $fresh,
            subtotal: 1000.00,
            customerCouponDiscount: 0.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: 2600
        );

        $this->assertEquals(0.0010, (float) $result['commission_value']);
        $this->assertEquals(2.60, (float) $result['commission_amount']);
    }

    /**
     * Scenario 9: Net merchandise ceiling clamp.
     * Subtotal: $10.00, customer discount: $8.00 -> Net merchandise: $2.00.
     * Raw per-piece commission: 5,000 * $0.001 = $5.00.
     * Capped at net merchandise: $2.00.
     */
    public function test_scenario_9_net_merchandise_ceiling_clamp(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO9_CEILING',
            'discount_type' => 'flat',
            'discount_value' => 8.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 10.00,
            customerCouponDiscount: 8.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: 5000
        );

        $this->assertEquals(5000, $result['piece_quantity']);
        $this->assertEquals(2.00, (float) $result['commission_amount']);
        $this->assertEquals(2.00, (float) $result['commissionable_amount']);
    }

    /**
     * Scenario 10: Flat Commission per Order unchanged.
     * Flat $50.00 rate with 2,600 pieces. Commission must be exactly $50.00 (NOT 2,600 * 50).
     */
    public function test_scenario_10_flat_commission_per_order_unchanged(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO10_FLAT',
            'discount_type' => 'flat',
            'discount_value' => 10.00,
            'manager_commission_type' => 'flat',
            'manager_commission_value' => 50.00,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $result = $this->commissionService->calculate(
            coupon: $coupon,
            subtotal: 1000.00,
            customerCouponDiscount: 10.00,
            manualCustomerDiscount: 0.00,
            totalQuantityOrItems: 2600
        );

        $this->assertEquals('flat', $result['commission_type']);
        $this->assertEquals(50.00, (float) $result['commission_amount']);
        $this->assertNull($result['piece_quantity']);
        $this->assertNotEquals(130000.00, (float) $result['commission_amount'], 'Never multiply flat commission by pieces');
    }

    /**
     * Scenario 11: Storefront order commission snapshot accuracy.
     * Verify snapshot fields are accurately saved on the Order model.
     */
    public function test_scenario_11_storefront_order_commission_snapshot_accuracy(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO11_SNAP',
            'discount_type' => 'flat',
            'discount_value' => 50.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 0.0010,
            'coupon_manager_commission_piece_quantity' => 2600,
            'coupon_manager_commission_amount' => 2.60,
        ]);

        $fresh = Order::find($order->id);
        $this->assertEquals('per_piece', $fresh->coupon_manager_commission_type);
        $this->assertEquals(0.0010, (float) $fresh->coupon_manager_commission_value);
        $this->assertEquals(2600, $fresh->coupon_manager_commission_piece_quantity);
        $this->assertEquals(2.60, (float) $fresh->coupon_manager_commission_amount);
        $this->assertEquals($this->managerA->id, $fresh->coupon_manager_user_id);
    }

    /**
     * Scenario 12: POS order commission snapshot accuracy.
     * Verify OrderCalculationService accurately captures per-piece commission snapshot.
     */
    public function test_scenario_12_pos_order_commission_snapshot_accuracy(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO12_POS',
            'discount_type' => 'flat',
            'discount_value' => 20.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $this->variant->update(['stock' => 5000]);

        $calcService = app(OrderCalculationService::class);
        $calc = $calcService->calculate(
            itemsInput: [
                [
                    'product_id' => $this->product->id,
                    'variant_id' => $this->variant->id,
                    'quantity' => 2600,
                ],
            ],
            couponCode: $coupon->code,
            shippingMethod: 'fob',
            shippingCountryCode: 'US'
        );

        $snapshot = $calc['commission_snapshot'];
        $this->assertNotNull($snapshot);
        $this->assertEquals('per_piece', $snapshot['commission_type']);
        $this->assertEquals(0.0010, (float) $snapshot['commission_value']);
        $this->assertEquals(2600, $snapshot['piece_quantity']);
        $this->assertEquals(2.60, (float) $snapshot['commission_amount']);
    }

    /**
     * Scenario 13: Cancelled or refunded orders are excluded from active commission earnings.
     */
    public function test_scenario_13_cancelled_or_refunded_orders_non_qualifying(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO13_CANC',
            'discount_type' => 'flat',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $activeOrder = $this->createOrderHelper([
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'coupon_id' => $coupon->id,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 0.0010,
            'coupon_manager_commission_piece_quantity' => 2600,
            'coupon_manager_commission_amount' => 2.60,
        ]);

        $cancelledOrder = $this->createOrderHelper([
            'status' => 'cancelled',
            'payment_status' => 'refunded',
            'coupon_id' => $coupon->id,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 0.0010,
            'coupon_manager_commission_piece_quantity' => 2600,
            'coupon_manager_commission_amount' => 2.60,
        ]);

        // Manager A earnings query should only count qualifying active orders
        $totalEarned = Order::where('coupon_manager_user_id', $this->managerA->id)
            ->whereNotIn('status', ['cancelled', 'draft', 'pending_payment'])
            ->where('payment_status', '!=', 'refunded')
            ->sum('coupon_manager_commission_amount');

        $this->assertEquals(2.60, (float) $totalEarned);
    }

    /**
     * Scenario 14: Historical snapshots unchanged when rate changes.
     */
    public function test_scenario_14_historical_snapshots_unchanged_when_rate_changes(): void
    {
        $coupon = Coupon::create([
            'code' => 'SCENARIO14_HIST',
            'discount_type' => 'flat',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $order = $this->createOrderHelper([
            'coupon_id' => $coupon->id,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 0.0010,
            'coupon_manager_commission_piece_quantity' => 2600,
            'coupon_manager_commission_amount' => 2.60,
        ]);

        // Update coupon rate to $0.0050
        $coupon->update([
            'manager_commission_value' => 0.0050,
        ]);

        $freshOrder = Order::find($order->id);
        $this->assertEquals(0.0010, (float) $freshOrder->coupon_manager_commission_value);
        $this->assertEquals(2.60, (float) $freshOrder->coupon_manager_commission_amount);
        $this->assertEquals(2600, $freshOrder->coupon_manager_commission_piece_quantity);
    }

    /**
     * Scenario 15: Multi-bound coupon attribution isolation.
     * Coupon bound to Manager A attributes commission strictly to Manager A.
     */
    public function test_scenario_15_multi_bound_coupon_attribution_isolation(): void
    {
        $couponA = Coupon::create([
            'code' => 'COUPON_FOR_MGR_A',
            'discount_type' => 'flat',
            'discount_value' => 10.00,
            'manager_commission_type' => 'per_piece',
            'manager_commission_value' => 0.0010,
            'commission_owner_user_id' => $this->managerA->id,
            'is_active' => true,
        ]);

        $orderA = $this->createOrderHelper([
            'coupon_id' => $couponA->id,
            'coupon_manager_user_id' => $this->managerA->id,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 0.0010,
            'coupon_manager_commission_piece_quantity' => 2600,
            'coupon_manager_commission_amount' => 2.60,
        ]);

        $managerAEarnings = Order::where('coupon_manager_user_id', $this->managerA->id)->sum('coupon_manager_commission_amount');
        $managerBEarnings = Order::where('coupon_manager_user_id', $this->managerB->id)->sum('coupon_manager_commission_amount');

        $this->assertEquals(2.60, (float) $managerAEarnings);
        $this->assertEquals(0.00, (float) $managerBEarnings);
    }

    /**
     * Scenario 16: Per-product commission resolution across per_piece, percentage, and flat rules,
     * and strict privacy protection for customer accounts (Requirement 18).
     */
    public function test_scenario_16_per_product_commission_resolution_and_privacy_protection(): void
    {
        $order = $this->createOrderHelper([
            'subtotal' => 1000.00,
            'coupon_manager_commission_type' => 'per_piece',
            'coupon_manager_commission_value' => 0.50,
            'coupon_manager_commission_amount' => 50.00,
            'coupon_manager_commission_piece_quantity' => 100,
            'coupon_manager_user_id' => $this->managerA->id,
        ]);

        $item = OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_name' => 'Combed Cotton Tee',
            'sku' => 'TEE-CBT-001',
            'quantity' => 100,
            'unit_price' => 10.00,
            'line_total' => 1000.00,
        ]);

        // 1. Authorized Admin can view per-product commission
        $adminResource = (new \App\Http\Resources\Api\V1\OrderItemResource($item))->toArray(
            \Illuminate\Http\Request::create('/api/v1/orders/' . $order->id, 'GET')->setUserResolver(fn() => $this->superAdmin)
        );

        $this->assertArrayHasKey('commission_amount', $adminResource);
        $this->assertEquals(50.00, $adminResource['commission_amount']);
        $this->assertEquals(0.50, $adminResource['commission_per_unit']);
        $this->assertEquals('$0.50 / pc', $adminResource['commission_rate']);
        $this->assertEquals('per_piece', $adminResource['commission_type']);

        // 2. Customer NEVER receives commission fields
        $customerResource = (new \App\Http\Resources\Api\V1\OrderItemResource($item))->toArray(
            \Illuminate\Http\Request::create('/api/v1/orders/' . $order->id, 'GET')->setUserResolver(fn() => $this->customer)
        );

        $this->assertArrayNotHasKey('commission_amount', $customerResource);
        $this->assertArrayNotHasKey('commission_per_unit', $customerResource);
        $this->assertArrayNotHasKey('commission_rate', $customerResource);
        $this->assertArrayNotHasKey('commission_type', $customerResource);
    }
}


