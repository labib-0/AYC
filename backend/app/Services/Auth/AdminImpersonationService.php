<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Audit\ActivityLogger;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * AdminImpersonationService — Authoritative Super Admin Impersonation Engine.
 *
 * Enforces strict security invariants:
 *   1. Super Admin ONLY authorization boundary for initiating impersonation.
 *   2. Target must be an active, non-deleted administrator.
 *   3. Self-impersonation and cross-Super Admin impersonation are strictly forbidden.
 *   4. Original Super Admin identity and session are preserved without logging out.
 *   5. Full permission parity: target's exact RBAC permissions apply during session.
 *   6. Comprehensive audit trail: logs both actor and impersonated target.
 *   7. Safe automatic session termination on account deactivation or deletion.
 */
class AdminImpersonationService
{
    public const CACHE_TTL_SECONDS = 7200; // 2 hours
    public const CACHE_PREFIX = 'admin_impersonation:session:';

    /**
     * Start impersonating an active administrator account.
     *
     * @throws AuthorizationException
     * @throws ValidationException
     */
    public function startImpersonation(User $actor, int|string $targetId): array
    {
        if (! $actor->isSuperAdmin()) {
            throw new AuthorizationException(
                'Forbidden: Only Super Administrators are authorized to impersonate administrator accounts.'
            );
        }

        $target = User::where('role', User::ROLE_ADMIN)
            ->whereNull('deleted_at')
            ->find($targetId);

        if (! $target) {
            throw ValidationException::withMessages([
                'target' => ['Administrator account not found.'],
            ]);
        }

        if ($target->id === $actor->id) {
            throw ValidationException::withMessages([
                'target' => ['You cannot impersonate your own account.'],
            ]);
        }

        if ($target->isSuperAdmin()) {
            throw new AuthorizationException(
                'Forbidden: Impersonation of Super Administrators is strictly forbidden.'
            );
        }

        if ($target->status !== 'active') {
            throw ValidationException::withMessages([
                'target' => ["Only active administrators can be impersonated. Account status is '{$target->status}'."],
            ]);
        }

        // Clean up any existing impersonation session for this actor
        $this->stopImpersonation($actor, 'switch_target');

        $sessionKey = $this->resolveSessionKey($actor);

        $sessionData = [
            'session_id'   => Str::uuid()->toString(),
            'actor_id'     => $actor->id,
            'actor_email'  => $actor->email,
            'actor_name'   => $actor->name,
            'target_id'    => $target->id,
            'target_email' => $target->email,
            'target_name'  => $target->name,
            'target_roles' => $target->rbacRoles()->pluck('slug')->all(),
            'started_at'   => now()->toIso8601String(),
            'expires_at'   => now()->addSeconds(self::CACHE_TTL_SECONDS)->toIso8601String(),
            'ip'           => request()?->ip(),
            'user_agent'   => substr((string) request()?->userAgent(), 0, 500),
            'token_key'    => $sessionKey, // audit: hashed token identity
        ];

        Cache::put(self::CACHE_PREFIX . $sessionKey, $sessionData, self::CACHE_TTL_SECONDS);

        ActivityLogger::log('admin.impersonation_started', $target, [
            'actor_id'     => $actor->id,
            'actor_email'  => $actor->email,
            'target_id'    => $target->id,
            'target_email' => $target->email,
            'target_name'  => $target->name,
        ], $actor);

        return [
            'active'      => true,
            'session'     => $sessionData,
            'target_user' => $target,
        ];
    }

    /**
     * Stop active impersonation session and restore Super Admin context.
     */
    public function stopImpersonation(User $actor, string $reason = 'manual_exit'): array
    {
        $session = $this->getActiveImpersonation($actor);

        if (! $session) {
            return [
                'active'  => false,
                'message' => 'No active impersonation session found.',
            ];
        }

        Cache::forget(self::CACHE_PREFIX . $this->resolveSessionKey($actor));

        ActivityLogger::log('admin.impersonation_ended', null, [
            'actor_id'     => $actor->id,
            'actor_email'  => $actor->email,
            'target_id'    => $session['target_id'] ?? null,
            'target_email' => $session['target_email'] ?? null,
            'reason'       => $reason,
        ], $actor);

        return [
            'active'  => false,
            'message' => 'Impersonation ended successfully. Super Administrator context restored.',
        ];
    }

    /**
     * Retrieve the active impersonation session for an actor.
     */
    public function getActiveImpersonation(User $actor): ?array
    {
        return Cache::get(self::CACHE_PREFIX . $this->resolveSessionKey($actor));
    }

    /**
     * Validate the active impersonation target and return the target user model.
     * Automatically invalidates session if the target account is deleted or inactive.
     */
    public function validateAndResolveTarget(User $actor): ?User
    {
        $session = $this->getActiveImpersonation($actor);
        if (! $session) {
            return null;
        }

        $target = User::where('role', User::ROLE_ADMIN)
            ->whereNull('deleted_at')
            ->find($session['target_id'] ?? null);

        if (! $target || $target->status !== 'active') {
            // Target administrator was deactivated or deleted: terminate impersonation immediately
            $this->stopImpersonation($actor, 'target_inactive_or_deleted');
            return null;
        }

        return $target;
    }

    /**
     * Resolve a stable, per-session cache key for the acting Super Admin.
     *
     * Binds impersonation state strictly to a unique per-session identity:
     *   1. Sanctum Personal Access Token (Bearer token authentication):
     *      Binds to the unique hashed personal access token primary key.
     *   2. TransientToken / Stateful Cookie Sessions (Laravel web SPA auth):
     *      Binds to the unique Laravel session ID or session cookie.
     *   3. Request Bearer token string or X-Admin-Session-Id header.
     *   4. Isolated request fingerprint (IP + User-Agent), never user ID alone.
     *
     * The raw token ID / session is hashed (SHA-256) so secrets are never stored in plaintext.
     */
    private function resolveSessionKey(User $actor): string
    {
        $token = $actor->currentAccessToken();

        // 1. Sanctum Personal Access Token (Bearer token)
        if ($token && ! ($token instanceof \Laravel\Sanctum\TransientToken) && method_exists($token, 'getKey') && $token->getKey()) {
            return hash('sha256', 'token:' . (string) $token->getKey());
        }

        // 2. Stateful Cookie Session / TransientToken handling
        $request = request();
        if ($request) {
            // Check active Laravel session
            if ($request->hasSession() && ($sessionId = $request->session()->getId())) {
                return hash('sha256', 'session:' . $sessionId . ':actor:' . $actor->id);
            }

            // Check session cookie directly
            $cookieName = config('session.cookie', 'ayaan-clothing-session');
            if ($sessionCookie = $request->cookie($cookieName)) {
                return hash('sha256', 'cookie:' . $sessionCookie . ':actor:' . $actor->id);
            }

            // Check any cookie with name containing 'session'
            foreach ($request->cookies->all() as $cName => $cVal) {
                if (is_string($cVal) && str_contains(strtolower((string) $cName), 'session')) {
                    return hash('sha256', 'cookie:' . $cVal . ':actor:' . $actor->id);
                }
            }

            // Check explicit session identifier header
            if ($headerSession = $request->header('X-Admin-Session-Id') ?: $request->header('X-Session-Id')) {
                return hash('sha256', 'header_session:' . $headerSession . ':actor:' . $actor->id);
            }

            // Check raw Bearer token from Authorization header if not yet bound to model
            if ($bearerToken = $request->bearerToken()) {
                return hash('sha256', 'bearer:' . hash('sha256', $bearerToken));
            }
        }

        // Fallback: If no token or session exists (e.g. CLI or background test),
        // combine user ID with unique runtime request fingerprint — NEVER user ID alone!
        $fingerprint = $request ? hash('sha256', ($request->ip() ?? '0.0.0.0') . '|' . ($request->userAgent() ?? 'agent')) : 'cli';
        return hash('sha256', 'user:' . $actor->id . ':fp:' . $fingerprint);
    }
}
