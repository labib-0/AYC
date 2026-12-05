<?php

namespace Tests\Feature\Documents;

use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductOfferSheet;
use App\Services\Documents\DocumentHelper;
use App\Services\Documents\DocumentPdfService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\PdfMergerService;
use App\Services\Documents\ProductOfferSheetService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class OfferSheetSinglePageTest extends TestCase
{
    use RefreshDatabase;

    private array $fixtureImages = [];

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        Storage::fake('local');
        Storage::fake('public');
    }

    protected function tearDown(): void
    {
        foreach ($this->fixtureImages as $path) {
            @unlink($path);
        }
        parent::tearDown();
    }

    public static function gallerySizes(): array
    {
        return ['no images' => [0], 'one image' => [1], 'eight images' => [8], 'twelve images' => [12]];
    }

    #[DataProvider('gallerySizes')]
    public function test_real_canonical_pdf_has_one_page_and_only_first_eight_images(int $imageCount): void
    {
        $product = $this->productWithImages($imageCount);
        $payload = app(OfferSheetService::class)->generateForProduct($product);
        $expectedGallery = array_slice(DocumentHelper::getProductGallery($product), 0, 8);
        $this->assertSame($expectedGallery, $payload['items'][0]['product_images']);
        $this->assertSame($expectedGallery, $payload['product_gallery']);

        $service = app(ProductOfferSheetService::class);
        $artifact = $service->getOrGenerate($product, true);
        $this->writeFixture("gallery-{$imageCount}.pdf", $artifact['content']);
        $this->assertSame(1, $this->pageCount($artifact['content']));
        $this->assertLessThan(ProductOfferSheetService::MAX_SIZE_BYTES, strlen($artifact['content']));
        // Fixtures use unique JPEGs, without masks, so each selected image has one image object.
        $this->assertSame(min(8, $imageCount), preg_match_all('/\/Subtype\s*\/Image\b/', $artifact['content']));

        $record = ProductOfferSheet::where('product_id', $product->id)->firstOrFail();
        $this->assertSame(1, (int) $record->page_count);
        $this->assertSame(min(8, $imageCount), $record->metadata['gallery_count']);
        $this->assertSame(hash('sha256', $artifact['content']), $record->checksum_sha256);
        $cached = $service->getOrGenerate($product);
        $this->assertTrue($cached['is_hit']);
        $this->assertSame($artifact['content'], $cached['content']);
    }

    public function test_gallery_cap_follows_primary_then_saved_order_after_deduplication(): void
    {
        $product = $this->productWithImages(12);
        $product->images()->update(['is_primary' => false]);
        $eighth = $product->images()->where('sort_order', 8)->firstOrFail();
        $eighth->update(['is_primary' => true]);
        $product = $product->fresh(['images']);

        $gallery = OfferSheetService::getProductGallery($product);
        $this->assertCount(8, $gallery);
        $this->assertSame($eighth->image_url, $gallery[0]);
        $this->assertSame($product->images->firstWhere('sort_order', 1)->image_url, $gallery[1]);
        $this->assertSame($product->images->firstWhere('sort_order', 7)->image_url, $gallery[7]);

        $service = app(ProductOfferSheetService::class);
        $fingerprint = $service->computeFingerprint($product);
        $product->images()->where('sort_order', 12)->update(['image_url' => '/storage/products/not-in-offer.jpg']);
        $this->assertSame($fingerprint, $service->computeFingerprint($product->fresh(['images'])));
    }

    public function test_dense_unicode_specs_and_all_price_tiers_remain_on_one_page(): void
    {
        $product = $this->productWithImages(12);
        $product->update([
            'name' => '𝗣𝗿𝗲𝗺𝗶𝘂𝗺 Café & Crème / Niño / Übergröße Cotton Collection with Coordinated Seasonal Colours and Extended Sizes',
            'material' => '100% combed cotton; mercerised jersey, reinforced seams and a soft brushed finish.',
            'design_type' => 'Original export design; private label embroidery',
            'colour_description' => 'Navy, charcoal, ivory, burgundy, forest green, taupe beige, light blue and natural ecru; mixed colour assortment.',
            'size_description' => 'XS, S, M, L, XL, 2XL, 3XL; mixed size ratio 1:2:2:2:1:1:1, available as individually labelled retail units.',
            'package_assortment_message' => 'Mixed colours and sizes in each export carton. Individually folded, sealed and labelled. Final packing list confirmed before dispatch.',
        ]);
        $payload = app(OfferSheetService::class)->generateForProduct($product->fresh());
        // Stress only the presentation DTO beyond real VARCHAR limits; no fake columns are persisted.
        $payload['items'][0]['material'] = '100% combed cotton; mercerised jersey with reinforced seams, soft brushed finish, ribbed collar and enzyme wash for lasting comfort.';
        $payload['items'][0]['design_type'] = 'Original export design, private label embroidery placement on request; contrasting rib trim and coordinated buttons.';
        $payload['items'][0]['specifications'] = ['Care' => 'Machine wash at 30°C; reshape while damp; do not bleach.', 'Origin' => 'Bangladesh', 'Finish' => 'Soft touch with reinforced shoulder tape and double needle hems.'];
        $payload['items'][0]['pricing_tiers'] = [
            ['tierName' => 'Standard', 'quantityBasis' => '50 pcs (Minimum Order)', 'unitPrice' => 5.25, 'totalPrice' => 262.50],
            ['tierName' => 'Bulk', 'quantityBasis' => '250-499 pcs', 'unitPrice' => 4.90, 'totalPrice' => 1225.00],
            ['tierName' => 'Volume Tier A', 'quantityBasis' => '500-749 pcs', 'unitPrice' => 4.70, 'totalPrice' => 2350.00],
            ['tierName' => 'Volume Tier B', 'quantityBasis' => '750-999 pcs', 'unitPrice' => 4.55, 'totalPrice' => 3412.50],
            ['tierName' => 'Full Stock', 'quantityBasis' => '1,000 pcs (Available Stock)', 'unitPrice' => 4.40, 'totalPrice' => 4400.00],
        ];
        $pdf = app(DocumentPdfService::class)->render($payload)->output(['compress' => 0]);
        $this->writeFixture('dense-unicode-and-pricing.pdf', $pdf);
        $this->assertSame(1, $this->pageCount($pdf));
        $this->assertSame(8, preg_match_all('/\/Subtype\s*\/Image\b/', $pdf));
        foreach (['Care', 'Origin', 'Finish', '262.50', '1,225.00', '2,350.00', '3,412.50', '4,400.00'] as $value) {
            $this->assertStringContainsString($value, $pdf, "All specification labels and commercial prices must survive fitting: {$value}");
        }
    }

    public function test_extended_unicode_uses_an_embedded_font_on_a_single_page(): void
    {
        $product = $this->productWithImages(1);
        $product->update(['name' => 'Cotton Collection / Łódź / Ελληνικά / Кириллица']);
        $payload = app(OfferSheetService::class)->generateForProduct($product->fresh());
        $binary = app(DocumentPdfService::class)->render($payload)->output(['compress' => 1]);
        $this->assertSame(1, $this->pageCount($binary));
        $this->assertStringContainsString('/ToUnicode', $binary);
        $this->assertStringContainsString('/FontFile2', $binary);
        $this->writeFixture('extended-unicode.pdf', $binary);
    }

    public function test_direct_and_canonical_merged_exports_have_one_page_per_product(): void
    {
        $first = $this->productWithImages(12, 'FIRST');
        $second = $this->productWithImages(1, 'SECOND');
        $payload = app(OfferSheetService::class)->generateForProduct($first);
        $payload['items'][] = app(OfferSheetService::class)->generateForProduct($second)['items'][0];
        $direct = app(DocumentPdfService::class)->render($payload)->output(['compress' => 0]);
        $this->assertSame(2, $this->pageCount($direct));
        $this->assertMergedPageTreeParents($direct);
        $this->assertStringNotContainsString('ORDER COMMERCIAL OFFER SUMMARY', $direct);
        $this->writeFixture('two-products-direct.pdf', $direct);

        $canonical = app(ProductOfferSheetService::class)->mergeProductsOfferSheets([$first, $second]);
        $this->assertSame(2, $this->pageCount($canonical['content']));
        $this->assertMergedPageTreeParents($canonical['content']);
        $this->writeFixture('two-products-canonical.pdf', $canonical['content']);
    }

    public function test_legacy_multipage_cache_is_rebuilt_and_new_cache_is_byte_identical(): void
    {
        $product = $this->productWithImages(8);
        $service = app(ProductOfferSheetService::class);
        $onePage = $service->getOrGenerate($product, true);
        $oldBinary = app(PdfMergerService::class)->merge([$onePage['content'], $onePage['content']]);
        $oldPath = "product_offer_sheets/{$product->id}/OFFER_SHEET_legacy-v18.pdf";
        Storage::disk('local')->put($oldPath, $oldBinary);
        ProductOfferSheet::where('product_id', $product->id)->update([
            'fingerprint' => 'legacy-v18', 'file_path' => $oldPath, 'page_count' => 2,
            'checksum_sha256' => hash('sha256', $oldBinary),
        ]);

        $fresh = $service->getOrGenerate($product);
        $this->assertFalse($fresh['is_hit']);
        $this->assertSame(1, $this->pageCount($fresh['content']));
        $this->assertNotSame(hash('sha256', $oldBinary), $fresh['hash']);
        $again = $service->getOrGenerate($product);
        $this->assertTrue($again['is_hit']);
        $this->assertSame($fresh['content'], $again['content']);
    }

    public function test_overflow_is_reported_without_truncating_or_publishing_multipage_output(): void
    {
        $product = $this->productWithImages(0);
        $payload = app(OfferSheetService::class)->generateForProduct($product);
        $payload['items'][0]['material'] = str_repeat('This entire material specification must remain visible. ', 700);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('cannot fit on one readable page');
        app(DocumentPdfService::class)->render($payload)->output();
    }

    public function test_overflow_preserves_last_good_pdf_and_marks_current_generation_failed(): void
    {
        $product = $this->productWithImages(0);
        $service = app(ProductOfferSheetService::class);
        $good = $service->getOrGenerate($product, true);
        $path = ProductOfferSheet::where('product_id', $product->id)->firstOrFail()->file_path;
        $product->update(['package_assortment_message' => str_repeat('Complete material details that cannot be omitted. ', 700)]);
        try {
            $service->getOrGenerate($product->fresh(), true);
            $this->fail('Unreadable overflow must be reported.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('cannot fit on one readable page', $exception->getMessage());
        }
        $this->assertSame(ProductOfferSheet::STATUS_FAILED, ProductOfferSheet::where('product_id', $product->id)->firstOrFail()->status);
        $this->assertSame($good['content'], Storage::disk('local')->get($path));
    }

    private function productWithImages(int $count, string $suffix = 'TEST'): Product
    {
        $product = Product::factory()->create([
            'name' => 'Premium Cotton Polo Shirt', 'sku' => "ONE-PAGE-{$suffix}-{$count}",
            'wholesale_price' => 5.25, 'moq' => 50, 'stock' => 1000, 'status' => 'published',
            'material' => '100% combed cotton', 'design_type' => 'Original Design',
            'size_description' => 'S, M, L, XL', 'colour_description' => 'Navy, Ivory, Charcoal',
        ]);
        for ($i = 1; $i <= $count; $i++) {
            $relative = "products/one-page-{$product->id}-{$i}.jpg";
            $path = public_path("storage/{$relative}");
            @mkdir(dirname($path), 0775, true);
            $canvas = imagecreatetruecolor(320, 400);
            $background = imagecolorallocate($canvas, 220 + ($i * 2) % 30, 226 + ($i * 3) % 25, 232 + ($i * 4) % 20);
            imagefill($canvas, 0, 0, $background);
            $navy = imagecolorallocate($canvas, 23, 34, 55);
            imagefilledrectangle($canvas, 75, 100, 245, 305, $navy);
            imagefilledrectangle($canvas, 35, 105, 285, 165, $navy);
            $white = imagecolorallocate($canvas, 255, 255, 255);
            imagestring($canvas, 5, 120, 205, "VIEW {$i}", $white);
            imagejpeg($canvas, $path, 80);
            imagedestroy($canvas);
            $this->fixtureImages[] = $path;
            ProductImage::create(['product_id' => $product->id, 'image_url' => "/storage/{$relative}", 'sort_order' => $i, 'is_primary' => $i === 1]);
        }
        return $product->fresh(['images', 'brand', 'pricingTiers', 'shippingPackageProfiles']);
    }

    private function assertMergedPageTreeParents(string $binary): void
    {
        preg_match_all('/([0-9]+)\s+0\s+obj\s*(<<[^>]*\/Type\s*\/Pages\b.*?>>)/s', $binary, $matches, PREG_SET_ORDER);
        $this->assertCount(3, $matches, 'Two one-page inputs must have one master and two source page trees.');
        foreach ($matches as $match) {
            if ((int) $match[1] !== 2) {
                $this->assertMatchesRegularExpression('/\/Parent\s+2\s+0\s+R\b/', $match[2], 'Source page-tree roots must point to the merged master, never to remapped source object 2.');
            }
        }
    }

    private function pageCount(string $binary): int
    {
        $this->assertStringStartsWith('%PDF-', $binary);
        $this->assertStringContainsString('%%EOF', $binary);
        return preg_match_all('/\/Type\s*\/Page\b/', $binary);
    }

    private function writeFixture(string $filename, string $binary): void
    {
        $directory = base_path('tests/artifacts/product-changes');
        @mkdir($directory, 0775, true);
        file_put_contents("{$directory}/{$filename}", $binary);
    }
}
