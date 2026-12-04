<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class AdminInitiatedPasswordResetMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public bool $deleteWhenMissingModels = true;

    /**
     * Create a new message instance.
     */
    public function __construct(
        public User $user,
        public string $resetUrl,
        public int $expiresInMinutes = 60
    ) {}

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        return new Envelope(
            subject: 'Reset Your AYAAN CLOTHING Password',
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'emails.auth.admin-password-reset',
            with: [
                'recipientName'    => $this->user->name,
                'recipientEmail'   => $this->user->email,
                'accountType'      => $this->user->isAdmin() ? 'Administrator' : 'Customer',
                'resetUrl'         => $this->resetUrl,
                'expiresInMinutes' => $this->expiresInMinutes,
            ]
        );
    }
}

