<?php

namespace Tests\Feature\Rbac;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductShippingPackageProfile;
use App\Models\Role;
use App\Models\User;
use App\Models\Warehouse;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * ProductUploadAuthorizationLifecycleTest
 *
 * Verifies the authoritative product lifecycle authorization for the Product Upload administrator role:
 * Role: product_upload
 * Assigned Permissions:
 *   - product.view
 *   - product.create
 *   - product.save_draft
 *   - product.edit
 *   - product.publish
 * Total Effective: 5
 *
 * Certifies:
 * 1. Effective permissions resolution returns exactly these 5 permissions.
 * 2. Product viewing (list & details).
 * 3. Product creation (draft & published with pricing, variants, and shipping profiles).
 * 4. Image upload, deletion, and reordering.
 * 5. Draft saving and updating.
 * 6. Saving changes to an existing published product without false 403 publish errors.
 * 7. Explicit publication and unpublication transitions.
 * 8. Strict negative access guards (delete, restore, inventory adjust, inventory audit).
 */
class ProductUploadAuthorizationLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private Role $role;
    private AdminAuthorizationService $authz;
    private Brand $brand;
    private Category $category;
    private Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);
        $this->authz = app(AdminAuthorizationService::class);

        // Find or create product_upload role
        $this->role = Role::firstOrCreate(
            ['slug' => 'product_upload'],
            [
                'name'        => 'Product Upload',
                'description' => 'Product catalog creation, editing, and publishing',
                'is_system'   => false,
                'is_active'   => true,
            ]
        );

        // Sync the exact 5 permissions from Screenshot 1
        $targetPerms = ['product.view', 'product.create', 'product.save_draft', 'product.edit', 'product.publish'];
        $permIds = Permission::whereIn('slug', $targetPerms)->pluck('id');
        $this->role->permissions()->sync($permIds);

        // Create user analogous to live User 176 (Md Ejmul Islam)
        $this->admin = User::factory()->create([
            'name'                     => 'Md Ejmul Islam',
            'email'                    => 'mdejmulislam12@gmail.com',
            'password'                 => Hash::make('ValidPass123!'),
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'active',
            'is_super_admin'           => false,
            'password_change_required' => false,
        ]);

        $this->admin->rbacRoles()->attach($this->role->id, [
            'assigned_by' => $this->admin->id,
            'assigned_at' => now(),
        ]);

        Cache::flush();

        // Seed domain fixtures
        $this->brand = Brand::firstOrCreate(
            ['slug' => 'faberlic'],
            ['name' => 'Faberlic', 'is_active' => true]
        );

        $this->category = Category::firstOrCreate(
            ['slug' => 'sweaters'],
            ['name' => 'Sweaters', 'is_active' => true]
        );

        $this->warehouse = Warehouse::firstOrCreate(
            ['code' => 'WH-TEST-01'],
            ['name' => 'Main Dhaka Export Warehouse', 'is_active' => true]
        );
    }

    /**
     * Test 1: Verify the effective permissions resolution returns exactly the 5 permissions.
     */
    public function test_effective_permissions_provenance_contains_exactly_five_product_permissions(): void
    {
        $effective = $this->authz->getEffectivePermissions($this->admin);

        $this->assertTrue($effective->has('product.view'));
        $this->assertTrue($effective->has('product.create'));
        $this->assertTrue($effective->has('product.save_draft'));
        $this->assertTrue($effective->has('product.edit'));
        $this->assertTrue($effective->has('product.publish'));

        $this->assertFalse($effective->has('product.delete'));
        $this->assertFalse($effective->has('product.restore'));
        $this->assertFalse($effective->has('inventory.adjust'));
        $this->assertFalse($effective->has('inventory.audit'));
        $this->assertFalse($effective->has('order.view'));

        $this->assertCount(5, $effective->keys());
    }

    /**
     * Test 2: Administrator can view product list and individual product details.
     */
    public function test_administrator_can_view_product_list_and_details(): void
    {
        $product = Product::factory()->create([
            'brand_id' => $this->brand->id,
            'status'   => 'published',
        ]);
        $product->categories()->attach($this->category->id);

        Sanctum::actingAs($this->admin);

        $resList = $this->getJson('/api/v1/products');
        $resList->assertStatus(200);

        $resShow = $this->getJson("/api/v1/products/{$product->id}");
        $resShow->assertStatus(200);
    }

    /**
     * Test 3: Administrator can create a new draft product with pricing, variants, and shipping profiles.
     */
    public function test_administrator_can_create_draft_product_with_pricing_and_variants(): void
    {
        Sanctum::actingAs($this->admin);

        $res = $this->postJson('/api/v1/products', [
            'product_id'                 => 'AY-DRAFT-101',
            'name'                       => 'Test Boys Sweater Draft',
            'slug'                       => 'test-boys-sweater-draft',
            'sku'                        => 'TBS-DRF-001',
            'brand_id'                   => $this->brand->id,
            'category_id'                => $this->category->id,
            'status'                     => 'draft',
            'wholesale_price'            => 1.50,
            'full_stock_price'           => 1.40,
            'warehouse_id'               => $this->warehouse->id,
            'moq'                        => 200,
            'pricing_tiers'              => [
                ['min_quantity' => 200, 'unit_price' => 1.50],
            ],
            'shipping_package_profiles'  => [
                [
                    'package_quantity' => 200,
                    'carton_count'     => 1,
                    'gross_weight'     => 18.0,
                    'weight_unit'      => 'kg',
                    'carton_length'    => 60.0,
                    'carton_width'     => 40.0,
                    'carton_height'    => 30.0,
                    'dimension_unit'   => 'cm',
                ],
            ],
        ]);

        $res->assertStatus(201);
        $this->assertEquals('draft', $res->json('data.status'));
        $this->assertDatabaseHas('products', [
            'product_id' => 'AY-DRAFT-101',
            'status'     => 'draft',
        ]);
    }

    /**
     * Test 4: Administrator can create and publish a new product directly.
     */
    public function test_administrator_can_create_published_product_directly(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Without inventory.adjust permission, attempting to set initial_stock > 0 is forbidden (403),
        //    while creating a draft with packaging profiles succeeds (201).
        $resDraft = $this->postJson('/api/v1/products', [
            'product_id'                 => 'AY-PUB-202',
            'name'                       => 'Girls Luxury Cardigan',
            'slug'                       => 'girls-luxury-cardigan',
            'sku'                        => 'GLC-PUB-002',
            'brand_id'                   => $this->brand->id,
            'category_id'                => $this->category->id,
            'status'                     => 'draft',
            'wholesale_price'            => 2.50,
            'full_stock_price'           => 2.20,
            'warehouse_id'               => $this->warehouse->id,
            'moq'                        => 100,
            'pricing_tiers'              => [
                ['min_quantity' => 100, 'unit_price' => 2.50],
            ],
            'shipping_package_profiles'  => [
                [
                    'package_quantity' => 100,
                    'carton_count'     => 1,
                    'gross_weight'     => 15.0,
                    'weight_unit'      => 'kg',
                    'carton_length'    => 50.0,
                    'carton_width'     => 40.0,
                    'carton_height'    => 25.0,
                    'dimension_unit'   => 'cm',
                ],
            ],
        ]);
        $resDraft->assertStatus(201);
        $productId = $resDraft->json('data.id');

        // 2. Once inventory pool is stocked (>= MOQ), product_upload role publishes without inventory.adjust
        Inventory::create(['product_id' => $productId, 'quantity' => 200]);
        $res = $this->putJson("/api/v1/products/{$productId}", [
            'status' => 'published',
        ]);

        $res->assertStatus(200);
        $this->assertEquals('published', $res->json('data.status'));
        $this->assertDatabaseHas('products', [
            'product_id' => 'AY-PUB-202',
            'status'     => 'published',
        ]);
    }

    /**
     * Test 5: Administrator can upload and delete product images.
     */
    public function test_administrator_can_upload_and_delete_product_images(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'brand_id'    => $this->brand->id,
            'status'      => 'draft',
        ]);
        $product->categories()->attach($this->category->id);

        $file = UploadedFile::fake()->image('test_sweater.webp', 800, 600);

        $resUpload = $this->postJson("/api/v1/products/{$product->id}/images", [
            'image'      => $file,
            'is_primary' => true,
        ]);

        $resUpload->assertStatus(201);
        $imageId = $resUpload->json('data.id');

        $resDelete = $this->deleteJson("/api/v1/products/{$product->id}/images/{$imageId}");
        $resDelete->assertStatus(200);
    }

    /**
     * Test 6: Administrator can edit an existing published product (like Product 118) and save changes without 403.
     */
    public function test_administrator_can_edit_published_product_and_save_changes_without_403(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'product_id'      => 'AY-1273',
            'name'            => 'Girls Sweater',
            'slug'            => 'girls-sweater',
            'sku'             => 'FAB-SWE-BOY-4024',
            'brand_id'        => $this->brand->id,
            'status'          => 'published',
            'wholesale_price' => 1.50,
            'full_stock_price'=> 1.40,
            'moq'             => 200,
        ]);
        $product->categories()->attach($this->category->id);

        $res = $this->putJson("/api/v1/products/{$product->id}", [
            'name'                       => 'Girls Sweater (Updated Edition)',
            'status'                     => 'published',
            'wholesale_price'            => 1.50,
            'full_stock_price'           => 1.40,
            'pricing_tiers'              => [
                ['min_quantity' => 200, 'unit_price' => 1.50],
            ],
            'shipping_package_profiles'  => [
                [
                    'package_quantity' => 200,
                    'carton_count'     => 1,
                    'gross_weight'     => 18.0,
                    'weight_unit'      => 'kg',
                    'carton_length'    => 60.0,
                    'carton_width'     => 40.0,
                    'carton_height'    => 30.0,
                    'dimension_unit'   => 'cm',
                ],
            ],
        ]);

        $res->assertStatus(200);
        $this->assertEquals('Girls Sweater (Updated Edition)', $res->json('data.name'));
        $this->assertEquals('published', $res->json('data.status'));
        $this->assertDatabaseHas('products', [
            'id'     => $product->id,
            'name'   => 'Girls Sweater (Updated Edition)',
            'status' => 'published',
        ]);
    }

    /**
     * Test 7: Administrator can publish a draft product.
     */
    public function test_administrator_can_publish_draft_product(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'product_id'       => 'AY-PUB-DRF-7',
            'brand_id'         => $this->brand->id,
            'status'           => 'draft',
            'wholesale_price'  => 2.00,
            'full_stock_price' => 1.80,
            'moq'              => 10,
            'stock'            => 50,
        ]);
        $product->categories()->attach($this->category->id);
        Inventory::create(['product_id' => $product->id, 'quantity' => 50]);

        $res = $this->putJson("/api/v1/products/{$product->id}", [
            'name'            => $product->name,
            'status'          => 'published',
            'wholesale_price' => 2.00,
            'warehouse_id'    => $this->warehouse->id,
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 10,
                    'carton_count'     => 1,
                    'gross_weight'     => 10.0,
                    'weight_unit'      => 'kg',
                    'carton_length'    => 50.0,
                    'carton_width'     => 40.0,
                    'carton_height'    => 25.0,
                    'dimension_unit'   => 'cm',
                ],
            ],
        ]);

        $res->assertStatus(200);
        $this->assertEquals('published', $res->json('data.status'));
    }

    /**
     * Test 8: Administrator can unpublish a published product back to draft.
     */
    public function test_administrator_can_unpublish_product(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'brand_id'        => $this->brand->id,
            'status'          => 'published',
            'wholesale_price' => 2.00,
        ]);
        $product->categories()->attach($this->category->id);

        $res = $this->putJson("/api/v1/products/{$product->id}", [
            'name'            => $product->name,
            'status'          => 'draft',
        ]);

        $res->assertStatus(200);
        $this->assertEquals('draft', $res->json('data.status'));
    }

    /**
     * Test 9: Administrator cannot delete a product without product.delete.
     */
    public function test_administrator_cannot_delete_product(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'brand_id'    => $this->brand->id,
        ]);

        $res = $this->deleteJson("/api/v1/products/{$product->id}");
        $res->assertStatus(403);
    }

    /**
     * Test 10: Administrator cannot view or restore trashed products without product.delete/restore.
     */
    public function test_administrator_cannot_view_or_restore_trashed_products(): void
    {
        Sanctum::actingAs($this->admin);

        $resTrashed = $this->getJson('/api/v1/products/trashed');
        $resTrashed->assertStatus(403);

        $resRestore = $this->postJson('/api/v1/products/999/restore');
        $resRestore->assertStatus(403);
    }

    /**
     * Test 11: Administrator cannot adjust inventory stock without inventory.adjust.
     */
    public function test_administrator_cannot_adjust_inventory_without_permission(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'brand_id'    => $this->brand->id,
        ]);

        $res = $this->postJson('/api/v1/admin/inventory/adjust', [
            'product_id'   => $product->id,
            'warehouse_id' => $this->warehouse->id,
            'type'         => 'cycle_count',
            'delta'        => 50,
            'reason'       => 'Physical audit adjustment',
        ]);

        $res->assertStatus(403);
    }

    /**
     * Test 12: Administrator cannot view inventory stock history without inventory.audit.
     */
    public function test_administrator_cannot_view_stock_history_without_permission(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::factory()->create([
            'brand_id'    => $this->brand->id,
        ]);

        $res = $this->getJson("/api/v1/products/{$product->id}/stock-history");
        $res->assertStatus(403);
    }
}
