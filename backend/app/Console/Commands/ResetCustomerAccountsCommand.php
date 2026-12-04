<?php

namespace App\Console\Commands;

use App\Services\Auth\CustomerAccountResetService;
use Illuminate\Console\Command;

class ResetCustomerAccountsCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'app:reset-customer-accounts
                            {--dry-run : Audit and preview customer accounts without modifying the database}
                            {--force : Confirm execution of the transactional customer account reset}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Controlled, transactional reset of customer accounts & auth tokens while preserving admins and commercial records';

    public function handle(CustomerAccountResetService $resetService): int
    {
        if (app()->environment('production') && !$this->option('dry-run')) {
            $this->error('SAFETY ABORT: customer account reset cannot execute destructive changes in production.');
            return self::FAILURE;
        }

        $dryRun = (bool) $this->option('dry-run');
        $force = (bool) $this->option('force');

        if (! $dryRun && ! $force) {
            $this->error('Safety guard: pass --dry-run to preview inventory, or --force to execute the customer account reset.');
            return self::FAILURE;
        }

        $result = $resetService->resetAllCustomerAccounts($dryRun);
        $pre = $result['pre_inventory'];
        $sum = $result['summary'];
        $post = $result['post_inventory'];

        $this->info($dryRun ? '=== CUSTOMER ACCOUNT RESET (DRY RUN INVENTORY) ===' : '=== CUSTOMER ACCOUNT RESET EXECUTED ===');
        $this->line('Admins preserved (total/super/regular): '
            . $pre['admins_preserved']['total_admins'] . ' / '
            . $pre['admins_preserved']['super_admins'] . ' / '
            . $pre['admins_preserved']['regular_admins']);
        $this->line('Customers before (total/active/inactive/suspended/trashed/archived): '
            . $pre['customers']['total'] . ' / '
            . $pre['customers']['active'] . ' / '
            . $pre['customers']['inactive'] . ' / '
            . $pre['customers']['suspended'] . ' / '
            . $pre['customers']['soft_deleted'] . ' / '
            . $pre['customers']['already_archived']);
        $this->line('Preserved business records (orders/payments/quotes/quotations): '
            . $pre['preserved_business_records']['orders'] . ' / '
            . $pre['preserved_business_records']['payments'] . ' / '
            . $pre['preserved_business_records']['quotes'] . ' / '
            . $pre['preserved_business_records']['quotations']);

        if (! $dryRun) {
            $this->line("Processed outcomes -> archived: {$sum['archived_count']}, force-deleted: {$sum['deleted_count']}, already-archived: {$sum['already_archived_count']}");
            $this->line('Post-reset active customers remaining: ' . $post['customers']['active']);
            $this->line('Post-reset admins remaining: ' . $post['admins_preserved']['total_admins']);
        }

        return self::SUCCESS;
    }
}
