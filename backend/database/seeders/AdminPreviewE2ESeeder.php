<?php

namespace Database\Seeders;

use App\Models\User;
use App\Services\Security\StorefrontCountryAccessService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class AdminPreviewE2ESeeder extends Seeder
{
    public const DEFAULT_ADMIN_EMAIL = 'admin.e2e@ayaan-test.local';
    public const DEFAULT_INACTIVE_ADMIN_EMAIL = 'inactive-admin.e2e@ayaan-test.local';
    public const DEFAULT_CUSTOMER_EMAIL = 'customer.e2e@ayaan-test.local';

    public function run(): void
    {
        // 1. Strict environment guard: exclusively executable in isolated testing environment
        if (!app()->environment('testing')) {
            throw new RuntimeException('AdminPreviewE2ESeeder can ONLY be executed in the testing environment.');
        }

        // 2. Strict database target guard: prevent accidental execution against production or non-testing databases
        $defaultConnection = config('database.default', 'pgsql');
        $dbName = (string) config("database.connections.{$defaultConnection}.database", '');
        $dbHost = (string) config("database.connections.{$defaultConnection}.host", '');
        $dbDriver = (string) config("database.connections.{$defaultConnection}.driver", $defaultConnection);

        // Reject known production database hostnames or IPs
        if (in_array(strtolower($dbHost), ['200.97.169.230', 'ayaanclothing.com'], true)) {
            throw new RuntimeException("AdminPreviewE2ESeeder rejected execution against production host: {$dbHost}");
        }

        // Reject known production database names
        if (in_array(strtolower($dbName), ['ayaan_production', 'production', 'ayaan_prod'], true) ||
            preg_match('/(^|_)prod(uction)?($|_)/i', $dbName)) {
            throw new RuntimeException("AdminPreviewE2ESeeder rejected execution against production database: {$dbName}");
        }

        // Explicit safe database-target policy:
        // Allow ONLY the intended test database ('ayaan_testing') or legitimate in-memory SQLite (':memory:')
        $isInMemorySqlite = ($dbDriver === 'sqlite' || $defaultConnection === 'sqlite') && $dbName === ':memory:';
        $isAyaanTesting = $dbName === 'ayaan_testing';

        if (!$isInMemorySqlite && !$isAyaanTesting) {
            throw new RuntimeException("AdminPreviewE2ESeeder requires an explicit allowlisted test database ('ayaan_testing' or ':memory:'), got: {$dbName}");
        }

        // Loopback host requirement: Network database connections (PostgreSQL) require loopback host (127.0.0.1, localhost, ::1) or local Unix socket
        $allowedLoopbackHosts = ['127.0.0.1', 'localhost', '::1'];
        $isLocalUnixSocket = str_starts_with($dbHost, '/');
        if ($isAyaanTesting) {
            if (!$isLocalUnixSocket && !in_array(strtolower($dbHost), $allowedLoopbackHosts, true)) {
                throw new RuntimeException("AdminPreviewE2ESeeder requires a local loopback database host (127.0.0.1, localhost, ::1), got: {$dbHost}");
            }
        } elseif ($isInMemorySqlite) {
            if (!empty($dbHost) && !$isLocalUnixSocket && !in_array(strtolower($dbHost), $allowedLoopbackHosts, true)) {
                throw new RuntimeException("AdminPreviewE2ESeeder requires a local loopback database host (127.0.0.1, localhost, ::1), got: {$dbHost}");
            }
        }

        $adminPassword = env('TEST_ADMIN_PASSWORD');
        if (empty($adminPassword)) {
            throw new RuntimeException('TEST_ADMIN_PASSWORD environment variable is required for AdminPreviewE2ESeeder.');
        }

        $inactivePassword = env('TEST_INACTIVE_PASSWORD', $adminPassword);
        $customerPassword = env('TEST_CUSTOMER_PASSWORD', $adminPassword);

        $adminEmail = env('TEST_ADMIN_EMAIL', self::DEFAULT_ADMIN_EMAIL);
        $inactiveEmail = env('TEST_INACTIVE_EMAIL', self::DEFAULT_INACTIVE_ADMIN_EMAIL);
        $customerEmail = env('TEST_CUSTOMER_EMAIL', self::DEFAULT_CUSTOMER_EMAIL);

        // Disallow production email domains
        foreach ([$adminEmail, $inactiveEmail, $customerEmail] as $email) {
            if (str_ends_with(strtolower($email), '@ayaanclothing.com')) {
                throw new RuntimeException("E2E test seeder rejected production domain in test email: {$email}");
            }
        }

        $adminIsSuperAdmin = filter_var(env('TEST_ADMIN_IS_SUPER_ADMIN', false), FILTER_VALIDATE_BOOLEAN);

        // 1. Active Administrator for Real E2E Browser Testing
        User::updateOrCreate(
            ['email' => $adminEmail],
            [
                'name' => 'Ayaan E2E Administrator',
                'password' => Hash::make($adminPassword),
                'role' => User::ROLE_ADMIN,
                'status' => 'active',
                'is_super_admin' => $adminIsSuperAdmin,
                'email_verified_at' => now(),
            ]
        );

        // 2. Inactive Administrator for Negative Authorization Tests
        User::updateOrCreate(
            ['email' => $inactiveEmail],
            [
                'name' => 'Inactive Test Admin',
                'password' => Hash::make($inactivePassword),
                'role' => User::ROLE_ADMIN,
                'status' => 'inactive',
                'is_super_admin' => false,
                'email_verified_at' => now(),
            ]
        );

        // 3. Verified Customer for Buyer Flow Testing
        User::updateOrCreate(
            ['email' => $customerEmail],
            [
                'name' => 'Storefront E2E Customer',
                'password' => Hash::make($customerPassword),
                'role' => User::ROLE_CUSTOMER,
                'status' => 'active',
                'is_super_admin' => false,
                'email_verified_at' => now(),
            ]
        );

        // 4. Ensure Storefront Bangladesh Geo-Blocking is Enabled
        $countryService = app(StorefrontCountryAccessService::class);
        $countryService->setBlockEnabled(true);
    }
}
