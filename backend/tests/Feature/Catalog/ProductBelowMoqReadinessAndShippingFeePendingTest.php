<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductShippingCountryRate;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductBelowMoqReadinessAndShippingFeePendingTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private Brand $brand;
    private Category $category;
    private Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
            'email_verified_at' => now(),
        ]);

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create([
            'name' => 'Nexa Basics',
            'slug' => 'nexa-basics-' . strtolower(Str::random(4)),
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Underwear',
            'slug' => 'underwear-' . strtolower(Str::random(4)),
            'is_active' => true,
        ]);

        $this->warehouse = Warehouse::create([
            'name' => 'Main Warehouse',
            'code' => 'WH-MAIN-' . strtoupper(Str::random(4)),
            'city' => 'Dhaka',
            'country_code' => 'BD',
            'is_active' => true,
        ]);
    }

    private function createProductWithStockAndPackaging(
        int $moq,
        int $variantInventoryQty,
        array $productOverrides = [],
        bool $withPackaging = true,
        ?int $staleProductsStockCol = null
    ): array {
        $rand = strtoupper(Str::random(6));
        $product = Product::create(array_merge([
            'product_id' => 'AYC-' . $rand,
            'name' => "Men's Brief {$rand}",
            'slug' => 'mens-brief-' . strtolower($rand),
            'sku' => 'NEX-UND-' . $rand,
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 4.50,
            'full_stock_price' => 4.00,
            'moq' => $moq,
            'stock' => $staleProductsStockCol ?? $variantInventoryQty,
            'status' => 'draft',
            'audience' => 'MEN',
        ], $productOverrides));

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'sku' => $product->sku . '-L',
            'title' => 'Black / L',
            'size' => 'L',
            'color' => 'Black',
            'stock' => $variantInventoryQty,
            'is_active' => true,
        ]);

        $inventory = Inventory::create([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'warehouse_id' => $this->warehouse->id,
            'quantity' => $variantInventoryQty,
        ]);

        if ($withPackaging) {
            ProductShippingPackageProfile::create([
                'product_id' => $product->id,
                'package_quantity' => max(1, $moq),
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'dimension_unit' => 'cm',
                'gross_weight' => 12.5,
                'weight_unit' => 'kg',
                'is_active' => true,
            ]);
        }

        return [
            'product' => $product->fresh(['variants.inventories', 'shippingPackageProfiles', 'shippingCountryRates']),
            'variant' => $variant,
            'inventory' => $inventory,
        ];
    }

    public function test_ayc44_draft_with_stale_stock_column_and_below_moq_inventory_is_not_ready_and_cannot_publish(): void
    {
        Sanctum::actingAs($this->admin);

        // Exact reproducer: stale products.stock=4598, authoritative variant inventory=100, MOQ=200, packaging complete
        ['product' => $draft] = $this->createProductWithStockAndPackaging(
            moq: 200,
            variantInventoryQty: 100,
            productOverrides: ['product_id' => 'AYC44'],
            withPackaging: true,
            staleProductsStockCol: 4598
        );

        // Stale direct non-variant row must not leak into variant product calculation, and stale products.stock must be ignored
        $showRes = $this->getJson("/api/v1/products/{$draft->id}?isAdmin=true");
        $showRes->assertStatus(200)
            ->assertJsonPath('data.available_stock', 100)
            ->assertJsonPath('data.moq', 200)
            ->assertJsonPath('data.is_packaging_complete', true)
            ->assertJsonPath('data.is_below_moq', true)
            ->assertJsonPath('data.is_ready_to_publish', false)
            ->assertJsonPath('data.publish_readiness.valid', false)
            ->assertJsonPath('data.publish_readiness.is_below_moq', true)
            ->assertJsonPath('data.publish_readiness.primary_blocker.code', 'below_moq')
            ->assertJsonPath('data.publish_readiness.primary_blocker.label', 'BELOW MOQ');

        // Direct publish via PUT fails cleanly with 422 and exact message
        $publishRes = $this->putJson("/api/v1/products/{$draft->id}", [
            'status' => 'published',
        ]);
        $publishRes->assertStatus(422)
            ->assertJsonPath(
                'message',
                'Cannot publish this product: available stock (100 pcs) is below the minimum order quantity (200 pcs).'
            )
            ->assertJsonValidationErrors(['stock', 'available_stock', 'moq']);

        $this->assertEquals('draft', $draft->fresh()->status);

        // Bulk publish also blocks AYC44 with exact reason
        $bulkRes = $this->postJson('/api/v1/products/bulk-publish', [
            'product_ids' => [$draft->id],
        ]);
        $bulkRes->assertStatus(422)
            ->assertJsonPath('data.published_count', 0)
            ->assertJsonPath('data.failed_count', 1)
            ->assertJsonPath(
                'data.failed.0.message',
                'Cannot publish this product: available stock (100 pcs) is below the minimum order quantity (200 pcs).'
            );
        $this->assertEquals('draft', $draft->fresh()->status);
    }

    public function test_below_moq_thresholds_block_strictly_below_and_allow_at_or_above_moq(): void
    {
        Sanctum::actingAs($this->admin);

        $cases = [
            ['moq' => 200, 'stock' => 199, 'shouldPublish' => false],
            ['moq' => 200, 'stock' => 200, 'shouldPublish' => true],
            ['moq' => 200, 'stock' => 250, 'shouldPublish' => true],
            ['moq' => 500, 'stock' => 300, 'shouldPublish' => false],
            ['moq' => 500, 'stock' => 0, 'shouldPublish' => false],
            ['moq' => 500, 'stock' => 500, 'shouldPublish' => true],
        ];

        foreach ($cases as $idx => $case) {
            ['product' => $draft] = $this->createProductWithStockAndPackaging(
                moq: $case['moq'],
                variantInventoryQty: $case['stock']
            );

            $res = $this->putJson("/api/v1/products/{$draft->id}", ['status' => 'published']);
            if ($case['shouldPublish']) {
                $res->assertStatus(200)
                    ->assertJsonPath('data.status', 'published')
                    ->assertJsonPath('data.is_below_moq', false)
                    ->assertJsonPath('data.is_ready_to_publish', true);
            } else {
                $res->assertStatus(422)
                    ->assertJsonPath(
                        'message',
                        "Cannot publish this product: available stock ({$case['stock']} pcs) is below the minimum order quantity ({$case['moq']} pcs)."
                    );
                $this->assertEquals('draft', $draft->fresh()->status, "Case {$idx} must stay draft");
            }
        }
    }

    public function test_direct_store_as_published_blocks_below_moq_and_allows_sufficient_stock_even_without_d2d(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Direct publish with 199 < 200 -> rejected 422, nothing stored
        $badPayload = [
            'product_id' => 'AYC-DIR-BAD',
            'name' => 'Direct Publish Below MOQ',
            'slug' => 'direct-publish-below-moq',
            'sku' => 'SKU-DIR-BAD',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 9.00,
            'full_stock_price' => 8.00,
            'moq' => 200,
            'initial_stock' => 199,
            'status' => 'published',
            'shipping_door_to_door_default_usd' => null,
            'shipping_package_profiles' => [[
                'package_quantity' => 200,
                'carton_count' => 1,
                'carton_length' => 60,
                'carton_width' => 40,
                'carton_height' => 30,
                'gross_weight' => 10.0,
            ]],
        ];

        $this->postJson('/api/v1/products', $badPayload)
            ->assertStatus(422)
            ->assertJsonPath(
                'message',
                'Cannot publish this product: available stock (199 pcs) is below the minimum order quantity (200 pcs).'
            );
        $this->assertDatabaseMissing('products', ['product_id' => 'AYC-DIR-BAD']);

        // 2. Increasing stock to 200 with Door-to-Door still null publishes cleanly (FOB is always available)
        $goodPayload = array_merge($badPayload, [
            'product_id' => 'AYC-DIR-OK',
            'name' => 'Direct Publish Meets MOQ',
            'slug' => 'direct-publish-meets-moq',
            'sku' => 'SKU-DIR-OK',
            'initial_stock' => 200,
        ]);

        $this->postJson('/api/v1/products', $goodPayload)
            ->assertStatus(201)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.is_below_moq', false)
            ->assertJsonPath('data.has_door_to_door_pricing', false)
            ->assertJsonPath('data.is_ready_to_publish', true);
    }

    public function test_combined_blockers_prioritize_missing_packaging_without_hiding_below_moq(): void
    {
        Sanctum::actingAs($this->admin);

        ['product' => $draft] = $this->createProductWithStockAndPackaging(
            moq: 200,
            variantInventoryQty: 50,
            withPackaging: false
        );

        $showRes = $this->getJson("/api/v1/products/{$draft->id}?isAdmin=true");
        $showRes->assertStatus(200)
            ->assertJsonPath('data.is_packaging_complete', false)
            ->assertJsonPath('data.is_below_moq', true)
            ->assertJsonPath('data.is_ready_to_publish', false)
            ->assertJsonPath('data.publish_readiness.primary_blocker.code', 'missing_packaging');

        $blockers = collect($showRes->json('data.publish_readiness.blockers'))->pluck('code')->all();
        $this->assertContains('missing_packaging', $blockers);
        $this->assertContains('below_moq', $blockers);

        $this->putJson("/api/v1/products/{$draft->id}", ['status' => 'published'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['carton_count', 'stock']);
    }

    public function test_inventory_drop_before_publish_blocks_draft_and_restore_demotes_below_moq_product(): void
    {
        Sanctum::actingAs($this->admin);

        // Start with 250 stock vs 200 MOQ
        ['product' => $draft, 'variant' => $variant] = $this->createProductWithStockAndPackaging(
            moq: 200,
            variantInventoryQty: 250
        );

        // Paid/confirmed order decrements 100 units, leaving 150 available < 200 MOQ
        $order = Order::factory()->create([
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'status' => 'processing',
            'payment_status' => 'paid',
            'order_number' => 'AYN-TST-' . strtoupper(Str::random(6)),
        ]);
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $draft->id,
            'product_variant_id' => $variant->id,
            'product_name' => $draft->name,
            'sku' => $variant->sku,
            'size' => 'L',
            'color' => 'Black',
            'quantity' => 100,
            'unit_price' => 4.50,
            'line_total' => 450.00,
        ]);
        $order->decrementInventory($this->admin->id, 'Order paid');

        $this->putJson("/api/v1/products/{$draft->id}", ['status' => 'published'])
            ->assertStatus(422)
            ->assertJsonPath(
                'message',
                'Cannot publish this product: available stock (150 pcs) is below the minimum order quantity (200 pcs).'
            );

        // Restore a soft-deleted published product whose stock fell below MOQ -> demotes cleanly to draft
        $publishedThenLow = Product::create([
            'product_id' => 'AYC-RST-1',
            'name' => 'Restore Demote Item',
            'slug' => 'restore-demote-item',
            'sku' => 'SKU-RST-1',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 10.00,
            'full_stock_price' => 9.00,
            'moq' => 200,
            'stock' => 40,
            'status' => 'published',
        ]);
        ProductShippingPackageProfile::create([
            'product_id' => $publishedThenLow->id,
            'package_quantity' => 200,
            'carton_count' => 1,
            'carton_length' => 50,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 8.0,
            'is_active' => true,
        ]);
        $publishedThenLow->delete();

        $this->postJson("/api/v1/products/{$publishedThenLow->id}/restore")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.is_below_moq', true);
    }

    public function test_already_published_product_below_moq_stays_published_warns_admin_and_blocks_moq_orders(): void
    {
        Sanctum::actingAs($this->admin);

        ['product' => $publishedLow, 'variant' => $variant] = $this->createProductWithStockAndPackaging(
            moq: 200,
            variantInventoryQty: 100,
            productOverrides: ['status' => 'published']
        );

        // Remains published (never silently unpublished) and exposes is_below_moq warning
        $this->getJson("/api/v1/products/{$publishedLow->id}?isAdmin=true")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.is_below_moq', true);

        // Non-MOQ metadata update (e.g. setting Door-to-Door rate) still works on already-published item
        $this->putJson("/api/v1/products/{$publishedLow->id}", [
            'shipping_door_to_door_default_usd' => 1.75,
        ])->assertStatus(200)
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.has_door_to_door_pricing', true);

        // Raising MOQ further above available stock while published is blocked
        $this->putJson("/api/v1/products/{$publishedLow->id}", [
            'moq' => 300,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['stock', 'moq']);

        // Storefront buyer cannot fulfill 200 MOQ when only 100 pcs exist (Cart + Order block)
        Sanctum::actingAs($this->customer);
        $this->postJson('/api/v1/cart', [
            'product_id' => $publishedLow->id,
            'product_variant_id' => $variant->id,
            'quantity' => 200,
            'shipping_method' => 'fob',
        ])->assertStatus(422)
            ->assertJsonPath('error_code', 'INSUFFICIENT_STOCK');

        $this->postJson('/api/v1/cart', [
            'product_id' => $publishedLow->id,
            'product_variant_id' => $variant->id,
            'quantity' => 50,
            'shipping_method' => 'fob',
        ])->assertStatus(422)
            ->assertJsonPath('error_code', 'BELOW_MOQ');
    }

    public function test_bulk_publish_partial_batch_publishes_eligible_and_reports_below_moq(): void
    {
        Sanctum::actingAs($this->admin);

        ['product' => $readyDraft] = $this->createProductWithStockAndPackaging(200, 200);
        ['product' => $belowMoqDraft] = $this->createProductWithStockAndPackaging(200, 199);

        $res = $this->postJson('/api/v1/products/bulk-publish', [
            'product_ids' => [$readyDraft->id, $belowMoqDraft->id],
        ]);

        $res->assertStatus(200)
            ->assertJsonPath('data.published_count', 1)
            ->assertJsonPath('data.failed_count', 1)
            ->assertJsonPath(
                'data.failed.0.message',
                'Cannot publish this product: available stock (199 pcs) is below the minimum order quantity (200 pcs).'
            );

        $this->assertEquals('published', $readyDraft->fresh()->status);
        $this->assertEquals('draft', $belowMoqDraft->fresh()->status);
    }

    public function test_shipping_fee_pending_kpi_count_filtering_combined_queries_and_live_updates(): void
    {
        Sanctum::actingAs($this->admin);

        // 1. Draft, NULL D2D, no country overrides -> PENDING
        ['product' => $pPendingDraft] = $this->createProductWithStockAndPackaging(50, 100, [
            'status' => 'draft',
            'audience' => 'MEN',
            'name' => 'Alpha Tee Pending Draft',
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => 1.50, // legacy FOB must still count as D2D PENDING
        ]);

        // 2. Published, NULL D2D, country row with door_to_door_price_usd=NULL + legacy FOB -> PENDING
        ['product' => $pPendingPubCountryNull] = $this->createProductWithStockAndPackaging(50, 100, [
            'status' => 'published',
            'audience' => 'WOMEN',
            'name' => 'Beta Hoodie Pending',
            'shipping_door_to_door_default_usd' => null,
        ]);
        DB::table('product_shipping_country_rates')->insert([
            'product_id' => $pPendingPubCountryNull->id,
            'country_code' => 'US',
            'door_to_door_price_usd' => null,
            'fob_price_usd' => 2.25,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // 3. Published, default D2D = 0.00 -> CONFIGURED (NOT Pending)
        ['product' => $pConfiguredZero] = $this->createProductWithStockAndPackaging(50, 100, [
            'status' => 'published',
            'audience' => 'MEN',
            'shipping_door_to_door_default_usd' => 0.00,
        ]);

        // 4. Draft, default NULL, country D2D = 0.00012500 -> CONFIGURED (NOT Pending)
        ['product' => $pConfiguredCountryOnly] = $this->createProductWithStockAndPackaging(50, 100, [
            'status' => 'draft',
            'audience' => 'WOMEN',
            'shipping_door_to_door_default_usd' => null,
        ]);
        ProductShippingCountryRate::create([
            'product_id' => $pConfiguredCountryOnly->id,
            'country_code' => 'GB',
            'door_to_door_price_usd' => 0.000125,
        ]);

        // 5. Soft-deleted pending product -> MUST be excluded from KPI & filter results
        ['product' => $pSoftDeletedPending] = $this->createProductWithStockAndPackaging(50, 100, [
            'status' => 'draft',
            'shipping_door_to_door_default_usd' => null,
        ]);
        $pSoftDeletedPending->delete();

        // Check statistics, index counts, and dashboard agree on 2 pending out of 4 non-deleted
        $this->getJson('/api/v1/products/statistics')
            ->assertStatus(200)
            ->assertJsonPath('data.total', 4)
            ->assertJsonPath('data.shipping_fee_pending', 2)
            ->assertJsonPath('data.shipping_fee_pending_products', 2);

        $this->getJson('/api/v1/admin/dashboard')
            ->assertStatus(200)
            ->assertJsonPath('data.shipping_fee_pending', 2)
            ->assertJsonPath('data.shipping_fee_pending_products', 2);

        // Filter: shipping_fee_status=pending returns exact 2 pending items and preserves global counts
        $pendingRes = $this->getJson('/api/v1/products?isAdmin=true&shipping_fee_status=pending');
        $pendingRes->assertStatus(200)
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.counts.total', 4)
            ->assertJsonPath('meta.counts.shipping_fee_pending', 2);
        $pendingIds = collect($pendingRes->json('data'))->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$pPendingDraft->id, $pPendingPubCountryNull->id], $pendingIds);

        // Filter: shipping_fee_status=configured returns exact 2 configured items
        $configuredRes = $this->getJson('/api/v1/products?isAdmin=true&shipping_fee_status=configured');
        $configuredRes->assertStatus(200)->assertJsonPath('meta.total', 2);
        $configuredIds = collect($configuredRes->json('data'))->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$pConfiguredZero->id, $pConfiguredCountryOnly->id], $configuredIds);

        // Combined filter: shipping_fee_status=pending + status=draft + audience=MEN + search
        $combinedRes = $this->getJson('/api/v1/products?isAdmin=true&shipping_fee_status=pending&status=draft&audience=MEN&search=Alpha');
        $combinedRes->assertStatus(200)
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('meta.counts.shipping_fee_pending', 2);
        $this->assertEquals([$pPendingDraft->id], collect($combinedRes->json('data'))->pluck('id')->all());

        // Pagination while filtered: per_page=1 page=2
        $pagedRes = $this->getJson('/api/v1/products?isAdmin=true&shipping_fee_status=pending&per_page=1&page=2');
        $pagedRes->assertStatus(200)
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.from', 2)
            ->assertJsonPath('meta.to', 2)
            ->assertJsonCount(1, 'data');

        // Invalid filter value rejected 422
        $this->getJson('/api/v1/products?isAdmin=true&shipping_fee_status=invalid')
            ->assertStatus(422);

        // Mutate pending product -> set Door-to-Door default = 0.00 -> decrements count to 1
        $this->putJson("/api/v1/products/{$pPendingDraft->id}", [
            'shipping_door_to_door_default_usd' => 0.00,
        ])->assertStatus(200);

        $this->getJson('/api/v1/products/statistics')
            ->assertStatus(200)
            ->assertJsonPath('data.shipping_fee_pending', 1);

        // Clear back to null -> increments count back to 2
        $this->putJson("/api/v1/products/{$pPendingDraft->id}", [
            'shipping_door_to_door_default_usd' => null,
        ])->assertStatus(200);

        $this->getJson('/api/v1/products/statistics')
            ->assertStatus(200)
            ->assertJsonPath('data.shipping_fee_pending', 2);
    }
}
