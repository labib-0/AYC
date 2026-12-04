<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class AdminOnboardingMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public bool $deleteWhenMissingModels = true;

    /**
     * Create a new message instance.
     *
     * @param User $admin
     * @param string $setupUrl
     * @param int $expiresInMinutes
     * @param string $adminPortalUrl
     * @param array<string> $assignedRoles
     */
    public function __construct(
        public User $admin,
        public string $setupUrl,
        public int $expiresInMinutes = 60,
        public string $adminPortalUrl = '',
        public array $assignedRoles = []
    ) {
        if (empty($this->adminPortalUrl)) {
            $frontendUrl = rtrim(config('app.frontend_url', config('app.url')), '/');
            $adminBasePath = '/' . trim((string) config('app.admin_base_path', '/efg27'), '/');
            $this->adminPortalUrl = "{$frontendUrl}{$adminBasePath}/login";
        }
    }

    /**
     * Get the message envelope.
     */
    public function envelope(): Envelope
    {
        return new Envelope(
            subject: 'Your AYAAN CLOTHING Admin Account',
        );
    }

    /**
     * Get the message content definition.
     */
    public function content(): Content
    {
        return new Content(
            view: 'emails.admin.onboarding',
            with: [
                'recipientName'    => $this->admin->name,
                'recipientEmail'   => $this->admin->email,
                'setupUrl'         => $this->setupUrl,
                'expiresInMinutes' => $this->expiresInMinutes,
                'adminPortalUrl'   => $this->adminPortalUrl,
                'assignedRoles'    => $this->assignedRoles,
                'accessLevel'      => $this->admin->isSuperAdmin() ? 'Super Administrator' : ($this->admin->access_level ?? 'Administrator'),
            ]
        );
    }
}

