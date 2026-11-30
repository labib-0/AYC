<?php

namespace App\Services\Auth;

use App\Mail\AdminInitiatedPasswordResetMail;
use App\Mail\AdminOnboardingMail;
use App\Mail\UserPasswordChangedMail;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use App\Services\Rbac\AdminAuthorizationService;
use App\Services\Security\AdminStorefrontPreviewGrantService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * AdminPasswordManagementService — Authoritative Super Admin Password & Onboarding Engine.
 *
 * Enforces strict security invariants:
 *   1. Super Admin ONLY authorization boundary for password manipulation.
 *   2. Support for Customer, Regular Admin, and Super Admin account types.
 *   3. Protection for the last active Super Admin against lockout.
 *   4. Explicit confirmation and justification reason when modifying another Super Admin.
 *   5. Immediate revocation of existing Sanctum tokens, sessions, and storefront preview grants.
 *   6. Secure server-side flag (password_change_required) forcing private password choice on next login.
 *   7. Safe transaction-aware onboarding email dispatching with recoverable failure state.
 *   8. Zero plaintext passwords, reset tokens, or secret hashes in logs or responses.
 */
class AdminPasswordManagementService
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}

    // ──────────────────────────────────────────────────────────────────────────
    // Authorization & Safeguard Invariants
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Assert that the acting user holds authentic Super Admin authority.
     *
     * @throws AuthorizationException
     */
    public function assertSuperAdmin(User $actor): void
    {
        if (! $actor->isSuperAdmin()) {
            throw new AuthorizationException(
                'Forbidden: Only Super Administrators are authorized to access password management controls.'
            );
        }
    }

    /**
     * Assert that the actor is authorized to manage passwords for the target account.
     * Super Admin can manage any account.
     * Administrators with 'customer.edit' permission can manage customer accounts.
     *
     * @throws AuthorizationException
     */
    public function assertCanManagePassword(User $actor, User $target): void
    {
        if ($target->isCustomer()) {
            if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'customer.edit')) {
                throw new AuthorizationException(
                    'Forbidden: You do not have permission to manage customer passwords.'
                );
            }
            return;
        }

        if (! $actor->isSuperAdmin()) {
            throw new AuthorizationException(
                'Forbidden: Only Super Administrators are authorized to access password management controls.'
            );
        }
    }

    /**
     * Validate target account constraints and safeguard the last active Super Admin.
     *
     * @throws ValidationException
     */
    public function assertTargetManageable(
        User $actor,
        User $target,
        ?string $reason = null,
        bool $confirmSuperAdmin = false
    ): void {
        // If target is another Super Admin, require explicit confirmation and a non-empty administrative justification
        if ($target->isSuperAdmin() && $target->id !== $actor->id) {
            $errors = [];
            if (! $confirmSuperAdmin) {
                $errors['confirm_super_admin'] = ['Explicit confirmation is required when modifying credentials for a Super Administrator.'];
            }

            if (empty(trim($reason ?? ''))) {
                $errors['reason'] = ['An administrative justification reason is required when modifying credentials for a Super Administrator.'];
            }

            if (! empty($errors)) {
                throw ValidationException::withMessages($errors);
            }
        }

        // Prevent locking out or deactivating the last active Super Admin
        if ($target->isSuperAdmin()) {
            $activeSuperAdminCount = User::where('role', User::ROLE_ADMIN)
                ->where('is_super_admin', true)
                ->where(function ($q) {
                    $q->whereNull('status')->orWhere('status', 'active');
                })
                ->count();

            if ($activeSuperAdminCount <= 1 && $target->status === 'inactive') {
                throw ValidationException::withMessages([
                    'target' => ['Cannot modify credentials of the last active Super Administrator in a locked-out state.'],
                ]);
            }
        }
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Requirement 01: Set Password
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Administratively set a user's password directly.
     *
     * @return array{user_id: int, target_email: string, force_password_change: bool, notification_sent: bool}
     */
    public function setPassword(
        User $actor,
        User $target,
        string $newPassword,
        bool $forceChange = true,
        ?string $reason = null,
        bool $confirmSuperAdmin = false
    ): array {
        $this->assertCanManagePassword($actor, $target);
        $this->assertTargetManageable($actor, $target, $reason, $confirmSuperAdmin);

        if (strlen($newPassword) < 8) {
            throw ValidationException::withMessages([
                'password' => ['Password must be at least 8 characters in length.'],
            ]);
        }

        DB::transaction(function () use ($target, $newPassword, $forceChange) {
            $target->password = Hash::make($newPassword);
            $target->password_change_required = $forceChange;
            $target->remember_token = Str::random(60);
            $target->save();
        });

        // Revoke active sessions and Sanctum tokens
        $this->revokeUserAccess($target, preserveTokenId: ($target->id === $actor->id) ? $actor->currentAccessToken()?->id : null);

        // Invalidate cached RBAC permissions if target is an admin
        if ($target->isAdmin()) {
            $this->authorization->invalidateUser($target);
        }

        // Dispatch security notification (without new password!)
        $notificationSent = false;
        try {
            Mail::to($target->email)->send(
                new UserPasswordChangedMail($target, $forceChange)
            );
            $notificationSent = true;
        } catch (\Throwable $e) {
            Log::warning('Failed to dispatch password changed security notification', [
                'user_id' => $target->id,
                'email'   => $target->email,
                'error'   => $e->getMessage(),
            ]);
        }

        // Record security audit trail (zero secrets)
        ActivityLogger::log('user.password_manually_set', $target, [
            'target_user_id'         => $target->id,
            'target_email'           => $target->email,
            'target_role'            => $target->role,
            'force_password_change'  => $forceChange,
            'is_target_super_admin'  => (bool) $target->is_super_admin,
            'administrative_reason'  => $reason,
            'notification_sent'      => $notificationSent,
            'actor_id'               => $actor->id,
        ], $actor);

        return [
            'user_id'               => (int) $target->id,
            'target_email'          => $target->email,
            'force_password_change' => $forceChange,
            'notification_sent'     => $notificationSent,
        ];
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Requirement 01: Send Reset Link
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Administratively generate and email a single-use expiring password reset link.
     *
     * @return array{user_id: int, target_email: string, reset_link_sent: bool}
     */
    public function sendResetLink(
        User $actor,
        User $target,
        ?string $reason = null,
        bool $confirmSuperAdmin = false
    ): array {
        $this->assertCanManagePassword($actor, $target);
        $this->assertTargetManageable($actor, $target, $reason, $confirmSuperAdmin);

        if ($target->status === 'inactive' || $target->status === 'suspended' || $target->trashed()) {
            throw ValidationException::withMessages([
                'target' => ['Account is inactive, suspended, or deleted. Please activate or restore this account before sending password reset links.'],
            ]);
        }

        if ($target->status === 'pending_activation') {
            $res = $this->resendAdminInvitation($actor, $target);
            return [
                'user_id'         => (int) $target->id,
                'target_email'    => $target->email,
                'email_masked'    => Str::mask($target->email, '*', 3, -4),
                'reset_link_sent' => (bool) ($res['invitation_sent'] ?? true),
                'is_onboarding'   => true,
                'message'         => "An account setup link has been dispatched to {$target->email}.",
            ];
        }

        // Rate limit: prevent spamming reset links (min 60s between triggers for same user)
        $cacheKey = "pwd_reset_cooldown:{$target->id}";
        if (cache()->has($cacheKey)) {
            $msg = 'A password reset link was recently generated for this account. Please wait 60 seconds before initiating another request.';
            throw new HttpResponseException(response()->json([
                'success' => false,
                'message' => $msg,
                'errors'  => ['rate_limit' => [$msg]],
            ], 429));
        }

        // Generate cryptographically secure, single-use token via Laravel password broker
        $token = Password::broker('users')->createToken($target);
        cache()->put($cacheKey, true, 60);

        $frontendUrl = rtrim(config('app.frontend_url', config('app.url')), '/');
        $adminBasePath = '/' . trim((string) config('app.admin_base_path', '/efg27'), '/');
        if ($target->isAdmin()) {
            $resetUrl = "{$frontendUrl}{$adminBasePath}/reset-password?token=" . urlencode($token) . "&email=" . urlencode($target->email);
        } else {
            $resetUrl = "{$frontendUrl}/reset-password?token=" . urlencode($token) . "&email=" . urlencode($target->email);
        }

        $expiresMinutes = (int) config('auth.passwords.users.expire', 60);

        $mailSent = false;
        try {
            Mail::to($target->email)->send(
                new AdminInitiatedPasswordResetMail($target, $resetUrl, $expiresMinutes)
            );
            $mailSent = true;
        } catch (\Throwable $e) {
            Log::error('Failed to deliver administrative password reset email', [
                'user_id' => $target->id,
                'email'   => $target->email,
                'error'   => $e->getMessage(),
            ]);
            throw ValidationException::withMessages([
                'email_delivery' => ['Unable to dispatch password reset email due to mail transport error: ' . $e->getMessage()],
            ]);
        }

        // Audit trail record (zero tokens, zero secrets)
        ActivityLogger::log('user.password_reset_initiated', $target, [
            'target_user_id'        => $target->id,
            'target_email'          => $target->email,
            'target_role'           => $target->role,
            'is_target_super_admin' => (bool) $target->is_super_admin,
            'administrative_reason' => $reason,
            'actor_id'              => $actor->id,
        ], $actor);

        return [
            'user_id'         => (int) $target->id,
            'target_email'    => $target->email,
            'email_masked'    => Str::mask($target->email, '*', 3, -4),
            'reset_link_sent' => $mailSent,
            'status'          => $mailSent ? 'sent' : 'queued',
        ];
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Requirement 02: Admin Onboarding Invitation Email & Resend
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Dispatch the onboarding account access email to a newly created administrator.
     * Guaranteed to execute safely without rolling back account creation.
     */
    public function dispatchAdminOnboardingInvitation(User $admin, ?User $actor = null): bool
    {
        $token = Password::broker('users')->createToken($admin);

        $frontendUrl = rtrim(config('app.frontend_url', config('app.url')), '/');
        $adminBasePath = '/' . trim((string) config('app.admin_base_path', '/efg27'), '/');
        $setupUrl = "{$frontendUrl}{$adminBasePath}/setup-account?token=" . urlencode($token) . "&email=" . urlencode($admin->email);
        $adminPortalUrl = "{$frontendUrl}{$adminBasePath}/login";
        $expiresMinutes = (int) config('auth.passwords.users.expire', 60);

        $assignedRoles = $admin->relationLoaded('rbacRoles')
            ? $admin->rbacRoles->pluck('name')->all()
            : $admin->rbacRoles()->pluck('name')->all();

        try {
            Mail::to($admin->email)->send(
                new AdminOnboardingMail($admin, $setupUrl, $expiresMinutes, $adminPortalUrl, $assignedRoles)
            );

            $admin->update([
                'invitation_status'  => 'sent',
                'invitation_sent_at' => now(),
                'invitation_error'   => null,
            ]);

            ActivityLogger::log('admin.onboarding_email_sent', $admin, [
                'admin_id'          => $admin->id,
                'email'             => $admin->email,
                'assigned_roles'    => $assignedRoles,
                'invitation_status' => 'sent',
                'actor_id'          => $actor?->id,
            ], $actor);

            return true;
        } catch (\Throwable $e) {
            Log::error('Admin onboarding email delivery failed', [
                'admin_id' => $admin->id,
                'email'    => $admin->email,
                'error'    => $e->getMessage(),
            ]);

            $admin->update([
                'invitation_status'  => 'failed',
                'invitation_sent_at' => now(),
                'invitation_error'   => substr($e->getMessage(), 0, 500),
            ]);

            ActivityLogger::log('admin.onboarding_email_failed', $admin, [
                'admin_id'          => $admin->id,
                'email'             => $admin->email,
                'error'             => substr($e->getMessage(), 0, 200),
                'invitation_status' => 'failed',
                'actor_id'          => $actor?->id,
            ], $actor);

            return false;
        }
    }

    /**
     * Resend an onboarding invitation email to an existing administrator.
     */
    public function resendAdminInvitation(User $actor, User $admin): array
    {
        $this->assertSuperAdmin($actor);

        if (! $admin->isAdmin()) {
            throw ValidationException::withMessages([
                'account' => ['Onboarding invitations are applicable strictly to administrator accounts.'],
            ]);
        }

        // Cooldown check (60 seconds)
        if ($admin->invitation_sent_at && $admin->invitation_sent_at->gt(now()->subSeconds(60))) {
            $secondsRemaining = 60 - now()->diffInSeconds($admin->invitation_sent_at);
            $msg = "Please wait {$secondsRemaining} seconds before resending an onboarding invitation.";
            throw new HttpResponseException(response()->json([
                'success' => false,
                'message' => $msg,
                'errors'  => ['rate_limit' => [$msg]],
            ], 429));
        }

        $success = $this->dispatchAdminOnboardingInvitation($admin, $actor);

        return [
            'admin_id'          => $admin->id,
            'email'             => $admin->email,
            'invitation_status' => $admin->invitation_status,
            'invitation_sent'   => $success,
            'invitation_error'  => $admin->invitation_error,
        ];
    }

    /**
     * Complete new administrator account setup using single-use invitation token.
     */
    public function setupNewAdminAccount(string $email, string $token, string $password): User
    {
        $email = User::normalizeEmail($email) ?? '';
        $admin = User::whereNormalizedEmail($email)->where('role', User::ROLE_ADMIN)->first();

        if (! $admin) {
            throw ValidationException::withMessages([
                'email' => ['Administrator account not found.'],
            ]);
        }

        if (strlen($password) < 8) {
            throw ValidationException::withMessages([
                'password' => ['Password must be at least 8 characters long.'],
            ]);
        }

        // Verify single-use token against password broker
        if (! Password::broker('users')->tokenExists($admin, $token)) {
            throw ValidationException::withMessages([
                'token' => ['The account setup link is invalid, expired, or has already been used. Please contact your Super Administrator.'],
            ]);
        }

        DB::transaction(function () use ($admin, $password) {
            $admin->password = Hash::make($password);
            $admin->status = 'active';
            $admin->invitation_status = 'completed';
            $admin->password_change_required = false;
            $admin->email_verified_at = $admin->email_verified_at ?: now();
            $admin->remember_token = Str::random(60);
            $admin->save();

            Password::broker('users')->deleteToken($admin);
        });

        $this->revokeUserAccess($admin);

        ActivityLogger::log('admin.onboarding_completed', $admin, [
            'admin_id' => $admin->id,
            'email'    => $admin->email,
        ]);

        return $admin;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // User Self Password Change
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Authenticated user voluntarily or mandatorily changes their password.
     */
    public function changePassword(User $user, string $currentPassword, string $newPassword): void
    {
        if (! Hash::check($currentPassword, $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['The provided current password does not match your account password.'],
            ]);
        }

        if (strlen($newPassword) < 8) {
            throw ValidationException::withMessages([
                'password' => ['The new password must be at least 8 characters in length.'],
            ]);
        }

        if ($currentPassword === $newPassword) {
            throw ValidationException::withMessages([
                'password' => ['The new password must be different from your current password.'],
            ]);
        }

        DB::transaction(function () use ($user, $newPassword) {
            $user->password = Hash::make($newPassword);
            $user->password_change_required = false;
            $user->remember_token = Str::random(60);
            $user->save();
        });

        // Revoke all tokens except current
        $currentTokenId = $user->currentAccessToken()?->id;
        if ($currentTokenId) {
            $user->tokens()->where('id', '!=', $currentTokenId)->delete();
        }

        ActivityLogger::log('user.password_changed', $user, [
            'user_id' => $user->id,
            'email'   => $user->email,
            'role'    => $user->role,
        ], $user);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Helper: Revoke Sessions & Tokens
    // ──────────────────────────────────────────────────────────────────────────

    /**
     * Invalidate active tokens and sessions.
     */
    private function revokeUserAccess(User $user, ?int $preserveTokenId = null): void
    {
        if ($preserveTokenId !== null) {
            $user->tokens()->where('id', '!=', $preserveTokenId)->delete();
        } else {
            $user->tokens()->delete();
        }

        // Invalidate active session records if sessions table is present
        try {
            DB::table('sessions')->where('user_id', $user->id)->delete();
        } catch (\Throwable) {
            // Sessions table may be absent in array or redis driver
        }

        // If target is an admin, revoke active storefront preview grants
        if ($user->isAdmin()) {
            try {
                app(AdminStorefrontPreviewGrantService::class)->revokeAllGrantsForUser((int) $user->id);
            } catch (\Throwable) {
                // Grant service is safe against missing redis
            }
        }
    }
}

