<?php

namespace Tests\Feature\Order;

use App\Jobs\SendOrderConfirmationEmailJob;
use App\Jobs\SendOrderConfirmedEmailJob;
use App\Jobs\SendPaymentProofReceivedEmailJob;
use App\Jobs\SendPaymentProofRejectedEmailJob;
use App\Mail\CustomerOrderConfirmationMail;
use App\Mail\CustomerOrderConfirmedMail;
use App\Mail\CustomerPaymentProofReceivedMail;
use App\Mail\CustomerPaymentProofRejectedMail;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Order;
use App\Models\OrderEmailDispatch;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\DocumentPdfService;
use App\Services\Documents\OfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use App\Services\Mail\OrderEmailService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class TransactionalOrderEmailLifecycleTest extends TestCase
{
    use RefreshDatabase;

    protected User $customer;
    protected User $admin;
    protected Product $product;
    protected Order $order;

    protected function setUp(): void
    {
        parent::setUp();

        // 1. Authoritative business & banking settings
        SystemSetting::set('company_name', 'Ayaan Clothing Ltd.', 'string', 'business');
        SystemSetting::set('company_tagline', 'Ready-made Garments Manufacturer & Exporter', 'string', 'business');
        SystemSetting::set('support_email', 'export@ayaanclothing.com', 'string', 'contact');
        SystemSetting::set('whatsapp_display', '+880 1620-853502', 'string', 'contact');
        SystemSetting::set('whatsapp_number', '8801620853502', 'string', 'contact');
        SystemSetting::set('bank_name', 'Pubali Bank Limited', 'string', 'banking');
        SystemSetting::set('bank_branch', 'Uttara Model Town Corporate Branch', 'string', 'banking');
        SystemSetting::set('bank_account_name', 'M/S AYAAN CLOTHING', 'string', 'banking');
        SystemSetting::set('bank_account_number', '1788-901-044316', 'string', 'banking');
        SystemSetting::set('bank_swift_code', 'PUBABDDH210', 'string', 'banking');

        // 2. Customer & Admin
        $this->customer = User::factory()->create([
            'name' => 'Nordic Retail Group',
            'email' => 'buyer@nordic-retail.com',
            'role' => 'customer',
        ]);

        $this->admin = User::factory()->create([
            'name' => 'Ayaan Export Admin',
            'email' => 'admin@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);

        // 3. Category, Brand & Product
        $category = Category::create([
            'name' => 'Woven Shirts',
            'slug' => 'woven-shirts',
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Ayaan Studio',
            'slug' => 'ayaan-studio',
            'is_active' => true,
        ]);

        $this->product = Product::create([
            'name' => 'Classic Oxford Cotton Shirt',
            'slug' => 'classic-oxford-cotton-shirt',
            'sku' => 'AYN-OXF-001',
            'brand_id' => $brand->id,
            'category_id' => $category->id,
            'price' => 18.00,
            'regular_price' => 22.00,
            'stock' => 3000,
            'is_active' => true,
        ]);

        // 4. Order
        $this->order = Order::create([
            'order_number' => 'ORD-2026-778899',
            'user_id' => $this->customer->id,
            'status' => Order::CUSTOMER_STATUS_ORDER_PLACED,
            'payment_status' => 'pending',
            'fulfillment_status' => 'unfulfilled',
            'currency' => 'USD',
            'subtotal' => 3600.00,
            'shipping_cost' => 250.00,
            'tax_amount' => 0.00,
            'discount_amount' => 0.00,
            'total_amount' => 3850.00,
            'paid_amount' => 0.00,
            'balance_due' => 3850.00,
            'payment_method' => 'bank_transfer',
            'email' => 'buyer@nordic-retail.com',
            'shipping_name' => 'Nordic Retail Group AB',
            'shipping_phone' => '+46 31 123 4567',
            'shipping_address1' => 'Skeppsbron 1',
            'shipping_city' => 'Gothenburg',
            'shipping_postal_code' => '41101',
            'shipping_country_code' => 'SE',
        ]);

        OrderItem::create([
            'order_id' => $this->order->id,
            'product_id' => $this->product->id,
            'product_name' => $this->product->name,
            'sku' => $this->product->sku,
            'quantity' => 200,
            'unit_price' => 18.00,
            'line_total' => 3600.00,
            'size' => 'M',
            'color' => 'White',
        ]);
    }

    /**
     * Stage 1: Order Confirmation Email has PI and Offer Sheet binary attachments.
     */
    public function test_stage_1_order_confirmation_attaches_pi_and_offer_sheet(): void
    {
        Mail::fake();
        Config::set('order.emails.enabled', true);

        $dispatch = OrderEmailDispatch::create([
            'order_id' => $this->order->id,
            'notification_type' => OrderEmailDispatch::TYPE_ORDER_CONFIRMATION,
            'idempotency_key' => "order_confirmation_{$this->order->id}",
            'recipient_email' => $this->order->email,
            'recipient_name' => $this->order->shipping_name,
            'status' => OrderEmailDispatch::STATUS_QUEUED,
        ]);

        $job = new SendOrderConfirmationEmailJob($this->order->id, $dispatch->id);
        $job->handle(
            app(ProformaInvoiceService::class),
            app(OfferSheetService::class),
            app(DocumentPdfService::class)
        );

        $dispatch->refresh();
        $this->assertEquals(OrderEmailDispatch::STATUS_SENT, $dispatch->status);
        $this->assertEquals(2, $dispatch->attachments_count);

        $attachments = $dispatch->attachments_summary;
        $this->assertCount(2, $attachments);
        $this->assertEquals('PROFORMA_INVOICE', $attachments[0]['type']);
        $this->assertNotEmpty($attachments[0]['checksum_sha256']);
        $this->assertEquals('OFFER_SHEET', $attachments[1]['type']);
        $this->assertNotEmpty($attachments[1]['checksum_sha256']);

        Mail::assertSent(CustomerOrderConfirmationMail::class, function ($mail) {
            $this->assertEquals('buyer@nordic-retail.com', $mail->to[0]['address']);
            $this->assertNotEmpty($mail->piPdfBinary);
            $this->assertStringStartsWith('%PDF-', $mail->piPdfBinary);
            $this->assertNotEmpty($mail->offerPdfBinary);
            $this->assertStringStartsWith('%PDF-', $mail->offerPdfBinary);
            return true;
        });
    }

    /**
     * Stage 2: Payment Proof Submitted Email (NO Commercial Invoice attached).
     */
    public function test_stage_2_payment_proof_submitted_email_has_no_ci_attachment(): void
    {
        Mail::fake();
        Config::set('order.emails.enabled', true);

        $service = app(OrderEmailService::class);
        $dispatch = $service->queuePaymentProofReceived(
            $this->order,
            'swift_transfer_receipt_2026.pdf',
            'bank_transfer',
            'sub_abc123'
        );

        $this->assertNotNull($dispatch);
        $this->assertEquals(OrderEmailDispatch::STATUS_QUEUED, $dispatch->status);
        $this->assertEquals(OrderEmailDispatch::TYPE_PAYMENT_PROOF_RECEIVED, $dispatch->notification_type);

        $job = new SendPaymentProofReceivedEmailJob(
            $this->order->id,
            $dispatch->id,
            'swift_transfer_receipt_2026.pdf',
            'bank_transfer'
        );
        $job->handle();

        $dispatch->refresh();
        $this->assertEquals(OrderEmailDispatch::STATUS_SENT, $dispatch->status);
        $this->assertEquals(0, $dispatch->attachments_count);

        Mail::assertSent(CustomerPaymentProofReceivedMail::class, function ($mail) {
            $this->assertEquals('buyer@nordic-retail.com', $mail->to[0]['address']);
            $this->assertStringContainsString('Payment Proof Received', $mail->subject);
            return true;
        });
    }

    /**
     * Stage 3: Payment Proof Rejected Email contains customer-safe reason, order link and NO CI attached.
     */
    public function test_stage_3_payment_proof_rejected_email_lifecycle(): void
    {
        Mail::fake();
        Config::set('order.emails.enabled', true);

        $rejectionReason = 'The beneficiary account number on your transfer slip does not match our bank coordinates. Please re-upload verified proof.';

        $service = app(OrderEmailService::class);
        $dispatch = $service->queuePaymentProofRejected(
            $this->order,
            $rejectionReason,
            'rej_xyz789'
        );

        $this->assertNotNull($dispatch);
        $this->assertEquals(OrderEmailDispatch::STATUS_QUEUED, $dispatch->status);
        $this->assertEquals(OrderEmailDispatch::TYPE_PAYMENT_PROOF_REJECTED, $dispatch->notification_type);

        $job = new SendPaymentProofRejectedEmailJob(
            $this->order->id,
            $dispatch->id,
            $rejectionReason
        );
        $job->handle();

        $dispatch->refresh();
        $this->assertEquals(OrderEmailDispatch::STATUS_SENT, $dispatch->status);
        $this->assertEquals(0, $dispatch->attachments_count);

        Mail::assertSent(CustomerPaymentProofRejectedMail::class, function ($mail) use ($rejectionReason) {
            $this->assertEquals('buyer@nordic-retail.com', $mail->to[0]['address']);
            $this->assertStringContainsString('Payment Review Update', $mail->subject);
            $this->assertEquals($rejectionReason, $mail->rejectionReason);

            $html = $mail->render();
            $this->assertStringContainsString('Payment Verification Update', $html);
            $this->assertStringContainsString('The beneficiary account number on your transfer slip does not match', $html);
            $this->assertStringContainsString("/dashboard/orders/{$this->order->id}", $html);
            $this->assertStringContainsString('+880 1620-853502', $html);

            return true;
        });
    }

    /**
     * Stage 4: Order Confirmed Email generates authoritative Commercial Invoice (CI) and attaches it.
     */
    public function test_stage_4_order_confirmed_attaches_authoritative_commercial_invoice(): void
    {
        Mail::fake();
        Config::set('order.emails.enabled', true);

        // Mark order as paid
        $this->order->update([
            'payment_status' => 'paid',
            'status' => 'processing',
            'paid_amount' => 3850.00,
            'balance_due' => 0.00,
        ]);

        Payment::create([
            'order_id' => $this->order->id,
            'customer_id' => $this->customer->id,
            'transaction_id' => 'TXN-SWIFT-2026-99',
            'provider' => 'bank_transfer',
            'payment_method' => 'bank_transfer',
            'amount' => 3850.00,
            'currency' => 'USD',
            'status' => 'succeeded',
            'payer_name' => 'Nordic Retail Group AB',
            'bank_name' => 'SEB Banken',
            'account_number' => '5001-1234567',
            'payment_date' => now()->toDateString(),
            'confirmed_at' => now(),
            'confirmed_by' => $this->admin->id,
        ]);

        $service = app(OrderEmailService::class);
        $dispatch = $service->queueOrderConfirmed($this->order);

        $this->assertNotNull($dispatch);
        $this->assertEquals(OrderEmailDispatch::STATUS_QUEUED, $dispatch->status);
        $this->assertEquals(OrderEmailDispatch::TYPE_ORDER_CONFIRMED, $dispatch->notification_type);

        $job = new SendOrderConfirmedEmailJob($this->order->id, $dispatch->id);
        $job->handle();

        $dispatch->refresh();
        $this->assertEquals(OrderEmailDispatch::STATUS_SENT, $dispatch->status);
        $this->assertEquals(1, $dispatch->attachments_count);

        $attachments = $dispatch->attachments_summary;
        $this->assertCount(1, $attachments);
        $this->assertEquals('COMMERCIAL_INVOICE', $attachments[0]['type']);
        $this->assertNotEmpty($attachments[0]['checksum_sha256']);
        $this->assertStringStartsWith('AYC_CI_', $attachments[0]['filename']);

        Mail::assertSent(CustomerOrderConfirmedMail::class, function ($mail) use ($attachments) {
            $this->assertEquals('buyer@nordic-retail.com', $mail->to[0]['address']);
            $this->assertNotEmpty($mail->ciPdfBinary);
            $this->assertStringStartsWith('%PDF-', $mail->ciPdfBinary);
            $this->assertEquals(hash('sha256', $mail->ciPdfBinary), $attachments[0]['checksum_sha256']);

            $html = $mail->render();
            $this->assertStringContainsString('Commercial Invoice Attached (PDF)', $html);
            $this->assertStringContainsString($mail->ciFilename, $html);
            $this->assertStringContainsString('USD 3,850.00', $html);
            $this->assertStringContainsString('Paid in Full', $html);

            return true;
        });
    }

    /**
     * Document Center byte and checksum parity:
     * Commercial Invoice attached to email is identical to PDF generated by document download endpoint.
     */
    public function test_commercial_invoice_email_and_download_have_identical_checksum(): void
    {
        $this->order->update([
            'payment_status' => 'paid',
            'status' => 'processing',
            'paid_amount' => 3850.00,
            'balance_due' => 0.00,
        ]);

        // Generate via CommercialInvoiceService directly (as used by email job)
        $ciService = app(CommercialInvoiceService::class);
        $ciDoc = $ciService->generateForOrder($this->order);
        $artifactService = app(CommercialPdfArtifactService::class);
        $emailArtifact = $artifactService->getOrGenerateForOrder($this->order, 'COMMERCIAL_INVOICE', $ciDoc, false);

        // Generate via endpoint logic
        $this->actingAs($this->customer, 'sanctum');
        $response = $this->getJson("/api/v1/orders/{$this->order->id}/documents/COMMERCIAL_INVOICE/pdf");

        $response->assertStatus(200);
        $response->assertHeader('Content-Type', 'application/pdf');

        $downloadBinary = $response->getContent();
        $this->assertEquals(strlen($emailArtifact['content']), strlen($downloadBinary));
        $this->assertEquals(hash('sha256', $emailArtifact['content']), hash('sha256', $downloadBinary));
    }

    /**
     * Admin Order Show endpoint returns email dispatches in OrderResource.
     */
    public function test_admin_order_show_exposes_email_dispatches(): void
    {
        OrderEmailDispatch::create([
            'order_id' => $this->order->id,
            'notification_type' => OrderEmailDispatch::TYPE_ORDER_CONFIRMATION,
            'idempotency_key' => "order_confirmation_{$this->order->id}",
            'recipient_email' => $this->order->email,
            'recipient_name' => $this->order->shipping_name,
            'status' => OrderEmailDispatch::STATUS_SENT,
            'attempts' => 1,
            'attachments_count' => 2,
            'attachments_summary' => [
                ['type' => 'PROFORMA_INVOICE', 'document_number' => 'PI-2026-778899', 'size_bytes' => 125000],
                ['type' => 'OFFER_SHEET', 'document_number' => 'OFFER-ORD-2026-778899', 'size_bytes' => 350000],
            ],
            'sent_at' => now(),
        ]);

        $this->actingAs($this->admin, 'sanctum');
        $response = $this->getJson("/api/v1/admin/orders/{$this->order->id}");

        $response->assertStatus(200);
        $data = $response->json('data');
        $this->assertArrayHasKey('email_dispatches', $data);
        $this->assertCount(1, $data['email_dispatches']);
        $this->assertEquals('order_confirmation', $data['email_dispatches'][0]['notification_type']);
        $this->assertEquals('sent', $data['email_dispatches'][0]['status']);
        $this->assertEquals(2, $data['email_dispatches'][0]['attachments_count']);
    }

    /**
     * Admin retry endpoint re-queues failed email dispatches.
     */
    public function test_admin_retry_email_dispatch_endpoint(): void
    {
        Queue::fake();
        Config::set('order.emails.enabled', true);

        $failedDispatch = OrderEmailDispatch::create([
            'order_id' => $this->order->id,
            'notification_type' => OrderEmailDispatch::TYPE_PAYMENT_PROOF_REJECTED,
            'idempotency_key' => "payment_proof_rejected_{$this->order->id}_test",
            'recipient_email' => $this->order->email,
            'recipient_name' => $this->order->shipping_name,
            'status' => OrderEmailDispatch::STATUS_FAILED,
            'attempts' => 1,
            'error_category' => 'transport_error',
            'error_message' => 'Connection refused by mail exchanger',
        ]);

        $this->actingAs($this->admin, 'sanctum');
        $response = $this->postJson("/api/v1/admin/orders/{$this->order->id}/emails/{$failedDispatch->id}/retry");

        $response->assertStatus(200);
        $this->assertEquals(OrderEmailDispatch::STATUS_QUEUED, $failedDispatch->fresh()->status);
        $this->assertNull($failedDispatch->fresh()->error_category);

        Queue::assertPushed(SendPaymentProofRejectedEmailJob::class);
    }
}

