<?php

namespace Tests\Feature\Shipping;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductShippingCountryRate;
use App\Models\ProductVariant;
use App\Models\User;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CartCheckoutShippingReconciliationTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private Brand $brand;
    private Category $category;
    private Product $productA;
    private Product $productB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'b2b_approval_status' => 'approved',
            'email_verified_at' => now(),
        ]);

        $this->brand = Brand::create(['name' => 'Ayaan Line', 'slug' => 'ayaan-line', 'is_active' => true]);
        $this->category = Category::create(['name' => 'Knits', 'slug' => 'knits', 'is_active' => true]);

        $this->productA = Product::create([
            'product_id' => 'AYC-CK-A',
            'name' => 'Crewneck Tee Alpha',
            'slug' => 'crewneck-tee-alpha',
            'sku' => 'AYN-CK-A',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 10,
            'stock' => 1000,
            'wholesale_price' => 10.00,
            'shipping_door_to_door_default_usd' => 2.00,
            'shipping_fob_default_usd' => 0.70,
        ]);
        ProductVariant::create([
            'product_id' => $this->productA->id,
            'title' => 'M',
            'size' => 'M',
            'stock' => 1000,
            'sku' => 'AYN-CK-A-M',
            'is_active' => true,
        ]);
        ProductShippingCountryRate::create([
            'product_id' => $this->productA->id,
            'country_code' => 'US',
            'door_to_door_price_usd' => 1.50,
            'fob_price_usd' => null,
        ]);
        ProductShippingCountryRate::create([
            'product_id' => $this->productA->id,
            'country_code' => 'DE',
            'door_to_door_price_usd' => 2.25,
            'fob_price_usd' => 0.50,
        ]);

        $this->productB = Product::create([
            'product_id' => 'AYC-CK-B',
            'name' => 'Fleece Hoodie Beta',
            'slug' => 'fleece-hoodie-beta',
            'sku' => 'AYN-CK-B',
            'brand_id' => $this->brand->id,
            'category_id' => $this->category->id,
            'status' => 'published',
            'moq' => 10,
            'stock' => 1000,
            'wholesale_price' => 20.00,
            'shipping_door_to_door_default_usd' => 3.50,
            'shipping_fob_default_usd' => 1.00,
        ]);
        ProductVariant::create([
            'product_id' => $this->productB->id,
            'title' => 'L',
            'size' => 'L',
            'stock' => 1000,
            'sku' => 'AYN-CK-B-L',
            'is_active' => true,
        ]);
    }

    public function test_cart_allows_browsing_unselected_and_creates_distinct_rows_for_different_shipping_tuples(): void
    {
        // 1. Add without shipping selection -> succeeds cleanly (missing_selection)
        $res1 = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productA->id,
            'size' => 'M',
            'quantity' => 10,
        ]);
        $res1->assertStatus(200)
            ->assertJsonPath('data.shipping_reconciliation.status', 'missing_selection')
            ->assertJsonPath('data.shipping_reconciliation.requires_consolidated_selection', true);

        // 2. Add SAME product/size with Door-to-Door US -> distinct row #2 created!
        $res2 = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productA->id,
            'size' => 'M',
            'quantity' => 10,
            'shipping_method' => 'door_to_door',
            'shipping_country_code' => 'US',
        ]);
        $res2->assertStatus(200)
            ->assertJsonCount(2, 'data.items');

        // 3. Add SAME product/size with FOB DE -> distinct row #3 created!
        $res3 = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productA->id,
            'size' => 'M',
            'quantity' => 10,
            'shipping_method' => 'fob',
            'shipping_country_code' => 'DE',
        ]);
        $res3->assertStatus(200)
            ->assertJsonCount(3, 'data.items');

        // 4. Rejects legacy discuss_directly in cart
        $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productB->id,
            'size' => 'L',
            'quantity' => 10,
            'shipping_method' => 'discuss_directly',
            'shipping_country_code' => 'US',
        ])->assertStatus(422);
    }

    public function test_case_a_uniform_cart_derives_preselection_and_calculates_shipping_once(): void
    {
        $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productA->id,
            'size' => 'M',
            'quantity' => 10,
            'shipping_method' => 'door_to_door',
            'shipping_country_code' => 'US',
        ])->assertStatus(200);

        $cartRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productB->id,
            'size' => 'L',
            'quantity' => 10,
            'shipping_method' => 'door_to_door',
            'shipping_country_code' => 'US',
        ]);

        // Case A: Uniform door_to_door + US -> auto_derived without forcing re-pick
        $cartRes->assertStatus(200)
            ->assertJsonPath('data.shipping_reconciliation.status', 'auto_derived')
            ->assertJsonPath('data.shipping_reconciliation.requires_consolidated_selection', false)
            ->assertJsonPath('data.shipping_reconciliation.derived_method', 'door_to_door')
            ->assertJsonPath('data.shipping_reconciliation.derived_country_code', 'US');

        // Checkout calculates:
        // productA: 10 * $10 = $100 goods + 10 * $1.50 (US override) = $15 shipping
        // productB: 10 * $20 = $200 goods + 10 * $3.50 (default) = $35 shipping
        // Total goods = $300, Shipping ONCE = $50, Grand Total = $350
        $orderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Case A Buyer',
            'shipping_address1' => '100 Main St',
            'shipping_city' => 'Austin',
            'shipping_postal_code' => '78701',
            'shipping_country_code' => 'US',
            'shipping_delivery_mode' => 'door_to_door',
            'payment_method' => 'proforma_invoice',
        ]);
        $orderRes->assertStatus(201)
            ->assertJsonPath('data.shipping_cost', 50)
            ->assertJsonPath('data.total_amount', 350);
    }

    public function test_case_b_conflict_reconciliation_overrides_all_items_with_single_consolidated_choice(): void
    {
        // Cart item 1: Door-to-Door US
        $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productA->id,
            'size' => 'M',
            'quantity' => 10,
            'shipping_method' => 'door_to_door',
            'shipping_country_code' => 'US',
        ])->assertStatus(200);

        // Cart item 2: FOB GB (mixed method AND country -> conflict_method_and_country)
        $cartRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/cart', [
            'product_id' => $this->productB->id,
            'size' => 'L',
            'quantity' => 10,
            'shipping_method' => 'fob',
            'shipping_country_code' => 'GB',
        ]);
        $cartRes->assertStatus(200)
            ->assertJsonPath('data.shipping_reconciliation.status', 'conflict_method_and_country')
            ->assertJsonPath('data.shipping_reconciliation.requires_consolidated_selection', true);

        // Consolidated checkout using FOB + DE:
        // FOB is always buyer-arranged ($0.00 shipping, excluded from payable total): Merchandise = $300, Total = $300.00
        $orderRes = $this->actingAs($this->customer, 'sanctum')->postJson('/api/v1/orders', [
            'email' => $this->customer->email,
            'shipping_name' => 'Case B Buyer',
            'shipping_address1' => '100 Friedrichstr',
            'shipping_city' => 'Berlin',
            'shipping_postal_code' => '10117',
            'shipping_country_code' => 'DE',
            'shipping_delivery_mode' => 'fob',
            'payment_method' => 'proforma_invoice',
        ]);
        $orderRes->assertStatus(201);
        $order = Order::with('items')->findOrFail($orderRes->json('data.id'));

        $this->assertEquals('fob', $order->shipping_delivery_mode);
        $this->assertEquals('fob_discuss_directly', $order->shipping_pricing_model);
        $this->assertEquals('DE', $order->shipping_country_code);
        $this->assertFalse((bool) $order->shipping_included_in_payable);
        $this->assertEquals(0.00, (float) $order->shipping_cost);
        $this->assertEquals(300.00, (float) $order->total_amount);

        // Every item received the consolidated method & country with null per-piece FOB shipping fee
        foreach ($order->items as $item) {
            $this->assertEquals('fob', $item->shipping_method);
            $this->assertEquals('DE', $item->shipping_country_code);
            $this->assertNull($item->shipping_rate_per_piece_usd);
            $this->assertNull($item->shipping_line_total_usd);
        }
    }
}
