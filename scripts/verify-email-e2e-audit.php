<?php
declare(strict_types=1);

require "/var/www/ayaan/current/backend/vendor/autoload.php";
$app = require_once "/var/www/ayaan/current/backend/bootstrap/app.php";
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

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
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

echo "====================================================================\n";
echo "  AYAAN CLOTHING — End-to-End Email System Audit & Verification\n";
echo "====================================================================\n";
echo "Timestamp: " . date("c") . "\n";
echo "Host: " . gethostname() . " (" . php_uname("n") . ")\n";
echo "Release: " . basename(readlink("/var/www/ayaan/current")) . "\n";
echo "PHP: " . PHP_VERSION . "\n\n";

$results = [];

function recordTest(string $section, string $testName, bool $passed, array $details = []): void {
    global $results;
    $status = $passed ? "PASS" : "FAIL";
    $results[] = [
        "section" => $section,
        "test" => $testName,
        "status" => $status,
        "details" => $details,
    ];
    $icon = $passed ? "✔ PASS" : "✖ FAIL";
    echo "  [{$icon}] {$section}: {$testName}\n";
    foreach ($details as $k => $v) {
        if (is_array($v)) $v = json_encode($v);
        echo "         - {$k}: {$v}\n";
    }
}

// --------------------------------------------------------------------------
// SECTION 1: Config & Environment Audit
// --------------------------------------------------------------------------
echo "\n--- Section 1: Configuration & Infrastructure Audit ---\n";

$mailer = config("mail.default");
$host = config("mail.mailers.smtp.host");
$port = config("mail.mailers.smtp.port");
$user = config("mail.mailers.smtp.username");
$fromAddr = config("order.emails.from_address", config("mail.from.address"));
$fromName = config("order.emails.from_name", config("mail.from.name"));
$orderEmailsEnabled = config("order.emails.enabled");
$maxAttachMb = config("order.emails.max_attachment_size_mb");

recordTest("Config", "Mail default driver is smtp", $mailer === "smtp", [
    "configured_driver" => $mailer,
    "expected" => "smtp",
]);

recordTest("Config", "SMTP host and port", $host === "smtp.hostinger.com" && ($port == 465 || $port == 587), [
    "host" => $host,
    "port" => $port,
    "scheme" => config("mail.mailers.smtp.scheme"),
]);

recordTest("Config", "Order emails feature flag", $orderEmailsEnabled === true, [
    "ORDER_EMAILS_ENABLED" => $orderEmailsEnabled ? "true" : "false",
]);

recordTest("Config", "Branded from address and display name", !empty($fromAddr) && !empty($fromName), [
    "from_address" => $fromAddr,
    "from_name" => $fromName,
]);

recordTest("Config", "Attachment size limit configured", $maxAttachMb >= 10, [
    "limit_mb" => $maxAttachMb,
]);

// --------------------------------------------------------------------------
// SECTION 2: SMTP Connectivity & Transport Status
// --------------------------------------------------------------------------
echo "\n--- Section 2: Live SMTP Transport Audit ---\n";

$smtpAuthPassed = false;
$smtpAuthError = "";
try {
    $transport = Mail::mailer("smtp")->getSymfonyTransport();
    $transport->start();
    $smtpAuthPassed = true;
    $transport->stop();
} catch (\Throwable $e) {
    $smtpAuthPassed = false;
    $msg = $e->getMessage();
    $smtpAuthError = preg_replace('/password=[^\s&]+/i', 'password=***', $msg);
}

recordTest("Transport", "SMTP server connectivity and authentication", $smtpAuthPassed, [
    "authenticated" => $smtpAuthPassed ? "yes" : "no",
    "error" => $smtpAuthError ?: "None (Authenticated successfully)",
]);

// --------------------------------------------------------------------------
// SECTION 3: Workflow 1 — Order Placement Confirmation (PI + Offer Sheet)
// --------------------------------------------------------------------------
echo "\n--- Section 3: Workflow 1 — Order Placement Confirmation ---\n";

Config::set("mail.default", "array");
Config::set("order.emails.enabled", true);

DB::beginTransaction();
try {
    $testCustomer = User::create([
        "name" => "QA Scandinavian Buyer",
        "email" => "qa-buyer-" . time() . "@example.com",
        "password" => bcrypt("QASecret123!"),
        "role" => "customer",
        "email_verified_at" => now(),
    ]);

    $testProduct = Product::where("status", "published")->first();
    if (!$testProduct) {
        $testProduct = Product::first();
    }

    $testOrder = Order::create([
        "order_number" => "TEST-ORD-" . time(),
        "user_id" => $testCustomer->id,
        "status" => Order::CUSTOMER_STATUS_ORDER_PLACED,
        "payment_status" => "pending",
        "fulfillment_status" => "unfulfilled",
        "currency" => "USD",
        "subtotal" => 1500.00,
        "shipping_cost" => 100.00,
        "total_amount" => 1600.00,
        "paid_amount" => 0.00,
        "balance_due" => 1600.00,
        "payment_method" => "bank_transfer",
        "email" => $testCustomer->email,
        "shipping_name" => "QA Scandinavian Buyer Ltd",
        "shipping_address1" => "Kungsgatan 12",
        "shipping_city" => "Stockholm",
        "shipping_postal_code" => "11122",
        "shipping_country_code" => "SE",
    ]);

    OrderItem::create([
        "order_id" => $testOrder->id,
        "product_id" => $testProduct->id,
        "product_name" => $testProduct->name,
        "sku" => $testProduct->sku ?? "SKU-TEST-001",
        "quantity" => 100,
        "unit_price" => 15.00,
        "line_total" => 1500.00,
        "size" => "L",
        "color" => "Navy",
    ]);

    // Test OrderEmailService dispatch queuing
    $emailService = app(OrderEmailService::class);
    $dispatch1 = $emailService->queueOrderConfirmation($testOrder);

    $dispatchCreated = $dispatch1 instanceof OrderEmailDispatch && $dispatch1->status === OrderEmailDispatch::STATUS_QUEUED;
    recordTest("Workflow 1", "queueOrderConfirmation creates queued outbox record", $dispatchCreated, [
        "dispatch_id" => $dispatch1?->id,
        "idempotency_key" => $dispatch1?->idempotency_key,
        "status" => $dispatch1?->status,
    ]);

    // Test idempotent duplicate prevention
    $dispatch1Dup = $emailService->queueOrderConfirmation($testOrder);
    $isDeduplicated = ($dispatch1Dup?->id === $dispatch1?->id);
    recordTest("Workflow 1", "Idempotency prevents duplicate outbox records", $isDeduplicated, [
        "original_id" => $dispatch1?->id,
        "duplicate_call_id" => $dispatch1Dup?->id,
    ]);

    // Execute SendOrderConfirmationEmailJob
    $job1 = new SendOrderConfirmationEmailJob($testOrder->id, $dispatch1->id);
    $job1->handle(
        app(ProformaInvoiceService::class),
        app(OfferSheetService::class),
        app(DocumentPdfService::class)
    );

    $dispatch1->refresh();
    $job1Sent = ($dispatch1->status === OrderEmailDispatch::STATUS_SENT);
    $attachmentsSummary = $dispatch1->attachments_summary ?? [];
    $hasPi = false;
    $hasOffer = false;
    foreach ($attachmentsSummary as $att) {
        if (($att["type"] ?? "") === "PROFORMA_INVOICE") $hasPi = true;
        if (($att["type"] ?? "") === "OFFER_SHEET") $hasOffer = true;
    }

    recordTest("Workflow 1", "Job executed and generated PI and Offer Sheet attachments", $job1Sent && $hasPi && $hasOffer, [
        "dispatch_status" => $dispatch1->status,
        "attachments_count" => count($attachmentsSummary),
        "attachments" => array_map(fn($a) => $a["type"] . ": " . $a["filename"] . " (" . $a["size_bytes"] . " bytes, sha256: " . substr($a["checksum_sha256"] ?? "", 0, 12) . "…)", $attachmentsSummary),
    ]);

    // Direct Mailable attachment & build validation
    $mailable1 = new CustomerOrderConfirmationMail(
        $testOrder,
        "%PDF-1.4 Mock PI binary",
        "AYC_PI_TEST.pdf",
        "%PDF-1.4 Mock Offer Sheet binary",
        "AYC_Offer_Sheet_TEST.pdf"
    );
    $mailable1Html = $mailable1->render();
    $mailable1->build();

    $hasBothAttachments = count($mailable1->rawAttachments) === 2
        && ($mailable1->rawAttachments[0]["options"]["mime"] ?? "") === "application/pdf"
        && ($mailable1->rawAttachments[1]["options"]["mime"] ?? "") === "application/pdf";

    recordTest("Workflow 1", "Mailable attaches both Proforma Invoice and Offer Sheet PDFs", $hasBothAttachments, [
        "attachments_count" => count($mailable1->rawAttachments),
        "attachment_0" => $mailable1->rawAttachments[0]["name"] ?? "",
        "attachment_1" => $mailable1->rawAttachments[1]["name"] ?? "",
    ]);

    $m1Pass = str_contains($mailable1Html, $testOrder->order_number) 
        && str_contains($mailable1Html, "AYAAN CLOTHING")
        && !str_contains($mailable1Html, "M/S AYAAN CLOTHING")
        && $mailable1->from[0]["name"] === "AYAAN CLOTHING";

    recordTest("Workflow 1", "CustomerOrderConfirmationMail renders valid HTML and branded headers", $m1Pass, [
        "from_name" => $mailable1->from[0]["name"] ?? "",
        "from_address" => $mailable1->from[0]["address"] ?? "",
        "subject" => $mailable1->subject,
        "html_has_order_number" => str_contains($mailable1Html, $testOrder->order_number) ? "yes" : "no",
    ]);

    // --------------------------------------------------------------------------
    // SECTION 4: Workflow 2 — Payment Proof Received
    // --------------------------------------------------------------------------
    echo "\n--- Section 4: Workflow 2 — Payment Proof Received ---\n";

    $dispatch2 = $emailService->queuePaymentProofReceived(
        $testOrder,
        "swift_remittance_advice_test.pdf",
        "bank_wire",
        "sub_test_" . time()
    );

    $job2 = new SendPaymentProofReceivedEmailJob(
        $testOrder->id,
        $dispatch2->id,
        "swift_remittance_advice_test.pdf",
        "bank_wire"
    );
    $job2->handle();

    $dispatch2->refresh();
    recordTest("Workflow 2", "Payment proof email queued and sent without CI attachment", 
        $dispatch2->status === OrderEmailDispatch::STATUS_SENT && $dispatch2->attachments_count === 0, [
            "status" => $dispatch2->status,
            "attachments_count" => $dispatch2->attachments_count,
        ]
    );

    $mailable2 = new CustomerPaymentProofReceivedMail(
        $testOrder,
        "swift_remittance_advice_test.pdf",
        "bank_wire"
    );
    $mailable2Html = $mailable2->render();
    $m2Pass = str_contains($mailable2Html, $testOrder->order_number)
        && !str_contains($mailable2Html, "Payment Approved")
        && !str_contains($mailable2Html, "Payment Confirmed")
        && (str_contains($mailable2Html, "Payment Proof Received") || str_contains($mailable2Html, "Under Review"));

    recordTest("Workflow 2", "Mailable content states received for review (no false approval)", $m2Pass, [
        "subject" => $mailable2->subject,
        "contains_order" => str_contains($mailable2Html, $testOrder->order_number) ? "yes" : "no",
        "no_false_approval" => (!str_contains($mailable2Html, "Payment Approved") && !str_contains($mailable2Html, "Payment Confirmed")) ? "yes" : "no",
    ]);

    // --------------------------------------------------------------------------
    // SECTION 5: Workflow 3 — Payment Proof Rejected
    // --------------------------------------------------------------------------
    echo "\n--- Section 5: Workflow 3 — Payment Proof Rejected ---\n";

    $rejectionReason = "The remitter name on the wire slip does not match buyer registration. Please re-upload verified proof.";
    $dispatch3 = $emailService->queuePaymentProofRejected(
        $testOrder,
        $rejectionReason,
        "rej_test_" . time()
    );

    $job3 = new SendPaymentProofRejectedEmailJob(
        $testOrder->id,
        $dispatch3->id,
        $rejectionReason
    );
    $job3->handle();

    $dispatch3->refresh();
    recordTest("Workflow 3", "Payment proof rejected queued and sent without CI attachment", 
        $dispatch3->status === OrderEmailDispatch::STATUS_SENT && $dispatch3->attachments_count === 0, [
            "status" => $dispatch3->status,
            "attachments_count" => $dispatch3->attachments_count,
        ]
    );

    $mailable3 = new CustomerPaymentProofRejectedMail(
        $testOrder,
        $rejectionReason
    );
    $mailable3Html = $mailable3->render();
    $m3Pass = str_contains($mailable3Html, "The remitter name on the wire slip does not match")
        && str_contains($mailable3Html, "/dashboard/orders/{$testOrder->id}");

    recordTest("Workflow 3", "Mailable content presents rejection reason and re-upload link", $m3Pass, [
        "subject" => $mailable3->subject,
        "contains_reason" => str_contains($mailable3Html, $rejectionReason) ? "yes" : "no",
        "contains_order_dashboard_link" => str_contains($mailable3Html, "/dashboard/orders/{$testOrder->id}") ? "yes" : "no",
    ]);

    // --------------------------------------------------------------------------
    // SECTION 6: Workflow 4 — Payment Confirmed / Order Approved (Commercial Invoice)
    // --------------------------------------------------------------------------
    echo "\n--- Section 6: Workflow 4 — Payment Confirmed & Commercial Invoice ---\n";

    $testOrder->update([
        "payment_status" => "paid",
        "status" => "processing",
        "paid_amount" => 1600.00,
        "balance_due" => 0.00,
    ]);

    Payment::create([
        "order_id" => $testOrder->id,
        "customer_id" => $testCustomer->id,
        "transaction_id" => "TXN-VERIFY-" . time(),
        "provider" => "bank_transfer",
        "payment_method" => "bank_transfer",
        "amount" => 1600.00,
        "currency" => "USD",
        "status" => "succeeded",
        "payer_name" => "QA Scandinavian Buyer Ltd",
        "bank_name" => "SEB Banken",
        "account_number" => "5001-998877",
        "payment_date" => now()->toDateString(),
        "confirmed_at" => now(),
    ]);

    $dispatch4 = $emailService->queueOrderConfirmed($testOrder);

    $job4 = new SendOrderConfirmedEmailJob($testOrder->id, $dispatch4->id);
    $job4->handle();

    $dispatch4->refresh();
    $attachmentsSummary4 = $dispatch4->attachments_summary ?? [];
    $hasCi = false;
    $ciChecksum = "";
    foreach ($attachmentsSummary4 as $att) {
        if (($att["type"] ?? "") === "COMMERCIAL_INVOICE") {
            $hasCi = true;
            $ciChecksum = $att["checksum_sha256"] ?? "";
        }
    }

    recordTest("Workflow 4", "Payment confirmed email generated and attached Commercial Invoice", 
        $dispatch4->status === OrderEmailDispatch::STATUS_SENT && $hasCi, [
            "status" => $dispatch4->status,
            "attachments_count" => count($attachmentsSummary4),
            "ci_attachment" => $attachmentsSummary4[0] ?? [],
        ]
    );

    // Byte parity check: Generate CI via CommercialInvoiceService and compare checksum
    $ciService = app(CommercialInvoiceService::class);
    $ciDoc = $ciService->generateForOrder($testOrder);
    $artifactService = app(CommercialPdfArtifactService::class);
    $ciArtifact = $artifactService->getOrGenerateForOrder($testOrder, "COMMERCIAL_INVOICE", $ciDoc, false);
    $referenceCiChecksum = hash("sha256", $ciArtifact["content"]);

    recordTest("Workflow 4", "Commercial Invoice PDF attached matches Document Center SHA-256 byte parity", 
        $referenceCiChecksum === $ciChecksum, [
            "dispatch_ci_checksum" => $ciChecksum,
            "document_center_checksum" => $referenceCiChecksum,
            "byte_size" => strlen($ciArtifact["content"]),
            "starts_with_pdf" => str_starts_with($ciArtifact["content"], "%PDF-") ? "yes" : "no",
        ]
    );

    // --------------------------------------------------------------------------
    // SECTION 7: Failure Handling & Edge Cases
    // --------------------------------------------------------------------------
    echo "\n--- Section 7: Failure Handling & Edge Cases ---\n";

    // 7a. POS Walk-In Account
    $posOrder = Order::create([
        "order_number" => "TEST-POS-" . time(),
        "status" => "order_placed",
        "payment_status" => "paid",
        "currency" => "USD",
        "subtotal" => 50.00,
        "total_amount" => 50.00,
        "email" => "pos_counter_walkin@ayaan.local",
        "shipping_name" => "POS Walkin Buyer",
        "shipping_address1" => "Showroom POS",
        "shipping_city" => "Dhaka",
        "shipping_postal_code" => "1000",
    ]);

    $posDispatch = $emailService->queueOrderConfirmation($posOrder);
    recordTest("Failure Handling", "POS synthetic @ayaan.local email is suppressed with status=skipped", 
        $posDispatch?->status === OrderEmailDispatch::STATUS_SKIPPED, [
            "status" => $posDispatch?->status,
            "error_category" => $posDispatch?->error_category,
        ]
    );

    // 7b. Invalid customer email
    $invalidOrder = Order::create([
        "order_number" => "TEST-INV-" . time(),
        "status" => "order_placed",
        "payment_status" => "pending",
        "currency" => "USD",
        "subtotal" => 50.00,
        "total_amount" => 50.00,
        "email" => "not-an-email",
        "shipping_name" => "Invalid Email Buyer",
        "shipping_address1" => "Nowhere",
        "shipping_city" => "Dhaka",
        "shipping_postal_code" => "1000",
    ]);

    $invalidDispatch = $emailService->queueOrderConfirmation($invalidOrder);
    recordTest("Failure Handling", "Malformed email is suppressed with status=failed (invalid_recipient)", 
        $invalidDispatch?->status === OrderEmailDispatch::STATUS_FAILED && $invalidDispatch?->error_category === "invalid_recipient", [
            "status" => $invalidDispatch?->status,
            "error_category" => $invalidDispatch?->error_category,
        ]
    );

    // 7c. Operator retry mechanism
    $failedDispatch = OrderEmailDispatch::create([
        "order_id" => $testOrder->id,
        "notification_type" => OrderEmailDispatch::TYPE_PAYMENT_PROOF_REJECTED,
        "idempotency_key" => "payment_proof_rejected_{$testOrder->id}_retry_test",
        "recipient_email" => $testOrder->email,
        "status" => OrderEmailDispatch::STATUS_FAILED,
        "error_category" => "transport_error",
        "error_message" => "SMTP connection timed out",
    ]);

    $retried = $emailService->retryDispatch($failedDispatch);
    $failedDispatch->refresh();
    recordTest("Failure Handling", "retryDispatch() resets failed status to queued and re-pushes job", 
        $retried && $failedDispatch->status === OrderEmailDispatch::STATUS_QUEUED && $failedDispatch->error_category === null, [
            "retried" => $retried ? "true" : "false",
            "new_status" => $failedDispatch->status,
            "error_category" => $failedDispatch->error_category ?? "(null)",
        ]
    );

} finally {
    // Rollback isolated transaction so zero test records linger in production DB
    DB::rollBack();
    echo "\n✔ Database transaction rolled back: 0 test records left in production database.\n";
}

// --------------------------------------------------------------------------
// SECTION 8: Inbound Email Verification
// --------------------------------------------------------------------------
echo "\n--- Section 8: Inbound Email Audit ---\n";
$routes = $app->make(Illuminate\Routing\Router::class)->getRoutes();
$inboundRoutes = [];
foreach ($routes as $route) {
    $uri = $route->uri();
    if (str_contains($uri, "mail") || str_contains($uri, "email") || str_contains($uri, "webhook/mail") || str_contains($uri, "inbound")) {
        $inboundRoutes[] = $route->methods()[0] . " " . $uri;
    }
}

$inboundWebhooks = array_values(array_filter($inboundRoutes, fn($r) => preg_match('/(inbound|incoming)/i', $r)));

recordTest("Inbound", "Inbound email handling scope", count($inboundWebhooks) === 0, [
    "inbound_webhooks_found" => count($inboundWebhooks),
    "matching_routes" => $inboundRoutes,
    "architecture_mode" => "Strictly outbound transactional only",
]);

// Summary Output
echo "\n====================================================================\n";
echo "  AUDIT RESULTS SUMMARY\n";
echo "====================================================================\n";
$passCount = count(array_filter($results, fn($r) => $r["status"] === "PASS"));
$failCount = count(array_filter($results, fn($r) => $r["status"] === "FAIL"));
echo "Total Tests Executed : " . count($results) . "\n";
echo "Passed               : {$passCount}\n";
echo "Failed               : {$failCount}\n";
