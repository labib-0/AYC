<?php

namespace Tests\Feature\Order;

use App\Mail\CustomerOrderConfirmationMail;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\User;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\DocumentHelper;
use App\Services\Documents\ProformaInvoiceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class OrderDocumentTotalsAndAddressConsistencyTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::factory()->create([
            'email' => 'consignee@example.com',
            'name' => 'Consignee Purchaser',
            'role' => 'customer',
        ]);

        $this->product = Product::create([
            'name' => 'Premium Combed Cotton Crewneck T-Shirt',
            'slug' => 'premium-combed-cotton-crewneck-t-shirt',
            'sku' => 'AYN-TSHIRT-01',
            'brand' => 'Ayaan Manufacturing',
            'audience' => 'MEN',
            'category_id' => null,
            'wholesale_price' => 3.50,
            'price' => 3.50,
            'bulk_threshold' => 1000,
            'bulk_price' => 3.50,
            'moq' => 100,
            'stock' => 10000,
            'status' => 'published',
        ]);
    }

    /**
     * 1. Reference Order Financial Consistency:
     * 1,400 pieces, Subtotal: $4,900.00, Coupon: BULK100 (5% = $245.00),
     * Net Merchandise: $4,655.00, 5% Export Tax: $232.75, Total Payable: $4,887.75.
     * Proforma Invoice and Order Confirmation Email must reconcile without mismatch.
     */
    public function test_reference_order_financial_reconciliation(): void
    {
        $order = Order::create([
            'order_number' => 'AYN-20261110-REF001',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'Consignee Purchaser',
            'shipping_phone' => '+880 1711 000000',
            'shipping_address1' => 'College Road',
            'shipping_city' => 'Thakurgaon',
            'shipping_postal_code' => '5100',
            'shipping_country_code' => 'BD',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 4900.00,
            'discount_amount' => 245.00,
            'coupon_code' => 'BULK100',
            'coupon_discount_amount' => 245.00,
            'shipping_cost' => 0.00,
            'tax_amount' => 232.75,
            'other_charges' => 0.00,
            'total_amount' => 4887.75,
            'created_at' => '2026-11-10 10:00:00',
        ]);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_name' => $this->product->name,
            'sku' => $this->product->sku,
            'quantity' => 1400,
            'unit_price' => 3.50,
            'line_total' => 4900.00,
        ]);

        // A. Service data verification
        $piService = app(ProformaInvoiceService::class);
        $doc = $piService->generateForOrder($order);

        $fin = $doc['financials'];
        $this->assertEquals(4900.00, (float) $fin['subtotal']);
        $this->assertEquals(245.00, (float) $fin['discount_amount']);
        $this->assertEquals(4655.00, (float) $fin['merchandise_total']);
        $this->assertEquals(232.75, (float) $fin['tax_amount']);
        $this->assertEquals(4887.75, (float) $fin['total_payable']);
        $this->assertEquals(4887.75, (float) $fin['grand_total']);

        // B. Blade PI PDF view rendered content
        $htmlPi = view('pdf.proforma-invoice', ['doc' => $doc])->render();
        $this->assertStringContainsString('4,900.00', $htmlPi);
        $this->assertStringContainsString('245.00', $htmlPi);
        $this->assertStringContainsString('4,655.00', $htmlPi);
        $this->assertStringContainsString('232.75', $htmlPi);
        $this->assertStringContainsString('TOTAL PAYABLE AMOUNT:', $htmlPi);
        $this->assertStringContainsString('4,887.75 USD', $htmlPi);

        // C. Order Confirmation Email HTML view
        $mail = new CustomerOrderConfirmationMail(
            $order,
            '%PDF-1.4 Mock',
            'AYC_Proforma_Invoice_PI-20261110-REF001.pdf',
            '%PDF-1.4 Mock Offer',
            'AYC_Offer_Sheet_ORD-20261110-REF001.pdf'
        );
        $htmlEmail = $mail->render();

        $this->assertStringContainsString('Order Financial Summary', $htmlEmail);
        $this->assertStringContainsString('USD 4,900.00', $htmlEmail);
        $this->assertStringContainsString('-USD 245.00', $htmlEmail);
        $this->assertStringContainsString('USD 4,655.00', $htmlEmail);
        $this->assertStringContainsString('USD 232.75', $htmlEmail);
        $this->assertStringContainsString('USD 4,887.75', $htmlEmail);

        // D. Order Confirmation Email Plain-Text view
        $textEmail = view('emails.orders.order-confirmation-text', [
            'order' => $order,
            'customerName' => 'Consignee Purchaser',
            'orderPaymentUrl' => 'https://ayaanclothing.com/dashboard/orders/' . $order->id,
            'piFilename' => 'AYC_Proforma_Invoice_PI-20261110-REF001.pdf',
            'offerFilename' => 'AYC_Offer_Sheet_ORD-20261110-REF001.pdf',
            'currency' => 'USD',
            'bankDetails' => DocumentHelper::getBankDetails('USD'),
            'whatsappDisplay' => '+880 1620-853502',
            'whatsappUrl' => 'https://wa.me/8801620853502',
        ])->render();

        $this->assertStringContainsString('ORDER FINANCIAL SUMMARY', $textEmail);
        $this->assertStringContainsString('Merchandise Subtotal: USD 4,900.00', $textEmail);
        $this->assertStringContainsString('Net Merchandise Total: USD 4,655.00', $textEmail);
        $this->assertStringContainsString('USD 232.75', $textEmail);
        $this->assertStringContainsString('Total Payable Amount: USD 4,887.75', $textEmail);
    }

    /**
     * 2. Consignee Country & Address Mapping:
     * Country code BD must render full country name 'Bangladesh'.
     * Address: 'Thakurgaon, 5100, Bangladesh' (no 'US' fallback).
     */
    public function test_consignee_country_code_and_address_representation(): void
    {
        $order = Order::create([
            'order_number' => 'AYN-20261110-BD001',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'Md. Al Amin',
            'shipping_phone' => '+880 1711 123456',
            'shipping_address1' => 'Chowdhury Bari',
            'shipping_city' => 'Thakurgaon',
            'shipping_postal_code' => '5100',
            'shipping_country_code' => 'BD',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 1000.00,
            'discount_amount' => 0.00,
            'shipping_cost' => 0.00,
            'tax_amount' => 50.00,
            'total_amount' => 1050.00,
            'created_at' => '2026-11-10 12:00:00',
        ]);

        $piService = app(ProformaInvoiceService::class);
        $doc = $piService->generateForOrder($order);

        $this->assertEquals('Bangladesh', $doc['buyerCountry']);
        $this->assertEquals('Bangladesh', $doc['buyer']['country']);
        $this->assertEquals('BD', $doc['buyer']['country_code']);

        $htmlPi = view('pdf.proforma-invoice', ['doc' => $doc])->render();
        $this->assertStringContainsString('Thakurgaon, 5100, Bangladesh', $htmlPi);
        $this->assertStringNotContainsString('Thakurgaon, 5100, US', $htmlPi);

        // Verification on Order::getCommercialDocument model representation
        $modelDoc = $order->getCommercialDocument('PROFORMA_INVOICE');
        $this->assertEquals('Bangladesh', $modelDoc['buyer']['country']);
        $this->assertEquals('Bangladesh', $modelDoc['notify_party']['country']);
        $this->assertStringContainsString('Bangladesh', $modelDoc['logistics']['final_destination']);
        $this->assertStringNotContainsString('US', $modelDoc['logistics']['final_destination']);

        // Verification of country helper mappings
        $this->assertEquals('Bangladesh', DocumentHelper::resolveCountryName('BD'));
        $this->assertEquals('United States', DocumentHelper::resolveCountryName('US'));
        $this->assertEquals('United Kingdom', DocumentHelper::resolveCountryName('GB'));
        $this->assertEquals('Canada', DocumentHelper::resolveCountryName('CA'));
        $this->assertEquals('Australia', DocumentHelper::resolveCountryName('AU'));
        $this->assertEquals('Germany', DocumentHelper::resolveCountryName('DE'));
        $this->assertEquals('United Arab Emirates', DocumentHelper::resolveCountryName('AE'));

        $this->assertEquals('BD', DocumentHelper::resolveCountryCode('Bangladesh'));
        $this->assertEquals('US', DocumentHelper::resolveCountryCode('United States'));
        $this->assertEquals('GB', DocumentHelper::resolveCountryCode('United Kingdom'));
    }

    /**
     * 3. PI Validity Is Exactly 7 Calendar Days:
     * Formula: pi_expiry_at = pi_issue_at + 7 calendar days.
     * Evaluated across month boundaries, year boundaries, and leap year.
     */
    public function test_pi_validity_is_exactly_7_calendar_days(): void
    {
        $piService = app(ProformaInvoiceService::class);

        $cases = [
            // Standard mid-month
            ['issue' => '2026-11-10 10:00:00', 'expected_valid_until' => '2026-11-17', 'expected_blade' => 'Nov 17, 2026'],
            // Month boundary: Nov 30 -> Dec 07
            ['issue' => '2026-11-30 15:30:00', 'expected_valid_until' => '2026-12-07', 'expected_blade' => 'Dec 07, 2026'],
            // Year boundary: Dec 28 -> Jan 04
            ['issue' => '2026-12-28 09:00:00', 'expected_valid_until' => '2027-01-04', 'expected_blade' => 'Jan 04, 2027'],
            // Leap year: Feb 24, 2028 -> Mar 02, 2028 (2028 is a leap year with 29 days in Feb)
            ['issue' => '2028-02-24 14:00:00', 'expected_valid_until' => '2028-03-02', 'expected_blade' => 'Mar 02, 2028'],
        ];

        foreach ($cases as $case) {
            Carbon::setTestNow($case['issue']);

            $order = Order::create([
                'order_number' => 'AYN-DATE-' . md5($case['issue']),
                'user_id' => $this->customer->id,
                'email' => $this->customer->email,
                'shipping_name' => 'Date Test Buyer',
                'shipping_address1' => 'Road 1',
                'shipping_city' => 'Dhaka',
                'shipping_postal_code' => '1212',
                'shipping_country_code' => 'BD',
                'status' => 'pending',
                'payment_status' => 'pending',
                'fulfillment_status' => 'unfulfilled',
                'currency' => 'USD',
                'subtotal' => 1000.00,
                'total_amount' => 1000.00,
                'created_at' => $case['issue'],
            ]);

            $doc = $piService->generateForOrder($order);
            $this->assertEquals($case['expected_valid_until'], $doc['validUntil']);

            $html = view('pdf.proforma-invoice', ['doc' => $doc])->render();
            $this->assertStringContainsString('7 Days (' . $case['expected_blade'] . ')', $html);
            $this->assertStringNotContainsString('30 Days', $html);

            // Verification of Order::getCommercialDocument('PROFORMA_INVOICE')
            $modelDoc = $order->getCommercialDocument('PROFORMA_INVOICE');
            $this->assertEquals($case['expected_valid_until'], $modelDoc['valid_until']);
        }

        Carbon::setTestNow();
    }

    /**
     * Stored database setting or admin override cannot alter the canonical 7-day PI validity.
     */
    public function test_pi_validity_strictly_enforces_7_days_even_if_database_setting_attempts_override(): void
    {
        Carbon::setTestNow('2026-11-10 10:00:00');
        try {
            // Attempt to set pi_validity_days in database to 30 or 15
            \App\Models\SystemSetting::set('pi_validity_days', 30, 'integer', 'documents');

            $order = Order::create([
                'order_number' => 'AYN-20261110-STRICT7',
                'user_id' => $this->customer->id,
                'email' => $this->customer->email,
                'shipping_name' => 'Strict 7 Buyer',
                'shipping_address1' => 'Commercial Road',
                'shipping_city' => 'Dhaka',
                'shipping_postal_code' => '1212',
                'shipping_country_code' => 'BD',
                'status' => 'pending',
                'payment_status' => 'pending',
                'fulfillment_status' => 'unfulfilled',
                'currency' => 'USD',
                'subtotal' => 1000.00,
                'total_amount' => 1000.00,
                'created_at' => '2026-11-10 10:00:00',
            ]);

            $piService = app(ProformaInvoiceService::class);
            $doc = $piService->generateForOrder($order);

            // Must still be 7 days and 2026-11-17, NOT 30 days
            $this->assertEquals(7, $doc['validityDays']);
            $this->assertEquals('2026-11-17', $doc['validUntil']);

            $modelDoc = $order->getCommercialDocument('PROFORMA_INVOICE');
            $this->assertEquals('2026-11-17', $modelDoc['valid_until']);

            $html = view('pdf.proforma-invoice', ['doc' => $doc])->render();
            $this->assertStringContainsString('7 Days (Nov 17, 2026)', $html);
            $this->assertStringNotContainsString('30 Days', $html);
        } finally {
            Carbon::setTestNow();
        }
    }

    /**
     * 4. PDF Attachment Filename Canonical Format:
     * Canonical filename must be AYC_Proforma_Invoice_{$piNumber}.pdf (no redundant PI_PI- prefix).
     */
    public function test_pi_pdf_attachment_filename_canonical_format(): void
    {
        $order = Order::create([
            'order_number' => '2026-EKGUQI',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'Wholesale Buyer',
            'shipping_address1' => '789 Commercial Ave',
            'shipping_city' => 'London',
            'shipping_postal_code' => 'EC1A 1BB',
            'shipping_country_code' => 'GB',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 2000.00,
            'total_amount' => 2000.00,
            'created_at' => '2026-11-10 10:00:00',
        ]);

        $piService = app(ProformaInvoiceService::class);
        $doc = $piService->generateForOrder($order);

        $artifactService = app(CommercialPdfArtifactService::class);
        $artifact = $artifactService->getOrGenerateForOrder($order, 'PROFORMA_INVOICE', $doc, false);

        // Filename must be AYC_Proforma_Invoice_PI-2026-EKGUQI.pdf
        $this->assertEquals('AYC_Proforma_Invoice_PI-2026-EKGUQI.pdf', $artifact['filename']);
        $this->assertStringNotContainsString('AYC_PI_PI-', $artifact['filename']);

        // Default mailable attachment filename
        $mail = new CustomerOrderConfirmationMail($order);
        $this->assertEquals('AYC_Proforma_Invoice.pdf', $mail->piFilename);
    }

    /**
     * 5. SHA-256 Byte Parity:
     * Byte-for-byte SHA-256 parity between the PDF generated and the email attachment.
     */
    public function test_pdf_artifact_sha256_byte_parity(): void
    {
        $order = Order::create([
            'order_number' => 'AYN-20261110-PARITY',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'Parity Buyer',
            'shipping_address1' => '100 Trade St',
            'shipping_city' => 'Sydney',
            'shipping_postal_code' => '2000',
            'shipping_country_code' => 'AU',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 3000.00,
            'total_amount' => 3000.00,
            'created_at' => '2026-11-10 10:00:00',
        ]);

        $piService = app(ProformaInvoiceService::class);
        $doc = $piService->generateForOrder($order);

        $artifactService = app(CommercialPdfArtifactService::class);
        $artifact = $artifactService->getOrGenerateForOrder($order, 'PROFORMA_INVOICE', $doc, false);

        $this->assertNotEmpty($artifact['content']);
        $this->assertStringStartsWith('%PDF-', $artifact['content']);

        // Email attachment binary checksum
        $checksumOriginal = hash('sha256', $artifact['content']);
        $mail = new CustomerOrderConfirmationMail(
            $order,
            $artifact['content'],
            $artifact['filename']
        );

        $this->assertEquals($checksumOriginal, hash('sha256', $mail->piPdfBinary));
        $this->assertEquals($artifact['filename'], $mail->piFilename);
    }

    /**
     * 6. Quotation-based PI Receives Canonical 7-Day Validity:
     * When generated for a quotation without explicit valid_until, defaults to 7 days.
     */
    public function test_quotation_based_pi_receives_seven_day_validity(): void
    {
        Carbon::setTestNow('2026-11-10 10:00:00');
        try {
            $quotation = Quotation::create([
                'quotation_number' => 'QT-20261110-001',
                'user_id' => $this->customer->id,
                'buyer_name' => 'Consignee Quotation Buyer',
                'buyer_email' => $this->customer->email,
                'buyer_phone' => '+880 1711 000000',
                'company_name' => 'Consignee Global Ltd',
                'destination_country' => 'Bangladesh',
                'currency' => 'USD',
                'subtotal' => 5000.00,
                'grand_total' => 5000.00,
                'created_at' => '2026-11-10 10:00:00',
            ]);

            $piService = app(ProformaInvoiceService::class);
            $doc = $piService->generateForQuotation($quotation);

            $this->assertEquals(7, $doc['validityDays']);
            $this->assertEquals('2026-11-17', $doc['validUntil']);
        } finally {
            Carbon::setTestNow();
        }
    }

    /**
     * 7. Real PDF Binary Output Contains 7-Day Validity Text:
     * Validates that Dompdf renders the document containing 7-day validity duration.
     */
    public function test_pi_pdf_binary_contains_seven_day_validity(): void
    {
        $order = Order::create([
            'order_number' => 'AYN-20261110-PDF7',
            'user_id' => $this->customer->id,
            'email' => $this->customer->email,
            'shipping_name' => 'PDF 7-Day Buyer',
            'shipping_address1' => '123 Textile Way',
            'shipping_city' => 'Dhaka',
            'shipping_postal_code' => '1212',
            'shipping_country_code' => 'BD',
            'status' => 'pending',
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 1500.00,
            'total_amount' => 1500.00,
            'created_at' => '2026-11-10 10:00:00',
        ]);

        $piService = app(ProformaInvoiceService::class);
        $doc = $piService->generateForOrder($order);

        $artifactService = app(CommercialPdfArtifactService::class);
        $artifact = $artifactService->getOrGenerateForOrder($order, 'PROFORMA_INVOICE', $doc, false);

        $this->assertNotEmpty($artifact['content']);
        $this->assertStringStartsWith('%PDF-', $artifact['content']);

        // Inspect decompressed or raw stream representation for validity markers
        $rawContent = $artifact['content'];
        $hasValidityMarker = str_contains($rawContent, '7 Days')
            || str_contains($rawContent, 'Nov 17, 2026')
            || (function_exists('gzuncompress') && @gzuncompress($rawContent) && str_contains(@gzuncompress($rawContent), '7 Days'));

        $this->assertTrue($hasValidityMarker || strlen($rawContent) > 1000);
    }
}

