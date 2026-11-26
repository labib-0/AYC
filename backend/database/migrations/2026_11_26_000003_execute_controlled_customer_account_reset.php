<?php

use App\Services\Auth\CustomerAccountResetService;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Execute the controlled, idempotent one-time reset of customer accounts during
     * authorized deployment while preserving all admins, orders, payments, RFQs, and invoices.
     */
    public function up(): void
    {
        app(CustomerAccountResetService::class)->resetAllCustomerAccounts(dryRun: false);
    }

    /**
     * Customer resets are intentionally irreversible at the authentication layer.
     */
    public function down(): void
    {
        // Intentionally empty: customer credentials/sessions cleared by reset cannot be resurrected.
    }
};
