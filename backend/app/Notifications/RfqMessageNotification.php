<?php

namespace App\Notifications;

use App\Models\RfqMessage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\Log;

class RfqMessageNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public bool $deleteWhenMissingModels = true;

    public function __construct(public RfqMessage $rfqMessage)
    {
    }

    public function via(object $notifiable): array
    {
        $channels = ['database'];
        if (config('mail.default') && config('mail.default') !== 'log') {
            $channels[] = 'mail';
        }
        return $channels;
    }

    public function toMail(object $notifiable): MailMessage
    {
        $rfq = $this->rfqMessage->quote;
        if (!$rfq) {
            return (new MailMessage)
                ->subject('New Message on RFQ — AYAAN CLOTHING')
                ->greeting("Hello {$notifiable->name},")
                ->line("{$this->rfqMessage->sender_name} sent a new RFQ conversation message.")
                ->line("\"{$this->rfqMessage->message}\"");
        }

        $isAdminRecipient = method_exists($notifiable, 'isAdmin') && $notifiable->isAdmin();
        if ($isAdminRecipient) {
            $adminBasePath = '/' . trim((string) config('app.admin_base_path', '/efg27'), '/');
            $adminBase = rtrim((string) config('app.admin_frontend_url', 'https://ayaanclothing.com' . $adminBasePath), '/');
            $conversationUrl = str_ends_with($adminBase, $adminBasePath)
                ? "{$adminBase}/rfq/{$rfq->id}"
                : "{$adminBase}{$adminBasePath}/rfq/{$rfq->id}";
        } else {
            $frontendUrl = rtrim((string) config('app.customer_frontend_url', config('app.frontend_url', 'https://ayaanclothing.com')), '/');
            $conversationUrl = "{$frontendUrl}/dashboard/rfq/{$rfq->id}";
        }

        return (new MailMessage)
            ->subject("New Message on RFQ: {$rfq->rfq_number}")
            ->greeting("Hello {$notifiable->name},")
            ->line("{$this->rfqMessage->sender_name} ({$this->rfqMessage->sender_role}) sent a message regarding RFQ {$rfq->rfq_number}:")
            ->line("\"{$this->rfqMessage->message}\"")
            ->action('View Conversation', $conversationUrl);
    }

    public function toArray(object $notifiable): array
    {
        return [
            'rfq_id' => $this->rfqMessage->quote_id,
            'message_id' => $this->rfqMessage->id,
            'sender_name' => $this->rfqMessage->sender_name,
            'sender_role' => $this->rfqMessage->sender_role,
            'message_snippet' => substr($this->rfqMessage->message, 0, 100),
        ];
    }

    public function toSms(object $notifiable): void
    {
        if (!config('services.sms.enabled', false)) {
            Log::info("SMS disabled: Skipping RFQ message SMS for RFQ #{$this->rfqMessage->quote_id}");
            return;
        }
    }
}
