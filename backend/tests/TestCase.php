<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Tests\Support\DatabaseSafetyGuard;

abstract class TestCase extends BaseTestCase
{
    protected function refreshApplication()
    {
        parent::refreshApplication();

        // Laravel starts parallel-test callbacks and database traits after this
        // method returns. Validate the resolved URL before any migration can run.
        $connection = (string) $this->app['config']->get('database.default');
        DatabaseSafetyGuard::assertSafe(
            $this->app['config']->get("database.connections.{$connection}", []),
            $connection
        );
    }
}
