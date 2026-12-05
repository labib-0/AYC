<?php

use Illuminate\Support\Facades\Schedule;

/*
|--------------------------------------------------------------------------
| Console Routes & Scheduled Tasks
|--------------------------------------------------------------------------
*/

// Daily quotation expiration check
Schedule::command('quotes:expire')
    ->dailyAt('00:05')
    ->name('expire-past-due-quotations')
    ->withoutOverlapping();

// Hourly coupon status synchronization
Schedule::command('coupons:sync-expired')
    ->hourly()
    ->name('sync-expired-coupons')
    ->withoutOverlapping();

// Daily temporary files cleanup (older than 24 hours)
Schedule::command('temp-files:cleanup')
    ->dailyAt('02:00')
    ->name('cleanup-temporary-files')
    ->withoutOverlapping();

// Weekly MaxMind GeoIP database update and validation (Wednesday at 03:00 UTC)
Schedule::command('geoip:update')
    ->weeklyOn(3, '03:00')
    ->name('update-maxmind-geoip-db')
    ->withoutOverlapping();

// Periodic evaluation of scheduled CMS publication and expiration
Schedule::command('pages:sync-scheduled')
    ->everyMinute()
    ->name('sync-scheduled-cms-pages')
    ->withoutOverlapping();

// Daily pruning of old failed queue jobs (retain 7 days for incident forensics)
Schedule::command('queue:prune-failed --hours=168')
    ->dailyAt('02:30')
    ->name('prune-failed-queue-jobs')
    ->withoutOverlapping();

Schedule::command('products:expire')
    ->everyMinute()
    ->name('expire-scheduled-products')
    ->withoutOverlapping(10)
    ->onOneServer();

Schedule::command('products:purge-trash')
    ->dailyAt('02:10')
    ->timezone(\App\Models\Product::DELETION_TIMEZONE)
    ->name('purge-expired-product-trash')
    ->withoutOverlapping(60)
    ->onOneServer();


