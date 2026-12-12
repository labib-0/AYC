<?php

namespace Tests\Feature\Documents;

use App\Jobs\SendOrderConfirmationEmailJob;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\Quotation;
use App\Models\QuotationItem;
use App\Models\Quote;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\PdfMergerService;
use App\Services\Documents\ProductOfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\View;
use Tests\TestCase;

class OfferSheetSummaryPageRemovalTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private ProductOfferSheetService $productOfferSheetService;
    private OfferSheetService $offerSheetService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->admin = User::factory()->create([
            'name' => 'Commercial Director',
            'email' => 'director@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->customer = User::factory()->create([
            'name' => 'Global Apparel Buyer',
            'email' => 'buyer@globalapparel.test',
            'role' => 'customer',
        ]);

        $this->productOfferSheetService = app(ProductOfferSheetService::class);
        $this->offerSheetService = app(OfferSheetService::class);

        Storage::fake('local');
        Storage::fake('public');
    }

    /**
     * Create a valid 1x1 PNG file in fake public storage and return its /storage/... URL.
     */
    private function createTestImageUrl(string $filename): string
    {
        $png = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
        );
        Storage::disk('public')->put("products/{$filename}", $png);
        $publicDiskPath = Storage::disk('public')->path("products/{$filename}");
        $publicDir = public_path('storage/products');
        if (!is_dir($publicDir)) {
            @mkdir($publicDir, 0775, true);
        }
        @copy($publicDiskPath, "{$publicDir}/{$filename}");

        return "/storage/products/{$filename}";
    }

    private function createProductWithGallery(string $name, string $sku, int $imageCount = 2): Product
    {
        $firstUrl = $this->createTestImageUrl(strtolower($sku) . '_1.png');

        $product = Product::create([
            'name' => $name,
            'slug' => strtolower($sku) . '-' . uniqid(),
            'sku' => $sku,
            'brand' => 'Ayaan Export Label',
            'audience' => 'UNISEX',
            'wholesale_price' => 10.00,
            'standard_price' => 10.00,
            'price' => 10.00,
            'moq' => 50,
            'stock' => 500,
            'status' => 'published',
            'description' => "High-density export garment specification for {$name}.",
            'design_type' => 'Original Export Design',
            'material' => '100% Organic Combed Cotton 220 GSM',
            'fabric' => '100% Organic Combed Cotton 220 GSM',
            'size_description' => 'S, M, L, XL',
            'colour_description' => 'Navy, Ivory, Charcoal',
            'primary_image_url' => $firstUrl,
            'unit_weight_kg' => 0.25,
            'gross_weight' => 15.0,
            'cbm' => 0.06,
        ]);

        for ($i = 1; $i <= $imageCount; $i++) {
            $url = $i === 1 ? $firstUrl : $this->createTestImageUrl(strtolower($sku) . "_{$i}.png");
            ProductImage::create([
                'product_id' => $product->id,
                'image_url' => $url,
                'is_primary' => $i === 1,
                'sort_order' => $i,
            ]);
        }

        return $product->fresh(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles']);
    }

    private function createOrderWithProducts(array $products): Order
    {
        $subtotal = 0.0;
        $order = Order::create([
            'order_number' => 'AYN-TEST-' . strtoupper(uniqid()),
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'Global Apparel Sourcing',
            'shipping_phone' => '+1 555 210 9900',
            'shipping_address1' => '500 Fashion Ave',
            'shipping_city' => 'New York',
            'shipping_region' => 'NY',
            'shipping_postal_code' => '10018',
            'shipping_country_code' => 'US',
            'status' => 'pending',
            'payment_status' => 'paid',
            'payment_method' => 'transfer',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 500.00,
            'shipping_cost' => 240.00,
            'shipping_delivery_mode' => 'door_to_door',
            'shipping_weight_kg' => 20.0,
            'shipping_rate_per_kg_usd' => 12.00,
            'shipping_included_in_payable' => true,
            'shipping_method' => 'Door to Door',
            'carrier' => 'Aramex / UPS',
            'tax_amount' => 0.00,
            'discount_amount' => 0.00,
            'total_amount' => 740.00,
        ]);

        foreach ($products as $p) {
            $qty = 50;
            $unitPrice = 10.00;
            $lineTotal = $qty * $unitPrice;
            $subtotal += $lineTotal;

            OrderItem::create([
                'order_id' => $order->id,
                'product_id' => $p->id,
                'product_name' => $p->name,
                'sku' => $p->sku,
                'quantity' => $qty,
                'unit_price' => $unitPrice,
                'line_total' => $lineTotal,
                'unit_weight_kg' => 0.25,
                'line_weight_kg' => 12.5,
                'product_image_url' => $p->primary_image_url,
            ]);
        }

        $order->update([
            'subtotal' => $subtotal,
            'total_amount' => $subtotal + 240.00,
        ]);

        return $order->fresh(['items.product', 'user']);
    }

    /**
     * Parse raw PDF objects, resolve ordered leaf /Page objects from /Pages tree,
     * decompress /FlateDecode content streams, and extract readable text per page.
     *
     * @return array<int, string> Zero-indexed list of extracted text per page
     */
    private function extractTextPerPage(string $pdfBinary): array
    {
        $objects = [];
        $offset = 0;

        while (preg_match('/([0-9]+)\s+0\s+obj\b/s', $pdfBinary, $m, PREG_OFFSET_CAPTURE, $offset)) {
            $objId = (int) $m[1][0];
            $bodyStart = $m[0][1] + strlen($m[0][0]);
            $endPos = strpos($pdfBinary, 'endobj', $bodyStart);
            if ($endPos === false) {
                break;
            }
            $body = substr($pdfBinary, $bodyStart, $endPos - $bodyStart);
            $streamData = '';

            if (preg_match('/^(.*?)>>\s*stream\r?\n(.*)endstream/s', $body, $sm)) {
                $dict = $sm[1] . '>>';
                // Strip only the EOL delimiter preceding `endstream`, never raw compressed bytes ending in \r/\n.
                $rawStream = preg_replace('/\r?\n$/', '', $sm[2]);
                if (str_contains($dict, '/FlateDecode')) {
                    $decoded = @gzuncompress($rawStream);
                    if ($decoded === false) {
                        $decoded = @gzinflate($rawStream);
                    }
                    if ($decoded === false && $rawStream !== $sm[2]) {
                        $decoded = @gzuncompress($sm[2]);
                    }
                    $streamData = $decoded !== false ? $decoded : '';
                } else {
                    $streamData = $rawStream;
                }
            } else {
                $dict = $body;
            }

            $objects[$objId] = [
                'dict' => $dict,
                'stream' => $streamData,
            ];
            $offset = $endPos + 6;
        }

        $catalogRootPagesId = null;
        foreach ($objects as $id => $obj) {
            if (str_contains($obj['dict'], '/Type /Catalog') && preg_match('/\/Pages\s+(\d+)\s+0\s+R/', $obj['dict'], $pm)) {
                $catalogRootPagesId = (int) $pm[1];
                break;
            }
        }
        $this->assertNotNull($catalogRootPagesId, 'PDF must contain a valid /Catalog -> /Pages root.');

        $orderedPageIds = [];
        $walkPages = function (int $nodeId) use (&$walkPages, &$orderedPageIds, $objects): void {
            if (!isset($objects[$nodeId])) {
                return;
            }
            $dict = $objects[$nodeId]['dict'];
            if (preg_match('/\/Kids\s*\[(.*?)\]/s', $dict, $km)) {
                preg_match_all('/(\d+)\s+0\s+R/', $km[1], $refs);
                foreach ($refs[1] as $childIdRaw) {
                    $walkPages((int) $childIdRaw);
                }
                return;
            }
            if (str_contains($dict, '/Type /Page')) {
                $orderedPageIds[] = $nodeId;
            }
        };
        $walkPages($catalogRootPagesId);

        $pageTexts = [];
        foreach ($orderedPageIds as $pageId) {
            $dict = $objects[$pageId]['dict'];
            $contentIds = [];
            if (preg_match('/\/Contents\s*\[(.*?)\]/s', $dict, $cm)) {
                preg_match_all('/(\d+)\s+0\s+R/', $cm[1], $refs);
                $contentIds = array_map('intval', $refs[1]);
            } elseif (preg_match('/\/Contents\s+(\d+)\s+0\s+R/', $dict, $cm)) {
                $contentIds = [(int) $cm[1]];
            }

            $rawTextOperators = '';
            foreach ($contentIds as $cid) {
                if (isset($objects[$cid])) {
                    $rawTextOperators .= "\n" . $objects[$cid]['stream'];
                }
            }

            // Collect literal strings inside (...) PDF text operators
            $extracted = [];
            if (preg_match_all('/\(((?:\\\\.|[^\\\\()])*)\)/s', $rawTextOperators, $tm)) {
                foreach ($tm[1] as $tok) {
                    $unescaped = str_replace(['\\(', '\\)', '\\\\'], ['(', ')', '\\'], $tok);
                    $extracted[] = $unescaped;
                }
            }
            $pageTexts[] = trim(preg_replace('/\s+/', ' ', implode('', $extracted)));
        }

        return $pageTexts;
    }

    public function test_single_product_order_offer_sheet_starts_directly_on_page_1_without_summary_page(): void
    {
        $product = $this->createProductWithGallery('Heritage Heavyweight Fleece Hoodie', 'AYN-HOD-A01', 2);
        $order = $this->createOrderWithProducts([$product]);

        $canonicalProductPdf = $this->productOfferSheetService->getOrGenerate($product, true);
        $canonicalProductPages = $this->extractTextPerPage($canonicalProductPdf['content']);
        $this->assertCount(1, $canonicalProductPages, 'Each product Offer Sheet must contain exactly one page.');

        // Customer download path
        $custRes = $this->actingAs($this->customer, 'sanctum')
            ->get("/api/v1/orders/{$order->id}/documents/OFFER_SHEET/pdf");
        $custRes->assertStatus(200);
        $customerPdfBinary = $custRes->getContent();

        // Admin download path (using ORDER_SHEET alias & ?format=pdf preview path)
        $adminRes = $this->actingAs($this->admin, 'sanctum')
            ->get("/api/v1/orders/{$order->id}/documents/ORDER_SHEET?format=pdf");
        $adminRes->assertStatus(200);
        $adminPdfBinary = $adminRes->getContent();

        // Email attachment path (SendOrderConfirmationEmailJob calls ProductOfferSheetService::getOrGenerateForOrder)
        $emailOfferArtifact = $this->productOfferSheetService->getOrGenerateForOrder($order);
        $this->assertTrue($this->productOfferSheetService->isPdfValid($emailOfferArtifact['content']));

        // Byte-for-byte SHA-256 parity across customer, admin, and email generation paths
        $this->assertSame(hash('sha256', $customerPdfBinary), hash('sha256', $adminPdfBinary));
        $this->assertSame(hash('sha256', $customerPdfBinary), $emailOfferArtifact['hash']);

        // Also verify SendOrderConfirmationEmailJob source uses ProductOfferSheetService::getOrGenerateForOrder
        $emailJobSrc = file_get_contents(app_path('Jobs/SendOrderConfirmationEmailJob.php'));
        $this->assertStringContainsString('ProductOfferSheetService', $emailJobSrc);
        $this->assertStringContainsString('getOrGenerateForOrder', $emailJobSrc);

        $orderPages = $this->extractTextPerPage($customerPdfBinary);
        $this->assertCount(count($canonicalProductPages), $orderPages, 'Order Offer Sheet page count must equal the product Offer Sheet without an extra cover page.');

        foreach ($orderPages as $idx => $pageText) {
            $this->assertNotSame('', trim($pageText), "Page " . ($idx + 1) . " must not be blank.");
            $this->assertStringNotContainsString('ORDER COMMERCIAL OFFER SUMMARY', $pageText);
            $this->assertStringNotContainsString('Total Order Payable', $pageText);
            $this->assertStringNotContainsString('Merchandise Subtotal', $pageText);
        }

        // Page 1 must be the actual Offer Sheet product presentation
        $this->assertStringContainsString('OFFER SHEET', $orderPages[0]);
        $this->assertStringContainsString('Heritage Heavyweight Fleece Hoodie', $orderPages[0]);
        $this->assertStringContainsString('AYN-HOD-A01', $orderPages[0]);
        $this->assertStringContainsString('PRODUCT GALLERY', $orderPages[0]);

        // Product images remain embedded inside the PDF
        $this->assertStringContainsString('/Subtype /Image', $customerPdfBinary);
    }

    public function test_multi_product_order_offer_sheet_preserves_page_order_and_omits_summary_page(): void
    {
        $productA = $this->createProductWithGallery('Alpine Canvas Work Jacket', 'SKU-ALPHA-01', 2);
        $productB = $this->createProductWithGallery('Studio Relaxed Cargo Trouser', 'SKU-BETA-02', 14);
        $order = $this->createOrderWithProducts([$productA, $productB]);

        $artA = $this->productOfferSheetService->getOrGenerate($productA, true);
        $artB = $this->productOfferSheetService->getOrGenerate($productB, true);
        $pagesA = $this->extractTextPerPage($artA['content']);
        $pagesB = $this->extractTextPerPage($artB['content']);

        // Galleries longer than eight are capped, never continued on another page.
        $this->assertCount(1, $pagesA);
        $this->assertCount(1, $pagesB, 'Product B with 14 images must still occupy exactly one page.');

        $mergedOrderPdf = $this->productOfferSheetService->getOrGenerateForOrder($order);
        $mergedPages = $this->extractTextPerPage($mergedOrderPdf['content']);

        $this->assertCount(
            count($pagesA) + count($pagesB),
            $mergedPages,
            'Merged multi-product Offer Sheet must match the exact sum of product Offer Sheet pages without any summary cover page.'
        );

        foreach ($mergedPages as $idx => $pageText) {
            $this->assertNotSame('', trim($pageText), "Merged page " . ($idx + 1) . " must not be blank.");
            $this->assertStringNotContainsString('ORDER COMMERCIAL OFFER SUMMARY', $pageText);
            $this->assertStringNotContainsString('Total Order Payable', $pageText);
        }

        // First page belongs to Product A; subsequent product section begins with Product B
        $this->assertStringContainsString('OFFER SHEET', $mergedPages[0]);
        $this->assertStringContainsStringIgnoringCase('Alpine Canvas Work Jacket', $mergedPages[0]);
        $this->assertStringContainsString('SKU-ALPHA-01', $mergedPages[0]);

        $productBStartIndex = count($pagesA);
        $this->assertStringContainsString('OFFER SHEET', $mergedPages[$productBStartIndex]);
        $this->assertStringContainsStringIgnoringCase('Studio Relaxed Cargo Trouser', $mergedPages[$productBStartIndex]);
        $this->assertStringContainsString('SKU-BETA-02', $mergedPages[$productBStartIndex]);
        // Gallery, specifications, and all prices share Product B's single page.
        $this->assertStringContainsString('PRODUCT GALLERY', $mergedPages[$productBStartIndex]);
        $this->assertStringContainsString('SPECIFICATIONS', $mergedPages[$productBStartIndex]);
        $this->assertStringContainsString('PRICING', $mergedPages[$productBStartIndex]);

        // Second call hits the v2 merged cache cleanly without regenerating a summary cover
        $cachedCall = $this->productOfferSheetService->getOrGenerateForOrder($order);
        $this->assertTrue($cachedCall['is_hit']);
        $this->assertSame($mergedOrderPdf['hash'], $cachedCall['hash']);
    }

    public function test_mixed_active_and_trashed_products_remain_in_historical_offer_pack(): void
    {
        $active = $this->createProductWithGallery('Active Cotton Shirt', 'ACTIVE-SHEET', 2);
        $trashed = $this->createProductWithGallery('Retained Linen Shirt', 'TRASHED-SHEET', 8);
        $order = $this->createOrderWithProducts([$active, $trashed]);
        $trashed->delete();

        $artifact = $this->productOfferSheetService->getOrGenerateForOrder($order->fresh(['items.product', 'user']));
        $pages = $this->extractTextPerPage($artifact['content']);
        $this->assertCount(2, $pages);
        $this->assertStringContainsString('ACTIVE-SHEET', $pages[0]);
        $this->assertStringContainsString('TRASHED-SHEET', $pages[1]);
    }

    public function test_mixed_linked_and_purged_product_snapshots_are_not_omitted(): void
    {
        $active = $this->createProductWithGallery('Active Cotton Shirt', 'ACTIVE-SHEET', 2);
        $purged = $this->createProductWithGallery('Historical Linen Shirt', 'HISTORICAL-SHEET', 2);
        $order = $this->createOrderWithProducts([$active, $purged]);
        $order->items()->where('product_id', $purged->id)->update(['product_id' => null]);
        $order = $order->fresh(['items.product', 'user']);

        $artifact = $this->productOfferSheetService->getOrGenerateForOrder($order);
        $pages = $this->extractTextPerPage($artifact['content']);
        $this->assertCount(2, $pages);
        $this->assertStringContainsString('ACTIVE-SHEET', $pages[0]);
        $this->assertStringContainsString('HISTORICAL-SHEET', $pages[1]);
        $this->assertStringContainsString('500.00', $pages[1]);
        $cached = $this->productOfferSheetService->getOrGenerateForOrder($order);
        $this->assertTrue($cached['is_hit']);
        $this->assertSame($artifact['hash'], $cached['hash']);
    }

    public function test_new_layout_invalidates_legacy_order_and_quotation_caches_but_preserves_invoice_caches(): void
    {
        $legacyService = new class extends CommercialPdfArtifactService {
            protected function layoutVersionFor(string $normalizedDocType): string
            {
                return self::LAYOUT_VERSION;
            }
        };
        $currentService = app(CommercialPdfArtifactService::class);
        $product = $this->createProductWithGallery('Cache Retained Cotton Shirt', 'CACHE-RETAINED', 12);
        $order = $this->createOrderWithProducts([$product]);
        $orderPayload = $this->offerSheetService->generateForOrder($order);
        $legacyOrder = $legacyService->getOrGenerateForOrder($order, 'OFFER_SHEET', $orderPayload, false);
        $legacyOrderFingerprint = $legacyService->computeOrderFingerprint($order, 'OFFER_SHEET', false);
        $twoPages = app(PdfMergerService::class)->merge([$legacyOrder['content'], $legacyOrder['content']]);
        Storage::disk('local')->put("documents_cache/order_{$order->id}/OFFER_SHEET_{$legacyOrderFingerprint}.pdf", $twoPages);

        $freshOrder = $currentService->getOrGenerateForOrder($order, 'OFFER_SHEET', $orderPayload, false);
        $this->assertFalse($freshOrder['is_hit'], 'An old layout cache must not survive a layout version change.');
        $orderPages = $this->extractTextPerPage($freshOrder['content']);
        $this->assertCount(1, $orderPages);
        $this->assertStringContainsString('CACHE-RETAINED', $orderPages[0]);
        $this->assertStringContainsString('500.00', $orderPages[0]);
        $this->assertSame($freshOrder['hash'], $currentService->getOrGenerateForOrder($order, 'OFFER_SHEET', $orderPayload, false)['hash']);
        $this->assertSame(
            $legacyService->computeOrderFingerprint($order, 'PROFORMA_INVOICE', false),
            $currentService->computeOrderFingerprint($order, 'PROFORMA_INVOICE', false),
            'An offer-only layout update must leave invoice cache keys unchanged.'
        );

        $quotation = Quotation::create([
            'user_id' => $this->customer->id, 'quotation_number' => 'QT-CACHE-' . uniqid(),
            'buyer_name' => $this->customer->name, 'buyer_email' => $this->customer->email,
            'company_name' => 'Historical Buyer', 'status' => 'sent', 'currency' => 'USD',
            'subtotal' => 500.00, 'grand_total' => 500.00, 'valid_until' => now()->addDays(7),
        ]);
        QuotationItem::create([
            'quotation_id' => $quotation->id, 'product_id' => $product->id, 'product_name' => $product->name,
            'sku' => $product->sku, 'quantity' => 50, 'unit_price' => 10.00, 'line_total' => 500.00,
        ]);
        $quotePayload = $this->offerSheetService->generateForQuotation($quotation->fresh(['items.product']));
        $quotePayload['docType'] = $quotePayload['doc_type'] = 'OFFER_SHEET';
        $legacyQuote = $legacyService->getOrGenerateForQuotation($quotation, 'OFFER_SHEET', $quotePayload, false);
        $legacyQuoteFingerprint = $legacyService->computeQuotationFingerprint($quotation, 'OFFER_SHEET', false);
        Storage::disk('local')->put("documents_cache/quotation_{$quotation->id}/OFFER_SHEET_{$legacyQuoteFingerprint}.pdf",
            app(PdfMergerService::class)->merge([$legacyQuote['content'], $legacyQuote['content']]));

        $freshQuote = $currentService->getOrGenerateForQuotation($quotation, 'OFFER_SHEET', $quotePayload, false);
        $this->assertFalse($freshQuote['is_hit']);
        $quotePages = $this->extractTextPerPage($freshQuote['content']);
        $this->assertCount(1, $quotePages);
        $this->assertStringContainsString('CACHE-RETAINED', $quotePages[0]);
        $this->assertStringContainsString('500.00', $quotePages[0]);
        $this->assertSame($freshQuote['hash'], $currentService->getOrGenerateForQuotation($quotation, 'OFFER_SHEET', $quotePayload, false)['hash']);
    }

    public function test_offer_sheet_blade_and_quotation_offer_sheet_never_render_summary_page(): void
    {
        $product = $this->createProductWithGallery('Garment Dyed Crewneck Tee', 'SKU-TEE-99', 2);
        $order = $this->createOrderWithProducts([$product]);

        // Even when OfferSheetService::generateForOrder returns order_summary metadata for JSON callers,
        // the Blade PDF template must never render ORDER COMMERCIAL OFFER SUMMARY
        $payload = $this->offerSheetService->generateForOrder($order, 'ORDER_SHEET');
        $html = View::make('pdf.offer-sheet', ['doc' => $payload])->render();
        $this->assertStringNotContainsString('ORDER COMMERCIAL OFFER SUMMARY', $html);
        $this->assertStringNotContainsString('Total Order Payable', $html);
        $this->assertStringContainsString('OFFER SHEET', $html);
        $this->assertStringContainsString('Garment Dyed Crewneck Tee', $html);

        // Quotation OFFER_SHEET endpoint also starts directly on product Offer Sheet without summary page
        $quote = Quote::create([
            'rfq_number' => 'RFQ-TEST-' . uniqid(),
            'user_id' => $this->customer->id,
            'buyer_name' => $this->customer->name,
            'buyer_email' => $this->customer->email,
            'buyer_phone' => '+1 555 210 9900',
            'company_name' => 'Global Apparel Buyer Co.',
            'destination_country' => 'US',
            'destination_city' => 'New York',
            'status' => 'quoted',
        ]);

        $quotation = Quotation::create([
            'quotation_number' => 'QT-TEST-' . uniqid(),
            'quote_id' => $quote->id,
            'user_id' => $this->customer->id,
            'buyer_name' => $this->customer->name,
            'buyer_email' => $this->customer->email,
            'buyer_phone' => '+1 555 210 9900',
            'company_name' => 'Global Apparel Buyer Co.',
            'destination_country' => 'US',
            'destination_city' => 'New York',
            'currency' => 'USD',
            'subtotal' => 500.00,
            'shipping_fee' => 120.00,
            'tax_amount' => 0.00,
            'discount_total' => 0.00,
            'grand_total' => 620.00,
            'status' => 'sent',
        ]);

        QuotationItem::create([
            'quotation_id' => $quotation->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'sku' => $product->sku,
            'quantity' => 50,
            'unit_price' => 10.00,
            'line_total' => 500.00,
        ]);

        $qRes = $this->actingAs($this->customer, 'sanctum')
            ->get("/api/v1/quotations/{$quotation->id}/documents/OFFER_SHEET?format=pdf");
        $qRes->assertStatus(200);
        $qPages = $this->extractTextPerPage($qRes->getContent());
        $this->assertNotEmpty($qPages);
        foreach ($qPages as $pageText) {
            $this->assertNotSame('', trim($pageText));
            $this->assertStringNotContainsString('ORDER COMMERCIAL OFFER SUMMARY', $pageText);
        }
        $this->assertStringContainsString('OFFER SHEET', $qPages[0]);
        $this->assertStringContainsStringIgnoringCase('Garment Dyed Crewneck Tee', $qPages[0]);
    }

    public function test_proforma_invoice_and_commercial_invoice_retain_full_financial_summaries(): void
    {
        $product = $this->createProductWithGallery('Twill Utility Overshirt', 'SKU-OVR-12', 1);
        $order = $this->createOrderWithProducts([$product]);

        $piService = app(ProformaInvoiceService::class);
        $ciService = app(CommercialInvoiceService::class);
        $artifactService = app(CommercialPdfArtifactService::class);

        $piPayload = $piService->generateForOrder($order);
        $piArtifact = $artifactService->getOrGenerateForOrder($order, 'PROFORMA_INVOICE', $piPayload, false);
        $piPages = $this->extractTextPerPage($piArtifact['content']);
        $piCombined = implode("\n", $piPages);

        $this->assertStringContainsString('PROFORMA INVOICE', $piCombined);
        $this->assertStringContainsString('740.00', $piCombined);
        $this->assertStringContainsString('240.00', $piCombined);

        $ciPayload = $ciService->generateForOrder($order);
        $ciArtifact = $artifactService->getOrGenerateForOrder($order, 'COMMERCIAL_INVOICE', $ciPayload, true);
        $ciPages = $this->extractTextPerPage($ciArtifact['content']);
        $ciCombined = implode("\n", $ciPages);

        $this->assertStringContainsString('COMMERCIAL INVOICE', $ciCombined);
        $this->assertStringContainsString('740.00', $ciCombined);
        $this->assertStringContainsString('240.00', $ciCombined);
    }
}

