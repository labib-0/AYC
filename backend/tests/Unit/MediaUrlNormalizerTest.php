<?php

namespace Tests\Unit;

use App\Models\Brand;
use App\Models\HomepageBanner;
use App\Models\ProductImage;
use App\Support\MediaUrlNormalizer;
use PHPUnit\Framework\TestCase;

class MediaUrlNormalizerTest extends TestCase
{
    public function test_strips_retired_ayc_storage_prefix_preserving_origin_and_canonical_paths(): void
    {
        $this->assertNull(MediaUrlNormalizer::stripRetiredAdminStoragePrefix(null));
        $this->assertSame('', MediaUrlNormalizer::stripRetiredAdminStoragePrefix(''));
        $this->assertSame(
            '/storage/brands/primark.svg',
            MediaUrlNormalizer::stripRetiredAdminStoragePrefix('/ayc/storage/brands/primark.svg')
        );
        $this->assertSame(
            'https://ayaanclothing.com/storage/products/item.webp',
            MediaUrlNormalizer::stripRetiredAdminStoragePrefix('https://ayaanclothing.com/ayc/storage/products/item.webp')
        );
        $this->assertSame(
            '/storage/products/item.webp',
            MediaUrlNormalizer::stripRetiredAdminStoragePrefix('/storage/products/item.webp')
        );
        $this->assertSame(
            '/efg27/storage/products/item.webp',
            MediaUrlNormalizer::stripRetiredAdminStoragePrefix('/efg27/storage/products/item.webp')
        );
    }

    public function test_models_normalize_legacy_ayc_storage_attributes_on_read(): void
    {
        $brand = new Brand(['logo_url' => '/ayc/storage/brands/demo.webp']);
        $this->assertSame('/storage/brands/demo.webp', $brand->logo_url);

        $image = new ProductImage(['image_url' => '/ayc/storage/products/demo.webp']);
        $this->assertSame('/storage/products/demo.webp', $image->image_url);

        $banner = new HomepageBanner(['image_url' => 'https://ayaanclothing.com/ayc/storage/banners/hero.webp']);
        $this->assertSame('https://ayaanclothing.com/storage/banners/hero.webp', $banner->image_url);
    }
}
