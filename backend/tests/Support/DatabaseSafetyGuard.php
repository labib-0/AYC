<?php

namespace Tests\Support;

use Illuminate\Support\ConfigurationUrlParser;
use RuntimeException;

final class DatabaseSafetyGuard
{
    public static function assertSafe(array $configuration, string $connection): void
    {
        // Use Laravel's URL precedence, including query options, without opening
        // a PDO connection to a potentially unsafe database.
        try {
            $resolved = (new ConfigurationUrlParser)->parseConfiguration($configuration);
        } catch (\Throwable) {
            throw new RuntimeException("Safety Guard: Invalid database configuration for '{$connection}'.");
        }
        $driver = (string) ($resolved['driver'] ?? '');
        $database = (string) ($resolved['database'] ?? '');
        $hosts = (array) ($resolved['host'] ?? '');
        $localHostsOnly = $hosts !== [];

        foreach ($hosts as $host) {
            $host = (string) $host;
            if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true) && !str_starts_with($host, '/')) {
                $localHostsOnly = false;
            }
        }

        $safeSqlite = $driver === 'sqlite' && $database === ':memory:';
        $safePostgres = $driver === 'pgsql'
            && in_array($database, ['ayaan_testing', 'ayaan_test', 'testing'], true)
            && $localHostsOnly;

        if (!$safeSqlite && !$safePostgres) {
            throw new RuntimeException(
                "Safety Guard: Refusing test database connection '{$connection}' ({$driver}, '{$database}'). "
                . 'Use in-memory SQLite or a named local PostgreSQL test database.'
            );
        }

        // Laravel merges each read/write option over the base configuration and
        // can select any host in a list. Every possible target must remain safe.
        $base = $resolved;
        unset($base['read'], $base['write']);
        foreach (['read', 'write'] as $type) {
            if (!array_key_exists($type, $resolved)) {
                continue;
            }

            $overrides = $resolved[$type];
            if (!is_array($overrides)) {
                throw new RuntimeException("Safety Guard: Invalid {$type} database configuration for '{$connection}'.");
            }

            $targets = isset($overrides[0]) ? $overrides : [$overrides];
            foreach ($targets as $target) {
                if (!is_array($target)) {
                    throw new RuntimeException("Safety Guard: Invalid {$type} database target for '{$connection}'.");
                }

                $merged = array_merge($base, $target);
                unset($merged['read'], $merged['write']);
                self::assertSafe($merged, "{$connection}.{$type}");
            }
        }
    }
}
