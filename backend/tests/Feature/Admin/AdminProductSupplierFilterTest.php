<?php

namespace Tests\Feature\Admin;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminProductSupplierFilterTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $customer;
    private Brand $brand;
    private Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create([
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        $this->customer = User::factory()->create([
            'role' => 'customer',
            'is_super_admin' => false,
        ]);

        $this->brand = Brand::factory()->create([
            'name' => 'TestBrand',
            'slug' => 'testbrand',
            'is_active' => true,
        ]);

        $this->category = Category::factory()->create([
            'name' => 'Tees',
            'slug' => 'tees',
        ]);
    }

    public function test_creating_product_without_supplier_defaults_to_ayc(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', [
                'name' => 'Default Supplier Tee',
                'slug' => 'default-supplier-tee',
                'sku' => 'DST-AYC-001',
                'brand_id' => $this->brand->id,
                'category_id' => $this->category->id,
                'categories' => [$this->category->id],
                'audience' => 'MEN',
                'design_type' => 'ORIGINAL',
                'wholesale_price' => 12.50,
                'full_stock_price' => 10.00,
                'moq' => 10,
                'stock' => 100,
                'status' => 'draft',
            ]);

        $response->assertStatus(201);
        $this->assertSame('AYC', $response->json('data.supplier_name'));
        $this->assertSame('AYC', $response->json('data.supplierName'));
        $this->assertSame('AYC', $response->json('data.supplier.name'));

        $productId = (int) $response->json('data.id');
        $this->assertSame('AYC', DB::table('products')->where('id', $productId)->value('supplier_name'));
    }

    public function test_creating_and_editing_product_normalizes_ayc_and_preserves_custom_supplier(): void
    {
        $createRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/products', [
                'name' => 'Normalized AYC Case Tee',
                'slug' => 'normalized-ayc-case-tee',
                'sku' => 'DST-AYC-002',
                'brand_id' => $this->brand->id,
                'supplier_name' => '  ayc  ',
                'wholesale_price' => 14.00,
                'full_stock_price' => 11.00,
                'moq' => 5,
                'stock' => 50,
                'status' => 'draft',
            ]);

        $createRes->assertStatus(201);
        $this->assertSame('AYC', $createRes->json('data.supplier_name'));

        $productId = (int) $createRes->json('data.id');

        // Edit to custom supplier
        $customRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'supplier_name' => '  Sohan Knitwear  ',
            ]);
        $customRes->assertStatus(200);
        $this->assertSame('Sohan Knitwear', $customRes->json('data.supplier_name'));

        // Editing with 'Ayaan Clothing' alias canonicalizes cleanly to 'AYC'
        $aliasRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'supplier_name' => '  Ayaan   Clothing  ',
            ]);
        $aliasRes->assertStatus(200);
        $this->assertSame('AYC', $aliasRes->json('data.supplier_name'));
        $this->assertSame('AYC', DB::table('products')->where('id', $productId)->value('supplier_name'));

        // Edit back to custom supplier before testing partial edit & clear
        $customAgainRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'supplier_name' => '  Sohan Knitwear  ',
            ]);
        $customAgainRes->assertStatus(200);
        $this->assertSame('Sohan Knitwear', $customAgainRes->json('data.supplier_name'));

        // Partial edit without supplier field preserves existing custom supplier
        $partialRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'name' => 'Updated Name Only',
            ]);
        $partialRes->assertStatus(200);
        $this->assertSame('Updated Name Only', $partialRes->json('data.name'));
        $this->assertSame('Sohan Knitwear', $partialRes->json('data.supplier_name'));

        // Clearing supplier text resets cleanly to default AYC
        $resetRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/products/{$productId}", [
                'supplier_name' => '',
            ]);
        $resetRes->assertStatus(200);
        $this->assertSame('AYC', $resetRes->json('data.supplier_name'));
    }

    public function test_admin_products_suppliers_endpoint_and_index_meta_return_deduplicated_sorted_list(): void
    {
        Product::factory()->create([
            'name' => 'Prod AYC',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'AYC',
        ]);
        $pAyaanAlias = Product::factory()->create([
            'name' => 'Prod Ayaan Alias',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'AYC',
        ]);
        DB::table('products')->where('id', $pAyaanAlias->id)->update(['supplier_name' => 'Ayaan Clothing']);
        Product::factory()->create([
            'name' => 'Prod ayc lower',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'ayc',
        ]);
        Product::factory()->create([
            'name' => 'Prod Sohan Upper 1',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'Sohan',
        ]);
        Product::factory()->create([
            'name' => 'Prod Sohan Upper 2',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'Sohan',
        ]);
        Product::factory()->create([
            'name' => 'Prod Sohan Lower',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'sohan',
        ]);
        Product::factory()->create([
            'name' => 'Prod Nuru',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'Nuru',
        ]);

        // Unauthenticated cannot access /products/suppliers
        $this->getJson('/api/v1/products/suppliers')->assertStatus(401);

        // Customer cannot access /products/suppliers
        $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/products/suppliers')
            ->assertStatus(403);

        // Admin receives deduplicated list with AYC pinned first
        $supRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products/suppliers');
        $supRes->assertStatus(200);
        $this->assertSame(['AYC', 'Nuru', 'Sohan'], $supRes->json('data'));

        // Admin products index meta also carries suppliers
        $indexRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true');
        $indexRes->assertStatus(200);
        $this->assertSame(['AYC', 'Nuru', 'Sohan'], $indexRes->json('meta.suppliers'));
    }

    public function test_admin_multi_select_supplier_filter_and_public_isolation(): void
    {
        $pAyc = Product::factory()->create([
            'name' => 'Inhouse Hoodie',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'AYC',
            'status' => 'published',
        ]);
        // Simulate a legacy row whose supplier_name remained NULL in SQL
        $pLegacyNull = Product::factory()->create([
            'name' => 'Legacy Empty Supplier Hoodie',
            'brand_id' => $this->brand->id,
            'status' => 'published',
        ]);
        DB::table('products')->where('id', $pLegacyNull->id)->update(['supplier_name' => null]);

        $pSohan = Product::factory()->create([
            'name' => 'Sohan Jacket',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'sohan',
            'status' => 'published',
        ]);
        $pNuru = Product::factory()->create([
            'name' => 'Nuru Chino',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'Nuru',
            'status' => 'published',
        ]);
        $pComma = Product::factory()->create([
            'name' => 'Comma Textiles Shirt',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'Alpha Textiles, Ltd',
            'status' => 'published',
        ]);

        // 1. Default (no supplier filter) returns all 5
        $allRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true&all=true');
        $allRes->assertStatus(200);
        $this->assertCount(5, $allRes->json('data'));

        // Simulate un-migrated row storing raw 'Ayaan Clothing'
        $pAyaanRaw = Product::factory()->create([
            'name' => 'Raw Ayaan Clothing Tee',
            'brand_id' => $this->brand->id,
            'status' => 'published',
        ]);
        DB::table('products')->where('id', $pAyaanRaw->id)->update(['supplier_name' => 'Ayaan Clothing']);

        // 2. Single supplier AYC returns pAyc + pLegacyNull + pAyaanRaw
        $aycRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true&all=true&supplier=AYC');
        $aycRes->assertStatus(200);
        $aycIds = collect($aycRes->json('data'))->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $this->assertEquals(collect([$pAyc->id, $pLegacyNull->id, $pAyaanRaw->id])->sort()->values()->all(), $aycIds);

        // 2b. Querying supplier='Ayaan Clothing' also resolves to AYC set
        $aliasFilterRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true&all=true&supplier=' . urlencode('Ayaan Clothing'));
        $aliasFilterRes->assertStatus(200);
        $aliasIds = collect($aliasFilterRes->json('data'))->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $this->assertEquals(collect([$pAyc->id, $pLegacyNull->id, $pAyaanRaw->id])->sort()->values()->all(), $aliasIds);

        // 3. Multi-select comma-separated: AYC + Sohan (case-insensitive against 'sohan')
        $multiRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true&all=true&supplier=' . urlencode('AYC,Sohan'));
        $multiRes->assertStatus(200);
        $multiIds = collect($multiRes->json('data'))->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $this->assertEquals(collect([$pAyc->id, $pLegacyNull->id, $pAyaanRaw->id, $pSohan->id])->sort()->values()->all(), $multiIds);

        // 4. Multi-select array query param + comma-containing supplier JSON encoding
        $jsonParam = urlencode(json_encode(['Alpha Textiles, Ltd', 'Nuru']));
        $jsonRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/v1/products?isAdmin=true&all=true&supplier={$jsonParam}");
        $jsonRes->assertStatus(200);
        $jsonIds = collect($jsonRes->json('data'))->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $this->assertEquals(collect([$pNuru->id, $pComma->id])->sort()->values()->all(), $jsonIds);

        // 5. Only Suppliers mode (__only_suppliers__) excludes home AYC / Ayaan Clothing / legacy blank rows and selects all external suppliers
        $onlySupRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/products?isAdmin=true&all=true&supplier=__only_suppliers__');
        $onlySupRes->assertStatus(200);
        $onlySupIds = collect($onlySupRes->json('data'))->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $this->assertEquals(collect([$pSohan->id, $pNuru->id, $pComma->id])->sort()->values()->all(), $onlySupIds);
    }

    public function test_public_and_customer_callers_cannot_filter_by_supplier_or_receive_meta_suppliers(): void
    {
        Product::factory()->create([
            'name' => 'Secret Mill Jacket',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'SecretMill',
            'status' => 'published',
        ]);
        Product::factory()->create([
            'name' => 'Inhouse Hoodie',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'AYC',
            'status' => 'published',
        ]);

        // 1. Unauthenticated guest with ?supplier=SecretMill&isAdmin=true
        $guestRes = $this->getJson('/api/v1/products?supplier=SecretMill&isAdmin=true');
        $guestRes->assertStatus(200);
        $this->assertArrayNotHasKey('suppliers', $guestRes->json('meta') ?? []);
        $this->assertCount(2, $guestRes->json('data'));
        foreach ($guestRes->json('data') as $item) {
            $this->assertArrayNotHasKey('supplier_name', $item);
            $this->assertArrayNotHasKey('supplierName', $item);
            $this->assertArrayNotHasKey('supplier', $item);
            $this->assertArrayNotHasKey('supplier_id', $item);
            $this->assertArrayNotHasKey('supplierId', $item);
        }

        // 2. Logged-in customer with ?supplier=SecretMill&isAdmin=true
        $customerRes = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/products?supplier=SecretMill&isAdmin=true');
        $customerRes->assertStatus(200);
        $this->assertArrayNotHasKey('suppliers', $customerRes->json('meta') ?? []);
        $this->assertCount(2, $customerRes->json('data'));
    }

    public function test_canonicalize_ayaan_clothing_migration_unifies_raw_records_to_ayc(): void
    {
        $pRawAlias = Product::factory()->create([
            'name' => 'Legacy Ayaan Clothing Item',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'AYC',
        ]);
        $pKeepSohan = Product::factory()->create([
            'name' => 'Sohan Item',
            'brand_id' => $this->brand->id,
            'supplier_name' => 'Sohan',
        ]);
        DB::table('products')->where('id', $pRawAlias->id)->update(['supplier_name' => '  Ayaan   Clothing  ']);

        $migration = require database_path('migrations/2026_12_16_000002_canonicalize_ayaan_clothing_supplier_to_ayc.php');
        $migration->up();

        $this->assertSame('AYC', DB::table('products')->where('id', $pRawAlias->id)->value('supplier_name'));
        $this->assertSame('Sohan', DB::table('products')->where('id', $pKeepSohan->id)->value('supplier_name'));
    }
}
