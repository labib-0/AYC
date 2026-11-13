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
    // & Strict Financial Permission Matrix (12 Matrix Scenarios)
    // ──────────────────────────────────────────────────────────────────────────

    protected function seedFinancialTestOrder(): Order
    {
        $product = Product::factory()->create([
            'status'     => 'published',
            'cost_price' => 40.00,
        ]);

        $order = Order::factory()->create([
            'user_id'         => $this->customer->id,
            'status'          => 'confirmed',
            'payment_status'  => 'paid',
            'total_amount'    => 1000.00,
            'discount_amount' => 50.00,
            'created_at'      => now(),
        ]);

        OrderItem::create([
            'order_id'             => $order->id,
            'product_id'           => $product->id,
            'product_name'         => 'Sample Shirt',
            'product_slug'         => 'sample-shirt-' . uniqid(),
            'sku'                  => 'SKU-' . uniqid(),
            'unit_price'           => 100.00,
            'buying_price_at_sale' => 40.00,
            'quantity'             => 10,
            'line_total'           => 1000.00,
        ]);

        return $order;
    }

    /**
     * Scenario 1: Super Admin sees all intended financial metrics.
     */
    public function test_scenario_01_super_admin_has_full_financial_access(): void
    {
        $this->seedFinancialTestOrder();

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        $data = $response->json('data');
        $this->assertNotNull($data['sales'], 'Super Admin must see top-level sales');
        $this->assertNotNull($data['revenue'], 'Super Admin must see top-level revenue');
        $this->assertNotNull($data['gross_profit'], 'Super Admin must see top-level gross_profit');
        $this->assertNotNull($data['profit_margin'], 'Super Admin must see top-level profit_margin');
        $this->assertNotNull($data['total_cogs'], 'Super Admin must see top-level total_cogs');
        $this->assertNotNull($data['units_sold'], 'Super Admin must see top-level units_sold');
        $this->assertNotNull($data['sales_profit'], 'Super Admin must see nested sales_profit');

        $summary = $data['sales_profit']['summary'];
        $this->assertEquals(1000.00, (float) $summary['total_sales']);
        $this->assertEquals(550.00, (float) $summary['gross_profit']);
        $this->assertEquals(400.00, (float) $summary['total_cogs']);
        $this->assertEquals(55.0, (float) $summary['profit_margin']);
        $this->assertEquals(10, (int) $summary['units_sold']);
    }

    /**
     * Scenario 2: Sales-only administrator sees sales but not profit or COGS.
     */
    public function test_scenario_02_sales_only_admin_sees_sales_without_profit_or_cogs(): void
    {
        $this->seedFinancialTestOrder();
        $salesAdmin = $this->createAdminWithPermissions(['analytics.sales.view']);

        $response = $this->actingAs($salesAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        // Permitted sales fields present
        $this->assertNotNull($data['sales']);
        $this->assertNotNull($data['revenue']);
        $this->assertNotNull($data['units_sold']);

        // Restricted profit and cogs strictly null (never 0.0)
        $this->assertNull($data['gross_profit'], 'gross_profit must be null for sales-only admin');
        $this->assertNull($data['profit_margin'], 'profit_margin must be null for sales-only admin');
        $this->assertNull($data['total_cogs'], 'total_cogs must be null for sales-only admin');

        $summary = $data['sales_profit']['summary'];
        $this->assertEquals(1000.00, (float) $summary['total_sales']);
        $this->assertNull($summary['gross_profit']);
        $this->assertNull($summary['profit_margin']);
        $this->assertNull($summary['total_cogs']);

        // Check series
        foreach ($data['sales_profit']['series'] as $pt) {
            $this->assertNull($pt['gross_profit']);
            $this->assertNull($pt['cost']);
        }
    }

    /**
     * Scenario 3: Profit-only administrator sees profit but not sales or COGS.
     */
    public function test_scenario_03_profit_only_admin_sees_profit_without_sales_or_cogs(): void
    {
        $this->seedFinancialTestOrder();
        $profitAdmin = $this->createAdminWithPermissions(['analytics.profit.view']);

        $response = $this->actingAs($profitAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        // Permitted profit fields present
        $this->assertNotNull($data['gross_profit']);
        $this->assertNotNull($data['profit_margin']);

        // Restricted sales and cogs strictly null (never 0.0)
        $this->assertNull($data['sales'], 'sales must be null for profit-only admin');
        $this->assertNull($data['revenue'], 'revenue must be null for profit-only admin');
        $this->assertNull($data['units_sold'], 'units_sold must be null for profit-only admin');
        $this->assertNull($data['total_cogs'], 'total_cogs must be null for profit-only admin');

        $summary = $data['sales_profit']['summary'];
        $this->assertEquals(550.00, (float) $summary['gross_profit']);
        $this->assertEquals(55.0, (float) $summary['profit_margin']);
        $this->assertNull($summary['total_sales'], 'total_sales must be null for profit-only admin');
        $this->assertNull($summary['units_sold']);
        $this->assertNull($summary['total_cogs']);

        // Check series
        foreach ($data['sales_profit']['series'] as $pt) {
            $this->assertNull($pt['sales']);
            $this->assertNull($pt['units_sold']);
            $this->assertNull($pt['cost']);
        }
    }

    /**
     * Scenario 4: COGS-only administrator sees COGS but not sales or profit.
     */
    public function test_scenario_04_cogs_only_admin_sees_cogs_without_sales_or_profit(): void
    {
        $this->seedFinancialTestOrder();
        $cogsAdmin = $this->createAdminWithPermissions(['analytics.cogs.view']);

        $response = $this->actingAs($cogsAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        // Permitted COGS fields present
        $this->assertNotNull($data['total_cogs']);
        $this->assertEquals(400.00, (float) $data['total_cogs']);

        // Restricted sales and profit strictly null
        $this->assertNull($data['sales']);
        $this->assertNull($data['revenue']);
        $this->assertNull($data['units_sold']);
        $this->assertNull($data['gross_profit']);
        $this->assertNull($data['profit_margin']);

        $summary = $data['sales_profit']['summary'];
        $this->assertEquals(400.00, (float) $summary['total_cogs']);
        $this->assertNull($summary['total_sales']);
        $this->assertNull($summary['gross_profit']);
        $this->assertNull($summary['profit_margin']);
        $this->assertNull($summary['units_sold']);

        // Check series
        foreach ($data['sales_profit']['series'] as $pt) {
            $this->assertNull($pt['sales']);
            $this->assertNull($pt['gross_profit']);
            $this->assertNotNull($pt['cost']);
        }
    }

    /**
     * Scenario 5: Sales + profit administrator sees both, but not COGS without its permission.
     */
    public function test_scenario_05_sales_and_profit_admin_sees_both_without_cogs(): void
    {
        $this->seedFinancialTestOrder();
        $salesProfitAdmin = $this->createAdminWithPermissions(['analytics.sales.view', 'analytics.profit.view']);

        $response = $this->actingAs($salesProfitAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        $this->assertNotNull($data['sales']);
        $this->assertNotNull($data['revenue']);
        $this->assertNotNull($data['gross_profit']);
        $this->assertNotNull($data['profit_margin']);
        $this->assertNull($data['total_cogs'], 'total_cogs must be null without analytics.cogs.view');

        $summary = $data['sales_profit']['summary'];
        $this->assertEquals(1000.00, (float) $summary['total_sales']);
        $this->assertEquals(550.00, (float) $summary['gross_profit']);
        $this->assertNull($summary['total_cogs']);

        foreach ($data['sales_profit']['series'] as $pt) {
            $this->assertNotNull($pt['sales']);
            $this->assertNotNull($pt['gross_profit']);
            $this->assertNull($pt['cost']);
        }
    }

    /**
     * Scenario 6: Sales + COGS administrator sees sales and COGS, but not profit.
     */
    public function test_scenario_06_sales_and_cogs_admin_sees_sales_and_cogs_without_profit(): void
    {
        $this->seedFinancialTestOrder();
        $salesCogsAdmin = $this->createAdminWithPermissions(['analytics.sales.view', 'analytics.cogs.view']);

        $response = $this->actingAs($salesCogsAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        $this->assertNotNull($data['sales']);
        $this->assertNotNull($data['total_cogs']);
        $this->assertNull($data['gross_profit']);
        $this->assertNull($data['profit_margin']);

        $summary = $data['sales_profit']['summary'];
        $this->assertEquals(1000.00, (float) $summary['total_sales']);
        $this->assertEquals(400.00, (float) $summary['total_cogs']);
        $this->assertNull($summary['gross_profit']);
        $this->assertNull($summary['profit_margin']);
    }

    /**
     * Scenario 7: Profit + COGS administrator sees profit and COGS, but not sales.
     */
    public function test_scenario_07_profit_and_cogs_admin_sees_profit_and_cogs_without_sales(): void
    {
        $this->seedFinancialTestOrder();
        $profitCogsAdmin = $this->createAdminWithPermissions(['analytics.profit.view', 'analytics.cogs.view']);

        $response = $this->actingAs($profitCogsAdmin, 'sanctum')
            ->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $data = $response->json('data');

        $this->assertNull($data['sales']);
        $this->assertNull($data['revenue']);
        $this->assertNull($data['units_sold']);
        $this->assertNotNull($data['gross_profit']);
        $this->assertNotNull($data['profit_margin']);
        $this->assertNotNull($data['total_cogs']);

        $summary = $data['sales_profit']['summary'];
        $this->assertNull($summary['total_sales']);
        $this->assertEquals(550.00, (float) $summary['gross_profit']);
        $this->assertEquals(400.00, (float) $summary['total_cogs']);
    }

    /**
     * Scenario 8: Administrator with no financial permissions cannot access financial analytics.
     */
    public function test_scenario_08_admin_with_no_financial_permissions_is_forbidden_on_analytics(): void
    {
        $nonFinancialAdmin = $this->createAdminWithPermissions(['product.view', 'order.view']);

        // Direct v1 endpoint
        $response1 = $this->actingAs($nonFinancialAdmin, 'sanctum')
            ->getJson('/api/v1/admin/analytics/sales-profit');
        $response1->assertStatus(403);

        // Alias endpoint
        $response2 = $this->actingAs($nonFinancialAdmin, 'sanctum')
            ->getJson('/api/admin/analytics/sales-profit');
        $response2->assertStatus(403);
    }

    /**
     * Scenario 9: Product-only, order-only, and customer-only administrators cannot access financial data through nested dashboard responses.
     */
    public function test_scenario_09_operational_only_admins_receive_null_financial_data_on_dashboard(): void
    {
        $this->seedFinancialTestOrder();

        $productAdmin = $this->createAdminWithPermissions(['product.view']);
        $response = $this->actingAs($productAdmin, 'sanctum')->getJson('/api/v1/admin/dashboard');
        $response->assertStatus(200);
        $data = $response->json('data');

        $this->assertNull($data['sales']);
        $this->assertNull($data['revenue']);
        $this->assertNull($data['gross_profit']);
        $this->assertNull($data['profit_margin']);
        $this->assertNull($data['units_sold']);
        $this->assertNull($data['total_cogs']);
        $this->assertNull($data['chart']);
        $this->assertNull($data['sales_profit']);

        $orderAdmin = $this->createAdminWithPermissions(['order.view']);
        $resOrder = $this->actingAs($orderAdmin, 'sanctum')->getJson('/api/v1/admin/dashboard');
        $resOrder->assertStatus(200);
        $dataOrder = $resOrder->json('data');
        $this->assertNull($dataOrder['sales']);
        $this->assertNull($dataOrder['gross_profit']);
        $this->assertNull($dataOrder['sales_profit']);
    }

    /**
     * Scenario 10: Direct analytics endpoints enforce the exact same permission boundaries.
     */
    public function test_scenario_10_direct_analytics_endpoints_enforce_identical_matrix(): void
    {
        $this->seedFinancialTestOrder();

        // Profit-only on direct analytics endpoint
        $profitAdmin = $this->createAdminWithPermissions(['analytics.profit.view']);
        $resProfit = $this->actingAs($profitAdmin, 'sanctum')->getJson('/api/v1/admin/analytics/sales-profit');
        $resProfit->assertStatus(200);
        $dataProfit = $resProfit->json('data');
        $this->assertNull($dataProfit['summary']['total_sales']);
        $this->assertNull($dataProfit['summary']['total_cogs']);
        $this->assertEquals(550.00, (float) $dataProfit['summary']['gross_profit']);

        // Also check alias route /api/admin/analytics/sales-profit
        $resProfitAlias = $this->actingAs($profitAdmin, 'sanctum')->getJson('/api/admin/analytics/sales-profit');
        $resProfitAlias->assertStatus(200);
        $dataProfitAlias = $resProfitAlias->json('data');
        $this->assertNull($dataProfitAlias['summary']['total_sales']);
        $this->assertEquals(550.00, (float) $dataProfitAlias['summary']['gross_profit']);

        // Sales-only on direct analytics endpoint
        $salesAdmin = $this->createAdminWithPermissions(['analytics.sales.view']);
        $resSales = $this->actingAs($salesAdmin, 'sanctum')->getJson('/api/v1/admin/analytics/sales-profit');
        $resSales->assertStatus(200);
        $dataSales = $resSales->json('data');
        $this->assertEquals(1000.00, (float) $dataSales['summary']['total_sales']);
        $this->assertNull($dataSales['summary']['gross_profit']);
        $this->assertNull($dataSales['summary']['total_cogs']);

        // COGS-only on direct analytics endpoint
        $cogsAdmin = $this->createAdminWithPermissions(['analytics.cogs.view']);
        $resCogs = $this->actingAs($cogsAdmin, 'sanctum')->getJson('/api/v1/admin/analytics/sales-profit');
        $resCogs->assertStatus(200);
        $dataCogs = $resCogs->json('data');
        $this->assertNull($dataCogs['summary']['total_sales']);
        $this->assertNull($dataCogs['summary']['gross_profit']);
        $this->assertEquals(400.00, (float) $dataCogs['summary']['total_cogs']);
    }

    /**
     * Scenario 11: Masked values remain null or omitted and are never converted to zero.
     */
    public function test_scenario_11_masked_values_remain_null_and_never_convert_to_zero(): void
    {
        $this->seedFinancialTestOrder();
        $salesAdmin = $this->createAdminWithPermissions(['analytics.sales.view']);

        $response = $this->actingAs($salesAdmin, 'sanctum')->getJson('/api/v1/admin/dashboard');
        $response->assertStatus(200);

        // Strict assertion: null !== 0.0
        $raw = $response->json('data');
        $this->assertTrue(array_key_exists('gross_profit', $raw));
        $this->assertNull($raw['gross_profit'], 'Restricted gross_profit must be strictly null, not 0.0');
        $this->assertNotSame(0, $raw['gross_profit']);
        $this->assertNotSame(0.0, $raw['gross_profit']);

        $this->assertTrue(array_key_exists('profit_margin', $raw));
        $this->assertNull($raw['profit_margin'], 'Restricted profit_margin must be strictly null, not 0.0');
        $this->assertNotSame(0, $raw['profit_margin']);
        $this->assertNotSame(0.0, $raw['profit_margin']);

        $this->assertTrue(array_key_exists('total_cogs', $raw));
        $this->assertNull($raw['total_cogs'], 'Restricted total_cogs must be strictly null, not 0.0');
        $this->assertNotSame(0, $raw['total_cogs']);
        $this->assertNotSame(0.0, $raw['total_cogs']);
    }

    /**
     * Scenario 12: No alternate response field or nested object leaks restricted financial data.
     */
    public function test_scenario_12_no_alternate_key_or_nested_object_leaks_restricted_financial_data(): void
    {
        $this->seedFinancialTestOrder();
        $profitAdmin = $this->createAdminWithPermissions(['analytics.profit.view']);

        $response = $this->actingAs($profitAdmin, 'sanctum')->getJson('/api/v1/admin/dashboard');
        $response->assertStatus(200);
        $content = $response->getContent();

        // The raw sales figure is 1000.00. Confirm it never appears in the profit-only response!
        $this->assertStringNotContainsString('"total_sales":1000', $content);
        $this->assertStringNotContainsString('"sales":1000', $content);
        $this->assertStringNotContainsString('"revenue":1000', $content);

        // Raw COGS is 400.00. Confirm it never appears in profit-only response!
        $this->assertStringNotContainsString('"total_cogs":400', $content);
        $this->assertStringNotContainsString('"cost":400', $content);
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
