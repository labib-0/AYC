<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class UserPasswordChangedMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public bool $deleteWhenMissingModels = true;

    /**
     * Create a new message instance.
     */
    public function __construct(
        public User $user,
        public bool $passwordChangeRequired = true,
        public ?string $loginUrl = null
    ) {
        if (empty($this->loginUrl)) {
            $frontendUrl = rtrim(config('app.frontend_url', config('app.url')), '/');
            $adminBasePath = '/' . trim((string) config('app.admin_base_path', '/efg27'), '/');
            $this->loginUrl = $this->user->isAdmin() ? "{$frontendUrl}{$adminBasePath}/login" : "{$frontendUrl}/login";
        }
    }

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        return new Envelope(
            subject: 'Security Alert: Your AYAAN CLOTHING Password Was Changed',
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'emails.auth.password-changed',
            with: [
                'recipientName'          => $this->user->name,
                'recipientEmail'         => $this->user->email,
                'accountType'            => $this->user->isAdmin() ? 'Administrator' : 'Customer',
                'passwordChangeRequired' => $this->passwordChangeRequired,
                'loginUrl'               => $this->loginUrl,
                'timestamp'              => now()->toDayDateTimeString(),
            ]
        );
    }
}

