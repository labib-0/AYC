<?php

namespace Tests\Feature\Rbac;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * ProductUploadDashboardAuthorizationTest
 *
 * Verifies the exact live scenario and least-privilege security invariants for:
 * 1. Product Upload role ('product_upload') holding 'product.view'.
 * 2. Executive Dashboard (GET /api/v1/admin/dashboard) authorization.
 * 3. Whitelist access for GET /api/v1/admin/rbac/me when password_change_required is true.
 * 4. Password change completion clearing password_change_required flag.
 * 5. Negative least-privilege boundaries (orders, financial analytics, administrators, product deletion).
 */
class ProductUploadDashboardAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    private User $productUploadAdmin;
    private Role $productUploadRole;
    private AdminAuthorizationService $rbacService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);
        $this->rbacService = app(AdminAuthorizationService::class);

        // Create or find 'product_upload' role with 'product.view' permission
        $this->productUploadRole = Role::firstOrCreate(
            ['slug' => 'product_upload'],
            [
                'name'        => 'Product Upload',
                'description' => 'Dedicated role for catalog product uploads and view access',
                'is_system'   => false,
                'is_active'   => true,
            ]
        );

        $productViewPerm = Permission::where('slug', 'product.view')->first();
        if ($productViewPerm && ! $this->productUploadRole->permissions()->where('permissions.id', $productViewPerm->id)->exists()) {
            $this->productUploadRole->permissions()->attach($productViewPerm->id);
        }

        // Create Super Admin as the assigner
        $superAdmin = User::factory()->create([
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
        ]);

        // Create Product Upload administrator (analogous to live user 176)
        $this->productUploadAdmin = User::factory()->create([
            'name'                     => 'Md Ejmul Islam',
            'email'                    => 'mdejmulislam12@gmail.com',
            'password'                 => Hash::make('TemporaryPassword123!'),
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'active',
            'is_super_admin'           => false,
            'password_change_required' => true,
        ]);

        $this->productUploadAdmin->rbacRoles()->attach($this->productUploadRole->id, [
            'assigned_by' => $superAdmin->id,
            'assigned_at' => now(),
        ]);
    }

    /**
     * Test 1: AdminAuthorizationService resolves product.view for Product Upload role.
     */
    public function test_product_upload_role_has_product_view_effective_permission(): void
    {
        $this->assertTrue(
            $this->rbacService->can($this->productUploadAdmin, 'product.view'),
            "User with product_upload role must possess effective permission 'product.view'"
        );

        $effective = $this->rbacService->getEffectivePermissions($this->productUploadAdmin);
        $this->assertTrue($effective->has('product.view'));
        $this->assertFalse($effective->has('order.view'));
        $this->assertFalse($effective->has('admin.view'));
    }

    /**
     * Test 2: GET /api/v1/admin/rbac/me is accessible even when password_change_required is true.
     */
    public function test_admin_rbac_me_accessible_when_password_change_required(): void
    {
        Sanctum::actingAs($this->productUploadAdmin);

        $response = $this->getJson('/api/v1/admin/rbac/me');

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
            'data'    => [
                'is_super_admin' => false,
                'assigned_roles' => ['product_upload'],
            ],
        ]);

        $perms = $response->json('data.effective_permissions');
        $this->assertContains('product.view', $perms);
    }

    /**
     * Test 3: GET /api/v1/admin/dashboard succeeds for Product Upload admin once password change is complete.
     */
    public function test_dashboard_accessible_to_product_upload_admin(): void
    {
        // Mark password change as completed
        $this->productUploadAdmin->password_change_required = false;
        $this->productUploadAdmin->save();

        Sanctum::actingAs($this->productUploadAdmin);

        $response = $this->getJson('/api/v1/admin/dashboard');

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
        ]);
        $response->assertJsonStructure([
            'data' => [
                'total_products',
                'active_products',
                'draft_products',
            ],
        ]);
    }

    /**
     * Test 4: Password change lifecycle updates credentials and clears password_change_required.
     */
    public function test_password_change_clears_password_change_required_flag(): void
    {
        Sanctum::actingAs($this->productUploadAdmin);

        $response = $this->postJson('/api/v1/auth/change-password', [
            'current_password'      => 'TemporaryPassword123!',
            'password'              => 'NewSecurePrivatePassword88!',
            'password_confirmation' => 'NewSecurePrivatePassword88!',
        ]);

        $response->assertStatus(200);

        $this->productUploadAdmin->refresh();
        $this->assertFalse(
            (bool) $this->productUploadAdmin->password_change_required,
            "password_change_required flag must be false after changePassword"
        );
        $this->assertTrue(
            Hash::check('NewSecurePrivatePassword88!', $this->productUploadAdmin->password)
        );
    }

    /**
     * Test 5: Least privilege negative security checks (Product Upload cannot access unauthorized resources).
     */
    public function test_product_upload_admin_cannot_access_unauthorized_endpoints(): void
    {
        $this->productUploadAdmin->password_change_required = false;
        $this->productUploadAdmin->save();

        Sanctum::actingAs($this->productUploadAdmin);

        // A. Cannot view orders
        $orderRes = $this->getJson('/api/v1/admin/orders');
        $orderRes->assertStatus(403);

        // B. Cannot view financial analytics
        $analyticsRes = $this->getJson('/api/v1/admin/analytics/sales-profit');
        $analyticsRes->assertStatus(403);

        // C. Cannot inspect administrator accounts
        $adminRes = $this->getJson('/api/v1/admin/administrators');
        $adminRes->assertStatus(403);

        // D. Cannot create products (only view)
        $createProductRes = $this->postJson('/api/v1/products', [
            'name' => 'Unauthorized Product Test',
        ]);
        $createProductRes->assertStatus(403);

        // E. Cannot access RFQ management
        $rfqRes = $this->getJson('/api/v1/admin/rfqs');
        $rfqRes->assertStatus(403);
    }
}
