<?php

namespace Tests\Feature\Admin;

use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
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
        $bodyEndSnippet = '<script>window.__footerWidget = true;</script>';

        $res = $this->putJson('/api/v1/admin/marketing/google-tags', [
            'head_code' => $headSnippet,
            'body_code' => $bodySnippet,
            'body_end_code' => $bodyEndSnippet,
        ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.head_code', $headSnippet)
            ->assertJsonPath('data.body_code', $bodySnippet)
            ->assertJsonPath('data.body_end_code', $bodyEndSnippet)
            ->assertJsonPath('data.is_body_end_configured', true);

        $this->assertEquals($headSnippet, SystemSetting::getGoogleTagHeadCode());
        $this->assertEquals($bodySnippet, SystemSetting::getGoogleTagBodyCode());
        $this->assertEquals($bodyEndSnippet, SystemSetting::getBodyEndScript());
    }

    public function test_global_og_image_can_be_uploaded_by_marketing_manager(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->marketingManager);

        $file = UploadedFile::fake()->image('global-og-banner.jpg', 1200, 630);

        $res = $this->postJson('/api/v1/admin/marketing/seo/og-image', [
            'image' => $file,
        ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.filename', 'global-og-banner.jpg')
            ->assertJsonPath('data.width', 1200)
            ->assertJsonPath('data.height', 630)
            ->assertJsonPath('data.is_default', false);

        $storedUrl = $res->json('data.url');
        $this->assertStringStartsWith('/storage/seo/global-og-', $storedUrl);
        $this->assertEquals($storedUrl, SystemSetting::get('seo_og_image'));

        $relativePath = substr($storedUrl, strlen('/storage/'));
        Storage::disk('public')->assertExists($relativePath);
    }

    public function test_global_og_image_upload_rejects_corrupted_or_non_image_file(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->marketingManager);

        $file = UploadedFile::fake()->create('malicious.txt', 50, 'text/plain');

        $res = $this->postJson('/api/v1/admin/marketing/seo/og-image', [
            'image' => $file,
        ]);

        $res->assertStatus(422)
            ->assertJsonValidationErrors(['image']);
    }

    public function test_global_og_image_can_be_removed_and_restores_default_fallback(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->marketingManager);

        // Upload custom image
        $file = UploadedFile::fake()->image('custom-global.png', 1200, 630);
        $uploadRes = $this->postJson('/api/v1/admin/marketing/seo/og-image', ['image' => $file]);
        $uploadRes->assertStatus(200);

        $storedUrl = $uploadRes->json('data.url');
        $relativePath = substr($storedUrl, strlen('/storage/'));
        Storage::disk('public')->assertExists($relativePath);

        // Remove custom image
        $deleteRes = $this->deleteJson('/api/v1/admin/marketing/seo/og-image');
        $deleteRes->assertStatus(200)
            ->assertJsonPath('data.url', '/og-image.jpg')
            ->assertJsonPath('data.is_default', true);

        $this->assertEquals('/og-image.jpg', SystemSetting::get('seo_og_image'));
        // Old custom file is pruned
        Storage::disk('public')->assertMissing($relativePath);
    }

    public function test_homepage_seo_settings_can_be_retrieved_and_saved_independently(): void
    {
        Sanctum::actingAs($this->marketingManager);

        // Initial default Global settings
        SystemSetting::set('seo_meta_title', 'Global Meta Title');
        SystemSetting::set('seo_meta_description', 'Global Meta Description');

        // Update Homepage SEO
        $res = $this->putJson('/api/v1/admin/marketing/homepage-seo', [
            'homepage_seo_meta_title' => 'Custom Homepage Title | AYC',
            'homepage_seo_meta_description' => 'Dedicated custom homepage description for search snippets.',
            'homepage_seo_og_title' => 'Social Homepage OG Title',
            'homepage_seo_og_description' => 'Social Homepage OG Description',
            'homepage_seo_canonical_url' => 'https://ayaanclothing.com',
            'homepage_seo_robots_index' => true,
        ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.homepage_seo_meta_title', 'Custom Homepage Title | AYC')
            ->assertJsonPath('data.resolved.title', 'Custom Homepage Title | AYC')
            ->assertJsonPath('data.resolved.og_title', 'Social Homepage OG Title')
            ->assertJsonPath('data.global_defaults.meta_title', 'Global Meta Title');

        // Verify global settings remain untouched
        $this->assertEquals('Global Meta Title', SystemSetting::get('seo_meta_title'));
        $this->assertEquals('Global Meta Description', SystemSetting::get('seo_meta_description'));
    }

    public function test_homepage_inherits_global_og_image_when_no_override_configured(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->marketingManager);

        // Set global image
        SystemSetting::set('seo_og_image', '/storage/seo/global-active.webp');
        SystemSetting::set('homepage_seo_og_image', null);

        $res = $this->getJson('/api/v1/admin/marketing/homepage-seo');

        $res->assertStatus(200)
            ->assertJsonPath('data.homepage_seo_og_image', null)
            ->assertJsonPath('data.resolved.og_image', '/storage/seo/global-active.webp')
            ->assertJsonPath('data.resolved.is_og_image_overridden', false)
            ->assertJsonPath('data.resolved.inherited_og_image', '/storage/seo/global-active.webp');
    }

    public function test_homepage_og_image_custom_override_can_be_uploaded_and_takes_precedence(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->marketingManager);

        SystemSetting::set('seo_og_image', '/storage/seo/global-default.jpg');

        $file = UploadedFile::fake()->image('homepage-special.png', 1200, 630);

        $uploadRes = $this->postJson('/api/v1/admin/marketing/homepage-seo/og-image', [
            'image' => $file,
        ]);

        $uploadRes->assertStatus(200)
            ->assertJsonPath('data.filename', 'homepage-special.png')
            ->assertJsonPath('data.is_overridden', true);

        $hpUrl = $uploadRes->json('data.url');
        $this->assertStringStartsWith('/storage/seo/homepage-og-', $hpUrl);

        $getRes = $this->getJson('/api/v1/admin/marketing/homepage-seo');
        $getRes->assertStatus(200)
            ->assertJsonPath('data.resolved.og_image', $hpUrl)
            ->assertJsonPath('data.resolved.is_og_image_overridden', true)
            ->assertJsonPath('data.resolved.inherited_og_image', '/storage/seo/global-default.jpg');
    }

    public function test_removing_homepage_og_image_override_restores_global_inheritance(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->marketingManager);

        SystemSetting::set('seo_og_image', '/storage/seo/global-default.jpg');
        SystemSetting::set('homepage_seo_og_image', '/storage/seo/homepage-og-to-delete.png');

        $deleteRes = $this->deleteJson('/api/v1/admin/marketing/homepage-seo/og-image');
        $deleteRes->assertStatus(200)
            ->assertJsonPath('data.is_overridden', false)
            ->assertJsonPath('data.url', '/storage/seo/global-default.jpg');

        $this->assertNull(SystemSetting::get('homepage_seo_og_image'));

        $getRes = $this->getJson('/api/v1/admin/marketing/homepage-seo');
        $getRes->assertStatus(200)
            ->assertJsonPath('data.resolved.og_image', '/storage/seo/global-default.jpg')
            ->assertJsonPath('data.resolved.is_og_image_overridden', false);
    }

    public function test_unauthorized_admin_cannot_upload_or_modify_seo_settings(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->unauthorizedAdmin);

        $file = UploadedFile::fake()->image('hack.jpg', 1200, 630);

        $this->postJson('/api/v1/admin/marketing/seo/og-image', ['image' => $file])->assertStatus(403);
        $this->deleteJson('/api/v1/admin/marketing/seo/og-image')->assertStatus(403);
        $this->putJson('/api/v1/admin/marketing/homepage-seo', ['homepage_seo_meta_title' => 'Hacked'])->assertStatus(403);
        $this->postJson('/api/v1/admin/marketing/homepage-seo/og-image', ['image' => $file])->assertStatus(403);
        $this->deleteJson('/api/v1/admin/marketing/homepage-seo/og-image')->assertStatus(403);
    }

    public function test_public_seo_endpoints_respect_global_indexing_restriction(): void
    {
        // Global indexing is false -> resolved robots_index MUST be false regardless of homepage
        SystemSetting::set('seo_robots_index', 'false', 'boolean');
        SystemSetting::set('homepage_seo_robots_index', 'true', 'boolean');

        $res = $this->getJson('/api/v1/seo/homepage');
        $res->assertStatus(200)
            ->assertJsonPath('data.robots_index', false);

        // Global indexing is true and homepage is true -> resolved robots_index is true
        SystemSetting::set('seo_robots_index', 'true', 'boolean');
        SystemSetting::set('homepage_seo_robots_index', 'true', 'boolean');

        $res = $this->getJson('/api/v1/seo/homepage');
        $res->assertStatus(200)
            ->assertJsonPath('data.robots_index', true);
    }
}
