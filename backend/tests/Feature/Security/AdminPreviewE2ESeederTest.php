<?php

namespace Tests\Feature\Security;

use App\Models\User;
use App\Services\Security\StorefrontCountryAccessService;
use Database\Seeders\AdminPreviewE2ESeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Tests\TestCase;

class AdminPreviewE2ESeederTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        // Clean up any environment variable mutations
        putenv('TEST_ADMIN_PASSWORD');
        putenv('TEST_INACTIVE_PASSWORD');
        putenv('TEST_CUSTOMER_PASSWORD');
        putenv('TEST_ADMIN_EMAIL');
        putenv('TEST_INACTIVE_EMAIL');
        putenv('TEST_CUSTOMER_EMAIL');
        unset($_ENV['TEST_ADMIN_PASSWORD'], $_ENV['TEST_INACTIVE_PASSWORD'], $_ENV['TEST_CUSTOMER_PASSWORD']);
        unset($_ENV['TEST_ADMIN_EMAIL'], $_ENV['TEST_INACTIVE_EMAIL'], $_ENV['TEST_CUSTOMER_EMAIL']);

        parent::tearDown();
    }

    public function test_seeder_throws_exception_when_run_in_production_environment(): void
    {
        $this->app['env'] = 'production';
        $this->assertEquals('production', $this->app->environment());

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder can ONLY be executed in the testing environment.');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_run_in_staging_environment(): void
    {
        $this->app['env'] = 'staging';
        $this->assertEquals('staging', $this->app->environment());

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder can ONLY be executed in the testing environment.');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_run_in_local_environment(): void
    {
        $this->app['env'] = 'local';
        $this->assertEquals('local', $this->app->environment());

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder can ONLY be executed in the testing environment.');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_database_is_non_testing(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config(["database.connections.{$connection}.database" => 'ayaan_live_db']);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage("AdminPreviewE2ESeeder requires an explicit allowlisted test database ('ayaan_testing' or ':memory:'), got: ayaan_live_db");

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_database_name_contains_test_but_not_allowlisted(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config(["database.connections.{$connection}.database" => 'arbitrary_test_db']);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage("AdminPreviewE2ESeeder requires an explicit allowlisted test database ('ayaan_testing' or ':memory:'), got: arbitrary_test_db");

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_database_name_is_production(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config(["database.connections.{$connection}.database" => 'ayaan_production']);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder rejected execution against production database: ayaan_production');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_database_host_is_production(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config(["database.connections.{$connection}.host" => '200.97.169.230']);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder rejected execution against production host: 200.97.169.230');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_database_host_and_name_are_production(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config([
            "database.connections.{$connection}.host" => '200.97.169.230',
            "database.connections.{$connection}.database" => 'ayaan_production',
        ]);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder rejected execution against production host: 200.97.169.230');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_database_host_is_unknown_remote(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config([
            "database.connections.{$connection}.database" => 'ayaan_testing',
            "database.connections.{$connection}.host" => '192.168.1.55',
        ]);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('AdminPreviewE2ESeeder requires a local loopback database host (127.0.0.1, localhost, ::1), got: 192.168.1.55');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_allows_valid_test_database_and_loopback_host(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $connection = config('database.default', 'pgsql');
        config([
            "database.connections.{$connection}.database" => 'ayaan_testing',
            "database.connections.{$connection}.host" => '127.0.0.1',
        ]);

        // When valid db and host are provided, it proceeds past db guards and validates credentials
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('TEST_ADMIN_PASSWORD environment variable is required for AdminPreviewE2ESeeder.');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_admin_password_is_missing(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        putenv('TEST_ADMIN_PASSWORD=');
        unset($_ENV['TEST_ADMIN_PASSWORD']);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('TEST_ADMIN_PASSWORD environment variable is required for AdminPreviewE2ESeeder.');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_throws_exception_when_email_uses_production_domain(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        putenv('TEST_ADMIN_PASSWORD=SafeE2ePassword123!');
        putenv('TEST_ADMIN_EMAIL=admin@ayaanclothing.com');

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('E2E test seeder rejected production domain in test email: admin@ayaanclothing.com');

        (new AdminPreviewE2ESeeder())->run();
    }

    public function test_seeder_successfully_seeds_test_accounts_and_enables_blocking_in_testing(): void
    {
        $this->assertEquals('testing', $this->app->environment());
        $password = 'SafeE2ePassword123!';
        putenv("TEST_ADMIN_PASSWORD={$password}");
        putenv('TEST_ADMIN_EMAIL=admin.e2e@ayaan-test.local');
        putenv('TEST_INACTIVE_EMAIL=inactive-admin.e2e@ayaan-test.local');
        putenv('TEST_CUSTOMER_EMAIL=customer.e2e@ayaan-test.local');

        (new AdminPreviewE2ESeeder())->run();

        // 1. Verify Active Admin
        $admin = User::where('email', 'admin.e2e@ayaan-test.local')->first();
        $this->assertNotNull($admin);
        $this->assertSame('Ayaan E2E Administrator', $admin->name);
        $this->assertSame(User::ROLE_ADMIN, $admin->role);
        $this->assertSame('active', $admin->status);
        $this->assertTrue($admin->isActiveAdmin());
        $this->assertFalse((bool) $admin->is_super_admin);
        $this->assertTrue(Hash::check($password, $admin->password));

        // 2. Verify Inactive Admin
        $inactive = User::where('email', 'inactive-admin.e2e@ayaan-test.local')->first();
        $this->assertNotNull($inactive);
        $this->assertSame(User::ROLE_ADMIN, $inactive->role);
        $this->assertSame('inactive', $inactive->status);
        $this->assertFalse($inactive->isActiveAdmin());
        $this->assertFalse((bool) $inactive->is_super_admin);

        // 3. Verify Customer
        $customer = User::where('email', 'customer.e2e@ayaan-test.local')->first();
        $this->assertNotNull($customer);
        $this->assertSame(User::ROLE_CUSTOMER, $customer->role);
        $this->assertSame('active', $customer->status);
        $this->assertTrue($customer->isCustomer());

        // 4. Verify no production users were created
        $this->assertNull(User::where('email', 'admin@ayaanclothing.com')->first());

        // 5. Verify Storefront Country Blocking is enabled
        $countryService = app(StorefrontCountryAccessService::class);
        $this->assertTrue($countryService->isBlockEnabled());
    }
}
