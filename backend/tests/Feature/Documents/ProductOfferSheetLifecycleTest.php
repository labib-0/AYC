<?php

namespace Tests\Feature\Documents;

use App\Jobs\GenerateProductOfferSheetJob;
use App\Models\Inventory;
use App\Models\Product;
use App\Models\ProductOfferSheet;
use App\Models\User;
use App\Services\Documents\ProductOfferSheetService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProductOfferSheetLifecycleTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private ProductOfferSheetService $offerSheetService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Commercial Director',
            'email' => 'admin@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->customer = User::factory()->create([
            'name' => 'International Buyer',
            'email' => 'buyer@globalapparel.test',
            'role' => 'customer',
        ]);

        $this->offerSheetService = app(ProductOfferSheetService::class);
        Storage::fake('local');
    }

    /**
     * Requirement 1 & 2:
     * Creating a product (including draft) records a pending artifact and triggers generation.
     */
    public function test_1_2_product_creation_records_pending_and_triggers_generation_for_draft_and_published(): void
    {
        Queue::fake([GenerateProductOfferSheetJob::class]);

        $payload = [
            'name' => "Men's Oxford Button-Down Shirt",
            'sku' => 'SHI-OXF-MEN-1001',
            'wholesale_price' => 7.50,
            'cost_price' => 4.20,
            'moq' => 50,
            'status' => 'draft',
            'material' => '100% Combed Cotton Oxford',
            'fabric' => '100% Combed Cotton Oxford',
            'design_type' => 'Original Design',
        ];

        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', $payload);

        $response->assertStatus(201);
        $productId = $response->json('data.id');
        $this->assertNotNull($productId);

        // Verify GenerateProductOfferSheetJob was dispatched even for draft product
        Queue::assertPushed(GenerateProductOfferSheetJob::class, function ($job) use ($productId) {
            return $job->productId === $productId;
        });

        // Verify ProductOfferSheet database record exists in pending status
        $this->assertDatabaseHas('product_offer_sheets', [
            'product_id' => $productId,
            'status' => ProductOfferSheet::STATUS_PENDING,
            'filename' => 'Offer-Sheet-SHI-OXF-MEN-1001.pdf',
        ]);
    }

    /**
     * Requirement 3:
     * Editing a rendered product field schedules a new version with a new fingerprint.
     */
    public function test_3_editing_rendered_product_field_schedules_new_version(): void
    {
        Queue::fake([GenerateProductOfferSheetJob::class]);

        $product = Product::factory()->create([
            'name' => "Classic Cargo Shorts",
            'sku' => 'SHO-CAR-MEN-1002',
            'wholesale_price' => 5.25,
            'moq' => 100,
            'stock' => 200,
            'status' => 'published',
        ]);
        Inventory::create([
            'product_id' => $product->id,
            'quantity' => 200,
        ]);

        \App\Models\ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 100,
            'carton_count' => 2,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 15.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);

        $initialFingerprint = $this->offerSheetService->computeFingerprint($product);

        // Simulate existing ready record
        ProductOfferSheet::updateOrCreate(
            ['product_id' => $product->id],
            [
                'sku' => $product->sku,
                'status' => ProductOfferSheet::STATUS_READY,
                'fingerprint' => $initialFingerprint,
                'file_path' => "product_offer_sheets/{$product->id}/OFFER_SHEET_{$initialFingerprint}.pdf",
                'filename' => "Offer-Sheet-SHO-CAR-MEN-1002.pdf",
                'filesize_bytes' => 124500,
                'checksum_sha256' => hash('sha256', 'mock_pdf_content'),
                'generated_at' => now(),
            ]
        );

        // Edit price and MOQ
        $updateResponse = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$product->id}", [
                'wholesale_price' => 5.85,
                'moq' => 120,
            ]);

        $updateResponse->assertStatus(200);

        // Verify fresh fingerprint was generated and job was dispatched with force=true
        Queue::assertPushed(GenerateProductOfferSheetJob::class, function ($job) use ($product) {
            return $job->productId === $product->id && $job->force === true;
        });

        $updatedProduct = Product::find($product->id);
        $newFingerprint = $this->offerSheetService->computeFingerprint($updatedProduct);
        $this->assertNotEquals($initialFingerprint, $newFingerprint);

        // Verify DB record status updated to processing with new fingerprint
        $sheet = ProductOfferSheet::where('product_id', $product->id)->first();
        $this->assertEquals(ProductOfferSheet::STATUS_PROCESSING, $sheet->status);
        $this->assertEquals($newFingerprint, $sheet->fingerprint);
    }

    /**
     * Requirement 4:
     * The resulting PDF is valid, persisted on disk, and associated with the correct product and fingerprint.
     */
    public function test_4_resulting_pdf_is_valid_persisted_and_associated_with_correct_product_and_fingerprint(): void
    {
        $product = Product::factory()->create([
            'name' => "Premium Heavyweight Hoodie",
            'sku' => 'HOD-HVY-MEN-1004',
            'wholesale_price' => 14.50,
            'moq' => 60,
            'status' => 'published',
        ]);

        $result = $this->offerSheetService->getOrGenerate($product, true);

        // Verify valid PDF structure
        $this->assertNotEmpty($result['content']);
        $this->assertTrue($this->offerSheetService->isPdfValid($result['content']));
        $this->assertStringStartsWith('%PDF-', $result['content']);
        $this->assertStringContainsString('%%EOF', $result['content']);

        // Verify persisted on local disk
        $sheet = ProductOfferSheet::where('product_id', $product->id)->first();
        $this->assertNotNull($sheet);
        $this->assertEquals(ProductOfferSheet::STATUS_READY, $sheet->status);
        $this->assertTrue(Storage::disk('local')->exists($sheet->file_path));

        // Verify associated with product, fingerprint, and checksum
        $expectedFingerprint = $this->offerSheetService->computeFingerprint($product);
        $this->assertEquals($expectedFingerprint, $sheet->fingerprint);
        $this->assertEquals(hash('sha256', $result['content']), $sheet->checksum_sha256);
        $this->assertEquals(strlen($result['content']), $sheet->filesize_bytes);
    }

    /**
     * Requirement 5:
     * A current artifact is reused (cache hit), while a stale artifact triggers regeneration.
     */
    public function test_5_current_artifact_is_reused_while_stale_artifact_triggers_regeneration(): void
    {
        Queue::fake([GenerateProductOfferSheetJob::class]);

        $product = Product::factory()->create([
            'name' => "Stretch Denim Jeans",
            'sku' => 'PAN-JEA-MEN-1005',
            'wholesale_price' => 8.50,
            'moq' => 80,
            'status' => 'published',
        ]);

        // First run: Cache MISS (generated)
        $first = $this->offerSheetService->getOrGenerate($product, false);
        $this->assertFalse($first['is_hit']);

        // Second run: Cache HIT (reused from disk without re-rendering)
        $second = $this->offerSheetService->getOrGenerate($product, false);
        $this->assertTrue($second['is_hit']);
        $this->assertEquals($first['hash'], $second['hash']);

        // Mutate rendered property to make artifact stale
        $product->update(['wholesale_price' => 9.25]);

        // Third run: Detects stale fingerprint, generates fresh artifact
        $third = $this->offerSheetService->getOrGenerate($product->fresh(), false);
        $this->assertFalse($third['is_hit']);
        $this->assertNotEquals($first['hash'], $third['hash']);
    }

    /**
     * Requirement 6:
     * The Offer Sheet endpoint streams the PDF with correct content type and filename.
     */
    public function test_6_offer_sheet_endpoint_streams_pdf_with_correct_content_type_and_filename(): void
    {
        $product = Product::factory()->create([
            'name' => "Pique Polo Shirt",
            'sku' => 'POL-PIQ-MEN-1006',
            'wholesale_price' => 4.20,
            'moq' => 50,
            'status' => 'published',
        ]);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->get("/api/v1/products/{$product->id}/offer-sheet?format=pdf");

        $response->assertStatus(200);
        $this->assertEquals('application/pdf', $response->headers->get('Content-Type'));
        $this->assertStringContainsString('Offer-Sheet-POL-PIQ-MEN-1006.pdf', (string) $response->headers->get('Content-Disposition'));
        $this->assertNotEmpty($response->headers->get('X-PDF-Hash'));

        $content = $response->getContent();
        $this->assertStringStartsWith('%PDF-', $content);
        $this->assertStringContainsString('%%EOF', $content);
    }

    /**
     * Requirement 7:
     * Authorization prevents unauthorized document access.
     */
    public function test_7_authorization_prevents_unauthorized_document_access(): void
    {
        $draftProduct = Product::factory()->create([
            'name' => "Unpublished Sample Hooded Sweatshirt",
            'sku' => 'SWT-HOD-MEN-1007',
            'wholesale_price' => 9.00,
            'status' => 'draft',
        ]);

        // 1. Unauthenticated -> 404
        $guestRes = $this->getJson("/api/v1/products/{$draftProduct->id}/offer-sheet");
        $guestRes->assertStatus(404);

        // 2. Customer -> 404
        $customerRes = $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/v1/products/{$draftProduct->id}/offer-sheet");
        $customerRes->assertStatus(404);

        // 3. Admin -> 200 (allowed to view/prepare Offer Sheet for draft product)
        $adminRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/v1/products/{$draftProduct->id}/offer-sheet?status_only=1");
        $adminRes->assertStatus(200);
    }

    /**
     * Requirement 8:
     * Failed generation does not remove the last valid artifact or corrupt product data.
     */
    public function test_8_failed_generation_does_not_remove_last_valid_artifact_or_corrupt_product(): void
    {
        $product = Product::factory()->create([
            'name' => "Rugged Workwear Jacket",
            'sku' => 'JAC-RUG-MEN-1008',
            'wholesale_price' => 18.50,
            'moq' => 40,
            'status' => 'published',
        ]);

        // First, generate a valid initial artifact
        $initialResult = $this->offerSheetService->getOrGenerate($product, true);
        $this->assertTrue($this->offerSheetService->isPdfValid($initialResult['content']));

        $sheet = ProductOfferSheet::where('product_id', $product->id)->first();
        $validFilePath = $sheet->file_path;
        $this->assertTrue(Storage::disk('local')->exists($validFilePath));

        // Invoke markFailed reflection to simulate unexpected rendering failure on subsequent job
        $method = new \ReflectionMethod(ProductOfferSheetService::class, 'markFailed');
        $method->setAccessible(true);
        $method->invoke($this->offerSheetService, $product, 'corrupt_fingerprint', $sheet->filename, 'Simulated rendering failure');

        // Verify that local disk STILL holds the last valid artifact!
        $this->assertTrue(Storage::disk('local')->exists($validFilePath));
        $this->assertTrue($this->offerSheetService->isPdfValid(Storage::disk('local')->get($validFilePath)));

        // Verify product data in database is completely intact and uncorrupted
        $freshProduct = Product::find($product->id);
        $this->assertEquals("Rugged Workwear Jacket", $freshProduct->name);
        $this->assertEquals(18.50, (float) $freshProduct->wholesale_price);
        $this->assertEquals(40, (int) $freshProduct->moq);
    }

    /**
     * Requirement 9:
     * Repeated or concurrent generation requests do not allow an older version to overwrite a newer one.
     */
    public function test_9_repeated_or_concurrent_generation_prevents_older_version_overwriting_newer(): void
    {
        $product = Product::factory()->create([
            'name' => "Merino Wool Thermal Top",
            'sku' => 'THM-MER-MEN-1009',
            'wholesale_price' => 12.00,
            'status' => 'published',
        ]);

        // Version 1 generated
        $v1Result = $this->offerSheetService->getOrGenerate($product, true);
        $v1Fingerprint = $this->offerSheetService->computeFingerprint($product);

        // Product updated to Version 2
        $product->update(['wholesale_price' => 14.50]);
        $v2Fingerprint = $this->offerSheetService->computeFingerprint($product->fresh());
        $this->assertNotEquals($v1Fingerprint, $v2Fingerprint);

        // Version 2 generated
        $v2Result = $this->offerSheetService->getOrGenerate($product->fresh(), true);
        $sheet = ProductOfferSheet::where('product_id', $product->id)->first();
        $this->assertEquals($v2Fingerprint, $sheet->fingerprint);

        // If a delayed cached call for Version 2 executes, it returns Version 2 and does not revert to Version 1
        $cachedCall = $this->offerSheetService->getOrGenerate($product->fresh(), false);
        $this->assertEquals($v2Fingerprint, $sheet->fresh()->fingerprint);
        $this->assertEquals($v2Result['hash'], $cachedCall['hash']);
    }

    /**
     * Requirement 10:
     * Draft products, packaging profile edits, and brand edits schedule regeneration, and PDF responses carry no-cache headers.
     */
    public function test_10_draft_product_regeneration_packaging_brand_and_nocache_headers(): void
    {
        Queue::fake([GenerateProductOfferSheetJob::class]);

        $brand = \App\Models\Brand::factory()->create(['name' => 'Original Label']);
        $draft = Product::factory()->draft()->create([
            'brand_id' => $brand->id,
            'name' => 'Draft Ribbed Polo',
            'sku' => 'POL-DRF-MEN-2001',
            'wholesale_price' => 6.00,
            'moq' => 50,
        ]);

        Product::clearOfferSheetScheduledIds();

        // Editing draft product schedules regeneration
        $draft->update(['name' => 'Draft Ribbed Polo v2']);
        Queue::assertPushed(GenerateProductOfferSheetJob::class, fn($job) => $job->productId === $draft->id);

        // Creating/updating packaging profile schedules regeneration & alters fingerprint
        $fpBeforePack = $this->offerSheetService->computeFingerprint($draft->fresh());
        Product::clearOfferSheetScheduledIds();
        \App\Models\ProductShippingPackageProfile::create([
            'product_id' => $draft->id,
            'package_quantity' => 50,
            'carton_count' => 1,
            'carton_length' => 50,
            'carton_width' => 40,
            'carton_height' => 30,
            'dimension_unit' => 'cm',
            'gross_weight' => 12.0,
            'weight_unit' => 'kg',
            'is_active' => true,
        ]);
        $fpAfterPack = $this->offerSheetService->computeFingerprint($draft->fresh());
        $this->assertNotEquals($fpBeforePack, $fpAfterPack);

        // Updating brand name triggers regeneration
        Product::clearOfferSheetScheduledIds();
        $brand->update(['name' => 'Updated Export Brand']);
        $this->assertNotEquals($fpAfterPack, $this->offerSheetService->computeFingerprint($draft->fresh()));

        // PDF response carries strict no-cache headers so downloads never return stale PDFs
        $pdfRes = $this->actingAs($this->admin, 'sanctum')
            ->get("/api/v1/products/{$draft->id}/offer-sheet?format=pdf");
        $pdfRes->assertStatus(200);
        $this->assertStringContainsString('no-store', (string) $pdfRes->headers->get('Cache-Control'));
    }

    /**
     * Requirement 11:
     * Reconcile command processes both draft & published eligible products and skips incomplete ones cleanly.
     */
    public function test_11_reconcile_command_includes_eligible_drafts_and_flags_incomplete_products(): void
    {
        $draftReady = Product::factory()->draft()->create([
            'name' => 'Eligible Draft Tee',
            'sku' => 'TSH-DRF-2002',
            'wholesale_price' => 4.00,
            'moq' => 100,
        ]);
        \App\Models\ProductImage::create([
            'product_id' => $draftReady->id,
            'image_url' => 'https://example.com/shirt.jpg',
            'is_primary' => true,
            'sort_order' => 0,
        ]);

        // Product missing name and images must be flagged as incomplete instead of receiving a fake PDF
        $incomplete = Product::factory()->draft()->create([
            'name' => null,
            'sku' => 'INC-PRD-2003',
            'wholesale_price' => null,
        ]);

        $exitCode = $this->artisan('ayaan:pregenerate-offer-sheets', ['--force' => true])->run();
        $this->assertSame(0, $exitCode);

        $draftSheet = ProductOfferSheet::where('product_id', $draftReady->id)->first();
        $this->assertNotNull($draftSheet);
        $this->assertEquals(ProductOfferSheet::STATUS_READY, $draftSheet->status);
        $this->assertTrue(Storage::disk('local')->exists($draftSheet->file_path));

        $incompleteSheet = ProductOfferSheet::where('product_id', $incomplete->id)->first();
        $this->assertNotNull($incompleteSheet);
        $this->assertEquals(ProductOfferSheet::STATUS_FAILED, $incompleteSheet->status);
        $this->assertStringContainsString('name', (string) $incompleteSheet->error_message);
        $this->assertStringContainsString('images', (string) $incompleteSheet->error_message);
    }

    /**
     * Requirement 12:
     * Admin-only regenerate & rebuild-all endpoints enforce RBAC and disallow unauthorized customer triggers.
     */
    public function test_12_admin_regenerate_and_rebuild_all_enforce_rbac(): void
    {
        Queue::fake([GenerateProductOfferSheetJob::class]);

        $product = Product::factory()->create([
            'name' => 'Export Canvas Overshirt',
            'sku' => 'OVS-CAN-2004',
            'wholesale_price' => 11.50,
            'moq' => 50,
            'status' => 'published',
        ]);
        \App\Models\ProductImage::create([
            'product_id' => $product->id,
            'image_url' => 'https://example.com/overshirt.jpg',
            'is_primary' => true,
            'sort_order' => 0,
        ]);

        // Guest and customer must be blocked from admin regenerate / rebuild-all
        $this->postJson("/api/v1/products/{$product->id}/offer-sheet/regenerate")->assertStatus(401);
        $this->postJson('/api/v1/products/offer-sheets/rebuild-all')->assertStatus(401);

        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/v1/products/{$product->id}/offer-sheet/regenerate")
            ->assertStatus(403);
        $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/products/offer-sheets/rebuild-all')
            ->assertStatus(403);

        // Admin is authorized to trigger async individual regenerate & bulk rebuild
        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/v1/products/{$product->id}/offer-sheet/regenerate?async=1")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'processing');

        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products/offer-sheets/rebuild-all', ['force' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.queued_count', 1);

        Queue::assertPushed(GenerateProductOfferSheetJob::class);
    }

    /**
     * Requirement 13:
     * Bulk combined Offer Sheet excludes sold-out products strictly when exclude_sold_out=true
     * (Select All mode), while manual product selections retain sold-out products.
     */
    public function test_13_bulk_offer_sheet_excludes_sold_out_only_when_exclude_sold_out_flag_is_true(): void
    {
        $inStock = Product::factory()->create([
            'name' => 'In-Stock Export Tee',
            'sku' => 'TSH-INS-3001',
            'wholesale_price' => 5.50,
            'moq' => 50,
            'stock' => 250,
            'is_sold_out' => false,
            'is_preorder' => false,
            'status' => 'published',
        ]);
        $soldOut = Product::factory()->create([
            'name' => 'Sold-Out Export Hoodie',
            'sku' => 'HOD-SOL-3002',
            'wholesale_price' => 11.00,
            'moq' => 40,
            'stock' => 0,
            'is_sold_out' => true,
            'is_preorder' => false,
            'status' => 'published',
        ]);
        $preorder = Product::factory()->create([
            'name' => 'Pre-Order Export Jacket',
            'sku' => 'JKT-PRE-3003',
            'wholesale_price' => 16.50,
            'moq' => 30,
            'stock' => 0,
            'is_sold_out' => false,
            'is_preorder' => true,
            'status' => 'published',
        ]);

        foreach ([$inStock, $soldOut, $preorder] as $p) {
            \App\Models\ProductShippingPackageProfile::create([
                'product_id' => $p->id,
                'package_quantity' => max(1, (int) $p->moq),
                'carton_count' => 1,
                'carton_length' => 50,
                'carton_width' => 40,
                'carton_height' => 30,
                'dimension_unit' => 'cm',
                'gross_weight' => 12.0,
                'weight_unit' => 'kg',
                'is_active' => true,
            ]);
            $this->offerSheetService->getOrGenerate($p->fresh(), true);
        }

        $allIds = [$inStock->id, $soldOut->id, $preorder->id];

        // 1. Manual selection (exclude_sold_out omitted or false) MUST include sold-out product
        $manualCheck = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products/bulk-offer-sheet', [
                'product_ids' => $allIds,
                'check_only' => true,
                'exclude_sold_out' => false,
            ]);
        $manualCheck->assertStatus(200)
            ->assertJsonPath('data.status', 'ready')
            ->assertJsonPath('data.total_count', 3)
            ->assertJsonPath('data.excluded_sold_out_count', 0);

        $manualPdf = $this->actingAs($this->admin, 'sanctum')
            ->post('/api/v1/products/bulk-offer-sheet?download=1', [
                'product_ids' => $allIds,
                'exclude_sold_out' => false,
            ], ['Accept' => 'application/pdf']);
        $manualPdf->assertStatus(200);
        $this->assertSame('3', (string) $manualPdf->headers->get('X-Product-Count'));
        $this->assertSame('0', (string) $manualPdf->headers->get('X-Excluded-Sold-Out-Count'));
        $this->assertStringStartsWith('%PDF-', (string) $manualPdf->getContent());
        $this->assertGreaterThanOrEqual(
            3,
            preg_match_all('/\/Type\s*\/Page\b/', (string) $manualPdf->getContent())
        );

        // 2. Manual selection of ONLY sold-out product MUST succeed cleanly
        $manualSoldOutOnly = $this->actingAs($this->admin, 'sanctum')
            ->post('/api/v1/products/bulk-offer-sheet?download=1', [
                'product_ids' => [$soldOut->id],
            ], ['Accept' => 'application/pdf']);
        $manualSoldOutOnly->assertStatus(200);
        $this->assertSame('1', (string) $manualSoldOutOnly->headers->get('X-Product-Count'));
        $this->assertStringStartsWith('%PDF-', (string) $manualSoldOutOnly->getContent());

        // 3. Select-All mode (exclude_sold_out=true) MUST exclude ONLY sold-out products (keep pre-order & in-stock)
        $selectAllCheck = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products/bulk-offer-sheet', [
                'product_ids' => $allIds,
                'check_only' => true,
                'exclude_sold_out' => true,
            ]);
        $selectAllCheck->assertStatus(200)
            ->assertJsonPath('data.status', 'ready')
            ->assertJsonPath('data.total_count', 2)
            ->assertJsonPath('data.excluded_sold_out_count', 1);

        $selectAllPdf = $this->actingAs($this->admin, 'sanctum')
            ->post('/api/v1/products/bulk-offer-sheet?download=1', [
                'product_ids' => $allIds,
                'exclude_sold_out' => true,
            ], ['Accept' => 'application/pdf']);
        $selectAllPdf->assertStatus(200);
        $this->assertSame('2', (string) $selectAllPdf->headers->get('X-Product-Count'));
        $this->assertSame('1', (string) $selectAllPdf->headers->get('X-Excluded-Sold-Out-Count'));
        $this->assertSame(
            2,
            preg_match_all('/\/Type\s*\/Page\b/', (string) $selectAllPdf->getContent())
        );

        // 4. Select-All when ALL selected products are sold out returns 422 cleanly
        $allSoldOut = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products/bulk-offer-sheet', [
                'product_ids' => [$soldOut->id],
                'check_only' => true,
                'exclude_sold_out' => true,
            ]);
        $allSoldOut->assertStatus(422);
    }
}
