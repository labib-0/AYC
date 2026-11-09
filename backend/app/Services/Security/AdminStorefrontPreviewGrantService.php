<?php

namespace App\Services\Security;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Cookie;

class AdminStorefrontPreviewGrantService
{
    public const COOKIE_NAME = 'ayc_admin_preview';
    public const GRANT_TTL_SECONDS = 1800;       // 30 minutes sliding window
    public const MAX_LIFETIME_SECONDS = 14400;   // 4 hours absolute lifetime ceiling

    private const GRANT_KEY_PREFIX = 'ayc:admin_preview:grant:';
    private const USER_GRANTS_KEY_PREFIX = 'ayc:admin_preview:user_grants:';

    /**
     * Issues a cryptographically secure, opaque 256-bit preview grant for an active administrator.
     * The raw grant is NEVER persisted server-side; only its SHA-256 hash is cached in Redis.
     *
     * @param User $admin
     * @param Request|null $request
     * @param int|null $sanctumTokenId Optional explicitly provided Sanctum personal access token ID
     * @return array{raw_grant: string, expires_at: int, absolute_expiry: int}
     * @throws \InvalidArgumentException If user is not an active administrator
     */
    public function issueGrant(User $admin, ?Request $request = null, ?int $sanctumTokenId = null): array
    {
        if (!$admin->isActiveAdmin()) {
            throw new \InvalidArgumentException('Storefront preview grants can only be issued to active administrators.');
        }

        try {
            // 1. Generate 256 bits of cryptographic entropy (64 hex characters)
            $rawGrant = bin2hex(random_bytes(32));
            $grantHash = hash('sha256', $rawGrant);

            $now = now()->timestamp;
            $expiresAt = $now + self::GRANT_TTL_SECONDS;
            $absoluteExpiry = $now + self::MAX_LIFETIME_SECONDS;

            // Optional Sanctum token binding: use provided ID or resolve from current request context
            if ($sanctumTokenId === null && $request && $request->user('sanctum')) {
                $currentToken = $request->user('sanctum')->currentAccessToken();
                if ($currentToken && isset($currentToken->id)) {
                    $sanctumTokenId = (int) $currentToken->id;
                }
            }

            $payload = [
                'admin_id' => (int) $admin->id,
                'admin_name' => (string) $admin->name,
                'admin_email' => (string) $admin->email,
                'sanctum_token_id' => $sanctumTokenId,
                'created_at' => $now,
                'expires_at' => $expiresAt,
                'last_activity_at' => $now,
                'absolute_expiry' => $absoluteExpiry,
                'ip_address' => $request?->ip(),
                'user_agent_hash' => $request ? hash('sha256', (string) $request->userAgent()) : null,
            ];

            // 2. Persist hashed grant to Redis/Cache with 30-minute initial TTL
            Cache::put($this->grantKey($grantHash), $payload, self::GRANT_TTL_SECONDS);

            // 3. Register grant hash in the administrator's active grant index
            $this->registerUserGrantIndex($admin->id, $grantHash, self::MAX_LIFETIME_SECONDS);

            return [
                'raw_grant' => $rawGrant,
                'expires_at' => $expiresAt,
                'absolute_expiry' => $absoluteExpiry,
            ];
        } catch (\Throwable $e) {
            Log::error('AdminStorefrontPreviewGrantService: Failed to issue preview grant', [
                'admin_id' => $admin->id,
                'error' => $e->getMessage(),
            ]);
            throw $e;
        }
    }

    /**
     * Validates a raw preview grant token.
     * Enforces:
     *   - Presence & valid hex formatting
     *   - SHA-256 hash existence in Redis
     *   - Sliding expiration check
     *   - 4-hour absolute maximum lifetime check
     *   - Active administrator status via real-time database query
     *   - Safe sliding renewal when within allowed lifetime
     *
     * Fail-closed: Any validation failure or exception returns valid = false.
     *
     * @param string|null $rawGrant
     * @return array{valid: bool, admin_id?: int, admin_name?: string, admin_email?: string, reason?: string}
     */
    public function validateGrant(?string $rawGrant): array
    {
        if (empty($rawGrant) || !is_string($rawGrant)) {
            return ['valid' => false, 'reason' => 'missing_grant'];
        }

        $rawGrant = trim(trim($rawGrant), '"\'');

        // If the grant token is encrypted (e.g. via Laravel test harness withCookie() or cookie encryption middleware), attempt decrypt
        if (strlen($rawGrant) !== 64 || !ctype_xdigit($rawGrant)) {
            $decryptAttempts = [
                fn () => \Illuminate\Support\Facades\Crypt::decrypt($rawGrant, false),
                fn () => \Illuminate\Support\Facades\Crypt::decrypt(urldecode($rawGrant), false),
                fn () => \Illuminate\Support\Facades\Crypt::decryptString($rawGrant),
            ];

            foreach ($decryptAttempts as $attempt) {
                try {
                    $decrypted = $attempt();
                    if (is_string($decrypted)) {
                        $candidate = trim(trim($decrypted), '"\'');
                        if (strlen($candidate) === 64 && ctype_xdigit($candidate)) {
                            $rawGrant = $candidate;
                            break;
                        }

                        // Handle CookieValuePrefix if present (e.g. 40-char SHA1 hash followed by '|')
                        if (strlen($candidate) > 41 && $candidate[40] === '|') {
                            $unprefixed = trim(trim(substr($candidate, 41)), '"\'');
                            if (strlen($unprefixed) === 64 && ctype_xdigit($unprefixed)) {
                                $rawGrant = $unprefixed;
                                break;
                            }
                            $candidate = $unprefixed;
                        }

                        // Handle PHP serialization if present (e.g. s:64:"...")
                        if (str_starts_with($candidate, 's:') || str_contains($candidate, ':')) {
                            $unserialized = @unserialize($candidate);
                            if (is_string($unserialized)) {
                                $candidate = trim(trim($unserialized), '"\'');
                                if (strlen($candidate) === 64 && ctype_xdigit($candidate)) {
                                    $rawGrant = $candidate;
                                    break;
                                }
                            }
                        }
                    }
                } catch (\Throwable) {
                    // Continue to next attempt
                }
            }
        }

        // Valid 64-character lowercase hex string check
        if (strlen($rawGrant) !== 64 || !ctype_xdigit($rawGrant)) {
            return ['valid' => false, 'reason' => 'malformed_grant'];
        }

        try {
            $grantHash = hash('sha256', $rawGrant);
            $key = $this->grantKey($grantHash);

            $record = Cache::get($key);
            if (!is_array($record) || empty($record['admin_id'])) {
                return ['valid' => false, 'reason' => 'grant_not_found_or_revoked'];
            }

            $now = now()->timestamp;

            // 1. Check sliding expiration
            if (!isset($record['expires_at']) || $now > (int) $record['expires_at']) {
                $this->revokeGrantByHash($grantHash, (int) $record['admin_id']);
                return ['valid' => false, 'reason' => 'sliding_ttl_expired'];
            }

            // 2. Check 4-hour absolute maximum lifetime
            if (!isset($record['absolute_expiry']) || $now > (int) $record['absolute_expiry']) {
                $this->revokeGrantByHash($grantHash, (int) $record['admin_id']);
                return ['valid' => false, 'reason' => 'absolute_max_lifetime_exceeded'];
            }

            // 3. Real-time administrator account & role validation (fail-closed)
            $admin = User::find($record['admin_id']);
            if (!$admin || !$admin->isActiveAdmin()) {
                $this->revokeAllGrantsForUser((int) $record['admin_id']);
                return ['valid' => false, 'reason' => 'admin_account_inactive_or_deactivated'];
            }

            // 4. Sanctum token binding verification: if the grant was bound to a specific token ID,
            // ensure the administrator token has not been revoked or deleted in the database
            if (!empty($record['sanctum_token_id'])) {
                $tokenExists = PersonalAccessToken::where('id', $record['sanctum_token_id'])
                    ->where('tokenable_id', $record['admin_id'])
                    ->exists();

                if (!$tokenExists) {
                    $this->revokeGrantByHash($grantHash, (int) $record['admin_id']);
                    return ['valid' => false, 'reason' => 'associated_sanctum_token_revoked'];
                }
            }

            // 5. Safe sliding renewal (do not slide past absolute_expiry)
            $remainingAllowedSeconds = (int) $record['absolute_expiry'] - $now;
            if ($remainingAllowedSeconds > 0) {
                $newSlidingExpiry = min($now + self::GRANT_TTL_SECONDS, (int) $record['absolute_expiry']);
                // Only write if we actually extend the expiration by more than 60 seconds
                if ($newSlidingExpiry > (int) $record['expires_at'] + 60) {
                    $record['expires_at'] = $newSlidingExpiry;
                    $record['last_activity_at'] = $now;
                    $cacheTtl = max(1, $newSlidingExpiry - $now);
                    Cache::put($key, $record, $cacheTtl);
                }
            }

            return [
                'valid' => true,
                'admin_id' => (int) $admin->id,
                'admin_name' => (string) $admin->name,
                'admin_email' => (string) $admin->email,
            ];
        } catch (\Throwable $e) {
            // Fail closed on Redis or connection errors
            Log::warning('AdminStorefrontPreviewGrantService: Grant validation failed with exception', [
                'error' => $e->getMessage(),
            ]);
            return ['valid' => false, 'reason' => 'internal_validation_error'];
        }
    }

    /**
     * Revokes a specific grant by raw token.
     *
     * @param string $rawGrant
     * @return bool
     */
    public function revokeGrant(string $rawGrant): bool
    {
        $rawGrant = trim($rawGrant);

        if (strlen($rawGrant) !== 64 || !ctype_xdigit($rawGrant)) {
            try {
                $decrypted = \Illuminate\Support\Facades\Crypt::decrypt($rawGrant, false);
                if (is_string($decrypted)) {
                    $rawGrant = trim($decrypted);
                }
            } catch (\Throwable) {
                // Not an encrypted string or decryption failed
            }
        }

        if (strlen($rawGrant) !== 64 || !ctype_xdigit($rawGrant)) {
            return false;
        }

        try {
            $grantHash = hash('sha256', $rawGrant);
            $key = $this->grantKey($grantHash);
            $record = Cache::get($key);
            $adminId = is_array($record) && !empty($record['admin_id']) ? (int) $record['admin_id'] : null;

            return $this->revokeGrantByHash($grantHash, $adminId);
        } catch (\Throwable $e) {
            Log::warning('AdminStorefrontPreviewGrantService: Grant revocation error', [
                'error' => $e->getMessage(),
            ]);
            return false;
        }
    }

    /**
     * Revokes all active preview grants issued to a specific administrator.
     * Invoked automatically on admin logout, deactivation, or role removal.
     *
     * @param int $userId
     * @return bool
     */
    public function revokeAllGrantsForUser(int $userId): bool
    {
        try {
            $userKey = $this->userGrantsKey($userId);
            $grantHashes = Cache::get($userKey, []);

            if (is_array($grantHashes)) {
                foreach ($grantHashes as $hash) {
                    if (is_string($hash) && !empty($hash)) {
                        Cache::forget($this->grantKey($hash));
                    }
                }
            }

            Cache::forget($userKey);
            return true;
        } catch (\Throwable $e) {
            Log::warning('AdminStorefrontPreviewGrantService: Failed to revoke all grants for user', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            return false;
        }
    }

    /**
     * Generates the HttpOnly, SameSite=Lax, Secure browser cookie for the preview grant.
     *
     * @param string $rawGrant
     * @param int|null $ttlSeconds
     * @return Cookie
     */
    public function makeCookie(string $rawGrant, ?int $ttlSeconds = null): Cookie
    {
        $minutes = (int) ceil(($ttlSeconds ?? self::GRANT_TTL_SECONDS) / 60);

        return cookie(
            name: self::COOKIE_NAME,
            value: $rawGrant,
            minutes: $minutes,
            path: '/',
            domain: config('session.domain'), // Null defaults to current Host-Only domain
            secure: config('session.secure', app()->isProduction()),
            httpOnly: true,
            raw: false,
            sameSite: 'lax'
        );
    }

    /**
     * Generates an expired cookie to purge the preview grant from the browser jar.
     *
     * @return Cookie
     */
    public function makeExpiredCookie(): Cookie
    {
        return cookie()->forget(self::COOKIE_NAME, '/', config('session.domain'));
    }

    /**
     * Helper to purge a grant by hash and update the user's grant index.
     */
    private function revokeGrantByHash(string $grantHash, ?int $adminId): bool
    {
        Cache::forget($this->grantKey($grantHash));

        if ($adminId) {
            $userKey = $this->userGrantsKey($adminId);
            $grantHashes = Cache::get($userKey, []);
            if (is_array($grantHashes)) {
                $filtered = array_values(array_filter($grantHashes, fn ($h) => $h !== $grantHash));
                if (empty($filtered)) {
                    Cache::forget($userKey);
                } else {
                    Cache::put($userKey, $filtered, self::MAX_LIFETIME_SECONDS);
                }
            }
        }

        return true;
    }

    /**
     * Registers a grant hash in the administrator's active grant index.
     */
    private function registerUserGrantIndex(int $adminId, string $grantHash, int $ttlSeconds): void
    {
        $userKey = $this->userGrantsKey($adminId);
        $hashes = Cache::get($userKey, []);
        if (!is_array($hashes)) {
            $hashes = [];
        }

        if (!in_array($grantHash, $hashes, true)) {
            $hashes[] = $grantHash;
        }

        Cache::put($userKey, $hashes, $ttlSeconds);
    }

    private function grantKey(string $grantHash): string
    {
        return self::GRANT_KEY_PREFIX . $grantHash;
    }

    private function userGrantsKey(int $userId): string
    {
        return self::USER_GRANTS_KEY_PREFIX . $userId;
    }
}
