<?php

namespace Tests\Feature\Admin;

use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * MarketingRbacAndSeoTest
 * Tests granular RBAC authorization and global SEO management on /api/v1/admin/marketing/*
 */
class MarketingRbacAndSeoTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $marketingViewer;
    private User $marketingManager;
    private User $unauthorizedAdmin;
    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
        ]);

        $this->unauthorizedAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        // Setup marketing.view user
        $this->marketingViewer = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);
        $viewPerm = Permission::firstOrCreate(
            ['slug' => 'marketing.view'],
            ['name' => 'View Marketing & SEO', 'module' => 'Marketing', 'action' => 'marketing.view', 'description' => 'View marketing', 'requires' => [], 'is_system' => true]
        );
        $viewerRole = Role::create([
            'slug' => 'role_marketing_viewer',
            'name' => 'Marketing Viewer Role',
            'description' => 'Read-only marketing access',
            'is_system' => false,
        ]);
        $viewerRole->permissions()->attach($viewPerm->id);
        $this->marketingViewer->rbacRoles()->attach($viewerRole->id);

        // Setup marketing.manage user
        $this->marketingManager = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);
        $managePerm = Permission::firstOrCreate(
            ['slug' => 'marketing.manage'],
            ['name' => 'Manage Marketing & SEO', 'module' => 'Marketing', 'action' => 'marketing.manage', 'description' => 'Manage marketing', 'requires' => ['marketing.view'], 'is_system' => true]
        );
        $managerRole = Role::create([
            'slug' => 'role_marketing_manager',
            'name' => 'Marketing Manager Role',
            'description' => 'Full marketing write access',
            'is_system' => false,
        ]);
        $managerRole->permissions()->attach([$viewPerm->id, $managePerm->id]);
        $this->marketingManager->rbacRoles()->attach($managerRole->id);
    }

    public function test_unauthenticated_requests_are_rejected(): void
    {
        $this->getJson('/api/v1/admin/marketing/overview')->assertStatus(401);
        $this->getJson('/api/v1/admin/marketing/seo')->assertStatus(401);
        $this->putJson('/api/v1/admin/marketing/seo', [])->assertStatus(401);
        $this->getJson('/api/v1/admin/marketing/google-verification')->assertStatus(401);
        $this->putJson('/api/v1/admin/marketing/google-verification', [])->assertStatus(401);
        $this->getJson('/api/v1/admin/marketing/google-tags')->assertStatus(401);
        $this->putJson('/api/v1/admin/marketing/google-tags', [])->assertStatus(401);
    }

    public function test_customer_user_is_forbidden(): void
    {
        Sanctum::actingAs($this->customer);

        $this->getJson('/api/v1/admin/marketing/overview')->assertStatus(403);
        $this->getJson('/api/v1/admin/marketing/seo')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/seo', [])->assertStatus(403);
        $this->getJson('/api/v1/admin/marketing/google-verification')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/google-verification', [])->assertStatus(403);
        $this->getJson('/api/v1/admin/marketing/google-tags')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/google-tags', [])->assertStatus(403);
    }

    public function test_unauthorized_admin_without_marketing_permissions_is_forbidden(): void
    {
        Sanctum::actingAs($this->unauthorizedAdmin);

        $this->getJson('/api/v1/admin/marketing/overview')->assertStatus(403);
        $this->getJson('/api/v1/admin/marketing/seo')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/seo', [
            'seo_meta_title' => 'Test Title',
            'seo_meta_description' => 'Test Description',
            'seo_canonical_domain' => 'https://ayaanclothing.com',
        ])->assertStatus(403);
        $this->getJson('/api/v1/admin/marketing/google-verification')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/google-verification', ['google_search_console_verification' => 'test'])->assertStatus(403);
        $this->getJson('/api/v1/admin/marketing/google-tags')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/google-tags', ['head_code' => 'test'])->assertStatus(403);
    }

    public function test_super_admin_has_full_read_and_write_access(): void
    {
        Sanctum::actingAs($this->superAdmin);

        $resOverview = $this->getJson('/api/v1/admin/marketing/overview');
        $resOverview->assertStatus(200);
        $resOverview->assertJsonPath('status', 'success');
        $this->assertArrayHasKey('catalog_seo', $resOverview->json('data'));

        $resSeo = $this->getJson('/api/v1/admin/marketing/seo');
        $resSeo->assertStatus(200);
        $this->assertArrayHasKey('seo_meta_title', $resSeo->json('data'));

        $updateRes = $this->putJson('/api/v1/admin/marketing/seo', [
            'seo_meta_title' => 'Updated Super Admin Title',
            'seo_meta_description' => 'Updated description for testing Super Admin full access capability.',
            'seo_canonical_domain' => 'https://ayaanclothing.com',
            'seo_robots_index' => true,
        ]);
        $updateRes->assertStatus(200);
        $this->assertEquals('Updated Super Admin Title', SystemSetting::get('seo_meta_title'));
    }

    public function test_marketing_viewer_can_read_but_cannot_modify_settings(): void
    {
        Sanctum::actingAs($this->marketingViewer);

        // Read access allowed
        $this->getJson('/api/v1/admin/marketing/overview')->assertStatus(200);
        $this->getJson('/api/v1/admin/marketing/seo')->assertStatus(200);

        // Write access forbidden (403)
        $writeRes = $this->putJson('/api/v1/admin/marketing/seo', [
            'seo_meta_title' => 'Hacked Title By Viewer',
            'seo_meta_description' => 'This should be blocked by marketing.manage check.',
            'seo_canonical_domain' => 'https://ayaanclothing.com',
        ]);
        $writeRes->assertStatus(403);
    }

    public function test_marketing_manager_can_read_and_modify_settings(): void
    {
        Sanctum::actingAs($this->marketingManager);

        $this->getJson('/api/v1/admin/marketing/overview')->assertStatus(200);
        $this->getJson('/api/v1/admin/marketing/seo')->assertStatus(200);

        $writeRes = $this->putJson('/api/v1/admin/marketing/seo', [
            'seo_meta_title' => 'Marketing Manager Verified Title',
            'seo_meta_description' => 'Authoritative description set by authorized marketing manager account.',
            'seo_canonical_domain' => 'https://ayaanclothing.com',
            'seo_robots_index' => false,
            'google_search_console_verification' => 'gsc-token-12345',
        ]);
        $writeRes->assertStatus(200);
        $this->assertEquals('Marketing Manager Verified Title', SystemSetting::get('seo_meta_title'));
        $this->assertEquals('gsc-token-12345', SystemSetting::get('google_search_console_verification'));
    }

    public function test_invalid_canonical_domain_is_rejected(): void
    {
        Sanctum::actingAs($this->marketingManager);

        $res = $this->putJson('/api/v1/admin/marketing/seo', [
            'seo_meta_title' => 'Test',
            'seo_meta_description' => 'Test Description',
            'seo_canonical_domain' => 'javascript:alert(1)',
        ]);
        $res->assertStatus(422);
    }

    public function test_overview_returns_seo_only_without_active_coupons(): void
    {
        Sanctum::actingAs($this->marketingViewer);

        $res = $this->getJson('/api/v1/admin/marketing/overview');
        $res->assertStatus(200);

        // Catalog SEO must NOT contain active_coupons
        $catalogSeo = $res->json('data.catalog_seo');
        $this->assertArrayNotHasKey('active_coupons', $catalogSeo);
        $this->assertArrayHasKey('product_seo_percentage', $catalogSeo);
        $this->assertArrayHasKey('category_seo_percentage', $catalogSeo);

        // Indexing must contain tracking and verification indicators
        $indexing = $res->json('data.indexing');
        $this->assertArrayHasKey('google_tags_configured', $indexing);
        $this->assertArrayHasKey('google_verification_configured', $indexing);
    }

    public function test_marketing_viewer_can_read_google_verification_and_tags(): void
    {
        SystemSetting::setGoogleSearchConsoleVerification('viewer-read-token');
        SystemSetting::setGoogleTags('/* head */', '/* body */');

        Sanctum::actingAs($this->marketingViewer);

        $gscRes = $this->getJson('/api/v1/admin/marketing/google-verification');
        $gscRes->assertStatus(200)
            ->assertJsonPath('data.google_search_console_verification', 'viewer-read-token')
            ->assertJsonPath('data.is_configured', true);

        $tagsRes = $this->getJson('/api/v1/admin/marketing/google-tags');
        $tagsRes->assertStatus(200)
            ->assertJsonPath('data.head_code', '/* head */')
            ->assertJsonPath('data.body_code', '/* body */')
            ->assertJsonPath('data.is_head_configured', true)
            ->assertJsonPath('data.is_body_configured', true);
    }

    public function test_marketing_manager_can_update_google_verification_without_homepage_permission(): void
    {
        Sanctum::actingAs($this->marketingManager);

        $res = $this->putJson('/api/v1/admin/marketing/google-verification', [
            'google_search_console_verification' => '<meta name="google-site-verification" content="dedicated-mktg-token-99" />',
        ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.google_search_console_verification', 'dedicated-mktg-token-99');

        $this->assertEquals('dedicated-mktg-token-99', SystemSetting::getGoogleSearchConsoleVerification());
    }

    public function test_marketing_manager_cannot_update_google_tags_without_settings_edit(): void
    {
        Sanctum::actingAs($this->marketingManager);

        // Strict security invariant: Executable tracking snippets require settings.edit or super-admin!
        $res = $this->putJson('/api/v1/admin/marketing/google-tags', [
            'head_code' => '<script>alert("not-allowed")</script>',
        ]);

        $res->assertStatus(403);
    }

    public function test_super_admin_can_update_google_tags_via_marketing_endpoint(): void
    {
        Sanctum::actingAs($this->superAdmin);

        $headSnippet = '<!-- Global site tag -->';
        $bodySnippet = '<!-- Google Tag Manager Body -->';

        $res = $this->putJson('/api/v1/admin/marketing/google-tags', [
            'head_code' => $headSnippet,
            'body_code' => $bodySnippet,
        ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.head_code', $headSnippet)
            ->assertJsonPath('data.body_code', $bodySnippet);

        $this->assertEquals($headSnippet, SystemSetting::getGoogleTagHeadCode());
        $this->assertEquals($bodySnippet, SystemSetting::getGoogleTagBodyCode());
    }
}
