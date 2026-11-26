<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShippingPricingPublishAndDraftResetTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $viewerAdmin;
    private Brand $brand;
    private Category $category;
    private Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->superAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->viewerAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => false,
            'email_verified_at' => now(),
        ]);
        $viewRole = Role::where('slug', 'product_upload')->first();
        if ($viewRole) {
            $this->viewerAdmin->rbacRoles()->attach($viewRole->id);
        }

        $this->brand = Brand::create(['name' => 'Ayaan Studio', 'slug' => 'ayaan-studio', 'is_active' => true]);
        $this->category = Category::create(['name' => 'Polos', 'slug' => 'polos', 'is_active' => true]);
        $this->warehouse = Warehouse::create(['name' => 'Hub 1', 'code' => 'HUB-1', 'is_active' => true]);
    }

    private function createPackagedDraft(array $overrides = []): Product
    {
        $p = Product::create(array_merge([
            'product_id' => 'AYC-DRF-' . random_int(100, 999),
            'name' => 'Draft Apparel Item',
            'slug' => 'draft-apparel-item-' . uniqid(),
            'sku' => 'AYN-DRF-' . strtoupper(uniqid()),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 8.00,
            'full_stock_price' => 7.00,
            'moq' => 20,
            'stock' => 400,
            'status' => 'draft',
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ], $overrides));

        $variant = ProductVariant::create([
            'product_id' => $p->id,
            'title' => 'Standard L',
            'size' => 'L',
            'stock' => $p->stock,
            'sku' => $p->sku . '-L',
            'is_active' => true,
        ]);

        Inventory::create([
            'product_id' => $p->id,
            'product_variant_id' => $variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => $p->stock,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $p->id,
            'package_quantity' => 20,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 10.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        return $p->fresh(['shippingPackageProfiles', 'shippingCountryRates']);
    }

    public function test_migration_000006_demotes_published_products_without_shipping_defaults_and_preserves_data(): void
    {
        $pubMissingBoth = $this->createPackagedDraft([
            'status' => 'published',
            'wholesale_price' => 14.50,
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ]);
        $pubMissingFob = $this->createPackagedDraft([
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => null,
        ]);
        $alreadyDraft = $this->createPackagedDraft([
            'status' => 'draft',
        ]);
        $trashedPublished = $this->createPackagedDraft([
            'status' => 'published',
        ]);
        $trashedPublished->delete();

        $completePublished = $this->createPackagedDraft([
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 0.80,
        ]);

        $migration = require database_path('migrations/2026_11_26_000006_demote_all_published_products_to_draft_for_shipping_pricing.php');
        $migration->up();

        $this->assertEquals('draft', $pubMissingBoth->fresh()->status);
        $this->assertNull($pubMissingBoth->fresh()->shipping_door_to_door_default_usd);
        $this->assertNull($pubMissingBoth->fresh()->shipping_fob_default_usd);
        $this->assertEquals(14.50, (float) $pubMissingBoth->fresh()->wholesale_price);
        $this->assertEquals(400, $pubMissingBoth->fresh()->stock);

        $this->assertEquals('draft', $pubMissingFob->fresh()->status);
        $this->assertEquals('draft', $alreadyDraft->fresh()->status);
        $this->assertEquals('published', $trashedPublished->fresh()->status); // soft-deleted untouched
        $this->assertEquals('published', $completePublished->fresh()->status); // already configured preserved

        // Re-running migration is safely idempotent
        $migration->up();
        $this->assertEquals('published', $completePublished->fresh()->status);
        $this->assertTrue(DB::table('activities')->where('action', 'product.shipping_pricing_draft_migration')->exists());
    }

    public function test_publish_validation_rejects_missing_defaults_allows_draft_and_bulk_publish(): void
    {
        Sanctum::actingAs($this->superAdmin);

        // 1. Draft creation with blank shipping pricing succeeds cleanly
        $draftCreate = $this->postJson('/api/v1/products', [
            'product_id' => 'AYC-NP-001',
            'name' => 'Incomplete Draft Hoodie',
            'slug' => 'incomplete-draft-hoodie',
            'sku' => 'AYN-NP-001',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 12.00,
            'standard_price' => 12.00,
            'full_stock_price' => 10.00,
            'moq' => 10,
            'status' => 'draft',
            'shipping_package_profiles' => [[
                'package_quantity' => 10,
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'gross_weight' => 8.0,
            ]],
        ]);
        $draftCreate->assertStatus(201)->assertJsonPath('data.status', 'draft');
        $draftId = $draftCreate->json('data.id');

        // 2. Attempting to publish with BOTH shipping defaults blank and no country overrides fails 422
        $this->putJson("/api/v1/products/{$draftId}", [
            'status' => 'published',
            'shipping_door_to_door_default_usd' => '',
            'shipping_fob_default_usd' => '',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['shipping_door_to_door_default_usd']);

        // 2b. Door-to-Door default ONLY (FOB null) succeeds under independent conditional shipping rules
        $this->putJson("/api/v1/products/{$draftId}", [
            'status' => 'published',
            'shipping_door_to_door_default_usd' => '2.50',
            'shipping_fob_default_usd' => null,
        ])->assertStatus(200)
            ->assertJsonPath('data.status', 'published');

        // 3. Negative default rejected
        $this->putJson("/api/v1/products/{$draftId}", [
            'status' => 'draft',
            'shipping_door_to_door_default_usd' => -1.00,
            'shipping_fob_default_usd' => 0.75,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['shipping_door_to_door_default_usd']);

        // 4. Bulk publish mixed products: 1 complete (explicit $0.00 allowed) + 1 incomplete draft
        $readyDraft = $this->createPackagedDraft([
            'shipping_door_to_door_default_usd' => 0.00,
            'shipping_fob_default_usd' => 0.00,
        ]);
        $incompleteDraft = $this->createPackagedDraft();

        // Unauthorized viewer gets 403 on bulk publish
        Sanctum::actingAs($this->viewerAdmin);
        $this->postJson('/api/v1/products/bulk-publish', [
            'product_ids' => [$readyDraft->id, $incompleteDraft->id],
        ])->assertStatus(403);

        Sanctum::actingAs($this->superAdmin);
        $bulkRes = $this->postJson('/api/v1/products/bulk-publish', [
            'product_ids' => [$readyDraft->id, $incompleteDraft->id],
        ]);
        $bulkRes->assertStatus(200)
            ->assertJsonPath('data.published_count', 1)
            ->assertJsonPath('data.failed_count', 1);

        $this->assertEquals('published', $readyDraft->fresh()->status);
        $this->assertEquals('draft', $incompleteDraft->fresh()->status);

        // 5. All-failing bulk publish returns 422 with detailed per-product reasons
        $allFail = $this->postJson('/api/v1/products/bulk-publish', [
            'product_ids' => [$incompleteDraft->id],
        ]);
        $allFail->assertStatus(422)
            ->assertJsonPath('data.published_count', 0)
            ->assertJsonPath('data.failed_count', 1);
    }
}
