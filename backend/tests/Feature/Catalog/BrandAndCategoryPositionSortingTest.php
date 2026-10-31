<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\HomepageFeaturedBrand;
use App\Models\HomepageHotSaleCategory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BrandAndCategoryPositionSortingTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;
    protected User $customer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
        ]);
        $this->customer = User::factory()->create([
            'role' => 'customer',
        ]);
    }

    /**
     * Helper to seed N sequential brands with 1-based sort_order (1 to N).
     *
     * @return Brand[]
     */
    protected function createSequentialBrands(int $count): array
    {
        $brands = [];
        for ($i = 1; $i <= $count; $i++) {
            $brands[] = Brand::create([
                'name' => "Brand {$i}",
                'slug' => "brand-{$i}",
                'logo_url' => "/brands/brand-{$i}.png",
                'sort_order' => $i,
                'landing_sort_order' => $i,
                'is_active' => true,
                'is_featured_on_landing' => $i % 3 === 0, // Shop By Brand filter
            ]);
        }
        return $brands;
    }

    /**
     * Helper to seed N sequential categories with 1-based sort_order (1 to N).
     *
     * @return Category[]
     */
    protected function createSequentialCategories(int $count): array
    {
        $categories = [];
        for ($i = 1; $i <= $count; $i++) {
            $categories[] = Category::create([
                'name' => "Category {$i}",
                'slug' => "category-{$i}",
                'image_url' => "/categories/cat-{$i}.jpg",
                'sort_order' => $i,
                'landing_sort_order' => $i,
                'is_active' => true,
                'is_featured_on_landing' => $i % 2 === 0, // Hot Sale filter
            ]);
        }
        return $categories;
    }

    // =========================================================================
    // BRANDS TESTS
    // =========================================================================

    /**
     * Test moving brand from position 12 to position 3.
     */
    public function test_move_brand_from_position_12_to_position_3(): void
    {
        $brands = $this->createSequentialBrands(15);
        $targetBrand = $brands[11]; // Brand 12 (pos 12)

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/brands/{$targetBrand->id}/position", [
            'position' => 3,
        ]);

        $res->assertStatus(200);
        $res->assertJsonPath('success', true);
        $res->assertJsonPath('data.previous_position', 12);
        $res->assertJsonPath('data.current_position', 3);
        $res->assertJsonPath('data.total_brands', 15);

        // Verification in database:
        // Brand 12 is now at position 3
        $this->assertEquals(3, $targetBrand->fresh()->sort_order);

        // Brands 1 and 2 remain at positions 1 and 2
        $this->assertEquals(1, $brands[0]->fresh()->sort_order);
        $this->assertEquals(2, $brands[1]->fresh()->sort_order);

        // Brands 3 to 11 shifted to 4 to 12
        $this->assertEquals(4, $brands[2]->fresh()->sort_order);
        $this->assertEquals(5, $brands[3]->fresh()->sort_order);
        $this->assertEquals(12, $brands[10]->fresh()->sort_order);

        // Brands 13 to 15 remain unchanged
        $this->assertEquals(13, $brands[12]->fresh()->sort_order);
        $this->assertEquals(14, $brands[13]->fresh()->sort_order);
        $this->assertEquals(15, $brands[14]->fresh()->sort_order);

        // Verify subsequent list API reflects updated order
        $listRes = $this->getJson('/api/v1/brands?all=true&isAdmin=true');
        $listRes->assertStatus(200);
        $items = $listRes->json('data');
        $this->assertEquals($targetBrand->id, $items[2]['id']); // 3rd item
    }

    /**
     * Test moving brand from position 3 to position 12.
     */
    public function test_move_brand_from_position_3_to_position_12(): void
    {
        $brands = $this->createSequentialBrands(15);
        $targetBrand = $brands[2]; // Brand 3 (pos 3)

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/brands/{$targetBrand->id}/position", [
            'position' => 12,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(12, $targetBrand->fresh()->sort_order);

        // Brands 1 and 2 remain at positions 1 and 2
        $this->assertEquals(1, $brands[0]->fresh()->sort_order);
        $this->assertEquals(2, $brands[1]->fresh()->sort_order);

        // Brands 4 to 12 shifted to 3 to 11
        $this->assertEquals(3, $brands[3]->fresh()->sort_order);
        $this->assertEquals(11, $brands[11]->fresh()->sort_order);

        // Brands 13 to 15 remain unchanged
        $this->assertEquals(13, $brands[12]->fresh()->sort_order);
    }

    /**
     * Test moving first brand to last position.
     */
    public function test_move_first_brand_to_last_position(): void
    {
        $brands = $this->createSequentialBrands(5);
        $firstBrand = $brands[0];

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/brands/{$firstBrand->id}/position", [
            'position' => 5,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(5, $firstBrand->fresh()->sort_order);
        $this->assertEquals(1, $brands[1]->fresh()->sort_order);
        $this->assertEquals(4, $brands[4]->fresh()->sort_order);
    }

    /**
     * Test moving last brand to first position.
     */
    public function test_move_last_brand_to_first_position(): void
    {
        $brands = $this->createSequentialBrands(5);
        $lastBrand = $brands[4];

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/brands/{$lastBrand->id}/position", [
            'position' => 1,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(1, $lastBrand->fresh()->sort_order);
        $this->assertEquals(2, $brands[0]->fresh()->sort_order);
        $this->assertEquals(5, $brands[3]->fresh()->sort_order);
    }

    /**
     * Test moving brand to existing position is a no-op.
     */
    public function test_move_brand_to_existing_position_is_noop(): void
    {
        $brands = $this->createSequentialBrands(5);
        $brand3 = $brands[2];

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/brands/{$brand3->id}/position", [
            'position' => 3,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(3, $brand3->fresh()->sort_order);
        $this->assertStringContainsString('already at position 3', $res->json('message'));
    }

    /**
     * Test invalid brand positions are rejected with 422.
     */
    public function test_invalid_brand_positions_rejected(): void
    {
        $brands = $this->createSequentialBrands(5);
        $target = $brands[0];

        Sanctum::actingAs($this->admin);

        $this->putJson("/api/v1/brands/{$target->id}/position", [])->assertStatus(422);
        $this->putJson("/api/v1/brands/{$target->id}/position", ['position' => -1])->assertStatus(422);
        $this->putJson("/api/v1/brands/{$target->id}/position", ['position' => 0])->assertStatus(422);
        $this->putJson("/api/v1/brands/{$target->id}/position", ['position' => 6])->assertStatus(422);
        $this->putJson("/api/v1/brands/{$target->id}/position", ['position' => 'invalid'])->assertStatus(422);
    }

    /**
     * Test sorting a brand while filtering preserves full catalog sequence.
     */
    public function test_reordering_from_filtered_brand_view_shifts_full_catalog(): void
    {
        $brands = $this->createSequentialBrands(10);
        // brand_3, brand_6, brand_9 have is_featured_on_landing = true
        $targetLandingBrand = $brands[8]; // Brand 9 (pos 9)

        Sanctum::actingAs($this->admin);

        // Move Brand 9 to position 2 in master catalog
        $res = $this->putJson("/api/v1/brands/{$targetLandingBrand->id}/position", [
            'position' => 2,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(2, $targetLandingBrand->fresh()->sort_order);

        // Brands 2..8 shifted to 3..9
        $this->assertEquals(1, $brands[0]->fresh()->sort_order);
        $this->assertEquals(3, $brands[1]->fresh()->sort_order); // Brand 2 -> pos 3
        $this->assertEquals(9, $brands[7]->fresh()->sort_order); // Brand 8 -> pos 9
        $this->assertEquals(10, $brands[9]->fresh()->sort_order); // Brand 10 untouched
    }

    // =========================================================================
    // CATEGORIES TESTS
    // =========================================================================

    /**
     * Test moving category from position 12 to position 3.
     */
    public function test_move_category_from_position_12_to_position_3(): void
    {
        $categories = $this->createSequentialCategories(15);
        $targetCategory = $categories[11]; // Category 12 (pos 12)

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/categories/{$targetCategory->id}/position", [
            'position' => 3,
        ]);

        $res->assertStatus(200);
        $res->assertJsonPath('success', true);
        $res->assertJsonPath('data.previous_position', 12);
        $res->assertJsonPath('data.current_position', 3);
        $res->assertJsonPath('data.total_categories', 15);

        // Verification in database:
        $this->assertEquals(3, $targetCategory->fresh()->sort_order);
        $this->assertEquals(1, $categories[0]->fresh()->sort_order);
        $this->assertEquals(2, $categories[1]->fresh()->sort_order);
        $this->assertEquals(4, $categories[2]->fresh()->sort_order);
        $this->assertEquals(12, $categories[10]->fresh()->sort_order);

        // Verify subsequent list API reflects updated order
        $listRes = $this->getJson('/api/v1/categories?all=true&isAdmin=true');
        $listRes->assertStatus(200);
        $items = $listRes->json('data');
        $this->assertEquals($targetCategory->id, $items[2]['id']);
    }

    /**
     * Test moving category from position 3 to position 12.
     */
    public function test_move_category_from_position_3_to_position_12(): void
    {
        $categories = $this->createSequentialCategories(15);
        $targetCategory = $categories[2]; // Category 3 (pos 3)

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/categories/{$targetCategory->id}/position", [
            'position' => 12,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(12, $targetCategory->fresh()->sort_order);
        $this->assertEquals(1, $categories[0]->fresh()->sort_order);
        $this->assertEquals(2, $categories[1]->fresh()->sort_order);
        $this->assertEquals(3, $categories[3]->fresh()->sort_order);
        $this->assertEquals(11, $categories[11]->fresh()->sort_order);
    }

    /**
     * Test moving first category to last position.
     */
    public function test_move_first_category_to_last_position(): void
    {
        $categories = $this->createSequentialCategories(5);
        $firstCategory = $categories[0];

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/categories/{$firstCategory->id}/position", [
            'position' => 5,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(5, $firstCategory->fresh()->sort_order);
        $this->assertEquals(1, $categories[1]->fresh()->sort_order);
        $this->assertEquals(4, $categories[4]->fresh()->sort_order);
    }

    /**
     * Test moving last category to first position.
     */
    public function test_move_last_category_to_first_position(): void
    {
        $categories = $this->createSequentialCategories(5);
        $lastCategory = $categories[4];

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/categories/{$lastCategory->id}/position", [
            'position' => 1,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(1, $lastCategory->fresh()->sort_order);
        $this->assertEquals(2, $categories[0]->fresh()->sort_order);
        $this->assertEquals(5, $categories[3]->fresh()->sort_order);
    }

    /**
     * Test sorting a category while filtering by Hot Sale preserves full catalog sequence.
     */
    public function test_reordering_from_hot_sale_category_view_shifts_full_catalog(): void
    {
        $categories = $this->createSequentialCategories(10);
        // category_2, category_4, category_6, category_8, category_10 have is_featured_on_landing = true (Hot Sale)
        $targetHotSaleCategory = $categories[7]; // Category 8 (pos 8)

        Sanctum::actingAs($this->admin);

        // Move Category 8 to position 2 in master catalog
        $res = $this->putJson("/api/v1/categories/{$targetHotSaleCategory->id}/position", [
            'position' => 2,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(2, $targetHotSaleCategory->fresh()->sort_order);

        // Category 1 remains at position 1
        $this->assertEquals(1, $categories[0]->fresh()->sort_order);

        // Categories 2..7 shifted to 3..8
        $this->assertEquals(3, $categories[1]->fresh()->sort_order); // Category 2 -> pos 3
        $this->assertEquals(8, $categories[6]->fresh()->sort_order); // Category 7 -> pos 8

        // Categories 9 and 10 untouched
        $this->assertEquals(9, $categories[8]->fresh()->sort_order);
        $this->assertEquals(10, $categories[9]->fresh()->sort_order);
    }

    /**
     * Test moving category to existing position is a no-op.
     */
    public function test_move_category_to_existing_position_is_noop(): void
    {
        $categories = $this->createSequentialCategories(5);
        $cat3 = $categories[2];

        Sanctum::actingAs($this->admin);

        $res = $this->putJson("/api/v1/categories/{$cat3->id}/position", [
            'position' => 3,
        ]);

        $res->assertStatus(200);
        $this->assertEquals(3, $cat3->fresh()->sort_order);
        $this->assertStringContainsString('already at position 3', $res->json('message'));
    }

    /**
     * Test invalid category positions are rejected with 422.
     */
    public function test_invalid_category_positions_rejected(): void
    {
        $categories = $this->createSequentialCategories(5);
        $target = $categories[0];

        Sanctum::actingAs($this->admin);

        $this->putJson("/api/v1/categories/{$target->id}/position", [])->assertStatus(422);
        $this->putJson("/api/v1/categories/{$target->id}/position", ['position' => 0])->assertStatus(422);
        $this->putJson("/api/v1/categories/{$target->id}/position", ['position' => 6])->assertStatus(422);
    }

    /**
     * Test authorization: Customer role is rejected with 403.
     */
    public function test_customer_cannot_update_brand_or_category_position(): void
    {
        $brands = $this->createSequentialBrands(3);
        $categories = $this->createSequentialCategories(3);

        Sanctum::actingAs($this->customer);

        $this->putJson("/api/v1/brands/{$brands[0]->id}/position", ['position' => 2])
            ->assertStatus(403);

        $this->putJson("/api/v1/categories/{$categories[0]->id}/position", ['position' => 2])
            ->assertStatus(403);
    }

    /**
     * Test unauthenticated request is rejected with 401.
     */
    public function test_unauthenticated_request_rejected(): void
    {
        $brands = $this->createSequentialBrands(3);
        $this->putJson("/api/v1/brands/{$brands[0]->id}/position", ['position' => 2])
            ->assertStatus(401);
    }
}
