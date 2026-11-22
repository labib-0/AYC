<?php

namespace Database\Seeders;

use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class LocalDevelopmentSeeder extends Seeder
{
    public const DEFAULT_ADMIN_EMAIL = 'admin@ayaan-local.test';
    public const DEFAULT_ADMIN_PASSWORD = 'AdminLocal!12345';
    public const DEFAULT_CUSTOMER_EMAIL = 'customer@ayaan-local.test';
    public const DEFAULT_CUSTOMER_PASSWORD = 'CustomerLocal!12345';

    /**
     * Run the local development database seed.
     * Provisions RBAC roles, operational warehouse, Super Admin, B2B Customer,
     * and demo product catalog with complete variant and inventory allocations.
     *
     * STRICT SECURITY INVARIANT:
     * This seeder MUST NEVER run in production or against the production VPS.
     */
    public function run(): void
    {
        // 1. Strict environment guard: reject production environment
        if (app()->environment('production')) {
            throw new RuntimeException('CRITICAL: LocalDevelopmentSeeder cannot be executed in production environment.');
        }

        // 2. Strict database host guard: reject known production IP or domain
        $defaultConnection = config('database.default', 'pgsql');
        $dbHost = strtolower((string) config("database.connections.{$defaultConnection}.host", ''));
        $dbName = strtolower((string) config("database.connections.{$defaultConnection}.database", ''));
        $dbDriver = (string) config("database.connections.{$defaultConnection}.driver", $defaultConnection);

        $blockedHosts = ['200.97.169.230', 'ayaanclothing.com', 'api.ayaanclothing.com'];
        if (in_array($dbHost, $blockedHosts, true)) {
            throw new RuntimeException("CRITICAL: LocalDevelopmentSeeder rejected execution against production host: {$dbHost}");
        }

        // 3. Strict database name guard: reject production database
        if (in_array($dbName, ['ayaan_production', 'production', 'ayaan_prod'], true) ||
            preg_match('/(^|_)prod(uction)?($|_)/i', $dbName)) {
            throw new RuntimeException("CRITICAL: LocalDevelopmentSeeder rejected execution against production database: {$dbName}");
        }

        // 4. Strict loopback requirement: Network connections must be local loopback or local Unix domain socket
        $allowedLoopbackHosts = ['127.0.0.1', 'localhost', '::1'];
        $isLocalUnixSocket = str_starts_with($dbHost, '/');
        $isSqliteMemory = ($dbDriver === 'sqlite' || $defaultConnection === 'sqlite') && $dbName === ':memory:';

        if (!$isSqliteMemory && !$isLocalUnixSocket && !in_array($dbHost, $allowedLoopbackHosts, true)) {
            throw new RuntimeException("CRITICAL: LocalDevelopmentSeeder requires a local loopback database host (127.0.0.1, localhost, ::1, or local Unix socket path), got: {$dbHost}");
        }

        $this->command?->info('🛡️  Safety checks passed: running safely in local development environment.');

        // 5. Seed RBAC catalog & system permissions
        $this->command?->info('📦 Seeding RBAC roles and permissions...');
        $this->call(RbacPermissionCatalogSeeder::class);

        // 6. Seed Operational Warehouse (Uttara Warehouse)
        $this->command?->info('🏬 Seeding operational warehouse standard...');
        $this->call(DevelopmentWarehouseSeeder::class);

        // 7. Seed Local Super Admin Account
        $adminEmail = env('LOCAL_ADMIN_EMAIL', self::DEFAULT_ADMIN_EMAIL);
        $adminPassword = env('LOCAL_ADMIN_PASSWORD', self::DEFAULT_ADMIN_PASSWORD);

        $superAdmin = User::withTrashed()->updateOrCreate(
            ['email' => $adminEmail],
            [
                'name' => 'Ayaan Local Super Admin',
                'password' => Hash::make($adminPassword),
                'role' => User::ROLE_ADMIN,
                'status' => 'active',
                'phone' => '+880 1982-183886',
                'company_name' => 'Ayaan Clothing Ltd.',
                'email_verified_at' => now(),
                'is_demo' => true,
                'is_super_admin' => true,
                'deleted_at' => null,
            ]
        );

        // Assign super_admin role if RBAC roles exist
        $superAdminRole = \App\Models\Role::where('slug', 'super_admin')->first();
        if ($superAdminRole) {
            $superAdmin->rbacRoles()->syncWithoutDetaching([
                $superAdminRole->id => [
                    'assigned_by' => $superAdmin->id,
                    'assigned_at' => now(),
                ],
            ]);
        }

        // 8. Seed Local B2B Customer Account
        $customerEmail = env('LOCAL_CUSTOMER_EMAIL', self::DEFAULT_CUSTOMER_EMAIL);
        $customerPassword = env('LOCAL_CUSTOMER_PASSWORD', self::DEFAULT_CUSTOMER_PASSWORD);

        User::withTrashed()->updateOrCreate(
            ['email' => $customerEmail],
            [
                'name' => 'Ayaan Local Demo Customer',
                'password' => Hash::make($customerPassword),
                'role' => User::ROLE_CUSTOMER,
                'status' => 'active',
                'phone' => '+1 555-019-2834',
                'company_name' => 'Ayaan Global Wholesale Partner LLC',
                'tax_id' => 'US-LOCAL-883920',
                'b2b_approval_status' => 'approved',
                'b2b_payment_terms' => 'net_30',
                'email_verified_at' => now(),
                'is_demo' => true,
                'is_super_admin' => false,
                'deleted_at' => null,
            ]
        );

        // 9. Seed Catalog Data: Brands, Categories, and Products
        $this->command?->info('🏷️  Seeding brands...');
        $this->call(DevelopmentBrandSeeder::class);

        $this->command?->info('📁 Seeding categories...');
        $this->call(DevelopmentCategorySeeder::class);

        $this->command?->info('👕 Seeding product catalog, variants, and inventory allocations...');
        $this->call(DevelopmentProductSeeder::class);

        $this->command?->info('================================================================');
        $this->command?->info('✅ LOCAL DEVELOPMENT SEEDING COMPLETED SUCCESSFULLY!');
        $this->command?->info('================================================================');
        $this->command?->info("👑 Super Admin: {$adminEmail} | Password: {$adminPassword}");
        $this->command?->info("🛍️  Customer:    {$customerEmail} | Password: {$customerPassword}");
        $this->command?->info('================================================================');
    }
}
