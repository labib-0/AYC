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
     * 5. Percentage manager commission cannot exceed 100%.
     */
    public function test_percentage_commission_cannot_exceed_100_percent(): void
    {
        // API level validation rejection (> 100)
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code' => 'OVER100PERCENT',
                'discount_type' => 'percentage',
                'discount_value' => 10.00,
                'manager_commission_type' => 'percentage',
                'manager_commission_value' => 105.00,
            ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['manager_commission_value']);

        // Service level safety clamping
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
            'manager_commission_type' => 'percentage',
            'manager_commission_value' => 5.00,
            'is_active' => true,
        ]);

        // Attempting to set an unbound admin as commission owner must fail
        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => $this->managerA->id,
            ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['commission_owner_user_id']);

        // Now bind managerA to the coupon
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);

        // Updating with the now-bound managerA must succeed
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

        // Bind both Manager A and Manager B to the coupon for visibility
        CouponAdminBinding::create(['coupon_id' => $coupon->id, 'admin_user_id' => $this->managerA->id]);
        CouponAdminBinding::create(['coupon_id' => $coupon->id, 'admin_user_id' => $this->managerB->id]);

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
        CouponAdminBinding::create(['coupon_id' => $coupon->id, 'admin_user_id' => $this->managerB->id]);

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

        // Now Super Admin changes coupon commission to 15% and reassigns owner to Manager B
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'manager_commission_value' => 15.00,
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

        // Explicitly clear owner via dedicated endpoint or coupon update
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupon-bindings/{$coupon->id}/commission-owner", [
                'admin_user_id' => null,
            ])
            ->assertOk();

        // Now deletion must succeed
        $resDelete = $this->actingAs($this->superAdmin, 'sanctum')
            ->deleteJson("/api/v1/admin/coupon-bindings/{$binding->id}");

        $resDelete->assertOk();
        $this->assertDatabaseMissing('coupon_admin_bindings', ['id' => $binding->id]);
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

        // Bind both Manager A and Manager B to the coupon
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerB->id,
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

        // Bind 2 administrators to the coupon
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerA->id,
            'created_by' => $this->superAdmin->id,
        ]);
        CouponAdminBinding::create([
            'coupon_id' => $coupon->id,
            'admin_user_id' => $this->managerB->id,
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
        $this->assertCount(2, $record['bound_admins']);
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
}

