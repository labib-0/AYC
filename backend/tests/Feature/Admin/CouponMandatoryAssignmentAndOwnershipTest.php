<?php

namespace Tests\Feature\Admin;

use App\Models\Coupon;
use App\Models\CouponAdminBinding;
use App\Models\CouponOwnershipHistory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Services\Coupon\CouponAdminBindingService;
use App\Services\Coupon\CouponCommissionCalculationService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CouponMandatoryAssignmentAndOwnershipTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $adminAlice;
    protected User $adminBob;
    protected User $unassignedAdmin;
    protected User $customer;
    protected ?Role $couponSalesRole = null;
    protected ?Role $salesManagerRole = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        // Super Administrator
        $this->superAdmin = User::factory()->create([
            'name'           => 'Super Administrator',
            'email'          => 'superadmin@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => true,
        ]);

        // Regular Administrator Alice
        $this->adminAlice = User::factory()->create([
            'name'           => 'Sales Admin Alice',
            'email'          => 'alice@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);

        // Regular Administrator Bob
        $this->adminBob = User::factory()->create([
            'name'           => 'Sales Admin Bob',
            'email'          => 'bob@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);

        // Regular Administrator Charlie (has permissions but no assigned coupons)
        $this->unassignedAdmin = User::factory()->create([
            'name'           => 'Unassigned Admin Charlie',
            'email'          => 'charlie@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);

        // Customer
        $this->customer = User::factory()->create([
            'name'           => 'Test Customer',
            'email'          => 'buyer@retail.test',
            'role'           => User::ROLE_CUSTOMER,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);

        // Grant coupon management permissions to regular admins via Rbac
        $this->couponSalesRole = Role::where('slug', 'coupon_sales')->first();
        if ($this->couponSalesRole) {
            $this->adminAlice->rbacRoles()->attach($this->couponSalesRole->id, ['assigned_by' => $this->superAdmin->id, 'assigned_at' => now()]);
            $this->adminBob->rbacRoles()->attach($this->couponSalesRole->id, ['assigned_by' => $this->superAdmin->id, 'assigned_at' => now()]);
            $this->unassignedAdmin->rbacRoles()->attach($this->couponSalesRole->id, ['assigned_by' => $this->superAdmin->id, 'assigned_at' => now()]);
        }

        $this->salesManagerRole = Role::where('slug', 'sales_manager_coupon')->first();
        if ($this->salesManagerRole) {
            $this->adminAlice->rbacRoles()->attach($this->salesManagerRole->id, ['assigned_by' => $this->superAdmin->id, 'assigned_at' => now()]);
            $this->adminBob->rbacRoles()->attach($this->salesManagerRole->id, ['assigned_by' => $this->superAdmin->id, 'assigned_at' => now()]);
            $this->unassignedAdmin->rbacRoles()->attach($this->salesManagerRole->id, ['assigned_by' => $this->superAdmin->id, 'assigned_at' => now()]);
        }
    }

    /**
     * 1. Coupon creation rejects missing administrator assignment.
     */
    public function test_01_coupon_creation_rejects_missing_administrator_assignment(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code'                     => 'NO_OWNER_10',
                'discount_type'            => 'percentage',
                'discount_value'           => 10.00,
                'min_spend'                => 100.00,
                'manager_commission_type'  => 'percentage',
                'manager_commission_value' => 5.00,
                // Omitted: commission_owner_user_id / assigned_admin_user_id
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['commission_owner_user_id']);
    }

    /**
     * 2. Coupon creation rejects nonexistent or customer user ID as assigned administrator.
     */
    public function test_02_coupon_creation_rejects_nonexistent_or_customer_user_id(): void
    {
        // 2a. Nonexistent user ID
        $resNonexistent = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code'                     => 'NONEXISTENT_ADMIN',
                'discount_type'            => 'percentage',
                'discount_value'           => 10.00,
                'min_spend'                => 100.00,
                'manager_commission_type'  => 'percentage',
                'manager_commission_value' => 5.00,
                'commission_owner_user_id' => 9999999,
            ]);

        $resNonexistent->assertStatus(422)
            ->assertJsonValidationErrors(['commission_owner_user_id']);

        // 2b. Customer user ID (not an administrator)
        $resCustomer = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code'                     => 'CUSTOMER_NOT_ADMIN',
                'discount_type'            => 'percentage',
                'discount_value'           => 10.00,
                'min_spend'                => 100.00,
                'manager_commission_type'  => 'percentage',
                'manager_commission_value' => 5.00,
                'commission_owner_user_id' => $this->customer->id,
            ]);

        $resCustomer->assertStatus(422)
            ->assertJsonValidationErrors(['commission_owner_user_id']);

        // 2c. Suspended administrator
        $suspendedAdmin = User::factory()->create([
            'role'   => User::ROLE_ADMIN,
            'status' => 'suspended',
        ]);

        $resSuspended = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code'                     => 'SUSPENDED_ADMIN',
                'discount_type'            => 'percentage',
                'discount_value'           => 10.00,
                'min_spend'                => 100.00,
                'manager_commission_type'  => 'percentage',
                'manager_commission_value' => 5.00,
                'commission_owner_user_id' => $suspendedAdmin->id,
            ]);

        $resSuspended->assertStatus(422)
            ->assertJsonValidationErrors(['commission_owner_user_id']);
    }

    /**
     * 3. Coupon creation succeeds with valid assigned administrator and establishes binding atomically.
     */
    public function test_03_coupon_creation_succeeds_and_establishes_binding_atomically(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code'                     => 'ALICE-PROMO-15',
                'discount_type'            => 'percentage',
                'discount_value'           => 15.00,
                'min_spend'                => 200.00,
                'manager_commission_type'  => 'percentage',
                'manager_commission_value' => 7.50,
                'assigned_admin_user_id'   => $this->adminAlice->id,
            ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.code', 'ALICE-PROMO-15')
            ->assertJsonPath('data.commission_owner_user_id', $this->adminAlice->id)
            ->assertJsonPath('data.assigned_admin_user_id', $this->adminAlice->id);

        $couponId = $response->json('data.id');

        // Verify coupon record
        $this->assertDatabaseHas('coupons', [
            'id'                       => $couponId,
            'code'                     => 'ALICE-PROMO-15',
            'commission_owner_user_id' => $this->adminAlice->id,
        ]);

        // Verify single binding record
        $this->assertDatabaseHas('coupon_admin_bindings', [
            'coupon_id'     => $couponId,
            'admin_user_id' => $this->adminAlice->id,
        ]);
        $this->assertEquals(1, CouponAdminBinding::where('coupon_id', $couponId)->count());

        // Verify initial ownership history record
        $this->assertDatabaseHas('coupon_ownership_histories', [
            'coupon_id'              => $couponId,
            'previous_owner_user_id' => null,
            'new_owner_user_id'      => $this->adminAlice->id,
        ]);
    }

    /**
     * 4. Assigned administrator sees their assigned coupon in coupon list.
     */
    public function test_04_assigned_administrator_sees_their_assigned_coupon(): void
    {
        $coupon = Coupon::create([
            'code'                     => 'ALICE-EXCLUSIVE-20',
            'discount_type'            => 'percentage',
            'discount_value'           => 20.00,
            'min_spend'                => 150.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        CouponAdminBinding::create([
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminAlice->id,
            'created_by'    => $this->superAdmin->id,
        ]);

        $response = $this->actingAs($this->adminAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupons');

        $response->assertOk()
            ->assertJsonPath('success', true);

        $codes = collect($response->json('data'))->pluck('code')->all();
        $this->assertContains('ALICE-EXCLUSIVE-20', $codes);
    }

    /**
     * 5. Assigned administrator cannot see another administrator's coupons.
     */
    public function test_05_assigned_administrator_cannot_see_other_admin_coupons(): void
    {
        // Alice's coupon
        $couponAlice = Coupon::create([
            'code'                     => 'ALICE-ONLY-10',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $couponAlice->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        // Bob's coupon
        $couponBob = Coupon::create([
            'code'                     => 'BOB-CONFIDENTIAL-30',
            'discount_type'            => 'fixed',
            'discount_value'           => 30.00,
            'min_spend'                => 200.00,
            'manager_commission_type'  => 'flat',
            'manager_commission_value' => 15.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $couponBob->id,
            'admin_user_id' => $this->adminBob->id,
        ]);

        // Alice views coupon list
        $responseAlice = $this->actingAs($this->adminAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupons');

        $aliceCodes = collect($responseAlice->json('data'))->pluck('code')->all();
        $this->assertContains('ALICE-ONLY-10', $aliceCodes);
        $this->assertNotContains('BOB-CONFIDENTIAL-30', $aliceCodes);

        // Bob views coupon list
        $responseBob = $this->actingAs($this->adminBob, 'sanctum')
            ->getJson('/api/v1/admin/coupons');

        $bobCodes = collect($responseBob->json('data'))->pluck('code')->all();
        $this->assertContains('BOB-CONFIDENTIAL-30', $bobCodes);
        $this->assertNotContains('ALICE-ONLY-10', $bobCodes);
    }

    /**
     * 6. Direct GET on another administrator's coupon returns 404 (zero data leaked).
     */
    public function test_06_direct_get_on_other_admin_coupon_returns_404(): void
    {
        $couponBob = Coupon::create([
            'code'                     => 'BOB-SECRET-40',
            'discount_type'            => 'percentage',
            'discount_value'           => 40.00,
            'min_spend'                => 500.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);

        // Alice tries to access Bob's coupon by ID
        $response = $this->actingAs($this->adminAlice, 'sanctum')
            ->getJson("/api/v1/admin/coupons/{$couponBob->id}");

        $response->assertStatus(404);
        $this->assertNull($response->json('data'));
    }

    /**
     * 7. Sequential ID enumeration returns 404 for unassigned/other administrators' coupons.
     */
    public function test_07_sequential_id_enumeration_returns_404(): void
    {
        $couponOther = Coupon::create([
            'code'                     => 'TARGET-COUPON-50',
            'discount_type'            => 'percentage',
            'discount_value'           => 50.00,
            'min_spend'                => 1000.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 15.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);

        // Try probing sequential IDs
        for ($probeId = 1; $probeId <= $couponOther->id + 3; $probeId++) {
            $res = $this->actingAs($this->adminAlice, 'sanctum')
                ->getJson("/api/v1/admin/coupons/{$probeId}");

            // All IDs not owned by Alice must return 404
            $res->assertStatus(404);
        }
    }

    /**
     * 8. Unassigned administrator sees empty coupon list.
     */
    public function test_08_unassigned_administrator_sees_empty_coupon_list(): void
    {
        Coupon::create([
            'code'                     => 'SOME-COUPON-1',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        Coupon::create([
            'code'                     => 'SOME-COUPON-2',
            'discount_type'            => 'percentage',
            'discount_value'           => 20.00,
            'min_spend'                => 200.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);

        $response = $this->actingAs($this->unassignedAdmin, 'sanctum')
            ->getJson('/api/v1/admin/coupons');

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonCount(0, 'data');
    }

    /**
     * 9. Super Admin sees all coupons regardless of assignment.
     */
    public function test_09_super_admin_sees_all_coupons(): void
    {
        Coupon::create([
            'code'                     => 'GLOBAL-ALICE-1',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        Coupon::create([
            'code'                     => 'GLOBAL-BOB-2',
            'discount_type'            => 'percentage',
            'discount_value'           => 20.00,
            'min_spend'                => 200.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/coupons');

        $response->assertOk();
        $codes = collect($response->json('data'))->pluck('code')->all();
        $this->assertContains('GLOBAL-ALICE-1', $codes);
        $this->assertContains('GLOBAL-BOB-2', $codes);
    }

    /**
     * 10. Super Admin can reassign coupon to another eligible administrator.
     */
    public function test_10_super_admin_can_reassign_coupon_to_another_administrator(): void
    {
        $coupon = Coupon::create([
            'code'                     => 'REASSIGN-COUPON',
            'discount_type'            => 'percentage',
            'discount_value'           => 15.00,
            'min_spend'                => 150.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 8.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        CouponAdminBinding::create([
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        // Super Admin reassigns to Bob
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => $this->adminBob->id,
            ]);

        $response->assertOk()
            ->assertJsonPath('data.commission_owner_user_id', $this->adminBob->id);

        $coupon->refresh();
        $this->assertEquals($this->adminBob->id, $coupon->commission_owner_user_id);

        // Verify single binding in coupon_admin_bindings was updated to Bob
        $this->assertDatabaseHas('coupon_admin_bindings', [
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminBob->id,
        ]);
        $this->assertDatabaseMissing('coupon_admin_bindings', [
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);
    }

    /**
     * 11. Reassignment records audit log in coupon_ownership_histories.
     */
    public function test_11_reassignment_records_audit_log_in_coupon_ownership_histories(): void
    {
        $coupon = Coupon::create([
            'code'                     => 'AUDIT-TRANSFER-10',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        CouponAdminBinding::create([
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        // Reassign to Bob
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => $this->adminBob->id,
            ]);

        $this->assertDatabaseHas('coupon_ownership_histories', [
            'coupon_id'              => $coupon->id,
            'previous_owner_user_id' => $this->adminAlice->id,
            'new_owner_user_id'      => $this->adminBob->id,
            'changed_by_user_id'     => $this->superAdmin->id,
        ]);
    }

    /**
     * 12. Regular administrator cannot reassign coupon ownership.
     */
    public function test_12_regular_administrator_cannot_reassign_coupon_ownership(): void
    {
        $coupon = Coupon::create([
            'code'                     => 'TRANSFER-PROTECT-10',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        CouponAdminBinding::create([
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        // Alice tries to transfer ownership to Bob
        $response = $this->actingAs($this->adminAlice, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => $this->adminBob->id,
            ]);

        $response->assertStatus(403);

        // Coupon owner remains Alice
        $coupon->refresh();
        $this->assertEquals($this->adminAlice->id, $coupon->commission_owner_user_id);
    }

    /**
     * 13. Historical order commission snapshots remain unchanged after coupon reassignment.
     */
    public function test_13_historical_order_commission_snapshots_remain_unchanged(): void
    {
        $coupon = Coupon::create([
            'code'                     => 'SNAPSHOT-PRESERVE-10',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);

        CouponAdminBinding::create([
            'coupon_id'     => $coupon->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        // Order placed while Alice was the assigned owner
        $order = Order::create([
            'order_number'                      => 'ORD-HIST-001',
            'user_id'                           => $this->customer->id,
            'email'                             => $this->customer->email,
            'subtotal'                          => 1000.00,
            'coupon_id'                         => $coupon->id,
            'coupon_code'                       => 'SNAPSHOT-PRESERVE-10',
            'coupon_discount_type'              => 'percentage',
            'coupon_discount_value'             => 10.00,
            'coupon_discount_amount'            => 100.00,
            'discount_amount'                   => 100.00,
            'total_amount'                      => 900.00,
            'status'                            => 'confirmed',
            'payment_status'                    => 'paid',
            'fulfillment_status'                => 'unfulfilled',
            'currency'                          => 'USD',
            'shipping_name'                     => 'Wholesale Buyer',
            'shipping_phone'                    => '+1-555-0199',
            'shipping_address1'                 => '123 Harbor View St',
            'shipping_city'                     => 'New York',
            'shipping_region'                   => 'NY',
            'shipping_postal_code'              => '10001',
            'shipping_country_code'             => 'US',
            'shipping_method'                   => 'Aramex PPX',
            'carrier'                           => 'Aramex',
            'placed_at'                         => now(),
            // Snapshot fields:
            'coupon_manager_user_id'            => $this->adminAlice->id,
            'coupon_manager_commission_type'    => 'percentage',
            'coupon_manager_commission_value'   => 5.00,
            'coupon_manager_commission_amount'  => 45.00,
        ]);

        // Super Admin reassigns coupon to Bob
        $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$coupon->id}", [
                'commission_owner_user_id' => $this->adminBob->id,
            ])
            ->assertOk();

        // Verify historical order snapshot was NOT altered
        $order->refresh();
        $this->assertEquals($this->adminAlice->id, $order->coupon_manager_user_id);
        $this->assertEquals('percentage', $order->coupon_manager_commission_type);
        $this->assertEquals('5.00', (string) $order->coupon_manager_commission_value);
        $this->assertEquals('45.00', (string) $order->coupon_manager_commission_amount);
    }

    /**
     * 14. Coupon sales summary and attributed orders scope strictly to assigned administrator.
     */
    public function test_14_coupon_sales_summary_and_orders_strictly_scoped(): void
    {
        $couponAlice = Coupon::create([
            'code'                     => 'ALICE-SALES-10',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $couponAlice->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        $couponBob = Coupon::create([
            'code'                     => 'BOB-SALES-20',
            'discount_type'            => 'percentage',
            'discount_value'           => 20.00,
            'min_spend'                => 200.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $couponBob->id,
            'admin_user_id' => $this->adminBob->id,
        ]);

        // Alice's qualifying order
        Order::create([
            'order_number'                     => 'ORD-ALICE-100',
            'user_id'                          => $this->customer->id,
            'email'                            => $this->customer->email,
            'subtotal'                         => 500.00,
            'coupon_id'                        => $couponAlice->id,
            'coupon_code'                      => 'ALICE-SALES-10',
            'discount_amount'                  => 50.00,
            'coupon_discount_amount'           => 50.00,
            'total_amount'                     => 450.00,
            'status'                           => 'confirmed',
            'payment_status'                   => 'paid',
            'fulfillment_status'               => 'unfulfilled',
            'currency'                         => 'USD',
            'shipping_name'                    => 'Wholesale Buyer',
            'shipping_phone'                   => '+1-555-0199',
            'shipping_address1'                => '123 Harbor View St',
            'shipping_city'                    => 'New York',
            'shipping_region'                  => 'NY',
            'shipping_postal_code'             => '10001',
            'shipping_country_code'            => 'US',
            'shipping_method'                  => 'Aramex PPX',
            'carrier'                          => 'Aramex',
            'placed_at'                        => now(),
            'coupon_manager_user_id'           => $this->adminAlice->id,
            'coupon_manager_commission_amount' => 22.50,
        ]);

        // Bob's qualifying order
        Order::create([
            'order_number'                     => 'ORD-BOB-200',
            'user_id'                          => $this->customer->id,
            'email'                            => $this->customer->email,
            'subtotal'                         => 1000.00,
            'coupon_id'                        => $couponBob->id,
            'coupon_code'                      => 'BOB-SALES-20',
            'discount_amount'                  => 200.00,
            'coupon_discount_amount'           => 200.00,
            'total_amount'                     => 800.00,
            'status'                           => 'confirmed',
            'payment_status'                   => 'paid',
            'fulfillment_status'               => 'unfulfilled',
            'currency'                         => 'USD',
            'shipping_name'                    => 'Wholesale Buyer',
            'shipping_phone'                   => '+1-555-0199',
            'shipping_address1'                => '123 Harbor View St',
            'shipping_city'                    => 'New York',
            'shipping_region'                  => 'NY',
            'shipping_postal_code'             => '10001',
            'shipping_country_code'            => 'US',
            'shipping_method'                  => 'Aramex PPX',
            'carrier'                          => 'Aramex',
            'placed_at'                        => now(),
            'coupon_manager_user_id'           => $this->adminBob->id,
            'coupon_manager_commission_amount' => 80.00,
        ]);

        // Alice views summary
        $resAliceSummary = $this->actingAs($this->adminAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary');

        $resAliceSummary->assertOk();
        $this->assertEquals(1, $resAliceSummary->json('data.total_orders'));
        $this->assertEquals(450.00, $resAliceSummary->json('data.total_sales'));

        // Alice views orders list
        $resAliceOrders = $this->actingAs($this->adminAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/orders');

        $resAliceOrders->assertOk();
        $orderNumbers = collect($resAliceOrders->json('data.data') ?? $resAliceOrders->json('data'))->pluck('order_number')->all();
        $this->assertContains('ORD-ALICE-100', $orderNumbers);
        $this->assertNotContains('ORD-BOB-200', $orderNumbers);
    }

    /**
     * 15. CSV export includes only the assigned administrator's coupon sales.
     */
    public function test_15_csv_export_includes_only_assigned_administrator_sales(): void
    {
        $couponAlice = Coupon::create([
            'code'                     => 'CSV-ALICE-10',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->adminAlice->id,
            'is_active'                => true,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $couponAlice->id,
            'admin_user_id' => $this->adminAlice->id,
        ]);

        $couponBob = Coupon::create([
            'code'                     => 'CSV-BOB-20',
            'discount_type'            => 'percentage',
            'discount_value'           => 20.00,
            'min_spend'                => 200.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 10.00,
            'commission_owner_user_id' => $this->adminBob->id,
            'is_active'                => true,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $couponBob->id,
            'admin_user_id' => $this->adminBob->id,
        ]);

        Order::create([
            'order_number'                     => 'ORD-CSV-ALICE',
            'user_id'                          => $this->customer->id,
            'email'                            => $this->customer->email,
            'subtotal'                         => 500.00,
            'coupon_id'                        => $couponAlice->id,
            'coupon_code'                      => 'CSV-ALICE-10',
            'discount_amount'                  => 50.00,
            'coupon_discount_amount'           => 50.00,
            'total_amount'                     => 450.00,
            'status'                           => 'confirmed',
            'payment_status'                   => 'paid',
            'fulfillment_status'               => 'unfulfilled',
            'currency'                         => 'USD',
            'shipping_name'                    => 'Wholesale Buyer',
            'shipping_phone'                   => '+1-555-0199',
            'shipping_address1'                => '123 Harbor View St',
            'shipping_city'                    => 'New York',
            'shipping_region'                  => 'NY',
            'shipping_postal_code'             => '10001',
            'shipping_country_code'            => 'US',
            'shipping_method'                  => 'Aramex PPX',
            'carrier'                          => 'Aramex',
            'placed_at'                        => now(),
            'coupon_manager_user_id'           => $this->adminAlice->id,
            'coupon_manager_commission_amount' => 22.50,
        ]);

        Order::create([
            'order_number'                     => 'ORD-CSV-BOB',
            'user_id'                          => $this->customer->id,
            'email'                            => $this->customer->email,
            'subtotal'                         => 1000.00,
            'coupon_id'                        => $couponBob->id,
            'coupon_code'                      => 'CSV-BOB-20',
            'discount_amount'                  => 200.00,
            'coupon_discount_amount'           => 200.00,
            'total_amount'                     => 800.00,
            'status'                           => 'confirmed',
            'payment_status'                   => 'paid',
            'fulfillment_status'               => 'unfulfilled',
            'currency'                         => 'USD',
            'shipping_name'                    => 'Wholesale Buyer',
            'shipping_phone'                   => '+1-555-0199',
            'shipping_address1'                => '123 Harbor View St',
            'shipping_city'                    => 'New York',
            'shipping_region'                  => 'NY',
            'shipping_postal_code'             => '10001',
            'shipping_country_code'            => 'US',
            'shipping_method'                  => 'Aramex PPX',
            'carrier'                          => 'Aramex',
            'placed_at'                        => now(),
            'coupon_manager_user_id'           => $this->adminBob->id,
            'coupon_manager_commission_amount' => 80.00,
        ]);

        $response = $this->actingAs($this->adminAlice, 'sanctum')
            ->get('/api/v1/admin/coupon-sales/export');

        $response->assertOk();
        $csvContent = $response->streamedContent();

        $this->assertStringContainsString('ORD-CSV-ALICE', $csvContent);
        $this->assertStringContainsString('CSV-ALICE-10', $csvContent);
        $this->assertStringNotContainsString('ORD-CSV-BOB', $csvContent);
        $this->assertStringNotContainsString('CSV-BOB-20', $csvContent);
    }
}

