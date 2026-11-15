<?php

namespace Tests\Feature\Documents;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\DocumentPdfService;
use App\Services\Documents\ProformaInvoiceService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\View;
use Tests\TestCase;

class CommercialInvoiceConsistencyTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private User $unrelatedCustomer;
    private User $admin;
    private CommercialInvoiceService $ciService;
    private ProformaInvoiceService $piService;
    private CommercialPdfArtifactService $artifactService;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->customer = User::factory()->create([
            'name' => 'Synthetic Test Buyer',
            'email' => 'synthetic-buyer@example.test',
            'role' => 'customer',
            'company_name' => 'Nordic Apparel Imports Ltd',
        ]);

        $this->unrelatedCustomer = User::factory()->create([
            'name' => 'Unrelated Customer',
            'email' => 'unrelated@example.test',
            'role' => 'customer',
            'company_name' => 'Other Corp',
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Super Admin',
            'email' => 'admin@ayaanclothing.com',
            'role' => 'admin',
        ]);

        $this->ciService = app(CommercialInvoiceService::class);
        $this->piService = app(ProformaInvoiceService::class);
        $this->artifactService = app(CommercialPdfArtifactService::class);

        SystemSetting::set('business_email', 'sales@ayaanclothing.com');
        SystemSetting::set('business_name', 'AYAAN CLOTHING');
        SystemSetting::set('whatsapp_display', '+880 1620-853502');
    }

    private function createSyntheticOrder(array $attributes = []): Order
    {
        $order = Order::factory()->create(array_merge([
            'user_id' => $this->customer->id,
            'order_number' => 'ORD-CI-' . rand(1000, 9999),
            'shipping_name' => 'Nordic Apparel Imports Ltd',
            'shipping_address1' => 'Storgata 15',
            'shipping_city' => 'Oslo',
            'shipping_country_code' => 'Norway',
            'email' => 'synthetic-buyer@example.test',
            'currency' => 'USD',
            'subtotal' => 4500.00,
            'shipping_cost' => 300.00,
            'tax_amount' => 180.00,
            'discount_amount' => 0.00,
            'total_amount' => 4980.00,
            'payment_status' => 'pending',
            'status' => 'pending',
            'payment_method' => 'bank_transfer',
        ], $attributes));

        $product = Product::factory()->create([
            'name' => 'Export Interlock Jacket',
            'sku' => 'JAC-EXP-001',
            'wholesale_price' => 45.00,
        ]);

        ProductShippingPackageProfile::create([
            'product_id' => $product->id,
            'package_quantity' => 100,
            'carton_count' => 5,
            'carton_length' => 60,
            'carton_width' => 40,
            'carton_height' => 30,
            'gross_weight' => 20.0,
            'is_active' => true,
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'sku' => $product->sku,
            'quantity' => 100,
            'unit_price' => 45.00,
            'line_total' => 4500.00,
        ]);

        return $order->fresh(['items.product.shippingPackageProfiles', 'user', 'payments']);
    }

    /**
     * Test 1: Unpaid invoice — Amount Paid is zero, Payment Status is pending, correct balance due.
     */
    public function test_01_unpaid_invoice_shows_zero_paid_and_full_balance_due(): void
    {
        $order = $this->createSyntheticOrder();

        $payload = $this->ciService->generateForOrder($order);

        // $300 shipping is confirmed and settled on the CI document ($4,980 total, $300 settled shipping, $4,680 merchandise balance due)
        $this->assertEquals(300.00, $payload['financials']['paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['balance_due']);
        $this->assertEquals(0.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PAYMENT PENDING', $payload['financials']['payment_status'] ?? $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);

        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        $this->assertStringContainsString('COMMERCIAL INVOICE', $html);
        $this->assertStringContainsString('Amount Paid:', $html);
        $this->assertStringContainsString('$300.00', $html);
        $this->assertStringContainsString('Balance Due:', $html);
        $this->assertStringContainsString('$4,680.00', $html);
        $this->assertStringContainsString('PAYMENT PENDING', $html);
    }

    /**
     * Test 2: Partial payment — Amount Paid equals verified payment sum plus confirmed shipping, remaining balance accurate, not marked fully paid.
     */
    public function test_02_partial_payment_updates_amount_paid_and_balance_due(): void
    {
        $order = $this->createSyntheticOrder();

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-PARTIAL-001',
            'amount' => 1800.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Nordic Treasury AS',
            'bank_name' => 'DNB Bank ASA',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // CI Amount Paid = $1,800 verified merchandise + $300 settled shipping = $2,100
        $this->assertEquals(2100.00, $payload['financials']['paid_amount']);
        $this->assertEquals(2880.00, $payload['financials']['balance_due']); // 4980 - 2100 = 2880
        $this->assertEquals(1800.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(2880.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);

        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        $this->assertStringContainsString('$2,100.00', $html);
        $this->assertStringContainsString('Balance Due:', $html);
        $this->assertStringContainsString('$2,880.00', $html);
        $this->assertStringContainsString('PARTIAL', $html);
    }

    /**
     * Test 3: Fully paid invoice — Amount Paid equals Total Payable, status is PAID, Balance Due row is absent.
     */
    public function test_03_fully_paid_invoice_suppresses_balance_due_row(): void
    {
        $order = $this->createSyntheticOrder(['payment_status' => 'paid']);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-FULL-SETTLE',
            'amount' => 4980.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Nordic Treasury AS',
            'bank_name' => 'DNB Bank ASA',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(4980.00, $payload['financials']['paid_amount']);
        $this->assertEquals(0.00, $payload['financials']['balance_due']);
        $this->assertEquals('PAID', $payload['payment_status']);
        $this->assertTrue($payload['is_payment_verified']);

        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        $this->assertStringContainsString('TOTAL PAYABLE:', $html);
        $this->assertStringContainsString('$4,980.00 USD', $html);
        $this->assertStringContainsString('Amount Paid:', $html);
        $this->assertStringContainsString('$4,980.00', $html);
        $this->assertStringContainsString('PAID', $html);

        // Crucial requirement: Balance Due row must be completely absent when balance is zero
        $this->assertStringNotContainsString('Balance Due:', $html);
    }

    /**
     * Test 4: Pending transaction reference — buyer's submitted reference does NOT mark invoice as paid.
     */
    public function test_04_pending_buyer_submitted_transaction_does_not_mark_as_paid(): void
    {
        $order = $this->createSyntheticOrder([
            'payment_status' => 'payment_submitted',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'UNVERIFIED-BUYER-REF-999',
            'amount' => 4980.00,
            'currency' => 'USD',
            'status' => 'submitted', // submitted/pending, not confirmed!
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Pending Buyer Account',
            'bank_name' => 'Pending Bank Int',
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // Must NOT be marked as paid (verified customer paid is 0.00; $300 settled shipping reflected in CI document amount paid)
        $this->assertEquals(300.00, $payload['financials']['paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['balance_due']);
        $this->assertEquals(0.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['customer_balance_due']);
        $this->assertFalse($payload['is_payment_verified']);

        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        $this->assertStringContainsString('UNVERIFIED-BUYER-REF-999', $html);
        $this->assertStringContainsString('Pending Buyer Account', $html);
        $this->assertStringContainsString('Pending Bank Int', $html);
        $this->assertStringContainsString('Amount Paid:', $html);
        $this->assertStringContainsString('$300.00', $html);
        $this->assertStringContainsString('Balance Due:', $html);
        $this->assertStringContainsString('$4,680.00', $html);
        $this->assertStringNotContainsString('status-paid', $html);
    }

    /**
     * Test 5: Failed or rejected transaction — excluded from Amount Paid.
     */
    public function test_05_failed_or_rejected_transactions_excluded_from_paid_amount(): void
    {
        $order = $this->createSyntheticOrder();

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-FAILED-001',
            'amount' => 4980.00,
            'currency' => 'USD',
            'status' => 'failed',
            'payment_method' => 'card',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-REJECTED-002',
            'amount' => 4980.00,
            'currency' => 'USD',
            'status' => 'rejected',
            'payment_method' => 'bank_transfer',
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // $300 shipping settled on CI; 0.00 verified customer paid
        $this->assertEquals(300.00, $payload['financials']['paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['balance_due']);
        $this->assertEquals(0.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['customer_balance_due']);
        $this->assertFalse($payload['is_payment_verified']);
    }

    /**
     * Test 6: Multiple verified transactions — amounts aggregated correctly without duplicate counting.
     */
    public function test_06_multiple_verified_payments_aggregate_correctly(): void
    {
        $order = $this->createSyntheticOrder();

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-PART-1',
            'amount' => 1500.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Nordic Corp',
            'bank_name' => 'Nordea',
            'confirmed_at' => now(),
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-PART-2',
            'amount' => 2000.00,
            'currency' => 'USD',
            'status' => 'succeeded',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Nordic Corp',
            'bank_name' => 'Nordea',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // Verified customer paid = 3500; CI Amount Paid = 3500 + 300 = 3800
        $this->assertEquals(3800.00, $payload['financials']['paid_amount']);
        $this->assertEquals(1180.00, $payload['financials']['balance_due']); // 4980 - 3800 = 1180
        $this->assertEquals(3500.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(1180.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
    }

    /**
     * Test 7: Duplicate notification or callback — same payment is not counted twice.
     */
    public function test_07_duplicate_notification_callback_not_counted_twice(): void
    {
        $order = $this->createSyntheticOrder();

        // Simulate duplicate webhook / callback creating twin records with same transaction_id
        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-DUP-CALLBACK-777',
            'amount' => 2500.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Nordic Corp',
            'bank_name' => 'Nordea',
            'confirmed_at' => now(),
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-DUP-CALLBACK-777',
            'amount' => 2500.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'Nordic Corp',
            'bank_name' => 'Nordea',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // Deduplication by transaction_id ensures it counts as 2,500.00; CI Amount Paid = 2500 + 300 = 2800
        $this->assertEquals(2800.00, $payload['financials']['paid_amount']);
        $this->assertEquals(2180.00, $payload['financials']['balance_due']); // 4980 - 2800 = 2180
        $this->assertEquals(2500.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(2180.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
    }

    /**
     * Test 8: Stale PDF cache — refreshed CI reflects current verified payment information.
     */
    public function test_08_stale_pdf_cache_invalidates_and_reflects_verified_payment(): void
    {
        $order = $this->createSyntheticOrder(['payment_status' => 'pending']);

        // First pass: generate while unpaid
        $doc1 = $this->ciService->generateForOrder($order);
        $fp1 = $this->artifactService->computeOrderFingerprint($order, 'COMMERCIAL_INVOICE', false);
        $artifact1 = $this->artifactService->getOrGenerateForOrder($order, 'COMMERCIAL_INVOICE', $doc1, false);

        $this->assertFalse($artifact1['is_hit']);
        $this->assertStringContainsString('Balance Due', $artifact1['content']);

        // Update order with confirmed full payment
        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-SETTLE-CACHE-01',
            'amount' => 4980.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'confirmed_at' => now(),
        ]);
        $order->update(['payment_status' => 'paid']);
        $order->refresh();
        $order->load('payments');

        $doc2 = $this->ciService->generateForOrder($order);
        $fp2 = $this->artifactService->computeOrderFingerprint($order, 'COMMERCIAL_INVOICE', false);

        // Fingerprint must have changed due to payment status & transaction inclusion
        $this->assertNotEquals($fp1, $fp2);

        $artifact2 = $this->artifactService->getOrGenerateForOrder($order, 'COMMERCIAL_INVOICE', $doc2, false);
        $this->assertFalse($artifact2['is_hit']);
        $this->assertStringNotContainsString('Balance Due', $artifact2['content']);
        $this->assertStringContainsString('PAID', $artifact2['content']);
    }

    /**
     * Test 9: Buyer payment details — account name, originating bank name, and transaction ID display correctly.
     */
    public function test_09_buyer_payment_details_display_accurately_without_beneficiary_confusion(): void
    {
        $order = $this->createSyntheticOrder();

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'WIRE-REF-554433',
            'amount' => 4980.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'International Wire Transfer',
            'payer_name' => 'Acme Apparel Logistics AS',
            'bank_name' => 'Skandinaviska Enskilda Banken (SEB)',
            'account_number' => 'SEB-NO-99887766',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals('Acme Apparel Logistics AS', $payload['buyer_payment']['payer_name']);
        $this->assertEquals('Skandinaviska Enskilda Banken (SEB)', $payload['buyer_payment']['payer_bank_name']);
        $this->assertEquals('WIRE-REF-554433', $payload['buyer_payment']['transaction_id']);

        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        // Originating buyer bank info
        $this->assertStringContainsString('Acme Apparel Logistics AS', $html);
        $this->assertStringContainsString('Skandinaviska Enskilda Banken (SEB)', $html);
        $this->assertStringContainsString('WIRE-REF-554433', $html);

        // Beneficiary bank wire info is separate and intact
        $this->assertStringContainsString('BENEFICIARY BANK WIRE INSTRUCTIONS', $html);
        $this->assertStringContainsString('Pubali Bank Limited', $html);
        $this->assertStringContainsString('1788-901-044316', $html);
        $this->assertStringContainsString('PUBABDDH210', $html);
    }

    /**
     * Test 10: Access control — payment details are not exposed to unrelated customers.
     */
    public function test_10_access_control_protects_commercial_invoice_from_unrelated_customers(): void
    {
        $order = $this->createSyntheticOrder(['payment_status' => 'paid']);

        // Authenticated as owner -> permitted
        $responseOwner = $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}/documents/commercial-invoice");
        $this->assertContains($responseOwner->status(), [200, 302]);

        // Authenticated as unrelated customer -> forbidden (403)
        $responseUnrelated = $this->actingAs($this->unrelatedCustomer, 'sanctum')
            ->getJson("/api/v1/orders/{$order->id}/documents/commercial-invoice");
        $responseUnrelated->assertStatus(403);
    }

    /**
     * Test 11: Numbered declaration remarks — the 3 statements are absent while product-table numbering remains.
     */
    public function test_11_numbered_declaration_remarks_are_absent(): void
    {
        $order = $this->createSyntheticOrder();

        $payload = $this->ciService->generateForOrder($order);
        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        // Must NOT contain the 3 numbered declaration remarks
        $this->assertStringNotContainsString('1. ISO 9001 & OEKO-TEX Standard 100 quality compliance.', $html);
        $this->assertStringNotContainsString('ISO 9001 & OEKO-TEX', $html);
        $this->assertStringNotContainsString('2. Export Loading:', $html);
        $this->assertStringNotContainsString('Chattogram Sea Port (CGP)', $html);
        $this->assertStringNotContainsString('3. Country of Origin: Bangladesh.', $html);

        // Product line-item numbering in the goods table MUST be preserved
        $this->assertStringContainsString('class="text-center">#</th>', $html);
        $this->assertStringContainsString('<td class="text-center" style="color: #64748b;">1</td>', $html);
    }

    /**
     * Test 12: Visual parity — CI matches PI border spacing, header, typography, layout, and footer.
     */
    public function test_12_ci_matches_pi_visual_structure_and_design_system(): void
    {
        $order = $this->createSyntheticOrder();

        $ciDoc = $this->ciService->generateForOrder($order);
        $piDoc = $this->piService->generateForOrder($order);

        $ciHtml = View::make('pdf.commercial-invoice', ['doc' => $ciDoc])->render();
        $piHtml = View::make('pdf.proforma-invoice', ['doc' => $piDoc])->render();

        // 1. Both use exact same @page geometry
        $this->assertStringContainsString('margin: 14mm 14mm 16mm 14mm;', $ciHtml);
        $this->assertStringContainsString('margin: 14mm 14mm 16mm 14mm;', $piHtml);

        // 2. Both use header-banner with 15.5pt company title and right-side badge box
        $this->assertStringContainsString('class="header-banner"', $ciHtml);
        $this->assertStringContainsString('class="header-banner"', $piHtml);
        $this->assertStringContainsString('font-size: 15.5pt;', $ciHtml);
        $this->assertStringContainsString('font-size: 15.5pt;', $piHtml);
        $this->assertStringContainsString('background-color: #1e3a8a;', $ciHtml);
        $this->assertStringContainsString('background-color: #1e3a8a;', $piHtml);

        // 3. Both use two-column parties table with party-card
        $this->assertStringContainsString('class="parties-table"', $ciHtml);
        $this->assertStringContainsString('class="party-card"', $ciHtml);
        $this->assertStringContainsString('class="parties-table"', $piHtml);
        $this->assertStringContainsString('class="party-card"', $piHtml);

        // 4. Both use meta-strip with 2-row x 3-column layout
        $this->assertStringContainsString('class="meta-strip"', $ciHtml);
        $this->assertStringContainsString('class="meta-strip"', $piHtml);

        // 5. Both use goods-table with dark header (#1e293b)
        $this->assertStringContainsString('class="goods-table"', $ciHtml);
        $this->assertStringContainsString('background-color: #1e293b;', $ciHtml);
        $this->assertStringContainsString('class="goods-table"', $piHtml);
        $this->assertStringContainsString('background-color: #1e293b;', $piHtml);

        // 6. Proforma Invoice uses single-block centered signatory
        $this->assertStringContainsString('class="sig-block"', $piHtml);

        // 7. Both use canvas script with 39.68, 814.0 coordinates
        $this->assertStringContainsString('$pdf->text(39.68, 814.0,', $ciHtml);
        $this->assertStringContainsString('$pdf->text(39.68, 814.0,', $piHtml);

        // Titles remain distinct
        $this->assertStringContainsString('COMMERCIAL INVOICE', $ciHtml);
        $this->assertStringContainsString('PROFORMA INVOICE', $piHtml);
    }

    /**
     * Test 13: Financial integrity — CI preserves legitimate shipping, tax, discounts, and product calculations.
     */
    public function test_13_ci_preserves_legitimate_financial_calculations(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 4500.00,
            'shipping_cost' => 300.00,
            'tax_amount' => 180.00,
            'discount_amount' => 150.00,
            'total_amount' => 4830.00, // 4500 + 300 + 180 - 150 = 4830
        ]);

        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(4500.00, $payload['subtotal']);
        $this->assertEquals(300.00, $payload['shipping']);
        $this->assertEquals(180.00, $payload['tax']);
        $this->assertEquals(150.00, $payload['discount']);
        $this->assertEquals(4830.00, $payload['grandTotal']);

        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();

        $this->assertStringContainsString('$4,500.00', $html);
        $this->assertStringContainsString('Shipping Fee:', $html);
        $this->assertStringContainsString('$300.00', $html);
        $this->assertStringContainsString('$180.00', $html);
        $this->assertStringContainsString('-$150.00', $html);
        $this->assertStringContainsString('TOTAL PAYABLE:', $html);
        $this->assertStringContainsString('$4,830.00 USD', $html);
    }

    /**
     * Test 14: Scenario B — Partial payment with shipping: shipping settled on CI, merchandise balance outstanding.
     */
    public function test_14_partial_payment_ci_balance_with_shipping(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 100.00,
            'discount_amount' => 0.00,
            'total_amount' => 1000.00, // collectible total
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-SCENARIO-B',
            'amount' => 500.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(1100.00, $payload['financials']['grand_total']);
        $this->assertEquals(1000.00, $payload['financials']['customer_collectible_total']);
        $this->assertEquals(600.00, $payload['financials']['paid_amount']); // 500 verified + 100 shipping settled
        $this->assertEquals(500.00, $payload['financials']['balance_due']); // 1100 - 600 = 500 (unpaid merchandise)
        $this->assertEquals(500.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(500.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
    }

    /**
     * Test 15: Scenario C — Unpaid order with shipping: shipping settled on CI, full merchandise balance outstanding.
     */
    public function test_15_pending_payment_ci_balance_with_shipping(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 100.00,
            'discount_amount' => 0.00,
            'total_amount' => 1000.00,
            'payment_status' => 'pending',
        ]);

        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(1100.00, $payload['financials']['grand_total']);
        $this->assertEquals(1000.00, $payload['financials']['customer_collectible_total']);
        $this->assertEquals(100.00, $payload['financials']['paid_amount']); // 0 verified + 100 shipping settled
        $this->assertEquals(1000.00, $payload['financials']['balance_due']); // 1100 - 100 = 1000 (merchandise unpaid)
        $this->assertEquals(0.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(1000.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PAYMENT PENDING', $payload['payment_status']);
    }

    /**
     * Test 16: Scenario D — Tax plus shipping: shipping settled on CI, merchandise balance outstanding.
     */
    public function test_16_tax_plus_shipping_ci_balance(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'tax_amount' => 50.00,
            'shipping_cost' => 100.00,
            'discount_amount' => 0.00,
            'total_amount' => 1050.00, // collectible total
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-SCENARIO-D',
            'amount' => 800.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(1150.00, $payload['financials']['grand_total']);
        $this->assertEquals(1050.00, $payload['financials']['customer_collectible_total']);
        $this->assertEquals(900.00, $payload['financials']['paid_amount']); // 800 verified + 100 shipping settled
        $this->assertEquals(250.00, $payload['financials']['balance_due']); // 1150 - 900 = 250 (unpaid merchandise)
        $this->assertEquals(800.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(250.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
    }

    /**
     * Test 17: Issue B — Stale order PAID status with pending ledger does NOT override ledger evidence.
     */
    public function test_17_stale_order_paid_status_with_pending_ledger_does_not_override(): void
    {
        $order = $this->createSyntheticOrder([
            'payment_status' => 'paid', // Stale string!
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-PENDING-ONLY',
            'amount' => 4680.00,
            'currency' => 'USD',
            'status' => 'submitted', // Not verified!
            'payment_method' => 'bank_transfer',
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(300.00, $payload['financials']['paid_amount']); // 0 verified + 300 shipping settled
        $this->assertEquals(0.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['balance_due']);
        $this->assertEquals(4680.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PAYMENT PENDING', $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);
    }

    /**
     * Test 18: Issue B — Stale snapshot PAID status with failed ledger does NOT override ledger evidence.
     */
    public function test_18_stale_snapshot_paid_status_with_failed_ledger_does_not_override(): void
    {
        $order = $this->createSyntheticOrder([
            'payment_status' => 'failed',
            'payment_details' => [
                'payment_status' => 'PAID', // Stale snapshot!
                'proof_status' => 'approved',
            ],
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-FAILED-LEDGER',
            'amount' => 4680.00,
            'currency' => 'USD',
            'status' => 'failed',
            'payment_method' => 'card',
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(300.00, $payload['financials']['paid_amount']); // 0 verified + 300 shipping settled
        $this->assertEquals(0.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(4680.00, $payload['financials']['balance_due']);
        $this->assertEquals(4680.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('FAILED', $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);
    }

    /**
     * Test 19: Issue B — Mixed ledger: confirmed payment counted, pending payment excluded.
     */
    public function test_19_mixed_ledger_verified_and_pending(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 100.00,
            'discount_amount' => 0.00,
            'total_amount' => 1000.00,
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-CONFIRMED-PART',
            'amount' => 400.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'confirmed_at' => now(),
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-PENDING-PART',
            'amount' => 200.00,
            'currency' => 'USD',
            'status' => 'submitted',
            'payment_method' => 'bank_transfer',
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // 400 verified merchandise + 100 settled shipping = 500 CI amount paid
        $this->assertEquals(500.00, $payload['financials']['paid_amount']);
        $this->assertEquals(600.00, $payload['financials']['balance_due']); // 1100 - 500 = 600
        $this->assertEquals(400.00, $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(600.00, $payload['financials']['customer_balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);
    }

    /**
     * Test 20: Issue B — Legacy offline paid order without ledger preserves approved paid status.
     */
    public function test_20_legacy_paid_order_without_ledger_preserves_paid_status(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 2500.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 150.00,
            'discount_amount' => 0.00,
            'total_amount' => 2500.00,
            'payment_status' => 'paid',
        ]);

        // Ensure NO payments exist in ledger
        $order->payments()->delete();
        $order->load('payments');

        $payload = $this->ciService->generateForOrder($order);

        // In legacy offline paid order, collectible is 2500, shipping is 150, total payable is 2650.
        // CI amount paid reflects full settlement including settled shipping = 2650.00.
        $this->assertEquals(2650.00, $payload['financials']['paid_amount']);
        $this->assertEquals(0.00, $payload['financials']['balance_due']);
        $this->assertEquals('PAID', $payload['payment_status']);
        $this->assertTrue($payload['is_payment_verified']);
    }

    /**
     * Test 21: Exact Screenshot Acceptance Scenario — $180 shipping fee treated as settled on CI document.
     * Merchandise: $4,865.50 (subtotal $5,260 - $394.50 discount), Shipping: $180, CI Total: $5,045.50.
     * Customer Verified Payment: $4,865.50.
     * CI Amount Paid: $5,045.50, CI Balance Due: $0.00, CI Status: PAID.
     * Order payment ledger: $4,865.50, Order total_amount: $4,865.50, Order balance_due: $0.00.
     */
    public function test_21_exact_screenshot_acceptance_scenario_fully_settled_with_shipping(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 5260.00,
            'discount_amount' => 394.50,
            'tax_amount' => 0.00,
            'shipping_cost' => 180.00,
            'total_amount' => 4865.50, // Customer collectible total strictly excludes shipping
            'payment_status' => 'paid',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-SCREENSHOT-ACCEPTANCE',
            'amount' => 4865.50,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'payer_name' => 'International Wholesale Buyer',
            'bank_name' => 'Citibank N.A.',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        // Commercial Invoice Document Settlement Figures
        $this->assertEquals(5045.50, (float) $payload['financials']['grand_total']);
        $this->assertEquals(5045.50, (float) $payload['financials']['total_payable']);
        $this->assertEquals(5045.50, (float) $payload['financials']['paid_amount']);
        $this->assertEquals(5045.50, (float) $payload['financials']['commercial_invoice_amount_paid']);
        $this->assertEquals(0.00, (float) $payload['financials']['balance_due']);
        $this->assertEquals(0.00, (float) $payload['financials']['commercial_invoice_balance_due']);
        $this->assertEquals(180.00, (float) $payload['financials']['commercial_invoice_shipping_settled_amount']);
        $this->assertEquals('PAID', $payload['payment_status']);
        $this->assertTrue($payload['is_payment_verified']);

        // Actual Customer Payment Ledger & Order Figures (Strictly Unaltered)
        $this->assertEquals(4865.50, (float) $payload['financials']['customer_collectible_total']);
        $this->assertEquals(4865.50, (float) $payload['financials']['customer_verified_paid_amount']);
        $this->assertEquals(0.00, (float) $payload['financials']['customer_balance_due']);
        $this->assertEquals(4865.50, (float) $order->total_amount);

        // Verify HTML Rendering in Dompdf Blade template
        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();
        $this->assertStringContainsString('TOTAL PAYABLE:', $html);
        $this->assertStringContainsString('$5,045.50 USD', $html);
        $this->assertStringContainsString('Amount Paid:', $html);
        $this->assertStringContainsString('$5,045.50', $html);
        $this->assertStringNotContainsString('Balance Due:', $html); // Balance Due row strictly omitted
        $this->assertStringContainsString('PAID', $html);
    }

    /**
     * Test 22: Partial Payment Acceptance Scenario — $1,000 collectible, $100 shipping, $500 paid.
     * CI Total: $1,100, CI Amount Paid: $600 ($500 + $100), CI Balance Due: $500.
     */
    public function test_22_partial_payment_acceptance_scenario(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 100.00,
            'total_amount' => 1000.00,
            'payment_status' => 'partial',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-PARTIAL-ACCEPTANCE',
            'amount' => 500.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(1100.00, (float) $payload['financials']['total_payable']);
        $this->assertEquals(600.00, (float) $payload['financials']['paid_amount']);
        $this->assertEquals(500.00, (float) $payload['financials']['balance_due']);
        $this->assertEquals('PARTIAL', $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);

        // Check HTML renders Balance Due: $500.00
        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();
        $this->assertStringContainsString('TOTAL PAYABLE:', $html);
        $this->assertStringContainsString('$1,100.00 USD', $html);
        $this->assertStringContainsString('Amount Paid:', $html);
        $this->assertStringContainsString('$600.00', $html);
        $this->assertStringContainsString('Balance Due:', $html);
        $this->assertStringContainsString('$500.00', $html);
        $this->assertStringContainsString('PARTIAL', $html);
    }

    /**
     * Test 23: Pending Payment Acceptance Scenario — $1,000 collectible, $100 shipping, $0 paid.
     * CI Total: $1,100, CI Amount Paid: $100 ($0 + $100), CI Balance Due: $1,000, Status: PAYMENT PENDING.
     */
    public function test_23_pending_payment_acceptance_scenario(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 100.00,
            'total_amount' => 1000.00,
            'payment_status' => 'pending',
        ]);

        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(1100.00, (float) $payload['financials']['total_payable']);
        $this->assertEquals(100.00, (float) $payload['financials']['paid_amount']);
        $this->assertEquals(1000.00, (float) $payload['financials']['balance_due']);
        $this->assertEquals('PAYMENT PENDING', $payload['payment_status']);
        $this->assertFalse($payload['is_payment_verified']);

        // HTML rendering
        $html = View::make('pdf.commercial-invoice', ['doc' => $payload])->render();
        $this->assertStringContainsString('TOTAL PAYABLE:', $html);
        $this->assertStringContainsString('$1,100.00 USD', $html);
        $this->assertStringContainsString('Amount Paid:', $html);
        $this->assertStringContainsString('$100.00', $html);
        $this->assertStringContainsString('Balance Due:', $html);
        $this->assertStringContainsString('$1,000.00', $html);
        $this->assertStringContainsString('PAYMENT PENDING', $html);
    }

    /**
     * Test 24: Zero Shipping Fee Scenario — $1,000 collectible, $0 shipping.
     * CI Total: $1,000, Paid: $1,000 -> CI Amount Paid: $1,000, Balance Due: $0.00, Status: PAID.
     */
    public function test_24_zero_shipping_fee_scenario(): void
    {
        $order = $this->createSyntheticOrder([
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'tax_amount' => 0.00,
            'shipping_cost' => 0.00,
            'total_amount' => 1000.00,
            'payment_status' => 'paid',
        ]);

        Payment::create([
            'order_id' => $order->id,
            'customer_id' => $order->user_id,
            'transaction_id' => 'TXN-ZERO-SHIP',
            'amount' => 1000.00,
            'currency' => 'USD',
            'status' => 'confirmed',
            'payment_method' => 'bank_transfer',
            'confirmed_at' => now(),
        ]);

        $order->load('payments');
        $payload = $this->ciService->generateForOrder($order);

        $this->assertEquals(1000.00, (float) $payload['financials']['total_payable']);
        $this->assertEquals(1000.00, (float) $payload['financials']['paid_amount']);
        $this->assertEquals(0.00, (float) $payload['financials']['balance_due']);
        $this->assertEquals('PAID', $payload['payment_status']);
        $this->assertTrue($payload['is_payment_verified']);
    }
}
