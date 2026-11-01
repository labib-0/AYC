<?php

namespace App\Mail;

use App\Models\Order;
use App\Services\Documents\DocumentHelper;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;

class CustomerOrderConfirmedMail extends Mailable
{
    use Queueable, SerializesModels;

    public Order $order;
    public string $customerName;
    public string $orderUrl;
    public string $whatsappUrl;
    public string $whatsappDisplay;
    public string $currency;
    public float $totalAmount;
    public int $itemsCount;
    public ?string $confirmedAt;
    public ?string $ciPdfBinary;
    public string $ciFilename;
    public ?string $ciDocumentNumber;
    public float $amountPaid;
    public float $balanceDue;

    /**
     * Create a new message instance.
     */
    public function __construct(
        Order $order,
        ?string $ciPdfBinary = null,
        string $ciFilename = 'AYC_Commercial_Invoice.pdf',
        ?string $ciDocumentNumber = null,
        ?float $amountPaid = null,
        ?float $balanceDue = null
    ) {
        $this->order = $order;
        $this->ciPdfBinary = $ciPdfBinary;
        $this->ciFilename = $ciFilename;
        $this->ciDocumentNumber = $ciDocumentNumber;
        $this->currency = $order->currency ?: 'USD';
        $this->totalAmount = (float) $order->total_amount;
        $this->amountPaid = $amountPaid !== null ? (float) $amountPaid : (float) ($order->paid_amount ?? $this->totalAmount);
        $this->balanceDue = $balanceDue !== null ? (float) $balanceDue : (float) ($order->balance_due ?? 0.00);
        $this->itemsCount = (int) ($order->items()->count() ?: 1);

        $exporterProfile = DocumentHelper::getExporterProfile();

        $this->customerName = $order->shipping_name 
            ?: ($order->user?->name ?: 'Valued Buyer');

        $frontendUrl = rtrim((string) config('app.customer_frontend_url', config('app.frontend_url', 'https://ayaanclothing.com')), '/');
        $this->orderUrl = "{$frontendUrl}/dashboard/orders/{$order->id}";

        $this->whatsappUrl = $exporterProfile['whatsapp_url'] ?? 'https://wa.me/8801620853502';
        $this->whatsappDisplay = $exporterProfile['whatsapp_display'] ?? '+880 1620-853502';

        $details = is_array($order->payment_details) ? $order->payment_details : (json_decode($order->payment_details, true) ?: []);
        $this->confirmedAt = $details['confirmed_at'] 
            ?? ($order->payment_confirmed_at?->toIso8601String() ?? now()->toIso8601String());
        $this->subject = "AYAAN CLOTHING — Order Confirmed {$this->order->order_number}";
    }

    /**
     * Build the message.
     */
    public function build(): self
    {
        $fromAddress = config('order.emails.from_address', config('mail.from.address', 'export@ayaanclothing.com'));
        $fromName = config('order.emails.from_name', config('mail.from.name', 'AYAAN CLOTHING'));

        $mail = $this->from($fromAddress, $fromName)
            ->subject($this->subject)
            ->view('emails.orders.order-confirmed')
            ->text('emails.orders.order-confirmed-text');

        if (!empty($this->ciPdfBinary)) {
            $mail->attachData($this->ciPdfBinary, $this->ciFilename, [
                'mime' => 'application/pdf',
            ]);
        }

        return $mail;
    }
}
