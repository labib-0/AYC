<?php

namespace Tests\Feature\Order;

use App\Http\Resources\Api\V1\CartItemResource;
use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\Inventory;
use App\Models\Product;
use App\Models\ProductPricingTier;
use App\Models\ProductVariant;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Tests\TestCase;

class CartFullStockAuthoritativePriceMismatchTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected Brand $brand;
    protected Category $category;
    protected Product $product;
    protected Warehouse $warehouse;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'email_verified_at' => now(),
        ]);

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

        $this->warehouse = Warehouse::create([
            'name' => 'Main Facility',
            'code' => 'WH-MAIN',
            'is_active' => true,
        ]);

        // Product configured identically to the production incident report:
        // Name: "Premium Men's Boxer (Ready Stock)"
        // Standard: 200 PCS @ $1.92
        // Bulk: Disabled
        // Full Stock: 600 PCS available @ $1.90
        $this->product = Product::create([
            'name' => "Premium Men's Boxer (Ready Stock)",
            'slug' => 'calvin-klein-mens-3pack-boxer-set-wholesale',
            'sku' => 'CAL-BOX-PRE-1151-02',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'wholesale_price' => 1.92,
            'full_stock_price' => 1.90,
            'moq' => 200,
            'stock' => 600,
            'initial_stock' => 600,
            'bulk_pricing_enabled' => false,
            'bulk_threshold' => 400,
            'bulk_price' => 1.85,
            'status' => 'published',
            'package_units' => 200,
        ]);

        // Create variants totaling 600 units
        $sizes = ['S', 'M', 'L', 'XL'];
        foreach ($sizes as $size) {
            $variant = ProductVariant::create([
                'product_id' => $this->product->id,
                'title' => "Size {$size}",
                'size' => $size,
                'color' => 'Black',
                'sku' => "CAL-BOX-PRE-1151-02-{$size}",
                'stock' => 150,
                'price' => 1.92,
            ]);

            Inventory::create([
                'product_id' => $this->product->id,
                'product_variant_id' => $variant->id,
                'warehouse_id' => $this->warehouse->id,
                'quantity' => 150,
            ]);
        }
    }

    /**
     * Test adding 600 PCS to cart evaluates to $1.90 / pc and $1,140.00 subtotal,
     * strictly rejecting phantom $1.34 / pc and $804.00 subtotal.
     */
    public function test_cart_full_stock_600_pcs_calculates_1140_and_never_1_34_or_804()
    {
        $response = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart/items', [
            'product_id' => $this->product->id,
            'quantity' => 600,
            'size' => 'Assorted',
            'pricing_mode' => 'full_stock',
        ]);

        $response->assertStatus(200);
        $data = $response->json('data');

        $this->assertNotEmpty($data['items']);
        $item = $data['items'][0];

        // Authoritative verification: 600 units @ $1.90 = $1,140.00
        $this->assertEquals(600, $item['quantity']);
        $this->assertEquals(1.90, (float) $item['unit_price'], 'Unit price must be authoritative $1.90 for full stock.');
        $this->assertEquals(1140.00, (float) $item['line_total'], 'Line total must be $1,140.00 (600 * $1.90).');
        $this->assertEquals(1140.00, (float) $data['subtotal'], 'Cart subtotal must be $1,140.00.');

        // Explicitly assert that the phantom $1.34 / $804.00 is NOT returned
        $this->assertNotEquals(1.34, (float) $item['unit_price'], 'Unit price must NOT be the corrupted 30% discount $1.34.');
        $this->assertNotEquals(804.00, (float) $item['line_total'], 'Line total must NOT be $804.00.');
    }

    /**
     * Test cart quantity transitions:
     * - 200 PCS -> $1.92 ($384.00)
     * - 400 PCS -> $1.92 ($768.00)
     * - 600 PCS -> $1.90 ($1,140.00)
     */
    public function test_cart_quantity_changes_maintain_authoritative_tier_pricing()
    {
        // 1. Add 200 PCS (Standard tier MOQ)
        $addRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart/items', [
            'product_id' => $this->product->id,
            'quantity' => 200,
            'size' => 'Assorted',
            'pricing_mode' => 'standard',
        ]);
        $addRes->assertStatus(200);
        $item200 = $addRes->json('data.items.0');
        $this->assertEquals(200, $item200['quantity']);
        $this->assertEquals(1.92, (float) $item200['unit_price']);
        $this->assertEquals(384.00, (float) $item200['line_total']);

        // 2. Update to 400 PCS (bulk disabled -> stays standard $1.92)
        $upd400 = $this->actingAs($this->customer, 'sanctum')->putJson('/api/v1/cart/items', [
            'item_id' => (int) $item200['id'],
            'quantity' => 400,
            'pricing_mode' => 'standard',
        ]);
        $upd400->assertStatus(200);
        $item400 = $upd400->json('data.items.0');
        $this->assertEquals(400, $item400['quantity']);
        $this->assertEquals(1.92, (float) $item400['unit_price']);
        $this->assertEquals(768.00, (float) $item400['line_total']);

        // 3. Update to 600 PCS (Full Stock tier -> switches to $1.90)
        $upd600 = $this->actingAs($this->customer, 'sanctum')->putJson('/api/v1/cart/items', [
            'item_id' => (int) $item200['id'],
            'quantity' => 600,
            'pricing_mode' => 'full_stock',
        ]);
        $upd600->assertStatus(200);
        $item600 = $upd600->json('data.items.0');
        $this->assertEquals(600, $item600['quantity']);
        $this->assertEquals(1.90, (float) $item600['unit_price']);
        $this->assertEquals(1140.00, (float) $item600['line_total']);

        // 4. Reduce back to 200 PCS -> reverts to standard $1.92 ($384.00)
        $down200 = $this->actingAs($this->customer, 'sanctum')->putJson('/api/v1/cart/items', [
            'item_id' => (int) $item200['id'],
            'quantity' => 200,
            'pricing_mode' => 'standard',
        ]);
        $down200->assertStatus(200);
        $revertedItem = $down200->json('data.items.0');
        $this->assertEquals(200, $revertedItem['quantity']);
        $this->assertEquals(1.92, (float) $revertedItem['unit_price']);
        $this->assertEquals(384.00, (float) $revertedItem['line_total']);
    }

    /**
     * Test CartItemResource serializes complete tier and full-stock pricing metadata.
     */
    public function test_cart_item_resource_serializes_complete_pricing_metadata()
    {
        $cart = Cart::create(['user_id' => $this->customer->id, 'status' => 'active']);
        $cartItem = CartItem::create([
            'cart_id' => $cart->id,
            'product_id' => $this->product->id,
            'size' => 'Assorted',
            'quantity' => 600,
            'pricing_mode' => 'full_stock',
        ]);

        $cartItem->load(['product.images', 'product.brand', 'variant']);

        $request = Request::create('/api/v1/cart');
        $resource = (new CartItemResource($cartItem))->toArray($request);

        $this->assertEquals(1.90, $resource['unit_price']);
        $this->assertEquals(1140.00, $resource['line_total']);

        $prod = $resource['product'];
        $this->assertNotNull($prod);
        $this->assertEquals(1.92, $prod['wholesalePrice']);
        $this->assertEquals(1.92, $prod['standardPrice']);
        $this->assertEquals(1.90, $prod['fullStockPrice']);
        $this->assertEquals(1.90, $prod['full_stock_price']);
        $this->assertEquals(1.90, $prod['configuredFullStockPrice']);
        $this->assertTrue($prod['isFullStockEligible']);
        $this->assertEquals(600, $prod['fullStockQuantity']);
        $this->assertFalse($prod['bulkPricingEnabled']);
    }
}
