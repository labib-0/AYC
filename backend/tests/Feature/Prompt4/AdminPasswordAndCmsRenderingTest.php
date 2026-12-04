<?php

namespace Tests\Feature\Prompt4;

use App\Models\CmsPage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AdminPasswordAndCmsRenderingTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $ordinaryAdmin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
            'password' => Hash::make('SuperAdminInitialSecret123!'),
        ]);

        $this->ordinaryAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
            'password' => Hash::make('OrdinaryInitialSecret123!'),
        ]);
    }

    /**
     * Test admin edit modal: blank password preserves existing hash.
     */
    public function test_admin_update_blank_password_preserves_existing_password(): void
    {
        $oldHash = $this->ordinaryAdmin->password;

        $response = $this->actingAs($this->superAdmin, 'sanctum')->putJson("/api/v1/admin/users/{$this->ordinaryAdmin->id}", [
            'name' => 'Updated Staff Name',
            'password' => '',
            'password_confirmation' => '',
        ]);

        $response->assertOk();
        $this->assertEquals('Updated Staff Name', $this->ordinaryAdmin->fresh()->name);
        $this->assertEquals($oldHash, $this->ordinaryAdmin->fresh()->password, 'Blank password field must not alter existing hash');
    }

    /**
     * Test admin edit modal: non-empty password updates hash and revokes existing sessions.
     */
    public function test_admin_update_non_empty_password_updates_hash_and_revokes_tokens(): void
    {
        $token = $this->ordinaryAdmin->createToken('admin_device')->plainTextToken;
        $this->assertCount(1, $this->ordinaryAdmin->fresh()->tokens);

        $response = $this->actingAs($this->superAdmin, 'sanctum')->putJson("/api/v1/admin/users/{$this->ordinaryAdmin->id}", [
            'name' => 'Staff With New Password',
            'password' => 'NewRotatedSecret2026!',
            'password_confirmation' => 'NewRotatedSecret2026!',
        ]);

        $response->assertOk();
        $this->assertTrue(Hash::check('NewRotatedSecret2026!', $this->ordinaryAdmin->fresh()->password));
        // Tokens must be revoked
        $this->assertCount(0, $this->ordinaryAdmin->fresh()->tokens);
    }

    /**
     * Test ordinary admin cannot modify Super Admin or elevate access level.
     */
    public function test_ordinary_admin_cannot_modify_super_admin_or_elevate(): void
    {
        // 1. Ordinary admin trying to edit Super Admin -> 403 Forbidden
        $response = $this->actingAs($this->ordinaryAdmin, 'sanctum')->putJson("/api/v1/admin/users/{$this->superAdmin->id}", [
            'name' => 'Unauthorized Hijack',
            'password' => 'HackedSecret123!',
            'password_confirmation' => 'HackedSecret123!',
        ]);

        $response->assertStatus(403);

        // 2. Ordinary admin trying to elevate self to super_admin -> 403 Forbidden
        $elevateResponse = $this->actingAs($this->ordinaryAdmin, 'sanctum')->putJson("/api/v1/admin/users/{$this->ordinaryAdmin->id}", [
            'access_level' => 'super_admin',
        ]);

        $elevateResponse->assertStatus(403);
    }

    /**
     * Test CMS page rendering and alias support.
     */
    public function test_cms_page_rendering_and_block_aliases(): void
    {
        $page = CmsPage::create([
            'title' => 'Sustainable Sourcing 2026',
            'slug' => 'sustainable-sourcing',
            'status' => CmsPage::STATUS_PUBLISHED,
            'published_at' => now()->subDay(),
            'sections' => [
                [
                    'type' => 'hero_banner',
                    'title' => 'Organic Cotton Supply Chain',
                    'headline' => 'Organic Cotton Supply Chain',
                    'subtitle' => 'Zero landfill and 100% GOTS certified cotton from mill to garment.',
                    'description' => 'Zero landfill and 100% GOTS certified cotton from mill to garment.',
                    'heading_level' => 'h1',
                    'order' => 1,
                ],
                [
                    'type' => 'content_grid',
                    'title' => 'Factory Auditing Standards',
                    'heading_level' => 'h2',
                    'items' => [
                        ['title' => 'BSCI Certified', 'description' => 'Grade A compliance'],
                        ['title' => 'Sedex SMETA', 'description' => '4-Pillar audited'],
                    ],
                    'order' => 2,
                ],
            ],
        ]);

        // Query public storefront endpoint
        $response = $this->getJson("/api/v1/pages/{$page->slug}");
        $response->assertOk();

        $data = $response->json('data');
        $this->assertEquals('sustainable-sourcing', $data['slug']);
        $this->assertEquals('published', $data['status']);
        $this->assertCount(2, $data['sections']);

        $hero = $data['sections'][0];
        $this->assertEquals('hero_banner', $hero['type']);
        $this->assertEquals('Organic Cotton Supply Chain', $hero['data']['headline'] ?? $hero['data']['title']);
        $this->assertEquals('h1', $hero['data']['headingLevel'] ?? $hero['data']['heading_level']);
    }
}
