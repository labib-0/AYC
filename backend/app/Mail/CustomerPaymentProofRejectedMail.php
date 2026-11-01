<?php

namespace App\Mail;

use App\Models\Order;
use App\Services\Documents\DocumentHelper;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;

class CustomerPaymentProofRejectedMail extends Mailable
{
    use Queueable, SerializesModels;

    public Order $order;
    public string $rejectionReason;
    public string $customerName;
    public string $orderPaymentUrl;
    public string $whatsappUrl;
    public string $whatsappDisplay;
    public string $currency;
    public float $totalAmount;

    /**
     * Create a new message instance.
     */
    public function __construct(
        Order $order,
        string $rejectionReason = 'The submitted payment proof could not be verified. Please review your receipt and resubmit an updated payment proof.'
    ) {
        $this->order = $order;
        $this->rejectionReason = $rejectionReason;
        $this->currency = $order->currency ?: 'USD';
        $this->totalAmount = (float) $order->total_amount;

        $exporterProfile = DocumentHelper::getExporterProfile();

        $this->customerName = $order->shipping_name 
            ?: ($order->user?->name ?: 'Valued Buyer');

        $frontendUrl = rtrim((string) config('app.customer_frontend_url', config('app.frontend_url', 'https://ayaanclothing.com')), '/');
        $this->orderPaymentUrl = "{$frontendUrl}/dashboard/orders/{$order->id}";

        $this->whatsappUrl = $exporterProfile['whatsapp_url'] ?? 'https://wa.me/8801620853502';
        $this->whatsappDisplay = $exporterProfile['whatsapp_display'] ?? '+880 1620-853502';
        $this->subject = "AYAAN CLOTHING — Payment Review Update {$this->order->order_number}";
    }

    /**
     * Build the message.
     */
    public function build(): self
    {
        $fromAddress = config('order.emails.from_address', config('mail.from.address', 'export@ayaanclothing.com'));
        $fromName = config('order.emails.from_name', config('mail.from.name', 'AYAAN CLOTHING'));

        return $this->from($fromAddress, $fromName)
            ->subject($this->subject)
            ->view('emails.orders.payment-proof-rejected')
            ->text('emails.orders.payment-proof-rejected-text');
    }
}

