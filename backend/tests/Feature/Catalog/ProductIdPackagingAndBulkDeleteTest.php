<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\HomepageFeaturedProduct;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ProductIdPackagingAndBulkDeleteTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private User $limitedAdmin;
    private Brand $brand;
    private Category $category;
    private Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'name' => 'Super Admin',
            'email' => 'superadmin@ayaan.test',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->limitedAdmin = User::factory()->create([
            'name' => 'Editor User',
            'email' => 'editor@ayaan.test',
            'role' => 'admin',
            'is_super_admin' => false,
            'permissions' => ['product.view', 'product.edit'],
        ]);

        $this->customer = User::factory()->create([
            'name' => 'Buyer User',
            'email' => 'buyer@ayaan.test',
            'role' => 'customer',
        ]);

        $this->brand = Brand::create(['name' => 'Ayaan Studio', 'slug' => 'ayaan-studio']);
        $this->category = Category::create(['name' => 'Activewear', 'slug' => 'activewear']);
        $this->warehouse = Warehouse::create([
            'name' => 'Dhaka Main Warehouse',
            'code' => 'DH-01',
            'city' => 'Dhaka',
            'country_code' => 'BD',
            'is_active' => true,
        ]);
    }

    private function baseProductPayload(array $overrides = []): array
    {
        return array_merge([
            'product_id' => 'AYC-1140/24A',
            'name' => 'Ladies Performance Short Pant',
            'slug' => 'ladies-performance-short-pant',
            'sku' => 'AY-PERF-001',
            'wholesale_price' => 12.50,
            'full_stock_price' => 10.00,
            'moq' => 50,
            'warehouse_id' => $this->warehouse->id,
            'brand_id' => $this->brand->id,
            'category_ids' => [$this->category->id],
            'status' => 'draft',
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_sea_cargo_default_usd' => 0.85,
            'shipping_country_rates' => [
                ['country_code' => 'US', 'door_to_door_price_usd' => 3.20, 'sea_cargo_price_usd' => 1.10],
            ],
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'carton_count' => 2,
                    'carton_length' => 50,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 13.50,
                    'net_weight' => 13.50,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
            ],
        ], $overrides);
    }

    public function test_packaging_rejects_net_weight_greater_than_gross_weight_with_structured_errors(): void
    {
        $createRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload());
        $createRes->assertStatus(201);
        $productId = $createRes->json('data.id');

        // Reproduces real bug: admin updates gross_weight to 9 while existing net_weight was 13.5
        $failRes = $this->actingAs($this->admin, 'sanctum')->putJson("/api/v1/products/{$productId}", [
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'carton_count' => 2,
                    'carton_length' => 50,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 9,
                    'net_weight' => 13.5,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
            ],
        ]);

        $failRes->assertStatus(422)
            ->assertJsonValidationErrors(['packaging_profiles.0.net_weight', 'packaging_profiles.0.gross_weight']);
        $this->assertStringContainsString('cannot exceed gross weight', $failRes->json('message'));

        // DB record remains uncorrupted and shipping rates intact
        $profile = ProductShippingPackageProfile::where('product_id', $productId)->first();
        $this->assertEquals(13.5, (float) $profile->gross_weight);
        $this->assertEquals(13.5, (float) $profile->net_weight);
    }

    public function test_packaging_accepts_valid_weights_and_multiple_profiles_independently(): void
    {
        $createRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'carton_count' => 2,
                    'carton_length' => 50,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 9,
                    'net_weight' => 8.5,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
                [
                    'package_quantity' => 100,
                    'carton_count' => 4,
                    'carton_length' => 60,
                    'carton_width' => 45,
                    'carton_height' => 35,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 10,
                    'net_weight' => 14, // Invalid ONLY in Profile #2
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
            ],
        ]));

        $createRes->assertStatus(422)
            ->assertJsonValidationErrors(['packaging_profiles.1.net_weight', 'packaging_profiles.1.gross_weight'])
            ->assertJsonMissingValidationErrors(['packaging_profiles.0.net_weight']);
        $this->assertStringContainsString('Package profile #2', $createRes->json('message'));

        // Equal weights & valid profile #2 pass cleanly
        $okRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'carton_count' => 2,
                    'carton_length' => 50,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 9,
                    'net_weight' => 9,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
                [
                    'package_quantity' => 100,
                    'carton_count' => 4,
                    'carton_length' => 60,
                    'carton_width' => 45,
                    'carton_height' => 35,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 14,
                    'net_weight' => 12,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
            ],
        ]));

        $okRes->assertStatus(201);
        $this->assertCount(2, ProductShippingPackageProfile::where('product_id', $okRes->json('data.id'))->get());
    }

    public function test_packaging_allows_nullable_net_weight_and_rejects_non_positive_net_weight(): void
    {
        $badZero = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'carton_count' => 2,
                    'carton_length' => 50,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 9,
                    'net_weight' => 0,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
            ],
        ]));
        $badZero->assertStatus(422)->assertJsonValidationErrors(['packaging_profiles.0.net_weight']);

        $nullNet = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'AYC-2200/24B',
            'slug' => 'null-net-weight-product',
            'sku' => 'AY-NULLNET-01',
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 50,
                    'carton_count' => 2,
                    'carton_length' => 50,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 9,
                    'net_weight' => null,
                    'weight_unit' => 'kg',
                    'is_active' => true,
                ],
            ],
        ]));
        $nullNet->assertStatus(201);
    }

    public function test_manual_product_id_preserves_format_and_only_published_products_reserve_it(): void
    {
        // 1. Missing product_id on create is rejected (never auto-generated)
        $noPid = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => '',
        ]));
        $noPid->assertStatus(422)->assertJsonValidationErrors(['product_id']);

        // 2. Internal spaces rejected (not silently collapsed)
        $innerSpace = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'AYC 1140/24A',
        ]));
        $innerSpace->assertStatus(422)->assertJsonValidationErrors(['product_id']);

        // 3. Invalid symbols rejected
        $badChar = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'AYC_1140@24A',
        ]));
        $badChar->assertStatus(422)->assertJsonValidationErrors(['product_id']);

        // 4. Max length > 255 rejected
        $tooLong = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => str_repeat('A', 256),
        ]));
        $tooLong->assertStatus(422)->assertJsonValidationErrors(['product_id']);

        // 5. Valid format with slash & surrounding spaces trims cleanly and preserves exact value
        $ok = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => '  AYC-1140/24A  ',
        ]));
        $ok->assertStatus(201);
        $this->assertSame('AYC-1140/24A', $ok->json('data.product_id'));
        $createdId = $ok->json('data.id');

        // 6. Drafts may share a case-insensitive manual Product ID
        $dupCi = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'ayc-1140/24a',
            'slug' => 'another-product-slug',
            'sku' => 'AY-PERF-002',
        ]));
        $dupCi->assertStatus(201)->assertJsonPath('data.status', 'draft');

        // 7. Availability is prospective publication availability, ignoring every draft.
        $this->actingAs($this->admin, 'sanctum')->getJson('/api/v1/products/check-uniqueness?product_id=ayc-1140%2F24a')
            ->assertOk()->assertJsonPath('data.product_id.is_available', true);
        $published = Product::factory()->create(['product_id' => 'AYC-1140/24A', 'status' => 'published']);
        $checkTaken = $this->actingAs($this->admin, 'sanctum')->getJson('/api/v1/products/check-uniqueness?product_id=ayc-1140%2F24a');
        $checkTaken->assertStatus(200)
            ->assertJsonPath('data.product_id.is_available', false)
            ->assertJsonPath('data.product_id.conflict_scope', 'published');

        $checkSelf = $this->actingAs($this->admin, 'sanctum')->getJson("/api/v1/products/check-uniqueness?product_id=ayc-1140%2F24a&exclude_id={$published->id}");
        $checkSelf->assertStatus(200)
            ->assertJsonPath('data.product_id.is_available', true);

        // 8. Admin search by exact Product ID containing '/' finds product
        $searchRes = $this->actingAs($this->admin, 'sanctum')->getJson('/api/v1/products?is_admin=true&search=' . urlencode('AYC-1140/24A'));
        $searchRes->assertStatus(200);
        $this->assertSame(3, count($searchRes->json('data')));
        $this->assertContains((int) $createdId, collect($searchRes->json('data'))->pluck('id')->all());

        // 9. Explicit empty product_id on edit is rejected cleanly
        $clearEdit = $this->actingAs($this->admin, 'sanctum')->putJson("/api/v1/products/{$createdId}", [
            'product_id' => '',
        ]);
        $clearEdit->assertStatus(422)->assertJsonValidationErrors(['product_id']);
    }

    public function test_unauthenticated_bulk_delete_is_rejected(): void
    {
        $this->postJson('/api/v1/products/bulk-delete', ['product_ids' => [1]])
            ->assertStatus(401);
    }

    public function test_bulk_delete_rbac_validation_trash_preservation_and_restore(): void
    {
        $p1Res = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'AYC-BULK/01',
            'name' => 'Bulk Alpha Hoodie',
            'slug' => 'bulk-alpha-hoodie',
            'sku' => 'BLK-001',
            'stock' => 500,
        ]));
        $p1Res->assertStatus(201);
        $p1Id = (int) $p1Res->json('data.id');

        $p2Res = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'AYC-BULK/02',
            'name' => 'Bulk Beta Jogger',
            'slug' => 'bulk-beta-jogger',
            'sku' => 'BLK-002',
            'stock' => 250,
        ]));
        $p2Res->assertStatus(201);
        $p2Id = (int) $p2Res->json('data.id');

        // Verify store() seeded initial inventory record and preserve homepage/cart/order dependencies
        $this->assertTrue(Inventory::where('product_id', $p1Id)->exists());
        HomepageFeaturedProduct::create(['product_id' => $p1Id, 'sort_order' => 1, 'is_active' => true]);
        $cart = Cart::create(['user_id' => $this->customer->id]);
        CartItem::create(['cart_id' => $cart->id, 'product_id' => $p1Id, 'quantity' => 50, 'unit_price' => 12.50]);

        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'order_number' => 'ORD-BULK-001',
            'status' => 'processing',
            'total_amount' => 1250.00,
            'currency' => 'USD',
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $p1Id,
            'product_name' => 'Bulk Alpha Hoodie',
            'product_slug' => 'bulk-alpha-hoodie',
            'sku' => 'BLK-001',
            'quantity' => 100,
            'unit_price' => 12.50,
            'line_total' => 1250.00,
        ]);

        // Unauthorized checks (customer & editor without product.delete)
        $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/products/bulk-delete', ['product_ids' => [$p1Id]])->assertStatus(403);
        $this->actingAs($this->limitedAdmin, 'sanctum')->postJson('/api/v1/products/bulk-delete', ['product_ids' => [$p1Id]])->assertStatus(403);

        // Invalid empty / non-numeric IDs fail gracefully
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products/bulk-delete', ['product_ids' => []])->assertStatus(422);
        $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products/bulk-delete', ['product_ids' => ['abc']])->assertStatus(422);

        // Mixed valid + missing IDs cleanly deletes valid & reports failed missing item
        $bulkRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products/bulk-delete', [
            'product_ids' => [$p1Id, $p2Id, 9999999],
        ]);
        $bulkRes->assertStatus(200)
            ->assertJsonPath('data.deleted_count', 2)
            ->assertJsonPath('data.failed_count', 1);

        $this->assertSoftDeleted('products', ['id' => $p1Id]);
        $this->assertSoftDeleted('products', ['id' => $p2Id]);

        // Featured pin & active cart detached; historical order + shipping rates preserved
        $this->assertSame(0, HomepageFeaturedProduct::where('product_id', $p1Id)->count());
        $this->assertSame(0, CartItem::where('product_id', $p1Id)->count());
        $this->assertDatabaseHas('order_items', ['order_id' => $order->id, 'product_id' => $p1Id, 'quantity' => 100]);

        $trashedP1 = Product::withTrashed()->find($p1Id);
        $this->assertSame('AYC-BULK/01', $trashedP1->product_id);

        // Trashed Product IDs do not reserve publication identity and can be reused
        $reusePid = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products', $this->baseProductPayload([
            'product_id' => 'ayc-bulk/01',
            'slug' => 'fresh-slug-conflict',
            'sku' => 'FRESH-01',
        ]));
        $reusePid->assertStatus(201)->assertJsonPath('data.status', 'draft');

        // Restore p1 from Trash succeeds and recovers exact Product ID
        $restoreRes = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/products/{$p1Id}/restore");
        $restoreRes->assertStatus(200);
        $this->assertDatabaseHas('products', [
            'id' => $p1Id,
            'product_id' => 'AYC-BULK/01',
            'deleted_at' => null,
        ]);
    }

    public function test_pgsql_case_insensitive_partial_unique_index_prevents_published_duplicates(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('Case-insensitive partial unique index check applies to PostgreSQL.');
        }

        $p1 = Product::create([
            'brand_id' => $this->brand->id,
            'name' => 'DB Index One',
            'slug' => 'db-index-one',
            'sku' => 'IDX-001',
            'product_id' => 'AYC-INDEX/01',
            'wholesale_price' => 10,
            'moq' => 10,
            'status' => 'published',
        ]);
        $this->assertNotNull($p1->id);

        $this->expectException(\Illuminate\Database\QueryException::class);
        Product::create([
            'brand_id' => $this->brand->id,
            'name' => 'DB Index Two',
            'slug' => 'db-index-two',
            'sku' => 'IDX-002',
            'product_id' => 'ayc-index/01',
            'wholesale_price' => 10,
            'moq' => 10,
            'status' => 'published',
        ]);
    }
}
