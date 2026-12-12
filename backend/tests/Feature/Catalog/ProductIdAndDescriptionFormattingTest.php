<?php

namespace Tests\Feature\Catalog;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductIdAndDescriptionFormattingTest extends TestCase
{
    use RefreshDatabase;

    protected Warehouse $warehouse;
    protected Brand $brand;
    protected Category $category;
    protected User $admin;
    protected User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->warehouse = Warehouse::create([
            'name' => 'Main Test Warehouse',
            'code' => 'WH-FMT-' . uniqid(),
            'city' => 'Dhaka',
            'country_code' => 'BD',
            'is_active' => true,
        ]);

        $this->brand = Brand::factory()->create([
            'name' => 'Formatting Test Brand',
            'slug' => 'formatting-test-brand-' . uniqid(),
            'is_active' => true,
        ]);

        $this->category = Category::factory()->create([
            'name' => 'Formatting Category',
            'slug' => 'formatting-category-' . uniqid(),
            'is_active' => true,
        ]);

        $this->admin = User::factory()->create([
            'email' => 'admin_fmt_' . uniqid() . '@ayaan-test.local',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->customer = User::factory()->create([
            'email' => 'customer_fmt_' . uniqid() . '@ayaan-test.local',
            'role' => 'customer',
        ]);
    }

    private function basePayload(array $overrides = []): array
    {
        $uid = strtolower(substr(uniqid(), -6));
        return array_merge([
            'name' => 'Test Product ' . $uid,
            'slug' => 'test-product-' . $uid,
            'sku' => 'SKU-FMT-' . strtoupper($uid),
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 30.00,
            'full_stock_price' => 24.00,
            'moq' => 10,
            'warehouse_id' => $this->warehouse->id,
            'status' => 'draft',
            'is_preorder' => false,
        ], $overrides);
    }

    // =========================================================================
    // DESCRIPTION LINE-BREAK PRESERVATION TESTS
    // =========================================================================

    public function test_single_newline_remains_single_newline_in_db_and_api(): void
    {
        $description = "Line 1\nLine 2";

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));

        $response->assertStatus(201)
            ->assertJsonPath('data.description', $description);

        $product = Product::findOrFail($response->json('data.id'));
        $this->assertEquals($description, $product->description);

        // Customer API inspection
        $product->update(['status' => 'published']);
        $publicRes = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/products/' . $product->slug);

        $publicRes->assertStatus(200)
            ->assertJsonPath('data.description', $description);
    }

    public function test_two_consecutive_newlines_remain_two_newlines_in_db_and_api(): void
    {
        $description = "Line 1\n\nLine 2";

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));

        $response->assertStatus(201)
            ->assertJsonPath('data.description', $description);

        $product = Product::findOrFail($response->json('data.id'));
        $this->assertEquals($description, $product->description);

        $product->update(['status' => 'published']);
        $publicRes = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/products/' . $product->slug);

        $publicRes->assertStatus(200)
            ->assertJsonPath('data.description', $description);
    }

    public function test_three_consecutive_newlines_remain_three_newlines_in_db_and_api(): void
    {
        $description = "First paragraph.\n\n\nSecond paragraph.";

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));

        $response->assertStatus(201)
            ->assertJsonPath('data.description', $description);

        $product = Product::findOrFail($response->json('data.id'));
        $this->assertEquals($description, $product->description);
    }

    public function test_multiline_bullet_and_spec_descriptions_preserved(): void
    {
        $description = "Product details:\nMaterial: 100% Cotton\nWeight: 180 GSM";

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));

        $response->assertStatus(201)
            ->assertJsonPath('data.description', $description);

        $product = Product::findOrFail($response->json('data.id'));
        $this->assertEquals($description, $product->description);
    }

    public function test_existing_product_description_retains_formatting_after_save_edit(): void
    {
        $description = "Paragraph 1\n\nParagraph 2\n\nParagraph 3";

        $createRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));
        $createRes->assertStatus(201);
        $productId = $createRes->json('data.id');

        // Edit another field without touching description
        $updateRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'wholesale_price' => 35.00,
            ]);
        $updateRes->assertStatus(200)
            ->assertJsonPath('data.description', $description);

        $fresh = Product::find($productId);
        $this->assertEquals($description, $fresh->description);
    }

    public function test_updating_description_with_multiline_paragraphs_preserves_new_formatting(): void
    {
        $initialDesc = "Initial description single line";

        $createRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $initialDesc,
            ]));
        $createRes->assertStatus(201);
        $productId = $createRes->json('data.id');

        $updatedDesc = "First paragraph.\n\n\nSecond paragraph with one newline:\nThird paragraph.";

        $updateRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'description' => $updatedDesc,
            ]);

        $updateRes->assertStatus(200)
            ->assertJsonPath('data.description', $updatedDesc);

        $fresh = Product::find($productId);
        $this->assertEquals($updatedDesc, $fresh->description);
    }

    public function test_windows_crlf_line_breaks_are_preserved_without_collapsing(): void
    {
        $description = "Line 1\r\nLine 2\r\n\r\nLine 3";

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));

        $response->assertStatus(201)
            ->assertJsonPath('data.description', $description);

        $product = Product::findOrFail($response->json('data.id'));
        $this->assertEquals($description, $product->description);
    }

    public function test_multiline_description_never_converts_newlines_to_html_tags(): void
    {
        $description = "Line 1\nLine 2\n\nLine 3";

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'description' => $description,
            ]));

        $response->assertStatus(201);
        $returnedDesc = $response->json('data.description');

        $this->assertStringNotContainsString('<br>', $returnedDesc);
        $this->assertStringNotContainsString('<br/>', $returnedDesc);
        $this->assertStringNotContainsString('<br />', $returnedDesc);
        $this->assertStringNotContainsString('<p>', $returnedDesc);
        $this->assertEquals($description, $returnedDesc);
    }

    // =========================================================================
    // MANUAL PRODUCT ID RETIREMENT ASSERTIONS
    // =========================================================================

    public function test_manual_product_id_is_not_fillable_or_exposed(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $this->basePayload([
                'name' => 'No Manual PID Product',
            ]));

        $response->assertStatus(201)
            ->assertJsonMissingPath('data.productId')
            ->assertJsonMissingPath('data.product_id');

        $product = Product::findOrFail($response->json('data.id'));
        $this->assertNotContains('product_id', $product->getFillable());
    }
}
