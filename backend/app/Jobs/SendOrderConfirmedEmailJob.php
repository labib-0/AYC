<?php

namespace App\Jobs;

use App\Mail\CustomerOrderConfirmedMail;
use App\Models\Order;
use App\Models\OrderEmailDispatch;
use App\Services\Documents\CommercialInvoiceService;
use App\Services\Documents\CommercialPdfArtifactService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendOrderConfirmedEmailJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;
    public array $backoff = [30, 90, 180];
    public int $timeout = 180;

    /**
     * Create a new job instance.
     */
    public function __construct(
        public int $orderId,
        public ?int $dispatchId = null
    ) {
        $this->onQueue(config('order.emails.queue', 'default'));
        $this->afterCommit();
    }

    /**
     * Execute the job.
     */
    public function handle(): void
    {
        // Safe Production Default: If disabled, do not send
        if (!config('order.emails.enabled', false)) {
            Log::info("SendOrderConfirmedEmailJob: ORDER_EMAILS_ENABLED is false. Skipping dispatch for Order ID {$this->orderId}.");
            return;
        }

        $order = Order::with(['items', 'user'])->find($this->orderId);
        if (!$order) {
            Log::warning("SendOrderConfirmedEmailJob: Order ID {$this->orderId} not found. Skipping.");
            return;
        }

        // Retrieve outbox dispatch tracking record
        $dispatch = $this->dispatchId ? OrderEmailDispatch::find($this->dispatchId) : null;
        if (!$dispatch) {
            $dispatch = OrderEmailDispatch::firstOrCreate([
                'order_id' => $order->id,
                'notification_type' => OrderEmailDispatch::TYPE_ORDER_CONFIRMED,
            ], [
                'idempotency_key' => "order_confirmed_{$order->id}",
                'recipient_email' => $order->email,
                'recipient_name' => $order->shipping_name ?? $order->user?->name,
                'status' => OrderEmailDispatch::STATUS_QUEUED,
                'attempts' => 0,
            ]);
        }

        // Duplicate-Resistance Check: Never re-send if already marked sent
        if ($dispatch && $dispatch->status === OrderEmailDispatch::STATUS_SENT) {
            Log::info("SendOrderConfirmedEmailJob: Order confirmed email for Order #{$order->order_number} already sent. Skipping duplicate.");
            return;
        }

        if ($dispatch) {
            $dispatch->increment('attempts');
            $dispatch->markAsProcessing();
        }

        // Server-Side Recipient Validation
        $recipientEmail = trim((string) ($order->email ?? ''));
        if (empty($recipientEmail) || !filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            $dispatch?->markAsFailed('invalid_recipient', "Order #{$order->order_number} does not have a valid customer email address.");
            Log::warning("SendOrderConfirmedEmailJob: Missing or invalid customer email on Order #{$order->order_number}. Suppressing dispatch.");
            return;
        }

        // Suppress delivery to synthetic POS walk-in accounts
        if (str_ends_with(strtolower($recipientEmail), '@ayaan.local')) {
            $dispatch?->markAsSkipped("POS walk-in synthetic account address ({$recipientEmail}).");
            Log::info("SendOrderConfirmedEmailJob: Suppressed order confirmed email for POS synthetic account on Order #{$order->order_number}.");
            return;
        }

        // Generate the authoritative Commercial Invoice PDF using unified CommercialPdfArtifactService
        try {
            $ciService = app(CommercialInvoiceService::class);
            $ciDoc = $ciService->generateForOrder($order);
            $artifactService = app(CommercialPdfArtifactService::class);
            $ciArtifact = $artifactService->getOrGenerateForOrder($order, 'COMMERCIAL_INVOICE', $ciDoc, false);
            $ciBinary = $ciArtifact['content'];
            if (empty($ciBinary) || !str_starts_with($ciBinary, '%PDF-')) {
                throw new \RuntimeException("Generated Commercial Invoice binary failed standard PDF header validation.");
            }
        } catch (\Throwable $e) {
            $dispatch?->markAsFailed('ci_generation_failed', 'Failed generating Commercial Invoice PDF: ' . $e->getMessage());
            throw $e;
        }

        $ciFilename = $ciArtifact['filename'];
        $cleanOrderNumber = preg_replace('/[^A-Za-z0-9_-]/', '', (string) $order->order_number);
        $ciNumber = $ciDoc['docNumber'] ?? $ciDoc['doc_number'] ?? "CI-{$cleanOrderNumber}";
        $amountPaid = (float) ($ciDoc['financials']['paid_amount'] ?? ($order->paid_amount ?? $order->total_amount));
        $balanceDue = (float) ($ciDoc['financials']['balance_due'] ?? ($order->balance_due ?? 0.00));

        // Validate attachment payload size against configured limit
        $maxBytes = (int) config('order.emails.max_attachment_size_mb', 20) * 1024 * 1024;
        $totalBytes = strlen($ciBinary);
        if ($totalBytes > $maxBytes) {
            $dispatch?->markAsFailed('attachment_size_exceeded', "Commercial Invoice attachment exceeds maximum allowable size ({$totalBytes} bytes > {$maxBytes} bytes).");
            Log::error("SendOrderConfirmedEmailJob: Attachments for Order #{$order->order_number} exceed {$maxBytes} bytes limit.");
            return;
        }

        $attachmentsSummary = [
            [
                'type' => 'COMMERCIAL_INVOICE',
                'document_number' => $ciNumber,
                'filename' => $ciFilename,
                'size_bytes' => strlen($ciBinary),
                'mime_type' => 'application/pdf',
                'checksum_sha256' => hash('sha256', $ciBinary),
            ],
        ];

        // Send transactional email
        try {
            Mail::to($recipientEmail)->send(new CustomerOrderConfirmedMail(
                $order,
                $ciBinary,
                $ciFilename,
                $ciNumber,
                $amountPaid,
                $balanceDue
            ));

            $dispatch?->markAsSent($attachmentsSummary);

            Log::info("SendOrderConfirmedEmailJob: Order confirmed email with Commercial Invoice sent successfully for Order #{$order->order_number} to {$recipientEmail}.");
        } catch (\Throwable $e) {
            $sanitizedError = preg_replace('/password=[^&\s]+/i', 'password=***', $e->getMessage());
            $dispatch?->markAsFailed('transport_error', $sanitizedError);
            throw $e;
        }
    }

    /**
     * Handle permanent job failure.
     */
    public function failed(\Throwable $exception): void
    {
        Log::error("SendOrderConfirmedEmailJob: Permanent failure for Order ID {$this->orderId}", [
            'order_id' => $this->orderId,
            'dispatch_id' => $this->dispatchId,
            'error' => $exception->getMessage(),
        ]);

        if ($this->dispatchId) {
            $dispatch = OrderEmailDispatch::find($this->dispatchId);
            $dispatch?->markAsFailed('permanent_failure', $exception->getMessage());
        }
    }
}
