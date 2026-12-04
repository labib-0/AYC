<?php

namespace Tests\Feature\B2b;

use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RfqAdminTrashManagementTest extends TestCase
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
     * Test 1: Admin can query /api/v1/admin/rfqs/summary and receive decoupled counts
     */
    public function test_admin_can_access_rfq_summary_with_decoupled_active_and_deleted_counts(): void
    {
        // 2 active quotes
        Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-TEST-001',
            'buyer_name' => 'Buyer One',
            'buyer_email' => 'one@example.com',
            'company_name' => 'Company One',
            'destination_country' => 'United States',
            'destination_city' => 'New York',
            'status' => 'PENDING',
        ]);

        Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-TEST-002',
            'buyer_name' => 'Buyer Two',
            'buyer_email' => 'two@example.com',
            'company_name' => 'Company Two',
            'destination_country' => 'United Kingdom',
            'destination_city' => 'London',
            'status' => 'APPROVED',
        ]);

        // 1 soft-deleted quote
        $deletedQuote = Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-TEST-003',
            'buyer_name' => 'Buyer Three',
            'buyer_email' => 'three@example.com',
            'company_name' => 'Company Three',
            'destination_country' => 'Germany',
            'destination_city' => 'Berlin',
            'status' => 'PENDING',
        ]);
        $deletedQuote->delete();

        $response = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/admin/rfqs/summary');

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
            'data' => [
                'totalRfqs' => 2,
                'pending' => 1,
                'approved' => 1,
                'rejected' => 0,
                'deleted' => 1,
            ],
        ]);
    }

    /**
     * Test 2: Non-admin customer cannot access summary endpoint and receives 403
     */
    public function test_non_admin_cannot_access_summary_and_receives_403(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/admin/rfqs/summary');

        $response->assertStatus(403);
    }

    /**
     * Test 3: Customer cannot query soft-deleted RFQs using status=DELETED or trashed=1
     */
    public function test_non_admin_cannot_access_trash_records_via_status_or_trashed_params(): void
    {
        $response1 = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/rfq?status=DELETED');

        $response1->assertStatus(403);

        $response2 = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/rfq?trashed=1');

        $response2->assertStatus(403);
    }

    /**
     * Test 4: Admin can list deleted RFQs via /api/v1/admin/rfqs/deleted
     */
    public function test_admin_can_list_deleted_rfqs(): void
    {
        $activeQuote = Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-ACTIVE-101',
            'buyer_name' => 'Active Buyer',
            'buyer_email' => 'active@example.com',
            'company_name' => 'Active Corp',
            'destination_country' => 'United States',
            'status' => 'PENDING',
        ]);

        $trashedQuote = Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-TRASH-102',
            'buyer_name' => 'Trash Buyer',
            'buyer_email' => 'trash@example.com',
            'company_name' => 'Trash Corp',
            'destination_country' => 'United States',
            'status' => 'UNDER_REVIEW',
        ]);
        $trashedQuote->delete();

        $response = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/v1/admin/rfqs/deleted');

        $response->assertStatus(200);
        $data = $response->json('data');

        $rfqNumbers = collect($data)->pluck('rfq_number')->all();
        $this->assertContains('RFQ-TRASH-102', $rfqNumbers);
        $this->assertNotContains('RFQ-ACTIVE-101', $rfqNumbers);
    }

    /**
     * Test 5: Admin can restore soft-deleted RFQ and all original relationships are preserved
     */
    public function test_admin_can_restore_soft_deleted_rfq_and_preserve_all_relationships(): void
    {
        $quote = Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-RESTORE-201',
            'buyer_name' => 'Restore Candidate',
            'buyer_email' => 'restore@example.com',
            'company_name' => 'Restore Inc',
            'destination_country' => 'France',
            'destination_city' => 'Paris',
            'status' => 'UNDER_REVIEW',
        ]);

        $item = QuoteItem::create([
            'quote_id' => $quote->id,
            'product_id' => $this->product->id,
            'product_name' => 'Organic Cotton Crewneck',
            'sku' => 'OCC-001',
            'quantity' => 200,
            'target_price' => 10.50,
        ]);

        // Soft delete
        $quote->delete();
        $this->assertSoftDeleted('quotes', ['id' => $quote->id]);

        // Restore via admin API
        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/v1/admin/rfqs/{$quote->id}/restore");

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
        ]);

        // Assert record is restored in database
        $this->assertNotSoftDeleted('quotes', ['id' => $quote->id]);

        $freshQuote = Quote::with('items')->find($quote->id);
        $this->assertNotNull($freshQuote);
        $this->assertNull($freshQuote->deleted_at);
        $this->assertEquals('RFQ-RESTORE-201', $freshQuote->rfq_number);
        $this->assertEquals('UNDER_REVIEW', $freshQuote->status);
        $this->assertEquals('Restore Candidate', $freshQuote->buyer_name);
        $this->assertEquals('Restore Inc', $freshQuote->company_name);
        $this->assertCount(1, $freshQuote->items);
        $this->assertEquals('OCC-001', $freshQuote->items->first()->sku);
        $this->assertEquals(200, $freshQuote->items->first()->quantity);
    }

    /**
     * Test 6: Admin can inspect soft-deleted RFQ detail
     */
    public function test_admin_can_inspect_soft_deleted_rfq_detail(): void
    {
        $quote = Quote::create([
            'user_id' => $this->customer->id,
            'rfq_number' => 'RFQ-INSPECT-301',
            'buyer_name' => 'Inspect Candidate',
            'buyer_email' => 'inspect@example.com',
            'company_name' => 'Inspect Fabrics Ltd',
            'status' => 'PENDING',
        ]);
        $quote->delete();

        $response = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/v1/admin/rfqs/{$quote->id}");

        $response->assertStatus(200);
        $this->assertEquals('RFQ-INSPECT-301', $response->json('data.rfq_number'));
    }
}
