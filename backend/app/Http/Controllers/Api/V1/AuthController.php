<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Mail\AdminInitiatedPasswordResetMail;
use App\Mail\CustomerPasswordResetMail;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use App\Services\Security\AdminStorefrontPreviewGrantService;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AuthController extends ApiController
{
    /**
     * POST /api/v1/auth/register
     */
    public function register(Request $request): JsonResponse
    {
        $botError = app(\App\Services\Security\NativeBotProtectionService::class)
            ->validateSubmission($request, 'signup', minSeconds: 2, requireToken: true);
        if ($botError !== null) {
            return $this->error($botError, 422);
        }

        // Normalize email: trim and lowercase before validation to guarantee case-insensitive duplicate prevention
        $normalizedEmail = User::normalizeEmail((string) $request->input('email', '')) ?? '';
        $request->merge(['email' => $normalizedEmail]);

        // Case-insensitive duplicate check restricted strictly to non-deleted (active) identities.
        // Soft-deleted / archived / reset customer accounts never block new registrations.
        if (! empty($normalizedEmail) && User::whereNormalizedEmail($normalizedEmail)->exists()) {
            throw ValidationException::withMessages([
                'email' => ['This email cannot be used for a new registration. Try signing in to your existing account, use password recovery, or register with another email address.'],
            ]);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->whereNull('deleted_at')],
            'password' => ['required', 'string', 'min:6'],
            'password_confirmation' => ['nullable', 'string', 'same:password'],
            'phone' => ['nullable', 'string', 'max:50'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'tax_id' => ['nullable', 'string', 'max:100'],
            'role' => ['nullable', 'string', 'in:customer'],
        ], [
            'email.unique' => 'This email cannot be used for a new registration. Try signing in to your existing account, use password recovery, or register with another email address.',
        ]);

        $user = User::create([
            'name' => $validated['name'],
            'email' => $normalizedEmail,
            'password' => Hash::make($validated['password']),
            'phone' => $validated['phone'] ?? null,
            'company_name' => $validated['company_name'] ?? null,
            'tax_id' => $validated['tax_id'] ?? null,
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
        ]);

        // When verification is enabled, send challenge and attach browser-binding cookie
        $verificationService = app(\App\Services\Auth\EmailVerificationService::class);
        if ($verificationService->isEnabled()) {
            $challenge = $verificationService->sendVerificationNotification(
                $user,
                $request->cookie($verificationService->getCookieName())
            );

            $token = $user->createToken('auth_token')->plainTextToken;

            $response = $this->success([
                'user' => $user,
                'token' => $token,
                'requires_verification' => true,
                'email' => $user->email,
            ], 'Registration successful. A verification link has been sent to your email address.', 201);

            if (! empty($challenge['cookie'])) {
                $response->withCookie($challenge['cookie']);
            }

            return $response;
        }

        // Default production behavior (100% preserved when EMAIL_VERIFICATION_ENABLED is false)
        $user->sendEmailVerificationNotification();

        $token = $user->createToken('auth_token')->plainTextToken;

        return $this->success([
            'user' => $user,
            'token' => $token,
            'requires_verification' => false,
        ], 'Registration successful', 201);
    }

    /**
     * POST /api/v1/auth/login
     * Public Customer Login Endpoint. Strictly authenticates customer accounts only.
     * Administrative accounts are rejected before token/session creation.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        return $this->authenticate($request, User::ROLE_CUSTOMER);
    }

    /**
     * POST /api/v1/auth/admin/login
     * Dedicated Administrator Login Endpoint. Strictly authenticates administrator accounts only.
     * Customer accounts are rejected before token/session creation.
     */
    public function adminLogin(LoginRequest $request): JsonResponse
    {
        $botError = app(\App\Services\Security\NativeBotProtectionService::class)
            ->validateSubmission($request, 'admin-login', minSeconds: 1, requireToken: true);
        if ($botError !== null) {
            return $this->error($botError, 422);
        }

        return $this->authenticate($request, User::ROLE_ADMIN);
    }

    /**
     * Core authentication and role-policy enforcement handler.
     *
     * Order of operations (strictly enforces security):
     *   1. Validate credentials against database password hash
     *   2. Check account status (reject deactivated accounts)
     *   3. Authorize account against required context role (reject unauthorized roles)
     *   4. Create Sanctum personal access token ONLY after role policy passes
     *
     * Zero tokens or sessions are created for rejected administrative or unauthorized attempts.
     */
    protected function authenticate(LoginRequest $request, string $requiredRole): JsonResponse
    {
        $validated = $request->validated();
        $normalizedEmail = User::normalizeEmail((string) $validated['email']) ?? '';

        $user = User::whereNormalizedEmail($normalizedEmail)->first();

        // 1. Verify user exists and credentials match
        if (! $user || ! Hash::check($validated['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials do not match our records.'],
            ]);
        }

        // 2. Verify account is active
        if ($user->status === 'inactive') {
            throw ValidationException::withMessages([
                'email' => ['This account has been deactivated. Please contact an administrator.'],
            ]);
        }

        if ($user->status === 'suspended') {
            throw ValidationException::withMessages([
                'email' => ['This account has been suspended. Please contact customer support or an administrator.'],
            ]);
        }

        if ($user->status === 'pending_activation') {
            throw ValidationException::withMessages([
                'email' => ['This account is pending activation. Please use the onboarding invitation link sent to your email to set up your password.'],
            ]);
        }

        // 3. Strict Role Separation & Authorization Check
        if ($requiredRole === User::ROLE_CUSTOMER) {
            // Reject admin, super admin, or any non-customer account attempting customer login
            if ($user->isAdmin() || ! $user->isCustomer()) {
                throw ValidationException::withMessages([
                    'email' => ['These credentials cannot be used for customer login.'],
                ]);
            }
        } elseif ($requiredRole === User::ROLE_ADMIN) {
            // Reject customer accounts attempting administrator login
            if (! $user->isAdmin()) {
                throw ValidationException::withMessages([
                    'email' => ['These credentials cannot be used for administrator login.'],
                ]);
            }
        }

        // 4. Token creation ONLY occurs after successful credentials, status, and role validation
        $newAccessToken = $user->createToken('auth_token');
        $token = $newAccessToken->plainTextToken;
        $tokenId = $newAccessToken->accessToken?->id;

        $response = $this->success([
            'user'                     => $user,
            'token'                    => $token,
            'requires_password_change' => (bool) $user->password_change_required,
        ], 'Login successful');

        // 5. For administrators, immediately attach server-verifiable preview grant cookie (ayc_admin_preview)
        // Bound to the newly issued Sanctum token, establishing instant storefront bypass capability across tabs
        if ($requiredRole === User::ROLE_ADMIN && method_exists($user, 'isActiveAdmin') && $user->isActiveAdmin()) {
            $grantService = app(\App\Services\Security\AdminStorefrontPreviewGrantService::class);
            $grant = $grantService->issueGrant($user, $request, $tokenId ? (int) $tokenId : null);
            $cookie = $grantService->makeCookie($grant['raw_grant']);
            $response->withCookie($cookie);
        }

        return $response;
    }

    /**
     * POST /api/v1/auth/logout
     */
    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();
        $expiredCookie = null;

        // If an administrator logs out, immediately revoke all storefront preview grants and purge cookie
        if ($user && method_exists($user, 'isAdmin') && $user->isAdmin()) {
            $grantService = app(\App\Services\Security\AdminStorefrontPreviewGrantService::class);
            $grantService->revokeAllGrantsForUser((int) $user->id);

            $cookieGrant = $request->cookie(\App\Services\Security\AdminStorefrontPreviewGrantService::COOKIE_NAME);
            if ($cookieGrant && is_string($cookieGrant)) {
                $grantService->revokeGrant($cookieGrant);
            }

            $expiredCookie = $grantService->makeExpiredCookie();
        }

        if ($user && $user->currentAccessToken()) {
            $user->currentAccessToken()->delete();
        }

        $response = $this->success(null, 'Logged out successfully');

        if ($expiredCookie) {
            $response->withCookie($expiredCookie);
        }

        return $response;
    }

    /**
     * GET /api/v1/auth/me
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($request->attributes->get('is_impersonating') && $user) {
            $impersonator = $request->attributes->get('impersonated_by');
            $session = $request->attributes->get('impersonation_session');
            $userData = $user->toArray();
            $userData['is_super_admin'] = false; // Parity: impersonated target never has super admin rights
            $userData['impersonation'] = [
                'is_impersonating' => true,
                'impersonator'     => [
                    'id'    => $impersonator?->id,
                    'name'  => $impersonator?->name,
                    'email' => $impersonator?->email,
                ],
                'session'          => $session,
            ];
            $response = $this->success($userData, 'User profile retrieved (impersonated)');
        } else {
            $response = $this->success($user, 'User profile retrieved');
        }

        // Keep active administrator preview grant cookie fresh and alive whenever session is verified
        if ($user && method_exists($user, 'isActiveAdmin') && $user->isActiveAdmin()) {
            $grantService = app(\App\Services\Security\AdminStorefrontPreviewGrantService::class);
            $cookieGrant = $request->cookie(\App\Services\Security\AdminStorefrontPreviewGrantService::COOKIE_NAME);
            if ($cookieGrant && is_string($cookieGrant)) {
                $validation = $grantService->validateGrant($cookieGrant);
                if ($validation['valid']) {
                    $response->withCookie($grantService->makeCookie($cookieGrant));
                } else {
                    $grant = $grantService->issueGrant($user, $request);
                    $response->withCookie($grantService->makeCookie($grant['raw_grant']));
                }
            } else {
                $grant = $grantService->issueGrant($user, $request);
                $response->withCookie($grantService->makeCookie($grant['raw_grant']));
            }
        }

        return $response;
    }

    /**
     * POST /api/v1/auth/forgot-password or /api/v1/auth/password/forgot
     * Customer Password Reset Request (Isolated to customer accounts)
     */
    public function forgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        $neutralMessage = 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.';

        $botError = app(\App\Services\Security\NativeBotProtectionService::class)
            ->validateSubmission($request, 'forgot-password', minSeconds: 2, requireToken: true);
        if ($botError !== null) {
            // Silently return generic neutral message without triggering outbound email
            return $this->success(null, $neutralMessage);
        }

        $email = strtolower(trim((string) $request->input('email')));

        // Strictly target customer accounts only. Do NOT allow resetting administrator accounts via customer recovery.
        $user = User::whereRaw('LOWER(email) = ?', [$email])
            ->where('role', User::ROLE_CUSTOMER)
            ->first();

        // Only dispatch email if active, non-suspended customer exists
        if ($user && ! in_array($user->status, ['suspended', 'banned', 'inactive'])) {
            $cooldownKey = "pwd_reset_cooldown:customer:{$user->id}";
            if (! Cache::has($cooldownKey)) {
                $token = Password::broker('users')->createToken($user);
                Cache::put($cooldownKey, true, 60);

                $frontendUrl = rtrim(config('app.frontend_url', config('app.url', 'https://ayaanclothing.com')), '/');
                $resetUrl = "{$frontendUrl}/reset-password?token=" . urlencode($token) . "&email=" . urlencode($user->email);
                $expiresMinutes = (int) config('auth.passwords.users.expire', 60);

                try {
                    Mail::to($user->email)->send(
                        new CustomerPasswordResetMail($user, $resetUrl, $expiresMinutes)
                    );
                } catch (\Throwable $e) {
                    Log::error('Failed to dispatch customer password reset email', [
                        'user_id' => $user->id,
                        'email'   => $user->email,
                        'error'   => $e->getMessage(),
                    ]);
                }
            }
        }

        // Always return generic neutral response: prevents account enumeration (ACCOUNT_NOT_FOUND) across customer, admin, unknown, or inactive accounts
        return $this->success(null, $neutralMessage);
    }

    /**
     * POST /api/v1/auth/reset-password or /api/v1/auth/password/reset
     * Customer Password Reset Execution (Isolated to customer accounts)
     */
    public function resetPassword(ResetPasswordRequest $request): JsonResponse
    {
        $email = User::normalizeEmail((string) $request->input('email')) ?? '';
        $token = (string) $request->input('token');
        $password = (string) $request->input('password');

        $user = User::whereNormalizedEmail($email)->first();

        // Security boundary: customer reset endpoint must NEVER reset an administrator account
        if (! $user || ! $user->isCustomer() || in_array($user->status, ['suspended', 'banned', 'inactive'])) {
            throw ValidationException::withMessages([
                'email' => ['The password reset token is invalid or has expired.'],
            ]);
        }

        if (! Password::broker('users')->tokenExists($user, $token)) {
            throw ValidationException::withMessages([
                'email' => ['The password reset token is invalid or has expired.'],
            ]);
        }

        DB::transaction(function () use ($user, $password) {
            $user->forceFill([
                'password' => Hash::make($password),
                'remember_token' => Str::random(60),
            ])->save();

            // Single-use token: immediately delete from database
            Password::broker('users')->deleteToken($user);

            // Revoke all existing tokens upon password reset
            $user->tokens()->delete();

            try {
                DB::table('sessions')->where('user_id', $user->id)->delete();
            } catch (\Throwable) {}

            event(new PasswordReset($user));
        });

        return $this->success(null, 'Your password has been reset successfully. You may now sign in.');
    }

    /**
     * POST /api/v1/auth/admin/forgot-password or /api/v1/auth/admin/password/forgot
     * Administrator Password Reset Request (Isolated to administrator accounts)
     */
    public function adminForgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        $neutralAdminMessage = 'If an eligible administrator account exists for this email address, password recovery instructions will be sent. Please check your inbox.';

        $botError = app(\App\Services\Security\NativeBotProtectionService::class)
            ->validateSubmission($request, 'forgot-password', minSeconds: 2, requireToken: true);
        if ($botError !== null) {
            // Always return generic neutral response: prevents account enumeration (ADMIN_NOT_FOUND) across admin, customer, unknown, or inactive accounts
        return $this->success(null, $neutralAdminMessage);
        }

        $email = strtolower(trim((string) $request->input('email')));

        // Strictly target administrator accounts only. Customer accounts are ignored.
        $admin = User::whereRaw('LOWER(email) = ?', [$email])
            ->where('role', User::ROLE_ADMIN)
            ->first();

        // Only dispatch for active, fully activated administrators
        if ($admin && $admin->status === 'active' && $admin->status !== 'pending_activation' && $admin->invitation_status !== 'pending') {
            $cooldownKey = "pwd_reset_cooldown:admin:{$admin->id}";
            if (! Cache::has($cooldownKey)) {
                $token = Password::broker('users')->createToken($admin);
                Cache::put($cooldownKey, true, 60);

                $frontendUrl = rtrim(config('app.frontend_url', config('app.url', 'https://ayaanclothing.com')), '/');
                $adminBasePath = '/' . trim((string) config('app.admin_base_path', '/efg27'), '/');
                $resetUrl = "{$frontendUrl}{$adminBasePath}/reset-password?token=" . urlencode($token) . "&email=" . urlencode($admin->email);
                $expiresMinutes = (int) config('auth.passwords.users.expire', 60);

                try {
                    Mail::to($admin->email)->send(
                        new AdminInitiatedPasswordResetMail($admin, $resetUrl, $expiresMinutes)
                    );
                } catch (\Throwable $e) {
                    Log::error('Failed to dispatch administrator password reset email', [
                        'admin_id' => $admin->id,
                        'email'    => $admin->email,
                        'error'    => $e->getMessage(),
                    ]);
                }
            }
        }

        // Always return generic neutral response: prevents account enumeration (ADMIN_NOT_FOUND) across admin, customer, unknown, or inactive accounts
        return $this->success(null, $neutralAdminMessage);
    }

    /**
     * POST /api/v1/auth/admin/reset-password or /api/v1/auth/admin/password/reset
     * Administrator Password Reset Execution (Isolated to administrator accounts)
     */
    public function adminResetPassword(ResetPasswordRequest $request): JsonResponse
    {
        $email = User::normalizeEmail((string) $request->input('email')) ?? '';
        $token = (string) $request->input('token');
        $password = (string) $request->input('password');

        if (strlen($password) < 8) {
            throw ValidationException::withMessages([
                'password' => ['Administrator password must be at least 8 characters long.'],
            ]);
        }

        $admin = User::whereNormalizedEmail($email)->first();

        // Security boundary: admin reset endpoint must NEVER reset a customer account
        if (! $admin || ! $admin->isAdmin()) {
            throw ValidationException::withMessages([
                'email' => ['The password reset token is invalid or has expired.'],
            ]);
        }

        if ($admin->status === 'inactive' || $admin->status === 'pending_activation') {
            throw ValidationException::withMessages([
                'email' => ['Account is not eligible for self-service password reset.'],
            ]);
        }

        if (! Password::broker('users')->tokenExists($admin, $token)) {
            throw ValidationException::withMessages([
                'email' => ['The password reset token is invalid or has expired.'],
            ]);
        }

        DB::transaction(function () use ($admin, $password) {
            $admin->password = Hash::make($password);
            $admin->password_change_required = false;
            $admin->remember_token = Str::random(60);
            $admin->save();

            // Single-use token: immediately delete from database
            Password::broker('users')->deleteToken($admin);

            // Revoke all existing tokens upon password reset
            $admin->tokens()->delete();

            try {
                DB::table('sessions')->where('user_id', $admin->id)->delete();
            } catch (\Throwable) {}

            try {
                app(AdminStorefrontPreviewGrantService::class)->revokeAllGrantsForUser((int) $admin->id);
            } catch (\Throwable) {}

            ActivityLogger::log('admin.password_reset', $admin, [
                'admin_id' => $admin->id,
                'email'    => $admin->email,
            ], $admin);

            event(new PasswordReset($admin));
        });

        return $this->success(null, 'Your administrator password has been reset successfully. You may now sign in.');
    }

    /**
     * POST /api/v1/auth/admin/setup-account
     * Complete new administrator onboarding using single-use invitation token.
     */
    public function setupAdminAccount(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token'                 => ['required', 'string'],
            'email'                 => ['required', 'email'],
            'password'              => ['required', 'string', 'min:8'],
            'password_confirmation' => ['required', 'string', 'same:password'],
        ]);

        $admin = app(\App\Services\Auth\AdminPasswordManagementService::class)->setupNewAdminAccount(
            $validated['email'],
            $validated['token'],
            $validated['password']
        );

        return $this->success([
            'id'    => $admin->id,
            'email' => $admin->email,
            'name'  => $admin->name,
        ], 'Administrator account activated successfully. You may now sign in with your new password.');
    }

    /**
     * POST /api/v1/auth/change-password
     * Authenticated user voluntary or mandatory password change.
     */
    public function changePassword(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user) {
            return $this->unauthorized('Unauthenticated');
        }

        $validated = $request->validate([
            'current_password'      => ['required', 'string'],
            'password'              => ['required', 'string', 'min:8'],
            'password_confirmation' => ['required', 'string', 'same:password'],
        ]);

        app(\App\Services\Auth\AdminPasswordManagementService::class)->changePassword(
            $user,
            $validated['current_password'],
            $validated['password']
        );

        return $this->success(null, 'Password updated successfully. Other active sessions have been terminated.');
    }
}
