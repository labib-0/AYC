<?php

namespace Tests\Feature\Catalog;

use App\Models\AdminInventoryAdjustment;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductShippingPackageProfile;
use App\Models\ProductVariant;
use App\Models\Role;
use App\Models\User;
use App\Services\Order\OrderCalculationService;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class ProductPublicationAndDeletionLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);
        Queue::fake();
        Cache::flush();
        Product::clearOfferSheetScheduledIds();
        $this->admin = User::factory()->create([
            'role' => User::ROLE_ADMIN, 'is_super_admin' => true, 'status' => 'active',
        ]);
        $this->travelTo(Carbon::parse('2030-01-02T12:00:00Z'));
    }

    protected function tearDown(): void
    {
        $this->travelBack();
        parent::tearDown();
    }

    private function readyProduct(array $attributes = []): Product
    {
        $product = Product::factory()->create(array_merge([
            'product_id' => 'LIFE-' . Str::upper(Str::random(12)),
            'status' => 'draft', 'wholesale_price' => 10, 'full_stock_price' => 8,
            'moq' => 10, 'stock' => 100, 'unit_weight_kg' => 0.2,
            'bulk_pricing_enabled' => false, 'is_hidden_from_storefront' => false,
        ], $attributes));
        ProductShippingPackageProfile::create([
            'product_id' => $product->id, 'package_quantity' => 10, 'carton_count' => 1,
            'carton_length' => 40, 'carton_width' => 30, 'carton_height' => 20,
            'dimension_unit' => 'cm', 'gross_weight' => 3, 'net_weight' => 2,
            'weight_unit' => 'kg', 'is_active' => true,
        ]);
        return $product;
    }

    private function administratorWith(array $permissions): User
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN, 'is_super_admin' => false, 'status' => 'active']);
        $role = Role::create([
            'name' => 'Lifecycle ' . Str::random(10), 'slug' => 'lifecycle-' . Str::lower(Str::random(12)),
            'is_system' => false, 'is_active' => true,
        ]);
        $role->permissions()->sync(Permission::whereIn('slug', $permissions)->pluck('id'));
        $admin->rbacRoles()->attach($role->id, ['assigned_by' => $this->admin->id, 'assigned_at' => now()]);
        Cache::flush();
        return $admin;
    }

    public function test_draft_create_and_update_can_share_an_id_with_drafts_and_published_products(): void
    {
        $this->readyProduct(['product_id' => 'SHARED/01', 'status' => 'published']);
        $this->actingAs($this->admin, 'sanctum');
        foreach (['DRAFT-ONE', 'DRAFT-TWO'] as $sku) {
            $this->postJson('/api/v1/products', [
                'product_id' => '  shared/01  ', 'name' => $sku, 'sku' => $sku, 'status' => 'draft',
            ])->assertCreated()->assertJsonPath('data.product_id', 'shared/01')->assertJsonPath('data.status', 'draft');
        }
        $draft = $this->readyProduct();
        $this->putJson("/api/v1/products/{$draft->id}", ['product_id' => 'SHARED/01', 'status' => 'draft'])
            ->assertOk()->assertJsonPath('data.product_id', 'SHARED/01');
        $this->assertSame(4, Product::whereRaw('LOWER(product_id) = ?', ['shared/01'])->count());
        $this->getJson('/api/v1/products/check-uniqueness?product_id=SHARED%2F01&exclude_id=SHARED%2F01')
            ->assertUnprocessable()->assertJsonValidationErrors('exclude_id');
    }

    public function test_publish_and_published_edits_reject_only_other_published_ids(): void
    {
        $one = $this->readyProduct(['product_id' => 'PUBLISH/01']);
        $two = $this->readyProduct(['product_id' => 'publish/01']);
        $other = $this->readyProduct(['product_id' => 'OTHER/01', 'status' => 'published']);
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson('/api/v1/products/check-uniqueness?product_id=PUBLISH%2F01')
            ->assertOk()->assertJsonPath('data.product_id.is_available', true);
        $this->putJson("/api/v1/products/{$one->id}", ['status' => 'published'])->assertOk();
        $this->putJson("/api/v1/products/{$two->id}", ['status' => 'published'])
            ->assertUnprocessable()->assertJsonValidationErrors('product_id');
        $this->putJson("/api/v1/products/{$one->id}", ['product_id' => 'other/01'])
            ->assertUnprocessable()->assertJsonValidationErrors('product_id');
        $this->getJson("/api/v1/products/check-uniqueness?product_id=PUBLISH%2F01&exclude_id={$one->id}")
            ->assertOk()->assertJsonPath('data.product_id.is_available', true);
        $this->assertSame('draft', $two->fresh()->status);
        $this->assertSame('PUBLISH/01', $one->fresh()->product_id);
        $this->assertSame('published', $other->fresh()->status);
    }

    public function test_omitted_create_status_keeps_publication_validation_and_publish_permission(): void
    {
        $payload = [
            'product_id' => 'IMPLICIT-PUBLISH', 'name' => 'Implicit Publish Product',
            'sku' => 'IMPLICIT-PUBLISH-SKU', 'wholesale_price' => 10,
            'moq' => 10, 'initial_stock' => 100,
        ];
        $this->actingAs($this->admin, 'sanctum');
        $this->postJson('/api/v1/products', $payload)
            ->assertUnprocessable()->assertJsonValidationErrors('full_stock_price');
        $this->postJson('/api/v1/products', array_merge($payload, ['full_stock_price' => 0]))
            ->assertUnprocessable()->assertJsonValidationErrors('full_stock_price');
        $creator = $this->administratorWith(['product.view', 'product.create', 'product.save_draft', 'inventory.adjust']);
        $this->actingAs($creator, 'sanctum');
        $this->postJson('/api/v1/products', array_merge($payload, ['full_stock_price' => 8]))->assertForbidden();
        $this->assertFalse(Product::where('product_id', 'IMPLICIT-PUBLISH')->exists());
        $this->postJson('/api/v1/products', array_merge($payload, ['status' => 'draft']))
            ->assertCreated()->assertJsonPath('data.status', 'draft');
    }

    public function test_unpriced_public_detail_preserves_price_redaction_until_its_deletion_cutoff(): void
    {
        $product = $this->readyProduct([
            'status' => 'published', 'wholesale_price' => null, 'full_stock_price' => null,
            'bulk_price' => null, 'cost_price' => 19.50, 'scheduled_deletion_date' => '2030-01-02',
        ]);
        $response = $this->getJson("/api/v1/products/{$product->id}")->assertOk()
            ->assertJsonPath('data.price', null)->assertJsonPath('data.has_valid_price', false);
        $this->assertArrayNotHasKey('cost_price', $response->json('data'));
        $this->assertArrayNotHasKey('product_id', $response->json('data'));
        $this->travelTo(Carbon::parse('2030-01-02T18:00:00Z'));
        $this->getJson("/api/v1/products/{$product->id}")->assertNotFound();
    }

    public function test_ambiguous_legacy_manual_id_routes_never_select_an_arbitrary_draft(): void
    {
        $draft = $this->readyProduct(['product_id' => 'LEGACY-REUSED']);
        $published = $this->readyProduct(['product_id' => 'LEGACY-REUSED', 'status' => 'published']);
        $this->getJson('/api/v1/products/LEGACY-REUSED/offer-sheet?status_only=1')
            ->assertOk()->assertJsonPath('data.product_id', $published->id);
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson('/api/v1/products/LEGACY-REUSED')->assertUnprocessable()->assertJsonValidationErrors('product_id');
        $this->putJson('/api/v1/products/LEGACY-REUSED', ['name' => 'Ambiguous Change'])
            ->assertUnprocessable()->assertJsonValidationErrors('product_id');
        $this->postJson('/api/v1/products/LEGACY-REUSED/mark-sold-out')
            ->assertUnprocessable()->assertJsonValidationErrors('product_id');
        $this->assertNotSame('Ambiguous Change', $draft->fresh()->name);
        $this->assertNotSame('Ambiguous Change', $published->fresh()->name);
        $this->putJson("/api/v1/products/{$draft->slug}", ['name' => 'Specific Draft'])
            ->assertOk()->assertJsonPath('data.id', $draft->id);
    }

    public function test_locked_updates_revalidate_timer_permission_and_publication_state(): void
    {
        $timerProduct = $this->readyProduct();
        $published = $this->readyProduct(['status' => 'published']);
        $editor = $this->administratorWith(['product.view', 'product.edit', 'product.save_draft']);
        $interleavedChanges = [
            $timerProduct->id => ['scheduled_deletion_date' => '2030-01-05'],
            $published->id => ['status' => 'draft'],
        ];
        // Interleave a committed-state change after the controller's initial read,
        // before it takes the row lock and applies its own write.
        Product::retrieved(function (Product $loaded) use (&$interleavedChanges): void {
            if (isset($interleavedChanges[$loaded->id])) {
                $change = $interleavedChanges[$loaded->id];
                unset($interleavedChanges[$loaded->id]);
                DB::table('products')->where('id', $loaded->id)->update($change);
            }
        });
        $this->actingAs($editor, 'sanctum');
        $this->putJson("/api/v1/products/{$timerProduct->id}", ['scheduled_deletion_date' => null])
            ->assertForbidden();
        $this->assertSame('2030-01-05', $timerProduct->fresh()->scheduled_deletion_date->toDateString());
        $this->putJson("/api/v1/products/{$published->id}", ['status' => 'published', 'name' => 'Stale Publish'])
            ->assertUnprocessable()->assertJsonValidationErrors('product');
        $this->assertSame('draft', $published->fresh()->status);
    }

    public function test_bulk_publication_selects_one_winner_and_reports_the_duplicate_without_server_error(): void
    {
        $one = $this->readyProduct(['product_id' => 'BULK/01']);
        $two = $this->readyProduct(['product_id' => 'bulk/01']);
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products/bulk-publish', ['product_ids' => [$one->id, $two->id]])
            ->assertOk()->assertJsonPath('data.published_count', 1)->assertJsonPath('data.failed_count', 1)
            ->assertJsonPath('data.failed.0.missing_fields.0', 'product_id');
        $this->assertSame('published', $one->fresh()->status);
        $this->assertSame('draft', $two->fresh()->status);
        $this->postJson('/api/v1/products/bulk-publish', ['product_ids' => [$two->id]])->assertUnprocessable();
    }

    public function test_bulk_publish_rechecks_trash_timer_and_readiness_after_locking_each_row(): void
    {
        $trashed = $this->readyProduct();
        $expired = $this->readyProduct();
        $unpriced = $this->readyProduct();
        $interleavedChanges = [
            $trashed->id => ['deleted_at' => now()],
            $expired->id => ['scheduled_deletion_date' => '2030-01-01'],
            $unpriced->id => ['wholesale_price' => null, 'full_stock_price' => null],
        ];
        Product::retrieved(function (Product $loaded) use (&$interleavedChanges): void {
            if (isset($interleavedChanges[$loaded->id])) {
                $change = $interleavedChanges[$loaded->id];
                unset($interleavedChanges[$loaded->id]);
                DB::table('products')->where('id', $loaded->id)->update($change);
            }
        });
        $response = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/products/bulk-publish', [
            'product_ids' => [$trashed->id, $expired->id, $unpriced->id],
        ])->assertUnprocessable()->assertJsonPath('data.published_count', 0)->assertJsonPath('data.failed_count', 3);
        $failures = collect($response->json('data.failed'))->keyBy('id');
        $this->assertContains('not_found', $failures[(string) $trashed->id]['missing_fields']);
        $this->assertContains('scheduled_deletion_date', $failures[(string) $expired->id]['missing_fields']);
        $this->assertContains('wholesale_price', $failures[(string) $unpriced->id]['missing_fields']);
        $this->assertSame(0, Product::withTrashed()->whereIn('id', [$trashed->id, $expired->id, $unpriced->id])->where('status', 'published')->count());
    }

    public function test_database_constraint_prevents_a_second_published_winner_without_reserving_drafts(): void
    {
        $one = $this->readyProduct(['product_id' => 'ATOMIC/01']);
        $two = $this->readyProduct(['product_id' => 'atomic/01']);
        DB::table('products')->where('id', $one->id)->update(['status' => 'published']);
        try {
            DB::transaction(fn () => DB::table('products')->where('id', $two->id)->update(['status' => 'published']));
            $this->fail('The database must reject two published normalized Product IDs.');
        } catch (QueryException $e) {
            $this->assertStringContainsString('products_published_product_id_ci_unique', $e->getMessage());
        }
        $this->assertSame('draft', $two->fresh()->status);
        DB::table('products')->where('id', $one->id)->update(['status' => 'draft']);
        DB::table('products')->where('id', $two->id)->update(['status' => 'published']);
        $this->assertSame('published', $two->fresh()->status);
    }

    public function test_dhaka_midnight_hides_warm_public_and_admin_catalogs_before_the_scheduler_runs(): void
    {
        $this->travelTo(Carbon::parse('2030-01-02T17:59:59Z'));
        $product = $this->readyProduct(['status' => 'published', 'name' => 'Midnight Lifecycle Shirt', 'scheduled_deletion_date' => '2030-01-02']);
        $detail = $this->getJson("/api/v1/products/{$product->slug}")->assertOk();
        $this->assertTrue(Carbon::parse($detail->json('data.scheduled_deletion_at'))->equalTo('2030-01-02T18:00:00Z'));
        $detail->assertJsonMissingPath('data.scheduled_deletion_date');
        $this->assertContains($product->id, collect($this->getJson('/api/v1/products/featured')->assertOk()->json('data'))->pluck('id')->all());
        $this->getJson('/api/v1/products')->assertOk();
        $this->travelTo(Carbon::parse('2030-01-02T18:00:00Z'));
        $this->assertFalse($product->fresh()->trashed(), 'This check must not depend on running the expiry worker.');
        $this->getJson("/api/v1/products/{$product->slug}")->assertNotFound();
        $this->assertNotContains($product->id, collect($this->getJson('/api/v1/products/featured')->assertOk()->json('data'))->pluck('id')->all());
        $this->assertNotContains($product->id, collect($this->getJson('/api/v1/products')->assertOk()->json('data'))->pluck('id')->all());
        $this->getJson('/api/v1/search/suggestions?q=Midnight')->assertOk()->assertJsonCount(0, 'data.products');
        $this->getJson("/api/v1/products/{$product->id}/shipping-rate")->assertNotFound();
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson("/api/v1/products/{$product->id}")->assertNotFound();
        $this->getJson('/api/v1/products')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/products/statistics')->assertOk()->assertJsonPath('data.total', 0);
    }

    public function test_schedule_accepts_date_only_uses_dhaka_today_and_requires_delete_permission_for_changes(): void
    {
        $this->travelTo(Carbon::parse('2030-01-02T18:00:00Z')); // 3 January in Dhaka
        $product = $this->readyProduct();
        $this->actingAs($this->admin, 'sanctum');
        foreach (['2030-01-02', '2030-01-03T23:59:59+06:00', '2030-02-30'] as $invalid) {
            $this->putJson("/api/v1/products/{$product->id}", ['scheduled_deletion_date' => $invalid])
                ->assertUnprocessable()->assertJsonValidationErrors('scheduled_deletion_date');
        }
        $response = $this->putJson("/api/v1/products/{$product->id}", ['scheduled_deletion_date' => '2030-01-03'])->assertOk();
        $this->assertTrue(Carbon::parse($response->json('data.scheduled_deletion_at'))->equalTo('2030-01-03T18:00:00Z'));
        $editor = $this->administratorWith(['product.view', 'product.edit', 'product.save_draft']);
        $this->actingAs($editor, 'sanctum');
        $this->putJson("/api/v1/products/{$product->id}", ['scheduled_deletion_date' => null])->assertForbidden();
        $this->putJson("/api/v1/products/{$product->id}", ['scheduled_deletion_date' => '2030-01-04'])->assertForbidden();
        $this->putJson("/api/v1/products/{$product->id}", ['scheduled_deletion_date' => '2030-01-03', 'name' => 'Updated Draft Name'])->assertOk();
        $this->actingAs($this->admin, 'sanctum')->putJson("/api/v1/products/{$product->id}", ['scheduled_deletion_date' => null])
            ->assertOk()->assertJsonPath('data.scheduled_deletion_date', null)->assertJsonPath('data.scheduled_deletion_at', null);
    }

    public function test_manual_and_timed_deletion_share_sixty_day_retention_and_expiry_is_idempotent(): void
    {
        $manual = $this->readyProduct();
        $timed = $this->readyProduct(['scheduled_deletion_date' => '2030-01-02']);
        $this->actingAs($this->admin, 'sanctum')->deleteJson("/api/v1/products/{$manual->id}")->assertOk();
        $this->assertTrue($manual->fresh()->trashRetentionDeadline()->equalTo(now()->addDays(60)));
        $this->artisan('products:expire')->assertExitCode(0);
        $this->assertFalse($timed->fresh()->trashed());
        $this->travelTo(Carbon::parse('2030-01-02T18:00:00Z'));
        $this->artisan('products:expire')->assertExitCode(0);
        $this->assertTrue($timed->fresh()->trashed());
        $deadline = $timed->fresh()->trashRetentionDeadline();
        $this->assertTrue($deadline->equalTo(now()->addDays(60)));
        $this->travel(1)->days();
        $this->artisan('products:expire')->assertExitCode(0);
        $this->assertTrue($timed->fresh()->trashRetentionDeadline()->equalTo($deadline));
    }

    public function test_restore_without_publish_permission_returns_draft_and_clears_timer(): void
    {
        $product = $this->readyProduct(['status' => 'published', 'scheduled_deletion_date' => '2030-01-10']);
        $product->delete();
        $restorer = $this->administratorWith(['product.view', 'product.restore']);
        $this->actingAs($restorer, 'sanctum')->postJson("/api/v1/products/{$product->id}/restore")
            ->assertOk()->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.scheduled_deletion_date', null)->assertJsonPath('data.trash_expires_at', null);
        $this->assertFalse($product->fresh()->trashed());
    }

    public function test_restore_as_draft_can_share_an_id_with_a_new_published_product(): void
    {
        $original = $this->readyProduct(['status' => 'published', 'product_id' => 'RESTORE/01']);
        $original->delete();
        $holder = $this->readyProduct(['status' => 'published', 'product_id' => 'restore/01']);
        $this->actingAs($this->admin, 'sanctum');
        $trash = $this->getJson('/api/v1/products/trashed')->assertOk();
        $trash->assertJsonPath('data.data.0.has_conflict', false);
        $this->postJson("/api/v1/products/{$original->id}/restore")->assertOk()->assertJsonPath('data.status', 'draft');
        $this->assertSame('published', $holder->fresh()->status);
        $this->assertSame('RESTORE/01', $original->fresh()->product_id);
    }

    public function test_publication_reclaims_an_expired_id_even_when_cron_has_not_run(): void
    {
        $expired = $this->readyProduct(['status' => 'published', 'product_id' => 'EXPIRE/01', 'scheduled_deletion_date' => '2030-01-01']);
        $draft = $this->readyProduct(['product_id' => 'expire/01']);
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson('/api/v1/products/check-uniqueness?product_id=EXPIRE%2F01')
            ->assertOk()->assertJsonPath('data.product_id.is_available', true);
        $this->putJson("/api/v1/products/{$draft->id}", ['status' => 'published'])->assertOk();
        $this->assertTrue($expired->fresh()->trashed());
        $this->assertSame('published', $draft->fresh()->status);
        $this->assertTrue($expired->fresh()->trashRetentionDeadline()->equalTo(now()->addDays(60)));
    }

    public function test_purge_waits_sixty_days_then_preserves_order_and_inventory_history_and_media(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('products/lifecycle-history.png', 'historical-image');
        $product = $this->readyProduct(['sku' => 'HISTORY-SKU', 'product_id' => 'HISTORY/01']);
        ProductImage::create(['product_id' => $product->id, 'image_url' => '/storage/products/lifecycle-history.png']);
        $variant = ProductVariant::create(['product_id' => $product->id, 'sku' => 'HISTORY-VARIANT', 'title' => 'Navy M', 'size' => 'M', 'color' => 'Navy', 'stock' => 20]);
        $inventory = Inventory::create(['product_id' => $product->id, 'product_variant_id' => $variant->id, 'quantity' => 20]);
        $adjustment = AdminInventoryAdjustment::create([
            'inventory_id' => $inventory->id, 'admin_user_id' => $this->admin->id,
            'previous_quantity' => 10, 'adjustment_amount' => 10, 'resulting_quantity' => 20, 'reason' => 'Historical stock receipt',
        ]);
        $this->assertSame('HISTORY-SKU', $adjustment->product_snapshot['sku']);
        // Exercise repair for imports that bypass model snapshot creation.
        DB::table('admin_inventory_adjustments')->where('id', $adjustment->id)->update(['product_snapshot' => null]);
        $order = Order::factory()->create(['status' => 'delivered', 'total_amount' => 50, 'currency' => 'USD']);
        $item = OrderItem::create([
            'order_id' => $order->id, 'product_id' => $product->id, 'product_variant_id' => $variant->id,
            'product_name' => $product->name, 'sku' => 'HISTORY-SKU', 'quantity' => 5,
            'unit_price' => 10, 'line_total' => 50, 'product_image_url' => '/storage/products/lifecycle-history.png',
        ]);
        $this->actingAs($this->admin, 'sanctum')->deleteJson("/api/v1/products/{$product->id}")->assertOk();
        $deadline = $product->fresh()->trashRetentionDeadline();
        $this->travelTo($deadline->subSecond());
        $this->artisan('products:purge-trash')->assertExitCode(0);
        $this->assertTrue(Product::withTrashed()->whereKey($product->id)->exists());
        $this->travelTo($deadline);
        $this->getJson('/api/v1/products/trashed')->assertOk()->assertJsonCount(0, 'data.data');
        $this->postJson("/api/v1/products/{$product->id}/restore")->assertStatus(410);
        $this->artisan('products:purge-trash')->assertExitCode(0);
        $this->assertDatabaseMissing('products', ['id' => $product->id]);
        $this->assertDatabaseMissing('product_variants', ['id' => $variant->id]);
        $this->assertDatabaseMissing('inventories', ['id' => $inventory->id]);
        $item->refresh();
        $this->assertNull($item->product_id);
        $this->assertNull($item->product_variant_id);
        $this->assertSame('HISTORY-SKU', $item->sku);
        $this->assertSame(5, $item->quantity);
        $this->assertSame('50.00', $item->line_total);
        $this->assertDatabaseHas('orders', ['id' => $order->id, 'total_amount' => 50]);
        $adjustment->refresh();
        $this->assertNull($adjustment->inventory_id);
        $this->assertSame($this->admin->id, $adjustment->admin_user_id);
        $this->assertSame([10, 10, 20], [$adjustment->previous_quantity, $adjustment->adjustment_amount, $adjustment->resulting_quantity]);
        $this->assertSame($product->id, $adjustment->product_snapshot['product_id']);
        $this->assertSame('HISTORY/01', $adjustment->product_snapshot['manual_product_id']);
        $this->assertSame('HISTORY-SKU', $adjustment->product_snapshot['sku']);
        $this->assertSame('HISTORY-VARIANT', $adjustment->product_snapshot['variant_sku']);
        Storage::disk('public')->assertExists('products/lifecycle-history.png');
        $this->getJson("/api/v1/admin/inventory/products/{$product->id}/history")->assertOk()->assertJsonPath('data.0.id', $adjustment->id);
    }

    public function test_bulk_query_soft_delete_uses_deleted_at_as_a_safe_retention_fallback(): void
    {
        $product = $this->readyProduct();
        Product::whereKey($product->id)->delete(); // Query deletes do not fire model events.
        $this->assertNull($product->fresh()->trash_expires_at);
        $this->travel(59)->days();
        $this->artisan('products:purge-trash')->assertExitCode(0);
        $this->assertTrue(Product::withTrashed()->whereKey($product->id)->exists());
        $this->travel(1)->days();
        $this->artisan('products:purge-trash')->assertExitCode(0);
        $this->assertDatabaseMissing('products', ['id' => $product->id]);
    }

    public function test_expired_product_cannot_be_added_to_cart_or_repriced_for_checkout(): void
    {
        $product = $this->readyProduct(['status' => 'published', 'scheduled_deletion_date' => '2030-01-01']);
        $customer = User::factory()->create(['role' => User::ROLE_CUSTOMER]);
        $this->actingAs($customer, 'sanctum')->postJson('/api/v1/cart/items', ['product_id' => $product->id, 'quantity' => 10])
            ->assertUnprocessable();
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('currently unavailable');
        app(OrderCalculationService::class)->calculate([['product_id' => $product->id, 'quantity' => 10]]);
    }

    public function test_upgrade_gives_existing_trash_a_fresh_grace_period_and_backfills_stock_history(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('The production upgrade is verified against PostgreSQL.');
        }
        $product = $this->readyProduct(['sku' => 'LEGACY-HISTORY', 'product_id' => 'LEGACY/01']);
        $variant = ProductVariant::create(['product_id' => $product->id, 'sku' => 'LEGACY-VARIANT', 'title' => 'Legacy Blue', 'stock' => 20]);
        $inventory = Inventory::create(['product_id' => $product->id, 'product_variant_id' => $variant->id, 'quantity' => 20]);
        $adjustment = AdminInventoryAdjustment::create([
            'inventory_id' => $inventory->id, 'admin_user_id' => $this->admin->id,
            'previous_quantity' => 10, 'adjustment_amount' => 10, 'resulting_quantity' => 20, 'reason' => 'Legacy receipt',
        ]);
        $product->delete();
        $originalDeletedAt = now()->subDays(365);
        DB::table('products')->where('id', $product->id)->update(['deleted_at' => $originalDeletedAt]);

        // Recreate the pre-upgrade schema inside this isolated test transaction.
        DB::statement('DROP INDEX products_published_product_id_ci_unique');
        DB::statement('DROP INDEX products_scheduled_deletion_date_idx');
        DB::statement('DROP INDEX products_trash_expires_at_idx');
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['scheduled_deletion_date', 'trash_expires_at']);
            $table->unique('product_id');
        });
        DB::statement("CREATE UNIQUE INDEX products_active_product_id_ci_unique ON products (LOWER(TRIM(product_id)))
            WHERE deleted_at IS NULL AND product_id IS NOT NULL AND TRIM(product_id) <> ''");
        Schema::table('admin_inventory_adjustments', function (Blueprint $table) {
            $table->dropForeign(['inventory_id']);
            $table->dropColumn('product_snapshot');
            $table->unsignedBigInteger('inventory_id')->nullable(false)->change();
            $table->foreign('inventory_id')->references('id')->on('inventories')->cascadeOnDelete();
        });

        $migration = require database_path('migrations/2026_12_06_000001_product_publication_and_deletion_lifecycle.php');
        $migration->up();
        $product = Product::withTrashed()->findOrFail($product->id);
        $this->assertTrue($product->deleted_at->equalTo($originalDeletedAt));
        $this->assertTrue($product->trashRetentionDeadline()->equalTo(now()->addDays(60)));
        $adjustment->refresh();
        $this->assertSame('LEGACY/01', $adjustment->product_snapshot['manual_product_id']);
        $this->assertSame('LEGACY-HISTORY', $adjustment->product_snapshot['sku']);
        $this->assertSame('LEGACY-VARIANT', $adjustment->product_snapshot['variant_sku']);
        $this->assertSame([10, 10, 20], [$adjustment->previous_quantity, $adjustment->adjustment_amount, $adjustment->resulting_quantity]);
        $this->assertSame($this->admin->id, $adjustment->admin_user_id);
        $this->artisan('products:purge-trash')->assertExitCode(0);
        $this->assertDatabaseHas('products', ['id' => $product->id]);
    }
}
