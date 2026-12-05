<?php

namespace Tests\Unit;

use Illuminate\Config\Repository;
use Illuminate\Container\Container;
use Illuminate\Events\Dispatcher;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Facade;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Tests\Support\DatabaseSafetyGuard;

class DatabaseSafetyGuardTest extends TestCase
{
    public function test_isolated_local_database_configurations_are_accepted(): void
    {
        foreach (['127.0.0.1', 'localhost', '::1', '/tmp', '/var/run/postgresql'] as $host) {
            DatabaseSafetyGuard::assertSafe([
                'driver' => 'pgsql', 'host' => $host, 'database' => 'ayaan_testing',
            ], 'pgsql');
            $this->addToAssertionCount(1);
        }

        DatabaseSafetyGuard::assertSafe(['driver' => 'sqlite', 'database' => ':memory:'], 'sqlite');
        $this->addToAssertionCount(1);

        DatabaseSafetyGuard::assertSafe([
            'driver' => 'pgsql', 'host' => '127.0.0.1', 'database' => 'ayaan_testing',
            'read' => [['host' => '/tmp'], ['host' => 'localhost']],
            'write' => ['database' => 'testing'],
        ], 'pgsql');
        $this->addToAssertionCount(1);
    }

    public function test_database_url_and_query_options_cannot_override_the_safe_database_or_host(): void
    {
        foreach ([
            'postgres://test:example@127.0.0.1/ayaan_production',
            'postgres://test:example@200.97.169.230/ayaan_testing',
            'postgres://test:example@127.0.0.1/ayaan_testing?database=ayaan_production',
            'postgres://test:example@127.0.0.1/ayaan_testing?host=production.example',
            'postgres://test:example@127.0.0.1/ayaan_testing?write[database]=ayaan_production',
            'postgres://test:example@127.0.0.1/ayaan_testing?read[host]=production.example',
            'postgres://test:example@127.0.0.1/ayaan_testing?read[0][host]=127.0.0.1&read[1][host]=production.example',
            'postgres://test:example@127.0.0.1:invalid/ayaan_testing',
        ] as $url) {
            try {
                DatabaseSafetyGuard::assertSafe([
                    'driver' => 'pgsql', 'host' => '127.0.0.1', 'database' => 'ayaan_testing', 'url' => $url,
                ], 'pgsql');
                $this->fail('An unsafe effective database configuration was accepted.');
            } catch (RuntimeException $exception) {
                $this->assertStringContainsString('Safety Guard:', $exception->getMessage());
                $this->assertStringNotContainsString('test:example', $exception->getMessage());
            }
        }
    }

    public function test_safety_guard_runs_before_refresh_database_can_mutate_the_database(): void
    {
        $previousContainer = Container::getInstance();
        $previousFacadeApplication = Facade::getFacadeApplication();

        $harness = new class('placeholderTest') extends \Tests\TestCase {
            use RefreshDatabase;

            public bool $databaseRefreshAttempted = false;

            public function createApplication()
            {
                $app = new Application;
                $app->instance('config', new Repository([
                    'database' => [
                        'default' => 'pgsql',
                        'connections' => [
                            'pgsql' => ['driver' => 'pgsql', 'host' => '127.0.0.1', 'database' => 'ayaan_production'],
                        ],
                    ],
                ]));
                $app->instance('events', new Dispatcher($app));
                Facade::setFacadeApplication($app);

                return $app;
            }

            public function refreshDatabase()
            {
                $this->databaseRefreshAttempted = true;
            }

            public function initializeForSafetyCheck(): void
            {
                parent::setUp();
            }

            public function placeholderTest(): void {}
        };

        try {
            $harness->initializeForSafetyCheck();
            $this->fail('The unsafe test database must be rejected during application initialization.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Safety Guard:', $exception->getMessage());
            $this->assertFalse($harness->databaseRefreshAttempted, 'Database traits must not run before the safety guard.');
        } finally {
            Facade::clearResolvedInstances();
            Facade::setFacadeApplication($previousFacadeApplication);
            Container::setInstance($previousContainer);
        }
    }
}
