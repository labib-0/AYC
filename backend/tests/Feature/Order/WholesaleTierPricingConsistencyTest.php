<?php

namespace Tests\Feature\Order;

use App\Http\Resources\Api\V1\ProductResource;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductPricingTier;
use App\Models\ProductVariant;
use App\Models\User;
use App\Services\Order\OrderCalculationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class WholesaleTierPricingConsistencyTest extends TestCase
{
    use RefreshDatabase;

    protected Product $product;
    protected Brand $brand;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->brand = Brand::create([
            'name' => 'Calvin Klein',
            'slug' => 'calvin-klein',
            'is_active' => true,
        ]);

        $this->category = Category::create([
            'name' => 'Underwear',
            'slug' => 'underwear',
            'is_active' => true,
        ]);

        // Exact live product 245 specification
        $this->product = Product::create([
            'name' => "Premium Men's Boxer (Ready Stock)",
            'slug' => 'calvin-klein-mens-3pack-boxer-set-wholesale',
            'sku' => 'CAL-BOX-PRE-1151-02',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 1.92,
            'full_stock_price' => 1.90,
            'moq' => 200,
            'stock' => 1000,
            'initial_stock' => 1000,
            'bulk_pricing_enabled' => false,
            'bulk_threshold' => 400,
            'bulk_price' => 1.85,
            'status' => 'published',
            'package_units' => 200,
        ]);

        ProductPricingTier::create([
            'product_id' => $this->product->id,
            'min_quantity' => 200,
            'max_quantity' => null,
            'unit_price' => 1.92,
        ]);
    }

    public function test_product_resource_returns_moq_price_as_primary_price()
    {
        $request = Request::create('/api/v1/products/' . $this->product->slug);
        $resource = (new ProductResource($this->product))->toArray($request);

        // Primary price must be the default eligible MOQ unit price ($1.92), NOT full stock ($1.90)
        $this->assertEquals(1.92, $resource['price']);
        $this->assertEquals(1.92, $resource['default_eligible_moq_unit_price']);
        $this->assertEquals(1.92, $resource['defaultEligibleMoqUnitPrice']);
        $this->assertEquals(1.92, $resource['moq_unit_price']);
        $this->assertEquals(1.92, $resource['moqUnitPrice']);

        // Lowest customer unit price ($1.90) is preserved for reference
        $this->assertEquals(1.90, $resource['lowest_customer_unit_price']);
        $this->assertEquals(1.90, $resource['lowestCustomerUnitPrice']);
        $this->assertEquals(1.90, $resource['fullStockPrice']);
    }

    public function test_get_unit_price_for_quantity_calculates_correct_tier_prices()
    {
        // 1. MOQ quantity: 200 pcs -> $1.92
        $price200 = $this->product->getUnitPriceForQuantity(200);
        $this->assertEquals(1.92, $price200);

        // 2. Intermediate quantity: 400 pcs -> $1.92 (bulk disabled)
        $price400 = $this->product->getUnitPriceForQuantity(400);
        $this->assertEquals(1.92, $price400);

        // 3. Attempting full_stock mode for non-qualifying quantity (200 pcs) -> falls through to $1.92
        $price200FullStockMode = $this->product->getUnitPriceForQuantity(200, 'full_stock');
        $this->assertEquals(1.92, $price200FullStockMode);

        // 4. Qualifying full-stock quantity: 1,000 pcs -> $1.90
        $price1000 = $this->product->getUnitPriceForQuantity(1000);
        $this->assertEquals(1.90, $price1000);

        $price1000FullStockMode = $this->product->getUnitPriceForQuantity(1000, 'full_stock');
        $this->assertEquals(1.90, $price1000FullStockMode);
    }

    public function test_disabled_bulk_pricing_tier_is_ignored()
    {
        // bulk_pricing_enabled is false, so quantity 500 should NOT receive bulk_price (1.85)
        $price = $this->product->getUnitPriceForQuantity(500);
        $this->assertEquals(1.92, $price);

        // When bulk_pricing_enabled is enabled, bulk price applies
        $this->product->update(['bulk_pricing_enabled' => true]);
        $priceWithBulk = $this->product->getUnitPriceForQuantity(500);
        $this->assertEquals(1.85, $priceWithBulk);
    }

    public function test_order_calculation_service_rejects_price_tampering()
    {
        $calculator = new OrderCalculationService();

        // Customer attempts to purchase 200 pcs (MOQ) at $1.90 (ineligible full-stock price)
        $tamperedItems = [
            [
                'product_id' => $this->product->id,
                'quantity' => 200,
                'unit_price' => 1.90, // Tampered price
                'pricing_mode' => 'standard',
            ]
        ];

        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage("Price mismatch for '{$this->product->name}'. Authoritative price for 200 pcs is \$1.92, but received \$1.90.");

        $calculator->calculate($tamperedItems, shippingDeliveryMode: 'fob', shippingCountryCode: 'US');
    }

    public function test_order_calculation_service_accepts_authoritative_prices()
    {
        $calculator = new OrderCalculationService();

        // 1. Valid standard purchase at 200 pcs @ $1.92
        $validStandard = [
            [
                'product_id' => $this->product->id,
                'quantity' => 200,
                'unit_price' => 1.92,
                'pricing_mode' => 'standard',
            ]
        ];

        $res1 = $calculator->calculate($validStandard, shippingDeliveryMode: 'fob', shippingCountryCode: 'US');
        $this->assertEquals(384.00, $res1['subtotal']);
        $this->assertEquals(1.92, $res1['lines'][0]['unit_price']);

        // 2. Valid full-stock purchase at 1,000 pcs @ $1.90
        $validFullStock = [
            [
                'product_id' => $this->product->id,
                'quantity' => 1000,
                'unit_price' => 1.90,
                'pricing_mode' => 'full_stock',
            ]
        ];

        $res2 = $calculator->calculate($validFullStock, shippingDeliveryMode: 'fob', shippingCountryCode: 'US');
        $this->assertEquals(1900.00, $res2['subtotal']);
        $this->assertEquals(1.90, $res2['lines'][0]['unit_price']);
    }
}
