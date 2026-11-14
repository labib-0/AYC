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

    /**
     * Test A — Pre-existing SEO value remains unchanged on up() and survives down()
     */
    public function test_seo_migration_rollback_preserves_pre_existing_value(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        $migration->down();
        DB::table('system_settings')->where('group', 'seo')->delete();

        // Pre-seed a custom SEO setting before migration runs
        DB::table('system_settings')->insert([
            'key' => 'seo_meta_title',
            'value' => 'Pre-Existing Custom SEO Meta Title That Must Not Be Deleted',
            'type' => 'string',
            'group' => 'seo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $migration->up();

        // Verify pre-existing title was preserved and not overwritten by defaults
        $this->assertEquals(
            'Pre-Existing Custom SEO Meta Title That Must Not Be Deleted',
            SystemSetting::get('seo_meta_title')
        );

        // Verify other keys were seeded
        $this->assertNotNull(SystemSetting::get('seo_canonical_domain'));

        $migration->down();

        // Verify pre-existing title STILL EXISTS and was NOT deleted by rollback!
        $this->assertEquals(
            'Pre-Existing Custom SEO Meta Title That Must Not Be Deleted',
            SystemSetting::get('seo_meta_title')
        );

        // Verify migration-owned keys were cleanly removed
        $this->assertNull(SystemSetting::get('seo_canonical_domain'));

        $migration->up();
    }

    /**
     * Test B — Unchanged migration-created default is removed on down()
     */
    public function test_seo_migration_rollback_removes_unmodified_defaults(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        $migration->down();
        DB::table('system_settings')->where('group', 'seo')->delete();

        $migration->up();

        // Verify default value is present
        $this->assertEquals(
            'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh',
            SystemSetting::get('seo_meta_title')
        );

        $migration->down();

        // Since it was never edited, rollback removes it cleanly
        $this->assertNull(SystemSetting::get('seo_meta_title'));
        $this->assertNull(SystemSetting::get('seo_canonical_domain'));

        $migration->up();
    }

    /**
     * Test C — Migration-created SEO value modified later by administrator survives down()
     */
    public function test_seo_migration_rollback_preserves_admin_modified_settings(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        $migration->down();
        DB::table('system_settings')->where('group', 'seo')->delete();

        $migration->up();

        // Administrator edits setting after migration
        SystemSetting::set('seo_meta_title', 'Admin Custom Brand Title 2026', 'string', 'seo');

        $migration->down();

        // Administrator modified value MUST SURVIVE rollback
        $this->assertEquals(
            'Admin Custom Brand Title 2026',
            SystemSetting::get('seo_meta_title')
        );

        // Unmodified migration default must be removed
        $this->assertNull(SystemSetting::get('seo_canonical_domain'));

        $migration->up();
    }

    /**
     * Test D — Partially pre-existing settings: pre-existing and modified survive, unmodified defaults removed
     */
    public function test_seo_migration_rollback_handles_partially_pre_existing_settings(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        $migration->down();
        DB::table('system_settings')->where('group', 'seo')->delete();

        // Pre-seed only seo_og_title
        DB::table('system_settings')->insert([
            'key' => 'seo_og_title',
            'value' => 'Pre-Existing OG Title',
            'type' => 'string',
            'group' => 'seo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $migration->up();

        // Modify one of the newly created keys
        SystemSetting::set('seo_meta_title', 'Modified Meta Title', 'string', 'seo');

        $migration->down();

        // Pre-existing survives
        $this->assertEquals('Pre-Existing OG Title', SystemSetting::get('seo_og_title'));
        // Modified migration key survives
        $this->assertEquals('Modified Meta Title', SystemSetting::get('seo_meta_title'));
        // Unmodified migration default was removed
        $this->assertNull(SystemSetting::get('seo_canonical_domain'));

        $migration->up();
    }

    /**
     * Test E — Tracking integrity and non-interference with unrelated settings
     */
    public function test_seo_migration_tracking_integrity_and_isolation(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        // Unrelated setting
        DB::table('system_settings')->updateOrInsert(
            ['key' => 'site_unrelated_custom_key'],
            ['value' => 'KeepMeForever', 'type' => 'string', 'group' => 'general', 'created_at' => now(), 'updated_at' => now()]
        );

        $migration->up();
        $this->assertTrue(DB::table('system_settings')->where('key', '_migration_2026_11_14_000001_created_keys')->exists());

        $migration->down();

        // Tracking record removed
        $this->assertFalse(DB::table('system_settings')->where('key', '_migration_2026_11_14_000001_created_keys')->exists());
        // Unrelated setting intact
        $this->assertEquals('KeepMeForever', SystemSetting::get('site_unrelated_custom_key'));

        DB::table('system_settings')->where('key', 'site_unrelated_custom_key')->delete();
        $migration->up();
    }

    /**
     * Test F — Idempotent retries and safety on malformed/absent tracking data
     */
    public function test_seo_migration_idempotent_retries_and_malformed_tracking_safety(): void
    {
        $migration = require database_path('migrations/2026_11_14_000001_harden_catalog_uniqueness_and_seo.php');

        // Repeated up() calls without error
        $migration->up();
        $migration->up();

        // Corrupt tracking record to simulate corrupted JSON or partial write
        DB::table('system_settings')->updateOrInsert(
            ['key' => '_migration_2026_11_14_000001_created_keys'],
            ['value' => 'CORRUPTED_{{{NOT_JSON', 'type' => 'json', 'group' => 'system', 'created_at' => now(), 'updated_at' => now()]
        );

        // Down must not crash and must delete tracking record safely
        $migration->down();
        $this->assertFalse(DB::table('system_settings')->where('key', '_migration_2026_11_14_000001_created_keys')->exists());

        // Restore clean up state
        $migration->up();
    }
}
