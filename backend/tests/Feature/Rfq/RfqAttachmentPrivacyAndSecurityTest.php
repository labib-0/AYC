<?php

namespace Tests\Feature\Rfq;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\QuoteItemAttachment;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RfqAttachmentPrivacyAndSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected User $customerA;
    protected User $customerB;
    protected User $adminWithRfqView;
    protected User $adminWithoutRfqView;
    protected Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');
        Storage::fake('public');

        // Customer A
        $this->customerA = User::factory()->create([
            'name' => 'Customer Alpha',
            'email' => 'customer.a@example.com',
            'role' => 'customer',
            'company_name' => 'Alpha Apparel Corp',
        ]);

        // Customer B
        $this->customerB = User::factory()->create([
            'name' => 'Customer Bravo',
            'email' => 'customer.b@example.com',
            'role' => 'customer',
            'company_name' => 'Bravo Retail LLC',
        ]);

        // Super Admin (has rfq.view unconditionally)
        $this->adminWithRfqView = User::factory()->create([
            'name' => 'Super Admin',
            'email' => 'admin.super@ayaanclothing.com',
            'role' => 'admin',
            'status' => 'active',
            'is_super_admin' => true,
        ]);

        // Restricted Admin without rfq.view
        $this->adminWithoutRfqView = User::factory()->create([
            'name' => 'Restricted Admin',
            'email' => 'admin.restricted@ayaanclothing.com',
            'role' => 'admin',
            'status' => 'active',
            'is_super_admin' => false,
        ]);

        // Product Catalog setup
        $brand = Brand::create(['name' => 'Ayaan Originals', 'slug' => 'ayaan-orig', 'is_active' => true]);
        $category = Category::create(['name' => 'Crewneck T-Shirts', 'slug' => 'crewnecks', 'is_active' => true]);

        $this->product = Product::create([
            'name' => 'Organic Cotton Crewneck',
            'slug' => 'organic-cotton-crewneck',
            'sku' => 'AYN-CRW-001',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'wholesale_price' => 12.50,
            'moq' => 100,
            'is_active' => true,
        ]);
    }

    /**
     * Requirement: Logged-out visitor is denied access to RFQ attachments (HTTP 401).
     */
    public function test_anonymous_user_is_denied_access_to_rfq_attachments(): void
    {
        $response = $this->getJson('/api/v1/rfq/attachments/1');
        $response->assertStatus(401);
        $response->assertJson(['success' => false]);
    }

    /**
     * Requirement: File uploads store in private local disk and create attachment records.
     */
    public function test_customer_can_upload_reference_images_and_files_are_stored_in_private_disk(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        $imageFile = UploadedFile::fake()->image('techpack_design.png', 800, 600);

        $response = $this->postJson('/api/v1/rfq/upload-image', [
            'image' => $imageFile,
        ]);

        $response->assertStatus(201);
        $data = $response->json('data');

        $this->assertNotEmpty($data['id']);
        $this->assertStringStartsWith('/api/v1/rfq/attachments/', $data['url']);
        $this->assertStringContainsString("rfq-attachments/{$this->customerA->id}/", $data['path']);

        // Verify private disk storage
        Storage::disk('local')->assertExists($data['path']);
        // Verify file is NOT exposed in public disk
        Storage::disk('public')->assertMissing($data['path']);

        // Verify relational record in database
        $this->assertDatabaseHas('quote_item_attachments', [
            'id' => (int) $data['id'],
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $data['path'],
        ]);
    }

    /**
     * Requirement: Customer A accessing Customer A's attachment is allowed (HTTP 200).
     * Anti-caching and defensive security headers must be present.
     */
    public function test_customer_a_can_access_their_own_attachment(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        // Stage file on private disk
        $filename = "rfq_{$this->customerA->id}_test.png";
        $storagePath = "rfq-attachments/{$this->customerA->id}/{$filename}";
        Storage::disk('local')->put($storagePath, UploadedFile::fake()->image('test.png')->get());

        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $storagePath,
            'url' => '/api/v1/rfq/attachments/pending',
            'filename' => $filename,
            'original_filename' => 'original_sketch.png',
            'mime_type' => 'image/png',
            'file_size' => 1024,
            'display_order' => 0,
        ]);
        $attachment->update(['url' => "/api/v1/rfq/attachments/{$attachment->id}"]);

        $response = $this->get("/api/v1/rfq/attachments/{$attachment->id}");

        $response->assertStatus(200);
        $response->assertHeader('Content-Type', 'image/png');
        $cacheControl = (string) $response->headers->get('Cache-Control');
        $this->assertStringContainsString('no-store', $cacheControl);
        $this->assertStringContainsString('no-cache', $cacheControl);
        $this->assertStringContainsString('private', $cacheControl);
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Pragma', 'no-cache');
    }

    /**
     * Requirement: Customer B accessing Customer A's attachment is forbidden (HTTP 403).
     */
    public function test_customer_b_is_forbidden_from_accessing_customer_a_attachment(): void
    {
        // Staged attachment owned by Customer A
        $filename = "rfq_{$this->customerA->id}_secret.png";
        $storagePath = "rfq-attachments/{$this->customerA->id}/{$filename}";
        Storage::disk('local')->put($storagePath, UploadedFile::fake()->image('secret.png')->get());

        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $storagePath,
            'url' => '/api/v1/rfq/attachments/pending',
            'filename' => $filename,
            'original_filename' => 'confidential_oem_sketch.png',
            'mime_type' => 'image/png',
            'file_size' => 2048,
            'display_order' => 0,
        ]);
        $attachment->update(['url' => "/api/v1/rfq/attachments/{$attachment->id}"]);

        // Customer B requests Customer A's attachment
        Sanctum::actingAs($this->customerB, ['*']);

        $response = $this->getJson("/api/v1/rfq/attachments/{$attachment->id}");

        $response->assertStatus(403);
        $response->assertJson([
            'success' => false,
            'message' => 'Forbidden: You are not authorized to view or download this attachment.',
        ]);
    }

    /**
     * Requirement: Administrator WITH rfq.view permission can access any attachment (HTTP 200).
     */
    public function test_admin_with_rfq_view_can_access_customer_attachment(): void
    {
        $filename = "rfq_{$this->customerA->id}_design.png";
        $storagePath = "rfq-attachments/{$this->customerA->id}/{$filename}";
        Storage::disk('local')->put($storagePath, UploadedFile::fake()->image('design.png')->get());

        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $storagePath,
            'url' => '/api/v1/rfq/attachments/pending',
            'filename' => $filename,
            'original_filename' => 'custom_techpack.png',
            'mime_type' => 'image/png',
            'file_size' => 4096,
            'display_order' => 0,
        ]);
        $attachment->update(['url' => "/api/v1/rfq/attachments/{$attachment->id}"]);

        Sanctum::actingAs($this->adminWithRfqView, ['*']);

        $response = $this->get("/api/v1/rfq/attachments/{$attachment->id}");

        $response->assertStatus(200);
        $response->assertHeader('Content-Type', 'image/png');
    }

    /**
     * Requirement: Administrator WITHOUT rfq.view permission is forbidden (HTTP 403).
     */
    public function test_admin_without_rfq_view_is_forbidden_from_accessing_attachment(): void
    {
        $filename = "rfq_{$this->customerA->id}_design.png";
        $storagePath = "rfq-attachments/{$this->customerA->id}/{$filename}";
        Storage::disk('local')->put($storagePath, UploadedFile::fake()->image('design.png')->get());

        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $storagePath,
            'url' => '/api/v1/rfq/attachments/pending',
            'filename' => $filename,
            'original_filename' => 'custom_techpack.png',
            'mime_type' => 'image/png',
            'file_size' => 4096,
            'display_order' => 0,
        ]);
        $attachment->update(['url' => "/api/v1/rfq/attachments/{$attachment->id}"]);

        Sanctum::actingAs($this->adminWithoutRfqView, ['*']);

        $response = $this->getJson("/api/v1/rfq/attachments/{$attachment->id}");

        $response->assertStatus(403);
        $response->assertJson([
            'success' => false,
            'message' => "Forbidden: You do not have the required 'rfq.view' permission to view reference attachments.",
        ]);
    }

    /**
     * Requirement: Nonexistent or invalid attachment ID returns 404 Not Found.
     */
    public function test_nonexistent_or_invalid_attachment_id_returns_404(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        $response = $this->getJson('/api/v1/rfq/attachments/9999999');
        $response->assertStatus(404);

        $responseInvalid = $this->getJson('/api/v1/rfq/attachments/invalid-id');
        $responseInvalid->assertStatus(404);
    }

    /**
     * Requirement: Upload validation rejects 0-byte files, files exceeding 5MB, and >8 images.
     */
    public function test_upload_validation_rejects_empty_files_and_oversized_files(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        // 1. Zero-byte file
        $emptyFile = UploadedFile::fake()->create('empty.png', 0, 'image/png');
        $resEmpty = $this->postJson('/api/v1/rfq/upload-image', ['image' => $emptyFile]);
        $resEmpty->assertStatus(422);

        // 2. Oversized file (> 5MB)
        $largeFile = UploadedFile::fake()->create('huge.png', 6000, 'image/png');
        $resLarge = $this->postJson('/api/v1/rfq/upload-image', ['image' => $largeFile]);
        $resLarge->assertStatus(422);

        // 3. More than 8 files in single upload
        $nineFiles = [];
        for ($i = 0; $i < 9; $i++) {
            $nineFiles[] = UploadedFile::fake()->image("image_{$i}.png", 100, 100);
        }
        $resNine = $this->postJson('/api/v1/rfq/upload-image', ['images' => $nineFiles]);
        $resNine->assertStatus(422);
    }

    /**
     * Requirement: RFQ submission prevents Customer B from hijacking Customer A's attachment ID.
     */
    public function test_rfq_submission_prevents_hijacking_other_customers_attachment_id(): void
    {
        // Customer A stages an attachment
        $filename = "rfq_{$this->customerA->id}_stage.png";
        $storagePath = "rfq-attachments/{$this->customerA->id}/{$filename}";
        Storage::disk('local')->put($storagePath, UploadedFile::fake()->image('stage.png')->get());

        $customerAAttachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $storagePath,
            'url' => '/api/v1/rfq/attachments/pending',
            'filename' => $filename,
            'original_filename' => 'customer_a_file.png',
            'mime_type' => 'image/png',
            'file_size' => 1024,
            'display_order' => 0,
        ]);
        $customerAAttachment->update(['url' => "/api/v1/rfq/attachments/{$customerAAttachment->id}"]);

        // Customer B attempts to submit an RFQ claiming Customer A's attachment ID
        Sanctum::actingAs($this->customerB, ['*']);

        $res = $this->postJson('/api/v1/rfq', [
            'buyer_name' => 'Customer Bravo',
            'buyer_email' => 'customer.b@example.com',
            'company_name' => 'Bravo Retail LLC',
            'items' => [
                [
                    'product_id' => $this->product->id,
                    'product_name' => $this->product->name,
                    'quantity' => 100,
                    'reference_images' => [
                        [
                            'id' => (string) $customerAAttachment->id,
                            'url' => $customerAAttachment->url,
                        ],
                    ],
                ],
            ],
        ]);

        $res->assertStatus(201);
        $quoteId = $res->json('data.id');

        // Verify Customer A's attachment was NOT hijacked by Customer B's quote
        $customerAAttachment->refresh();
        $this->assertNull($customerAAttachment->quote_id);
        $this->assertEquals($this->customerA->id, $customerAAttachment->user_id);

        // Verify Customer B's quote item has 0 attached reference images
        $quoteItem = QuoteItem::where('quote_id', $quoteId)->first();
        $this->assertEmpty($quoteItem->reference_images);
        $this->assertNull($quoteItem->image_url);
    }

    /**
     * Requirement: Line item image update replaces attachments within transaction and enforces 8 max.
     */
    public function test_customer_can_update_line_item_attachments_and_enforce_limit(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        $quote = Quote::create([
            'rfq_number' => 'RFQ-AYN-2026-999888',
            'user_id' => $this->customerA->id,
            'buyer_name' => $this->customerA->name,
            'buyer_email' => $this->customerA->email,
            'company_name' => $this->customerA->company_name,
            'status' => 'SUBMITTED',
        ]);

        $item = QuoteItem::create([
            'quote_id' => $quote->id,
            'product_id' => $this->product->id,
            'product_name' => $this->product->name,
            'quantity' => 150,
            'moq' => 100,
            'reference_images' => [],
        ]);

        // Upload 3 new replacement images
        $files = [
            UploadedFile::fake()->image('sample_front.png', 400, 400),
            UploadedFile::fake()->image('sample_back.png', 400, 400),
            UploadedFile::fake()->image('sample_label.png', 400, 400),
        ];

        $res = $this->patchJson("/api/v1/rfq/{$quote->id}/items/{$item->id}/image", [
            'images' => $files,
        ]);

        $res->assertStatus(200);
        $refImages = $res->json('data.reference_images');
        $this->assertCount(3, $refImages);

        // Verify relational count in database
        $this->assertEquals(3, QuoteItemAttachment::where('quote_item_id', $item->id)->count());

        // Verify quote_items.reference_images JSONB is synchronized
        $item->refresh();
        $this->assertCount(3, $item->reference_images);
        $this->assertEquals($refImages[0]['url'], $item->image_url);
    }

    /**
     * Requirement: Legacy attachments stored in public disk remain accessible.
     */
    public function test_legacy_attachment_in_public_disk_remains_accessible(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        // Stage file on public disk (legacy path)
        $legacyPath = "rfq/reference-images/{$this->customerA->id}/legacy_sketch.png";
        Storage::disk('public')->put($legacyPath, UploadedFile::fake()->image('legacy.png')->get());

        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'quote_id' => null,
            'storage_path' => $legacyPath,
            'url' => '/storage/' . $legacyPath,
            'filename' => 'legacy_sketch.png',
            'original_filename' => 'legacy_sketch.png',
            'mime_type' => 'image/png',
            'file_size' => 1024,
            'display_order' => 0,
        ]);

        $response = $this->get("/api/v1/rfq/attachments/{$attachment->id}");

        $response->assertStatus(200);
        $response->assertHeader('Content-Type', 'image/png');
    }

    public function test_globally_expired_tokens_cannot_use_query_or_bearer_attachment_fallback(): void
    {
        config(['sanctum.expiration' => 10080]);
        $storagePath = "rfq-attachments/{$this->customerA->id}/expired-token.png";
        Storage::disk('local')->put($storagePath, UploadedFile::fake()->image('expired-token.png')->get());
        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'storage_path' => $storagePath,
            'filename' => 'expired-token.png',
            'url' => '/api/v1/rfq/attachments/pending',
            'mime_type' => 'image/png',
        ]);
        $token = $this->customerA->createToken('expired-rfq-download');
        $token->accessToken->forceFill(['created_at' => now()->subDays(8), 'expires_at' => null])->save();

        $this->getJson("/api/v1/rfq/attachments/{$attachment->id}?token=" . urlencode($token->plainTextToken))
            ->assertUnauthorized();
        $this->app['auth']->forgetGuards();
        $this->withToken($token->plainTextToken)
            ->getJson("/api/v1/rfq/attachments/{$attachment->id}/download")
            ->assertUnauthorized();
    }

    public function test_valid_query_token_keeps_legacy_public_attachment_delivery_working(): void
    {
        config(['sanctum.expiration' => 10080]);
        $storagePath = "rfq/reference-images/{$this->customerA->id}/legacy-token.png";
        Storage::disk('public')->put($storagePath, UploadedFile::fake()->image('legacy-token.png')->get());
        $attachment = QuoteItemAttachment::create([
            'user_id' => $this->customerA->id,
            'storage_path' => $storagePath,
            'filename' => 'legacy-token.png',
            'url' => '/api/v1/rfq/attachments/pending',
            'mime_type' => 'image/png',
        ]);
        $token = $this->customerA->createToken('valid-rfq-download');
        $token->accessToken->forceFill(['created_at' => now()->subDays(6), 'expires_at' => null])->save();

        $this->get("/api/v1/rfq/attachments/{$attachment->id}?token=" . urlencode($token->plainTextToken))
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
    }

    /**
     * Requirement: iPhone/camera JPEG uploads with EXIF orientation > 1 are normalized upright on upload.
     */
    public function test_rfq_upload_normalizes_rotated_exif_jpeg_orientation(): void
    {
        Sanctum::actingAs($this->customerA, ['*']);

        $img = imagecreatetruecolor(240, 120);
        $col = imagecolorallocate($img, 180, 40, 40);
        imagefilledrectangle($img, 0, 0, 240, 120, $col);
        ob_start();
        imagejpeg($img, null, 90);
        $rawJpeg = (string) ob_get_clean();
        imagedestroy($img);

        $tiff = "MM\x00\x2A" . pack('N', 8)
            . pack('n', 1)
            . pack('n', 0x0112) . pack('n', 3) . pack('N', 1) . pack('n', 6) . "\x00\x00"
            . pack('N', 0);
        $exifPayload = "Exif\x00\x00" . $tiff;
        $app1 = "\xFF\xE1" . pack('n', strlen($exifPayload) + 2) . $exifPayload;
        $tmp = tempnam(sys_get_temp_dir(), 'rfq_exif_');
        file_put_contents($tmp, substr($rawJpeg, 0, 2) . $app1 . substr($rawJpeg, 2));

        $file = new UploadedFile($tmp, 'iphone_sketch.jpg', 'image/jpeg', null, true);

        $res = $this->post('/api/v1/rfq/upload-image', [
            'images' => [$file],
        ]);

        $res->assertStatus(201);
        $attachment = QuoteItemAttachment::latest('id')->first();
        $this->assertNotNull($attachment);

        $storedBytes = Storage::disk('local')->get($attachment->storage_path);
        $info = @getimagesizefromstring((string) $storedBytes);
        $this->assertNotFalse($info);
        $this->assertSame(120, $info[0], 'Oriented JPEG width must swap from 240 to 120');
        $this->assertSame(240, $info[1], 'Oriented JPEG height must swap from 120 to 240');
    }
}
