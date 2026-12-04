<?php

namespace App\Services\Security;

use App\Models\SystemSetting;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Stevebauman\Location\Facades\Location;

class StorefrontCountryAccessService
{
    private const CACHE_PREFIX = 'geoip_country:';
    private const CACHE_TTL_SECONDS = 1800; // 30 minutes
    private const SETTING_KEY = 'bangladesh_storefront_block_enabled';

    /**
     * Check whether Bangladesh customer storefront restriction is currently enabled.
     * Default: false (Storefront accessible in Bangladesh).
     */
    public function isBlockEnabled(): bool
    {
        return SystemSetting::isBangladeshStorefrontBlockEnabled();
    }

    /**
     * Toggle the Bangladesh customer storefront restriction ON or OFF.
     * Persists to database and immediately purges relevant caches.
     */
    public function setBlockEnabled(bool $enabled): bool
    {
        SystemSetting::setBangladeshStorefrontBlockEnabled($enabled);

        // Invalidate catalog caches so any server-cached storefront pages adapt
        CatalogCacheService::invalidateAll();

        return $this->isBlockEnabled();
    }

    /**
     * Resolve the 2-letter uppercase ISO country code for an IP address.
     * Uses stevebauman/location (configured for local MaxMind GeoLite2 with fallbacks).
     * Caches IP -> country code for 30 minutes.
     * Fail-safe: Returns null on any exception or unresolvable IP.
     */
    public function resolveCountry(?string $ip): ?string
    {
        if (empty($ip)) {
            return null;
        }

        $ip = trim($ip);
        if (str_starts_with($ip, '[') && str_ends_with($ip, ']')) {
            $ip = substr($ip, 1, -1);
        }

        // Validate IP format (supports IPv4 and IPv6)
        if (!filter_var($ip, FILTER_VALIDATE_IP)) {
            return null;
        }

        // Skip external GeoIP HTTP fallbacks on loopback/private/reserved addresses
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return null;
        }

        // Cache resolution for 30 minutes (5 min negative cache for unresolvable public IPs) with dynamic salt
        $salt = Cache::get(GeoIpDatabaseManager::CACHE_SALT_KEY, 1);
        $cacheKey = self::CACHE_PREFIX . "v{$salt}:" . $ip;

        $cached = Cache::get($cacheKey);
        if ($cached === '__UNKNOWN__') {
            return null;
        }
        if (is_string($cached) && $cached !== '') {
            return $cached;
        }

        try {
            // Monitor database file existence
            $dbPath = app(GeoIpDatabaseManager::class)->getDatabasePath();
            if (!file_exists($dbPath)) {
                if (Cache::add('log_geoip_missing_db', 1, 300)) {
                    Log::warning('StorefrontCountryAccessService: Local MaxMind database file is missing', [
                        'path' => $dbPath,
                    ]);
                }
            }

            $position = Location::get($ip);

            if ($position) {
                $countryCode = $position->countryCode ?? $position->isoCode ?? null;
                if (!empty($countryCode) && is_string($countryCode)) {
                    $normalized = strtoupper(trim($countryCode));
                    Cache::put($cacheKey, $normalized, self::CACHE_TTL_SECONDS);
                    return $normalized;
                }
            }

            Cache::put($cacheKey, '__UNKNOWN__', 300);
            return null;
        } catch (\Throwable $e) {
            // Fail-safe: Rate-limited error logging (at most once every 5 minutes per error hash)
            $errHash = md5($e->getMessage() . $e->getFile() . $e->getLine());
            if (Cache::add('log_geoip_err:' . $errHash, 1, 300)) {
                Log::warning('StorefrontCountryAccessService: GeoIP lookup failed', [
                    'ip' => $ip,
                    'error' => $e->getMessage(),
                ]);
            }
            return null;
        }
    }

    /**
     * Resolve full country details (country_code, country_name) for an IP address.
     * Uses stevebauman/location (configured for local MaxMind GeoLite2 with fallbacks).
     * Caches IP -> details for 30 minutes.
     * Fail-safe: Returns null on any exception, private IP, or unresolvable IP.
     *
     * @return array{country_code: string, country_name: string}|null
     */
    public function resolveCountryDetails(?string $ip): ?array
    {
        if (empty($ip)) {
            return null;
        }

        $ip = trim($ip);
        if (str_starts_with($ip, '[') && str_ends_with($ip, ']')) {
            $ip = substr($ip, 1, -1);
        }

        // Validate IP format (supports IPv4 and IPv6)
        if (!filter_var($ip, FILTER_VALIDATE_IP)) {
            return null;
        }

        // Filter out private and reserved IP addresses (localhost, 10.x, 192.168.x, ::1)
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return null;
        }

        // Cache resolution for 30 minutes with dynamic salt so database updates invalidate instantly
        $salt = Cache::get(GeoIpDatabaseManager::CACHE_SALT_KEY, 1);
        $cacheKey = self::CACHE_PREFIX . "details_v{$salt}:" . $ip;

        return Cache::remember($cacheKey, self::CACHE_TTL_SECONDS, function () use ($ip) {
            try {
                $dbPath = app(GeoIpDatabaseManager::class)->getDatabasePath();
                if (!file_exists($dbPath)) {
                    if (Cache::add('log_geoip_missing_db', 1, 300)) {
                        Log::warning('StorefrontCountryAccessService: Local MaxMind database file is missing', [
                            'path' => $dbPath,
                        ]);
                    }
                }

                $position = Location::get($ip);

                if (!$position) {
                    return null;
                }

                $countryCode = $position->countryCode ?? $position->isoCode ?? null;
                $countryName = $position->countryName ?? null;

                if (!empty($countryCode) && is_string($countryCode)) {
                    $code = strtoupper(trim($countryCode));
                    $name = (!empty($countryName) && is_string($countryName)) ? trim($countryName) : $code;
                    return [
                        'country_code' => $code,
                        'country_name' => $name,
                    ];
                }

                return null;
            } catch (\Throwable $e) {
                $errHash = md5($e->getMessage() . $e->getFile() . $e->getLine());
                if (Cache::add('log_geoip_err:' . $errHash, 1, 300)) {
                    Log::warning('StorefrontCountryAccessService: GeoIP lookup failed', [
                        'ip' => $ip,
                        'error' => $e->getMessage(),
                    ]);
                }
                return null;
            }
        });
    }

    /**
     * Evaluate storefront access for an IP address.
     *
     * Rules:
     * 1. If block is OFF -> always ALLOW (blocked = false, allowed = true).
     * 2. If block is ON:
     *    - If country is BD -> BLOCK (blocked = true, allowed = false).
     *    - If country is not BD -> ALLOW (blocked = false, allowed = true).
     *    - If GeoIP lookup fails (null) -> Fail-open ALLOW (blocked = false, allowed = true).
     *
     * @return array{enabled: bool, country: ?string, blocked: bool, allowed: bool}
     */
    public function checkAccess(?string $ip): array
    {
        $enabled = $this->isBlockEnabled();

        if (!$enabled) {
            return [
                'enabled' => false,
                'country' => null,
                'blocked' => false,
                'allowed' => true,
            ];
        }

        $country = $this->resolveCountry($ip);
        $isBangladesh = ($country === 'BD');

        // Only block if confirmed to be BD
        $blocked = $isBangladesh;

        return [
            'enabled' => true,
            'country' => $country,
            'blocked' => $blocked,
            'allowed' => !$blocked,
        ];
    }

    /**
     * Get authoritative status summary for Admin UI.
     */
    public function getStatus(): array
    {
        $manager = app(GeoIpDatabaseManager::class);
        $dbStatus = $manager->getStatus();
        $settingRecord = SystemSetting::where('key', self::SETTING_KEY)->first();

        return [
            'enabled' => $this->isBlockEnabled(),
            'driver' => config('location.driver', 'Stevebauman\Location\Drivers\MaxMind'),
            'local_database_exists' => $dbStatus['database_exists'],
            'local_database_valid' => $dbStatus['is_valid'],
            'health_status' => $dbStatus['health_status'],
            'file_size_human' => $dbStatus['file_size_human'],
            'build_date' => $dbStatus['metadata']['build_date'] ?? null,
            'last_successful_update' => $dbStatus['last_successful_update'],
            'updated_at' => $settingRecord?->updated_at?->toIso8601String() ?? now()->toIso8601String(),
        ];
    }
}
