<?php

namespace Tests\Feature\Admin;

use App\Models\Coupon;
use App\Models\CouponAdminBinding;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Services\Coupon\CouponAdminBindingService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesManagerCouponRoleAndDashboardTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $salesManagerAlice;
    protected User $salesManagerBob;
    protected User $unassignedSalesManager;
    protected User $regularAdminWithoutPerm;
    protected User $customer;
    protected Role $salesManagerRole;
    protected Coupon $couponAlice;
    protected Coupon $couponBob;
    protected Order $orderAlice;
    protected Order $orderBob;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        // 1. Super Administrator
        $this->superAdmin = User::factory()->create([
            'name'           => 'Super Administrator',
            'email'          => 'superadmin@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => true,
        ]);

        // 2. Resolve the Sales Manager (Coupon) Role
        $this->salesManagerRole = Role::where('slug', 'sales_manager_coupon')->firstOrFail();

        // 3. Sales Manager Alice (Assigned Role)
        $this->salesManagerAlice = User::factory()->create([
            'name'           => 'Sales Manager Alice',
            'email'          => 'alice.sm@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);
        $this->salesManagerAlice->rbacRoles()->attach($this->salesManagerRole->id, [
            'assigned_by' => $this->superAdmin->id,
            'assigned_at' => now(),
        ]);

        // 4. Sales Manager Bob (Assigned Role)
        $this->salesManagerBob = User::factory()->create([
            'name'           => 'Sales Manager Bob',
            'email'          => 'bob.sm@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);
        $this->salesManagerBob->rbacRoles()->attach($this->salesManagerRole->id, [
            'assigned_by' => $this->superAdmin->id,
            'assigned_at' => now(),
        ]);

        // 5. Unassigned Sales Manager Charlie (Role attached, zero coupons assigned)
        $this->unassignedSalesManager = User::factory()->create([
            'name'           => 'Unassigned SM Charlie',
            'email'          => 'charlie.sm@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);
        $this->unassignedSalesManager->rbacRoles()->attach($this->salesManagerRole->id, [
            'assigned_by' => $this->superAdmin->id,
            'assigned_at' => now(),
        ]);

        // 6. Regular Administrator Without coupon.sales.view Permission
        $this->regularAdminWithoutPerm = User::factory()->create([
            'name'           => 'Regular Admin No Perm',
            'email'          => 'noperm@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);

        // 7. Customer
        $this->customer = User::factory()->create([
            'name'           => 'Commercial Buyer',
            'email'          => 'buyer@test.test',
            'role'           => User::ROLE_CUSTOMER,
            'status'         => 'active',
            'is_super_admin' => false,
        ]);

        // 8. Create Authorized Coupons
        $this->couponAlice = Coupon::create([
            'code'                     => 'ALICE_DEAL',
            'discount_type'            => 'percentage',
            'discount_value'           => 10.00,
            'min_spend'                => 100.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 5.00,
            'commission_owner_user_id' => $this->salesManagerAlice->id,
            'is_active'                => true,
            'usage_count'              => 1,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $this->couponAlice->id,
            'admin_user_id' => $this->salesManagerAlice->id,
            'created_by'    => $this->superAdmin->id,
        ]);

        $this->couponBob = Coupon::create([
            'code'                     => 'BOB_DEAL',
            'discount_type'            => 'flat',
            'discount_value'           => 50.00,
            'min_spend'                => 200.00,
            'manager_commission_type'  => 'flat',
            'manager_commission_value' => 20.00,
            'commission_owner_user_id' => $this->salesManagerBob->id,
            'is_active'                => true,
            'usage_count'              => 1,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $this->couponBob->id,
            'admin_user_id' => $this->salesManagerBob->id,
            'created_by'    => $this->superAdmin->id,
        ]);

        // 9. Create Product and Orders
        $product = Product::factory()->create(['name' => 'Premium Fabric']);
        $variant = ProductVariant::factory()->create([
            'product_id' => $product->id,
            'price'      => 50.00,
        ]);

        // Order attributed to Alice's coupon
        $this->orderAlice = Order::create([
            'order_number'                      => 'ORD-ALICE-1001',
            'user_id'                           => $this->customer->id,
            'status'                            => 'confirmed',
            'subtotal'                          => 1000.00,
            'coupon_id'                         => $this->couponAlice->id,
            'coupon_code'                       => $this->couponAlice->code,
            'discount_amount'                   => 100.00,
            'coupon_discount_amount'            => 100.00,
            'manual_discount_amount'            => 0.00,
            'coupon_manager_user_id'            => $this->salesManagerAlice->id,
            'coupon_manager_commission_type'    => 'percentage',
            'coupon_manager_commission_value'   => 5.00,
            'coupon_commissionable_amount'      => 900.00,
            'coupon_manager_commission_amount'  => 45.00,
            'shipping_cost'                     => 50.00,
            'tax_amount'                        => 0.00,
            'total_amount'                      => 950.00,
            'payment_status'                    => 'paid',
            'fulfillment_status'                => 'unfulfilled',
            'currency'                          => 'USD',
            'email'                             => $this->customer->email,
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
        ]);
        OrderItem::create([
            'order_id'           => $this->orderAlice->id,
            'product_id'         => $product->id,
            'product_variant_id' => $variant->id,
            'product_name'       => $product->name,
            'quantity'           => 20,
            'unit_price'         => 50.00,
            'line_total'         => 1000.00,
        ]);

        // Order attributed to Bob's coupon
        $this->orderBob = Order::create([
            'order_number'                      => 'ORD-BOB-2001',
            'user_id'                           => $this->customer->id,
            'status'                            => 'confirmed',
            'subtotal'                          => 500.00,
            'coupon_id'                         => $this->couponBob->id,
            'coupon_code'                       => $this->couponBob->code,
            'discount_amount'                   => 50.00,
            'coupon_discount_amount'            => 50.00,
            'manual_discount_amount'            => 0.00,
            'coupon_manager_user_id'            => $this->salesManagerBob->id,
            'coupon_manager_commission_type'    => 'flat',
            'coupon_manager_commission_value'   => 20.00,
            'coupon_commissionable_amount'      => 450.00,
            'coupon_manager_commission_amount'  => 20.00,
            'shipping_cost'                     => 25.00,
            'tax_amount'                        => 0.00,
            'total_amount'                      => 475.00,
            'payment_status'                    => 'paid',
            'fulfillment_status'                => 'unfulfilled',
            'currency'                          => 'USD',
            'email'                             => $this->customer->email,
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
        ]);
        OrderItem::create([
            'order_id'           => $this->orderBob->id,
            'product_id'         => $product->id,
            'product_variant_id' => $variant->id,
            'product_name'       => $product->name,
            'quantity'           => 10,
            'unit_price'         => 50.00,
            'line_total'         => 500.00,
        ]);
    }

    /**
     * 1. Sales Manager role is created by seeder.
     */
    public function test_01_sales_manager_role_is_created_by_seeder(): void
    {
        $role = Role::where('slug', 'sales_manager_coupon')->first();

        $this->assertNotNull($role);
        $this->assertSame('Sales Manager (Coupon)', $role->name);
        $this->assertTrue((bool) $role->is_system);
        $this->assertTrue((bool) $role->is_active);
    }

    /**
     * 2. Repeated seeder execution creates no duplicates.
     */
    public function test_02_repeated_seeder_execution_creates_no_duplicates(): void
    {
        $this->seed(RbacPermissionCatalogSeeder::class);
        $this->seed(RbacPermissionCatalogSeeder::class);

        $count = Role::where('slug', 'sales_manager_coupon')->count();
        $this->assertSame(1, $count);
    }

    /**
     * 3. The role has exactly one permission: coupon.sales.view.
     */
    public function test_03_the_role_has_exactly_one_permission_coupon_sales_view(): void
    {
        $role = Role::where('slug', 'sales_manager_coupon')->with('permissions')->firstOrFail();

        $this->assertCount(1, $role->permissions);
        $this->assertSame('coupon.sales.view', $role->permissions->first()->slug);
    }

    /**
     * 4. Sales Manager with one assigned coupon sees only that coupon's data.
     */
    public function test_04_sales_manager_with_one_assigned_coupon_sees_only_that_coupon_data(): void
    {
        $response = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary');

        $response->assertOk()
            ->assertJsonPath('data.has_bindings', true)
            ->assertJsonPath('data.bound_coupons_count', 1)
            ->assertJsonPath('data.total_orders', 1)
            ->assertJsonPath('data.total_sales', 950)
            ->assertJsonPath('data.total_customer_discounts', 100)
            ->assertJsonPath('data.total_manager_earnings', 45);

        $boundCodes = collect($response->json('data.bound_coupons'))->pluck('code')->all();
        $this->assertContains('ALICE_DEAL', $boundCodes);
        $this->assertNotContains('BOB_DEAL', $boundCodes);

        $ordersResponse = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/orders');

        $ordersResponse->assertOk()
            ->assertJsonPath('data.total', 1)
            ->assertJsonPath('data.data.0.coupon_code', 'ALICE_DEAL');
    }

    /**
     * 5. Sales Manager with multiple authorized coupon assignments sees only those coupons.
     */
    public function test_05_sales_manager_with_multiple_authorized_coupon_assignments_sees_only_those_coupons(): void
    {
        // Assign a second coupon to Alice
        $secondCoupon = Coupon::create([
            'code'                     => 'ALICE_VIP',
            'discount_type'            => 'percentage',
            'discount_value'           => 15.00,
            'min_spend'                => 150.00,
            'manager_commission_type'  => 'percentage',
            'manager_commission_value' => 8.00,
            'commission_owner_user_id' => $this->salesManagerAlice->id,
            'is_active'                => true,
            'usage_count'              => 0,
        ]);
        CouponAdminBinding::create([
            'coupon_id'     => $secondCoupon->id,
            'admin_user_id' => $this->salesManagerAlice->id,
            'created_by'    => $this->superAdmin->id,
        ]);

        $response = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary');

        $response->assertOk()
            ->assertJsonPath('data.has_bindings', true)
            ->assertJsonPath('data.bound_coupons_count', 2);

        $boundCodes = collect($response->json('data.bound_coupons'))->pluck('code')->all();
        $this->assertContains('ALICE_DEAL', $boundCodes);
        $this->assertContains('ALICE_VIP', $boundCodes);
        $this->assertNotContains('BOB_DEAL', $boundCodes);
    }

    /**
     * 6. Sales Manager without an assignment sees no coupon details.
     */
    public function test_06_sales_manager_without_an_assignment_sees_no_coupon_details(): void
    {
        $response = $this->actingAs($this->unassignedSalesManager, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary');

        $response->assertOk()
            ->assertJsonPath('data.has_bindings', false)
            ->assertJsonPath('data.has_assigned_coupons', false)
            ->assertJsonPath('data.bound_coupons_count', 0)
            ->assertJsonPath('data.total_orders', 0)
            ->assertJsonPath('data.total_sales', 0)
            ->assertJsonPath('data.total_customer_discounts', 0)
            ->assertJsonPath('data.total_manager_earnings', 0)
            ->assertJsonPath('data.message', 'No coupon has been assigned to your account yet. Please contact Super Admin.');

        $ordersResponse = $this->actingAs($this->unassignedSalesManager, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/orders');

        $ordersResponse->assertOk()
            ->assertJsonPath('data.total', 0)
            ->assertJsonCount(0, 'data.data');
    }

    /**
     * 7. Sales Manager cannot access /ayc/dashboard (analytics API).
     */
    public function test_07_sales_manager_cannot_access_dashboard(): void
    {
        $response = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertForbidden();
    }

    /**
     * 8. Sales Manager cannot access /ayc/coupons (coupon management API).
     */
    public function test_08_sales_manager_cannot_access_coupons(): void
    {
        $response = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupons');

        $response->assertForbidden();
    }

    /**
     * 9. Sales Manager cannot access /ayc/orders (general orders API).
     */
    public function test_09_sales_manager_cannot_access_orders(): void
    {
        $response = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/orders');

        $response->assertForbidden();
    }

    /**
     * 10. Sales Manager cannot access any other admin module.
     */
    public function test_10_sales_manager_cannot_access_any_other_admin_module(): void
    {
        // Products statistics
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/products/statistics')
            ->assertForbidden();

        // Customers
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/customers')
            ->assertForbidden();

        // Administrators
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/administrators')
            ->assertForbidden();

        // Roles
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/rbac/roles')
            ->assertForbidden();
    }

    /**
     * 11. Direct URL access cannot bypass route restrictions.
     */
    public function test_11_direct_url_access_cannot_bypass_route_restrictions(): void
    {
        // Categories
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->postJson('/api/v1/categories', ['name' => 'Restricted Category'])
            ->assertForbidden();

        // Inventory
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/inventory')
            ->assertForbidden();
    }

    /**
     * 12. Direct Laravel API requests cannot bypass authorization.
     */
    public function test_12_direct_laravel_api_requests_cannot_bypass_authorization(): void
    {
        // Unauthenticated request
        $this->getJson('/api/v1/admin/coupon-sales/summary')
            ->assertUnauthorized();

        // Administrator lacking coupon.sales.view permission
        $this->actingAs($this->regularAdminWithoutPerm, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary')
            ->assertForbidden();
    }

    /**
     * 13. Changing admin_id cannot expose another administrator's data.
     */
    public function test_13_changing_admin_id_cannot_expose_another_administrator_data(): void
    {
        // Bob attempts to query Alice's admin_id
        $response = $this->actingAs($this->salesManagerBob, 'sanctum')
            ->getJson("/api/v1/admin/coupon-sales/summary?admin_id={$this->salesManagerAlice->id}");

        $response->assertOk();

        // Must strictly contain Bob's data, zero Alice data
        $boundCodes = collect($response->json('data.bound_coupons'))->pluck('code')->all();
        $this->assertContains('BOB_DEAL', $boundCodes);
        $this->assertNotContains('ALICE_DEAL', $boundCodes);
        $this->assertSame(20.0, (float) $response->json('data.total_manager_earnings'));
    }

    /**
     * 14. Coupon CRUD is denied.
     */
    public function test_14_coupon_crud_is_denied(): void
    {
        // CREATE
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->postJson('/api/v1/admin/coupons', [
                'code'                     => 'MALICIOUS_CREATE',
                'discount_type'            => 'percentage',
                'discount_value'           => 10,
                'min_spend'                => 100,
                'commission_owner_user_id' => $this->salesManagerAlice->id,
            ])
            ->assertForbidden();

        // UPDATE
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$this->couponAlice->id}", [
                'discount_value' => 90,
            ])
            ->assertForbidden();

        // DELETE
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->deleteJson("/api/v1/admin/coupons/{$this->couponAlice->id}")
            ->assertForbidden();
    }

    /**
     * 15. Commission modification is denied.
     */
    public function test_15_commission_modification_is_denied(): void
    {
        // Attempt to alter manager commission
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->putJson("/api/v1/admin/coupons/{$this->couponAlice->id}", [
                'manager_commission_value' => 50.00,
            ])
            ->assertForbidden();

        // Attempt to reassign owner
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->putJson("/api/v1/admin/coupon-bindings/{$this->couponAlice->id}/commission-owner", [
                'admin_user_id' => $this->salesManagerBob->id,
            ])
            ->assertForbidden();
    }

    /**
     * 16. Payment and order modification is denied.
     */
    public function test_16_payment_and_order_modification_is_denied(): void
    {
        // Update order status
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$this->orderAlice->id}/status", [
                'status' => 'processing',
            ])
            ->assertForbidden();

        // Verify payment receipt
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->postJson("/api/v1/admin/orders/{$this->orderAlice->id}/payment/verify")
            ->assertForbidden();
    }

    /**
     * 17. Global exports and reports are denied.
     */
    public function test_17_global_exports_and_reports_are_denied(): void
    {
        // Super admin coupons overview
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/coupons-overview')
            ->assertForbidden();

        // Export another admin's coupons
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->get("/api/v1/admin/coupon-sales/export?coupon_id={$this->couponBob->id}")
            ->assertForbidden();
    }

    /**
     * 18. Removing coupon ownership revokes access.
     */
    public function test_18_removing_coupon_ownership_revokes_access(): void
    {
        // Alice initially has access
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary')
            ->assertOk()
            ->assertJsonPath('data.has_bindings', true);

        // Super Admin reassigns Alice's coupon to Bob
        $bindingService = app(CouponAdminBindingService::class);
        $bindingService->setCommissionOwner($this->couponAlice->id, $this->salesManagerBob->id, $this->superAdmin);

        // Alice now has 0 assigned coupons -> returns unassigned state with 0 totals
        $response = $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary');

        $response->assertOk()
            ->assertJsonPath('data.has_bindings', false)
            ->assertJsonPath('data.has_assigned_coupons', false)
            ->assertJsonPath('data.bound_coupons_count', 0)
            ->assertJsonPath('data.total_orders', 0)
            ->assertJsonPath('data.message', 'No coupon has been assigned to your account yet. Please contact Super Admin.');
    }

    /**
     * 19. Removing the permission revokes access.
     */
    public function test_19_removing_the_permission_revokes_access(): void
    {
        // Alice initially has access
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary')
            ->assertOk();

        // Detach role from Alice
        $this->salesManagerAlice->rbacRoles()->detach();
        app(\App\Services\Rbac\AdminAuthorizationService::class)->invalidateUser($this->salesManagerAlice);

        // Subsequent request is denied 403 Forbidden
        $this->actingAs($this->salesManagerAlice, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary')
            ->assertForbidden();
    }

    /**
     * 20. Super Admin retains full access to every admin module.
     */
    public function test_20_super_admin_retains_full_access_to_every_admin_module(): void
    {
        // Coupon Sales Summary (Global)
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/summary')
            ->assertOk()
            ->assertJsonPath('data.is_super_admin', true)
            ->assertJsonPath('data.total_orders', 2);

        // Coupons Overview
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/coupon-sales/coupons-overview')
            ->assertOk();

        // Coupons Management
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/coupons')
            ->assertOk();

        // Orders
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/orders')
            ->assertOk();

        // Administrators
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/administrators')
            ->assertOk();

        // Roles
        $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/rbac/roles')
            ->assertOk();
    }
}

