<?php

namespace Tests\Feature\Security;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminHomepageAndStorefrontPreviewAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $regularAdmin;
    protected User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        // Super Administrator
        $this->superAdmin = User::factory()->create([
            'email'          => 'superadmin_' . uniqid() . '@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
        ]);

        // Regular Administrator (no initial permissions)
        $this->regularAdmin = User::factory()->create([
            'email'          => 'regularadmin_' . uniqid() . '@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status'         => 'active',
        ]);

        // Regular Customer
        $this->customer = User::factory()->create([
            'email'          => 'customer_' . uniqid() . '@ayaan.test',
            'role'           => User::ROLE_CUSTOMER,
            'is_super_admin' => false,
            'status'         => 'active',
        ]);
    }

    /**
     * Helper to create an admin user with specific permission slugs.
     */
    protected function createAdminWithPermissions(array $permissionSlugs): User
    {
        $role = Role::create([
            'name'        => 'Custom Role ' . uniqid(),
            'slug'        => 'custom_role_' . uniqid(),
            'description' => 'Test role',
            'is_system'   => false,
            'is_active'   => true,
        ]);

        $permissionIds = [];
        foreach ($permissionSlugs as $slug) {
            $perm = Permission::firstOrCreate(
                ['slug' => $slug],
                ['name' => ucwords(str_replace(['.', '_'], ' ', $slug)), 'module' => explode('.', $slug)[0] ?? 'system']
            );
            $permissionIds[] = $perm->id;
        }
        $role->permissions()->sync($permissionIds);

        $admin = User::factory()->create([
            'email'          => 'role_admin_' . uniqid() . '@ayaan.test',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status'         => 'active',
        ]);

        $admin->rbacRoles()->attach($role->id, [
            'assigned_by' => $this->superAdmin->id,
            'assigned_at' => now(),
        ]);

        return $admin;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Requirement 30: Storefront Preview Grant Restricted to Super Admin
    // ──────────────────────────────────────────────────────────────────────────

    public function test_super_admin_can_obtain_storefront_preview_grant(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/preview-grant');

        $response->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.active', true);

        $response->assertCookie('ayc_admin_preview');
    }

    public function test_regular_admin_cannot_obtain_storefront_preview_grant(): void
    {
        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->postJson('/api/v1/admin/preview-grant');

        $response->assertStatus(403)
            ->assertJsonPath('success', false);
    }

    public function test_customer_cannot_obtain_storefront_preview_grant(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/admin/preview-grant');

        $response->assertStatus(403);
    }

    public function test_unauthenticated_request_cannot_obtain_storefront_preview_grant(): void
    {
        $response = $this->postJson('/api/v1/admin/preview-grant');
        $response->assertStatus(401);
    }

    public function test_public_customer_can_still_access_normal_storefront_products(): void
    {
        $product = Product::factory()->create([
            'status'                    => 'published',
            'is_hidden_from_storefront' => false,
            'stock'                     => 100,
        ]);

        $response = $this->getJson('/api/v1/products');
        $response->assertStatus(200);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Requirement 28: Restrict Excessive Access from Homepage / Dashboard
    // ──────────────────────────────────────────────────────────────────────────

    public function test_super_admin_has_full_dashboard_access(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        $data = $response->json('data');
        $this->assertArrayHasKey('total_products', $data);
        $this->assertArrayHasKey('total_orders', $data);
        $this->assertArrayHasKey('total_customers', $data);
        $this->assertArrayHasKey('sales', $data);
    }

    public function test_admin_with_product_view_only_sees_products_and_masks_others(): void
    {
        $productAdmin = $this->createAdminWithPermissions(['product.view']);

        $response = $this->actingAs($productAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        // Product counts visible
        $this->assertArrayHasKey('total_products', $data);

        // Orders, customers, low stock masked
        $this->assertEquals(0, $data['total_orders']);
        $this->assertEquals(0, $data['total_customers']);
        $this->assertEquals(0, $data['low_stock_items']);
        $this->assertEmpty($data['recent_orders']);
        $this->assertEmpty($data['recent_rfqs']);
    }

    public function test_admin_with_order_view_only_sees_orders_and_masks_products(): void
    {
        $orderAdmin = $this->createAdminWithPermissions(['order.view']);

        $response = $this->actingAs($orderAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        // Products, customers, low stock masked
        $this->assertEquals(0, $data['total_products']);
        $this->assertEquals(0, $data['total_customers']);
        $this->assertEquals(0, $data['low_stock_items']);

        // Orders data visible
        $this->assertArrayHasKey('total_orders', $data);
    }

    public function test_admin_with_sales_view_only_masks_gross_profit_and_cogs(): void
    {
        // Role with analytics.sales.view but NOT analytics.profit.view or analytics.cogs.view
        $salesOnlyAdmin = $this->createAdminWithPermissions(['analytics.sales.view']);

        $response = $this->actingAs($salesOnlyAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        // Gross profit and margin are masked to 0.0 or null
        $this->assertEquals(0.0, (float) $data['gross_profit']);
        $this->assertEquals(0.0, (float) $data['profit_margin']);

        if (!empty($data['sales_profit'])) {
            $this->assertNull($data['sales_profit']['summary']['gross_profit'] ?? null);
            $this->assertNull($data['sales_profit']['summary']['total_cogs'] ?? null);
            $this->assertNull($data['sales_profit']['summary']['profit_margin'] ?? null);
        }
    }

    public function test_admin_without_permissions_is_denied_dashboard(): void
    {
        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(403);
    }

    public function test_customer_is_denied_admin_dashboard(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(403);
    }
}
