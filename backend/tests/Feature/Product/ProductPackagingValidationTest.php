<?php

namespace Tests\Feature\Product;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Catalog\ProductPackagingValidationService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductPackagingValidationTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $limitedAdmin;
    private User $customer;
    private Brand $brand;
    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->superAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->limitedAdmin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => false,
        ]);

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create([
            'name' => 'Ayaan Packaging Test Brand',
            'slug' => 'ayaan-pkg-test-brand',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Outerwear',
            'slug' => 'outerwear',
            'is_active' => true,
        ]);
    }

    private function baseProductPayload(array $overrides = []): array
    {
        return array_merge([
            'product_id' => 'AYC-PKG-' . random_int(100, 999),
            'name' => 'Heavyweight Fleece Hoodie',
            'slug' => 'heavyweight-fleece-hoodie-' . uniqid(),
            'sku' => 'AYN-PKG-' . strtoupper(uniqid()),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'standard_price' => 12.50,
            'full_stock_price' => 11.00,
            'moq' => 20,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 0.90,
        ], $overrides);
    }

    public function test_publishing_rejected_without_carton_count_or_shipping_weight_or_neither(): void
    {
        Sanctum::actingAs($this->superAdmin);

        // 1. Neither carton count nor weight
        $resNeither = $this->postJson('/api/v1/products', $this->baseProductPayload());
        $resNeither->assertStatus(422)
            ->assertJsonValidationErrors(['carton_count', 'shipping_weight']);

        // 2. Weight present, missing carton_count (no profile)
        $resNoCarton = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'unit_weight_kg' => 0.45,
        ]));
        $resNoCarton->assertStatus(422)
            ->assertJsonValidationErrors(['carton_count']);

        // 3. Profile present with carton_count + dimensions, missing weight
        $resNoWeight = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 20,
                    'carton_count' => 2,
                    'carton_length' => 60,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                ],
            ],
        ]));
        $resNoWeight->assertStatus(422)
            ->assertJsonValidationErrors(['shipping_weight']);

        // 4. Draft saves freely even without packaging
        $resDraft = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'status' => 'draft',
        ]));
        $resDraft->assertStatus(201)
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.is_packaging_complete', false);

        // 5. Updating Draft -> Published without packaging is rejected and keeps Draft status
        $draftId = $resDraft->json('data.id');
        $resPublishAttempt = $this->putJson("/api/v1/products/{$draftId}", [
            'status' => 'published',
        ]);
        $resPublishAttempt->assertStatus(422);
        $this->assertDatabaseHas('products', [
            'id' => $draftId,
            'status' => 'draft',
        ]);
    }

    public function test_publishing_succeeds_with_valid_carton_count_dimensions_and_weight_either_unit_or_carton(): void
    {
        Sanctum::actingAs($this->superAdmin);

        // A. Using carton gross_weight
        $resGross = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'initial_stock' => 20,
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 20,
                    'carton_count' => 2,
                    'carton_length' => 60,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                    'gross_weight' => 14.5,
                    'weight_unit' => 'kg',
                ],
            ],
        ]));
        $resGross->assertStatus(201)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.is_packaging_complete', true);

        // B. Using piece-level unit_weight_kg with nullable profile gross_weight
        $resUnitWt = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'initial_stock' => 20,
            'unit_weight_kg' => 0.35,
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 20,
                    'carton_count' => 1,
                    'carton_length' => 60,
                    'carton_width' => 40,
                    'carton_height' => 30,
                    'dimension_unit' => 'cm',
                ],
            ],
        ]));
        $resUnitWt->assertStatus(201)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.is_packaging_complete', true);
    }

    public function test_invalid_zero_carton_dimensions_rejected_on_publish(): void
    {
        Sanctum::actingAs($this->superAdmin);

        $res = $this->postJson('/api/v1/products', $this->baseProductPayload([
            'unit_weight_kg' => 0.4,
            'shipping_package_profiles' => [
                [
                    'package_quantity' => 20,
                    'carton_count' => 1,
                    'carton_length' => 0,
                    'carton_width' => 40,
                    'carton_height' => 30,
                ],
            ],
        ]));
        $res->assertStatus(422);
    }

    public function test_soft_deleted_incomplete_product_restores_into_draft_status(): void
    {
        Sanctum::actingAs($this->superAdmin);

        $product = Product::create([
            'product_id' => 'AYC-DEL-101',
            'name' => 'Legacy Incomplete Deleted Product',
            'slug' => 'legacy-incomplete-deleted-product',
            'sku' => 'AYN-DEL-101',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 10.0,
            'full_stock_price' => 9.0,
            'moq' => 10,
            'status' => 'published',
        ]);
        $product->delete();

        $res = $this->postJson("/api/v1/products/{$product->id}/restore");
        $res->assertStatus(200)
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.is_packaging_complete', false);
    }

    public function test_global_packaging_defaults_60x40x30_and_admin_updates_with_rbac_and_existing_preservation(): void
    {
        // 1. Default seeded dimensions are 60 x 40 x 30 cm
        $this->assertEquals(60.0, SystemSetting::getDefaultCartonLengthCm());
        $this->assertEquals(40.0, SystemSetting::getDefaultCartonWidthCm());
        $this->assertEquals(30.0, SystemSetting::getDefaultCartonHeightCm());

        $publicRes = $this->getJson('/api/v1/settings/public');
        $publicRes->assertStatus(200)
            ->assertJsonPath('data.default_carton_length_cm', 60)
            ->assertJsonPath('data.default_carton_width_cm', 40)
            ->assertJsonPath('data.default_carton_height_cm', 30);

        // 2. Existing product with custom dimensions
        $existing = Product::create([
            'product_id' => 'AYC-CUS-501',
            'name' => 'Custom Box Jacket',
            'slug' => 'custom-box-jacket',
            'sku' => 'AYN-CUS-501',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 25.0,
            'full_stock_price' => 22.0,
            'unit_weight_kg' => 0.8,
            'moq' => 10,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $existing->id,
            'package_quantity' => 10,
            'carton_count' => 1,
            'carton_length' => 75.0,
            'carton_width' => 55.0,
            'carton_height' => 45.0,
            'dimension_unit' => 'cm',
            'gross_weight' => 8.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        // 3. Unauthorized users (customer & permissionless admin) cannot update defaults
        $this->actingAs($this->customer, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', ['default_carton_length_cm' => 80])
            ->assertStatus(403);

        $this->actingAs($this->limitedAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', ['default_carton_length_cm' => 80])
            ->assertStatus(403);

        // 4. Rejects zero/negative defaults
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', ['default_carton_length_cm' => 0])
            ->assertStatus(422);

        // 5. Super admin updates global defaults cleanly; existing product custom dims remain untouched
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/settings/shipping', [
                'default_carton_length_cm' => 65,
                'default_carton_width_cm' => 45,
                'default_carton_height_cm' => 35,
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.default_carton_length_cm', 65)
            ->assertJsonPath('data.default_carton_width_cm', 45)
            ->assertJsonPath('data.default_carton_height_cm', 35);

        $existing->refresh();
        $profile = $existing->shippingPackageProfiles()->first();
        $this->assertEquals(75.0, (float) $profile->carton_length);
        $this->assertEquals(55.0, (float) $profile->carton_width);
        $this->assertEquals(45.0, (float) $profile->carton_height);
    }

    public function test_admin_can_assign_internal_carrier_aramex_or_ups_without_changing_order_totals(): void
    {
        $order = Order::create([
            'order_number' => 'ORD-CARRIER-101',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'status' => 'confirmed',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 324.80,
            'shipping_cost' => 540.00,
            'total_amount' => 864.80,
            'shipping_delivery_mode' => 'door_to_door',
            'shipping_included_in_payable' => true,
            'shipping_method' => 'DOOR TO DOOR',
            'carrier' => 'Aramex / UPS (Export Operations Assigned)',
            'shipping_name' => 'Buyer One',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'New York',
            'shipping_postal_code' => '10001',
            'shipping_country_code' => 'US',
        ]);

        $res = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/orders/{$order->id}/carrier", [
                'carrier' => 'UPS Worldwide Expedited',
                'tracking_number' => '1Z999AA10123456784',
            ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.carrier', 'UPS Worldwide Expedited')
            ->assertJsonPath('data.tracking_number', '1Z999AA10123456784');

        $order->refresh();
        $this->assertEquals(540.00, (float) $order->shipping_cost);
        $this->assertEquals(864.80, (float) $order->total_amount);
    }

    public function test_multi_product_door_to_door_aggregates_total_weight_once_and_preserves_historical_fob_order(): void
    {
        // Two products with complete packaging:
        // p1: 10 pcs * 0.6 kg = 6.0 kg @ $8/pc = $80 goods
        // p2: 5 pcs * 0.4 kg = 2.0 kg @ $10/pc = $50 goods
        // Total shipment weight = 8.0 kg * $12/kg = $96.00 shipping calculated ONCE on total order
        $p1 = Product::create([
            'product_id' => 'AYC-MP-1',
            'name' => 'Multi Product One',
            'slug' => 'multi-product-one',
            'sku' => 'AYN-MP-1',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 8.00,
            'full_stock_price' => 7.00,
            'unit_weight_kg' => 0.60,
            'shipping_door_to_door_default_usd' => 7.20,
            'shipping_fob_default_usd' => 1.50,
            'moq' => 1,
            'stock' => 200,
            'status' => 'published',
        ]);
        ProductVariant::create([
            'product_id' => $p1->id,
            'title' => 'Standard M',
            'size' => 'M',
            'color_name' => 'Black',
            'stock' => 200,
            'sku' => 'AYN-MP-1-M',
            'is_active' => true,
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p1->id,
            'package_quantity' => 1,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 0.60,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $p2 = Product::create([
            'product_id' => 'AYC-MP-2',
            'name' => 'Multi Product Two',
            'slug' => 'multi-product-two',
            'sku' => 'AYN-MP-2',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 10.00,
            'full_stock_price' => 9.00,
            'unit_weight_kg' => 0.40,
            'shipping_door_to_door_default_usd' => 4.80,
            'shipping_fob_default_usd' => 1.20,
            'moq' => 1,
            'stock' => 200,
            'status' => 'published',
        ]);
        ProductVariant::create([
            'product_id' => $p2->id,
            'title' => 'Standard L',
            'size' => 'L',
            'color_name' => 'Navy',
            'stock' => 200,
            'sku' => 'AYN-MP-2-L',
            'is_active' => true,
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $p2->id,
            'package_quantity' => 1,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 0.40,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $orderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Multi SKU Importer',
            'shipping_address1' => '200 Port Rd',
            'shipping_city' => 'Hamburg',
            'shipping_postal_code' => '20095',
            'shipping_country_code' => 'DE',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
            'items' => [
                ['product_id' => $p1->id, 'quantity' => 10],
                ['product_id' => $p2->id, 'quantity' => 5],
            ],
        ]);
        $orderRes->assertStatus(201)
            ->assertJsonPath('data.shipping_delivery_mode', 'door_to_door')
            ->assertJsonPath('data.shipping_cost', 96)
            ->assertJsonPath('data.total_amount', 226);

        // Historical FOB order record remains queryable with its original delivery mode & totals intact
        $historicalFob = Order::create([
            'order_number' => 'ORD-HIST-FOB-01',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'status' => 'confirmed',
            'payment_status' => 'paid',
            'fulfillment_status' => 'shipped',
            'currency' => 'USD',
            'subtotal' => 500.00,
            'shipping_cost' => 0.00,
            'total_amount' => 500.00,
            'shipping_delivery_mode' => 'fob',
            'shipping_included_in_payable' => false,
            'shipping_method' => 'FOB (FREE ON BOARD)',
            'carrier' => 'Buyer Designated Freight Forwarder (FOB)',
            'shipping_name' => 'Legacy Buyer',
            'shipping_address1' => '1 Old Port',
            'shipping_city' => 'Rotterdam',
            'shipping_postal_code' => '3011',
            'shipping_country_code' => 'NL',
        ]);

        $showRes = $this->actingAs($this->customer, 'sanctum')->getJson("/api/v1/orders/{$historicalFob->id}");
        $showRes->assertStatus(200)
            ->assertJsonPath('data.shipping_delivery_mode', 'fob')
            ->assertJsonPath('data.shipping_method', 'FOB (FREE ON BOARD)')
            ->assertJsonPath('data.total_amount', 500);
    }

    public function test_migration_demotes_existing_incomplete_published_products_without_data_loss_and_preserves_valid_ones(): void
    {
        // Incomplete published product (weightless, no carton profile)
        $incomplete = Product::create([
            'product_id' => 'AYC-MIG-BAD',
            'name' => 'Legacy Weightless Tee',
            'slug' => 'legacy-weightless-tee',
            'sku' => 'AYN-MIG-BAD',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 4.50,
            'full_stock_price' => 4.00,
            'moq' => 10,
            'status' => 'published',
        ]);

        // Valid published product with complete packaging
        $complete = Product::create([
            'product_id' => 'AYC-MIG-OK',
            'name' => 'Complete Export Hoodie',
            'slug' => 'complete-export-hoodie',
            'sku' => 'AYN-MIG-OK',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 14.50,
            'full_stock_price' => 13.00,
            'unit_weight_kg' => 0.55,
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 1.00,
            'moq' => 10,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $complete->id,
            'package_quantity' => 10,
            'carton_count' => 1,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 5.5,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $migration = require base_path('database/migrations/2026_11_26_000001_add_packaging_defaults_and_demote_incomplete_published_products.php');
        $migration->up();

        $incomplete->refresh();
        $complete->refresh();

        $this->assertEquals('draft', $incomplete->status);
        $this->assertEquals('Legacy Weightless Tee', $incomplete->name);
        $this->assertEquals(4.50, (float) $incomplete->wholesale_price);
        $this->assertEquals('published', $complete->status);
    }
}
