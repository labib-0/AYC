<?php

namespace Tests\Feature\B2b;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class RfqGuestAndCustomImageTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $admin;
    protected Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'name' => 'Kareem Abdul',
            'email' => 'kareem@gulfapparels.ae',
            'role' => 'customer',
            'company_name' => 'Gulf Apparels FZE',
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Commercial Director',
            'email' => 'commercial@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $brand = Brand::create(['name' => 'Ayaan Manufacturing', 'slug' => 'ayaan-mfg', 'is_active' => true]);
        $category = Category::create(['name' => 'Knits', 'slug' => 'knits', 'is_active' => true]);

        $this->product = Product::create([
            'name' => 'Organic Cotton Crewneck',
            'slug' => 'organic-cotton-crewneck',
            'sku' => 'OCC-001',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'wholesale_price' => 12.50,
            'bulk_price' => 11.00,
            'moq' => 50,
            'stock' => 1000,
            'status' => 'published',
        ]);
    }

    /**
     * Requirement 1 & 2: Unauthenticated visitors cannot submit RFQ and receive 401 Unauthorized
     */
    public function test_guest_cannot_submit_rfq_and_receives_401(): void
    {
        Notification::fake();

        $response = $this->postJson('/api/v1/rfq', [
            'buyer_name' => 'Guest Visitor',
            'buyer_email' => 'guest@example.com',
            'company_name' => 'Visitor LLC',
            'destination_country' => 'United States',
            'destination_city' => 'Los Angeles',
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'product_name' => 'Organic Cotton Crewneck',
                    'quantity' => 100,
                    'moq' => 50,
                ],
            ],
        ]);

        $response->assertStatus(401);
    }

    /**
     * Requirement 7: Guest cannot upload reference images to backend
     */
    public function test_guest_cannot_upload_reference_images_and_receives_401(): void
    {
        Storage::fake('public');

        $file = UploadedFile::fake()->image('techpack.png', 400, 400);

        $response = $this->postJson('/api/v1/rfq/upload-image', [
            'images' => [$file],
        ]);

        $response->assertStatus(401);
    }

    /**
     * Requirement 4, 5 & 7: Authenticated customer can upload reference images
     */
    public function test_authenticated_customer_can_upload_reference_images(): void
    {
        Storage::fake('public');

        $file1 = UploadedFile::fake()->image('design-front.png', 500, 500);
        $file2 = UploadedFile::fake()->image('tech-specs.jpg', 600, 800);

        $response = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/rfq/upload-image', [
            'images' => [$file1, $file2],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('success', true);

        $data = $response->json('data');
        $this->assertEquals(2, $data['count']);
        $this->assertCount(2, $data['images']);
        $this->assertNotEmpty($data['images'][0]['url']);
        $this->assertNotEmpty($data['images'][1]['url']);
        $this->assertStringStartsWith('/api/v1/rfq/attachments/', $data['images'][0]['url']);
    }

    /**
     * Requirement 7: Upload limits — maximum 8 images enforced
     */
    public function test_upload_reference_images_rejects_more_than_8_images(): void
    {
        Storage::fake('public');

        $files = [];
        for ($i = 0; $i < 9; $i++) {
            $files[] = UploadedFile::fake()->image("img_{$i}.png", 200, 200);
        }

        $response = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/rfq/upload-image', [
            'images' => $files,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    /**
     * Requirement 7: Upload limits — file size exceeding 5MB rejected
     */
    public function test_upload_reference_images_rejects_oversized_file(): void
    {
        Storage::fake('public');

        // 6MB file (6144 KB)
        $oversized = UploadedFile::fake()->create('huge-render.jpg', 6144, 'image/jpeg');

        $response = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/rfq/upload-image', [
            'images' => [$oversized],
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    /**
     * Requirement 4, 5 & 6: Customer can submit RFQ with custom garment line item and reference images
     */
    public function test_customer_can_submit_rfq_with_custom_garment_and_reference_images(): void
    {
        Notification::fake();
        Storage::fake('local');

        $uploadRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/rfq/upload-image', [
            'images' => [
                UploadedFile::fake()->image('hoodie-front-sketch.png', 400, 400),
                UploadedFile::fake()->image('hoodie-back-specs.png', 400, 400),
            ],
        ]);
        $uploadRes->assertStatus(201);
        $uploaded = $uploadRes->json('data.images');

        $customRefImages = [
            [
                'id' => $uploaded[0]['id'] ?? 'custom_ref_1',
                'url' => $uploaded[0]['url'],
                'filename' => $uploaded[0]['filename'] ?? 'rfq_ref_front.png',
                'originalFilename' => 'hoodie-front-sketch.png',
                'mimeType' => 'image/png',
                'size' => 102400,
                'displayOrder' => 0,
            ],
            [
                'id' => $uploaded[1]['id'] ?? 'custom_ref_2',
                'url' => $uploaded[1]['url'],
                'filename' => $uploaded[1]['filename'] ?? 'rfq_ref_back.png',
                'originalFilename' => 'hoodie-back-specs.png',
                'mimeType' => 'image/png',
                'size' => 124000,
                'displayOrder' => 1,
            ],
        ];

        $response = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/rfq', [
            'buyer_name' => 'Kareem Abdul',
            'buyer_email' => 'kareem@gulfapparels.ae',
            'company_name' => 'Gulf Apparels FZE',
            'destination_country' => 'United Arab Emirates',
            'destination_city' => 'Dubai',
            'shipping_port' => 'Jebel Ali',
            'target_delivery_date' => '2027-06-01',
            'general_notes' => 'Custom embroidery on left chest and private woven neck label.',
            'items' => [
                // Catalog item with standard catalog image
                [
                    'product_id' => $this->product->id,
                    'product_name' => 'Organic Cotton Crewneck',
                    'quantity' => 200,
                    'moq' => 50,
                    'unit_price' => 12.50,
                    'reference_images' => [],
                ],
                // Custom OEM garment with reference images and NO catalog product
                [
                    'product_id' => null,
                    'product_name' => 'Custom 450 GSM French Terry Oversized Hoodie',
                    'product_slug' => 'custom-garment-order',
                    'brand' => 'Custom OEM/ODM',
                    'sku' => 'OEM-CUSTOM-001',
                    'quantity' => 150,
                    'moq' => 50,
                    'unit_price' => 18.00,
                    'target_price' => 17.50,
                    'image_url' => $customRefImages[0]['url'],
                    'reference_images' => $customRefImages,
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('success', true);

        $rfqData = $response->json('data');
        $this->assertNotEmpty($rfqData['id']);
        $this->assertNotEmpty($rfqData['rfq_number']);
        $this->assertCount(2, $rfqData['items']);

        // Verify custom garment item in response
        $customItem = collect($rfqData['items'])->firstWhere('product_name', 'Custom 450 GSM French Terry Oversized Hoodie');
        $this->assertNotNull($customItem);
        $this->assertEquals(150, $customItem['quantity']);
        $this->assertStringStartsWith('/api/v1/rfq/attachments/', $customItem['image_url']);

        // Verify persistence in Quote and QuoteItem models
        $quote = Quote::find($rfqData['id']);
        $this->assertNotNull($quote);
        $this->assertEquals($this->customer->id, $quote->user_id);

        $items = QuoteItem::where('quote_id', $quote->id)->get();
        $this->assertCount(2, $items);

        $customDbItem = $items->firstWhere('product_name', 'Custom 450 GSM French Terry Oversized Hoodie');
        $this->assertNotNull($customDbItem);
        $this->assertNull($customDbItem->product_id);
        $this->assertEquals(150, $customDbItem->quantity);

        // Verify reference_images JSONB is persisted
        $this->assertNotEmpty($customDbItem->reference_images);
        $this->assertCount(2, $customDbItem->reference_images);
        $this->assertEquals('hoodie-front-sketch.png', $customDbItem->reference_images[0]['originalFilename'] ?? $customDbItem->reference_images[0]['original_filename']);
    }

    /**
     * Requirement 5: Admin can inspect RFQ with multiple reference images per line item
     */
    public function test_admin_can_retrieve_rfq_with_custom_garment_and_reference_images(): void
    {
        $quote = Quote::create([
            'rfq_number' => 'RFQ-AYN-202611-TEST01',
            'user_id' => $this->customer->id,
            'buyer_name' => $this->customer->name,
            'buyer_email' => $this->customer->email,
            'company_name' => $this->customer->company_name,
            'destination_country' => 'United Arab Emirates',
            'destination_city' => 'Dubai',
            'status' => 'SUBMITTED',
        ]);

        QuoteItem::create([
            'quote_id' => $quote->id,
            'product_id' => null,
            'product_name' => 'Custom Heavyweight Terry Zip Hoodie',
            'sku' => 'OEM-CUSTOM-ZIP',
            'quantity' => 300,
            'moq' => 50,
            'target_price' => 22.00,
            'image_url' => '/storage/rfq/ref1.png',
            'reference_images' => [
                ['url' => '/storage/rfq/ref1.png', 'filename' => 'ref1.png', 'originalFilename' => 'sketch-front.png'],
                ['url' => '/storage/rfq/ref2.png', 'filename' => 'ref2.png', 'originalFilename' => 'tech-specs.png'],
            ],
        ]);

        $response = $this->actingAs($this->admin, 'sanctum')->getJson("/api/v1/admin/rfqs/{$quote->id}");

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        $rfqData = $response->json('data');
        $this->assertCount(1, $rfqData['items']);
        $this->assertEquals('Custom Heavyweight Terry Zip Hoodie', $rfqData['items'][0]['product_name']);
        $this->assertCount(2, $rfqData['items'][0]['reference_images']);
    }
}
