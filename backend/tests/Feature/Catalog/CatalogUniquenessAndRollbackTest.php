<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * CatalogUniquenessAndRollbackTest
 * Tests PostgreSQL functional uniqueness indexes for Brands and Categories,
 * optional category image handling, and non-destructive SEO migration rollback safety.
 */
class CatalogUniquenessAndRollbackTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);
    }

    public function test_brand_rejects_exact_case_different_and_whitespace_duplicates(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Create initial brand
        $res1 = $this->postJson('/api/v1/brands', [
            'name' => 'Nike Sports',
            'is_active' => true,
        ]);
        $res1->assertStatus(201);

        // 2. Exact duplicate -> 422
        $resExact = $this->postJson('/api/v1/brands', [
            'name' => 'Nike Sports',
            'is_active' => true,
        ]);
        $resExact->assertStatus(422);

        // 3. Case-different duplicate -> 422
        $resCase = $this->postJson('/api/v1/brands', [
            'name' => 'NIKE SPORTS',
            'is_active' => true,
        ]);
        $resCase->assertStatus(422);

        // 4. Whitespace duplicate -> 422
        $resSpace = $this->postJson('/api/v1/brands', [
            'name' => '   nike sports   ',
            'is_active' => true,
        ]);
        $resSpace->assertStatus(422);
    }

    public function test_category_rejects_duplicate_within_same_parent_scope(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Create root category
        $resRoot = $this->postJson('/api/v1/categories', [
            'name' => 'Outerwear',
            'is_active' => true,
        ]);
        $resRoot->assertStatus(201);
        $rootId = $resRoot->json('data.id');

        // 2. Duplicate root category -> 422
        $resDupRoot = $this->postJson('/api/v1/categories', [
            'name' => '  outerwear  ',
            'is_active' => true,
        ]);
        $resDupRoot->assertStatus(422);

        // 3. Create child category under Outerwear
        $resChild1 = $this->postJson('/api/v1/categories', [
            'name' => 'Jackets',
            'parent_id' => $rootId,
            'is_active' => true,
        ]);
        $resChild1->assertStatus(201);

        // 4. Duplicate child under same parent -> 422
        $resChildDup = $this->postJson('/api/v1/categories', [
            'name' => 'JACKETS',
            'parent_id' => $rootId,
            'is_active' => true,
        ]);
        $resChildDup->assertStatus(422);
    }

    public function test_category_allows_same_name_under_different_parents(): void
    {
        Sanctum::actingAs($this->admin);

        $parentMen = Category::factory()->create(['name' => 'Men Collection', 'slug' => 'men-collection']);
        $parentWomen = Category::factory()->create(['name' => 'Women Collection', 'slug' => 'women-collection']);

        // Create 'Accessories' under Men
        $resMenAcc = $this->postJson('/api/v1/categories', [
            'name' => 'Accessories',
            'parent_id' => $parentMen->id,
            'is_active' => true,
        ]);
        $resMenAcc->assertStatus(201);

        // Create 'Accessories' under Women -> Allowed because parent scopes differ!
        $resWomenAcc = $this->postJson('/api/v1/categories', [
            'name' => 'Accessories',
            'parent_id' => $parentWomen->id,
            'is_active' => true,
        ]);
        $resWomenAcc->assertStatus(201);
    }

    public function test_category_creation_with_null_image_succeeds(): void
    {
        Sanctum::actingAs($this->admin);

        $res = $this->postJson('/api/v1/categories', [
            'name' => 'No Image Category',
            'image' => null,
            'image_url' => null,
            'is_active' => true,
        ]);
        $res->assertStatus(201);
        $this->assertDatabaseHas('categories', [
            'id' => $res->json('data.id'),
            'image_url' => null,
        ]);
    }

    public function test_seo_migration_rollback_preserves_pre_existing_configuration(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        // Roll down first to clean state and test pre-existing behavior
        $migration->down();

        // Ensure pre-existing setting is clean
        DB::table('system_settings')->where('group', 'seo')->delete();

        // Scenario: Pre-seed a custom SEO setting before migration runs
        DB::table('system_settings')->insert([
            'key' => 'seo_meta_title',
            'value' => 'Pre-Existing Custom SEO Meta Title That Must Not Be Deleted',
            'type' => 'string',
            'group' => 'seo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Run migration up
        $migration->up();

        // Verify pre-existing title was preserved and not overwritten
        $this->assertEquals(
            'Pre-Existing Custom SEO Meta Title That Must Not Be Deleted',
            SystemSetting::get('seo_meta_title')
        );

        // Verify other keys were seeded
        $this->assertNotNull(SystemSetting::get('seo_canonical_domain'));

        // Run migration down (rollback)
        $migration->down();

        // Verify pre-existing title STILL EXISTS and was NOT deleted by rollback!
        $this->assertEquals(
            'Pre-Existing Custom SEO Meta Title That Must Not Be Deleted',
            SystemSetting::get('seo_meta_title')
        );

        // Verify migration-owned keys were cleanly removed
        $this->assertNull(SystemSetting::get('seo_canonical_domain'));

        // Re-run up to leave schema and data in clean migrated state
        $migration->up();
    }
}
