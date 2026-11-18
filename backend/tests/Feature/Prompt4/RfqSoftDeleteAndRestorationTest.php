<?php

namespace Tests\Feature\Prompt4;

use App\Models\Product;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\RfqMessage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RfqSoftDeleteAndRestorationTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $buyerA;
    private User $buyerB;
    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->buyerA = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
            'email' => 'buyera@example.com',
        ]);

        $this->buyerB = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
            'email' => 'buyerb@example.com',
        ]);

        $this->product = Product::create([
            'name' => 'Woven Linen Trousers',
            'slug' => 'woven-linen-trousers',
            'sku' => 'LINEN-TR-01',
            'price' => 22.00,
            'unit_price' => 22.00,
            'stock' => 100,
            'status' => 'published',
            'moq' => 1,
            'package_quantity' => 1,
        ]);
    }

    /**
     * Test RFQ soft delete and restoration preserving line items and messages.
     */
    public function test_rfq_soft_delete_and_restoration(): void
    {
        // 1. Create RFQ with item and message
        $quote = Quote::create([
            'user_id' => $this->buyerA->id,
            'rfq_number' => 'RFQ-2026-TEST01',
            'status' => 'submitted',
            'buyer_email' => 'buyera@example.com',
            'buyer_name' => 'Buyer A',
            'company_name' => 'Acme Apparel Corp',
            'destination_country' => 'United States',
        ]);

        $item = QuoteItem::create([
            'quote_id' => $quote->id,
            'product_id' => $this->product->id,
            'product_name' => $this->product->name,
            'quantity' => 200,
            'target_price' => 18.00,
        ]);

        $message = RfqMessage::create([
            'quote_id' => $quote->id,
            'user_id' => $this->buyerA->id,
            'message' => 'Need shipment by air freight',
            'sender_role' => 'customer',
            'sender_name' => 'Buyer A',
        ]);

        // 2. Admin soft-deletes the RFQ
        $deleteResponse = $this->actingAs($this->superAdmin, 'sanctum')->deleteJson("/api/v1/admin/rfqs/{$quote->id}");
        $deleteResponse->assertOk();

        // RFQ is soft deleted in database
        $this->assertSoftDeleted('quotes', [
            'id' => $quote->id,
            'rfq_number' => 'RFQ-2026-TEST01',
        ]);

        // Child records remain intact
        $this->assertDatabaseHas('quote_items', ['id' => $item->id]);
        $this->assertDatabaseHas('rfq_messages', ['id' => $message->id]);

        // Trashed RFQ appears in deleted list
        $deletedListResponse = $this->actingAs($this->superAdmin, 'sanctum')->getJson('/api/v1/admin/rfqs/deleted');
        $deletedListResponse->assertOk();
        $deletedNumbers = collect($deletedListResponse->json('data.data') ?? $deletedListResponse->json('data'))->pluck('rfq_number')->all();
        $this->assertContains('RFQ-2026-TEST01', $deletedNumbers);

        // 3. Admin restores the RFQ
        $restoreResponse = $this->actingAs($this->superAdmin, 'sanctum')->postJson("/api/v1/admin/rfqs/{$quote->id}/restore");
        $restoreResponse->assertOk();

        // RFQ is no longer soft deleted
        $this->assertNotSoftDeleted('quotes', [
            'id' => $quote->id,
            'rfq_number' => 'RFQ-2026-TEST01',
        ]);
    }

    /**
     * Test RFQ customer ownership isolation:
     * Buyer B cannot view or access Buyer A's RFQ.
     */
    public function test_rfq_customer_ownership_isolation(): void
    {
        $quoteA = Quote::create([
            'user_id' => $this->buyerA->id,
            'rfq_number' => 'RFQ-OWNER-TEST',
            'status' => 'submitted',
            'buyer_email' => 'buyera@example.com',
            'buyer_name' => 'Buyer A',
            'company_name' => 'Buyer A Holdings',
            'destination_country' => 'United States',
        ]);

        // Buyer A can access their own RFQ
        $ownerResponse = $this->actingAs($this->buyerA, 'sanctum')->getJson("/api/v1/rfqs/{$quoteA->id}");
        $ownerResponse->assertOk();

        // Buyer B receives 403 Forbidden
        $otherBuyerResponse = $this->actingAs($this->buyerB, 'sanctum')->getJson("/api/v1/rfqs/{$quoteA->id}");
        $otherBuyerResponse->assertStatus(403);
    }
}
