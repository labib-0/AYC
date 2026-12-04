<?php

namespace App\Console\Commands;

use App\Models\Address;
use App\Models\AdminInventoryAdjustment;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderEmailDispatch;
use App\Models\OrderIdempotencyKey;
use App\Models\OrderItem;
use App\Models\OrderRefund;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Quote;
use App\Models\User;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class CompleteOrderCleanupCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'ayc:complete-order-cleanup
                            {--batch-id= : Unique cleanup batch identifier}
                            {--dry-run : Simulate cleanup and inventory restoration without mutating database}
                            {--execute : Execute full inventory restoration and complete order cleanup}';

    /**
     * Console command aliases.
     *
     * @var array<int, string>
     */
    protected $aliases = [
        'ayaan:cleanup-test-orders',
    ];

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Performs complete order cleanup, reconciles physical inventory from outstanding deductions, removes order documents, and verifies customer account integrity.';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        if (app()->environment('production') && !$this->option('dry-run')) {
            $this->error('SAFETY ABORT: destructive order cleanup cannot execute directly in production without explicit non-production isolation.');
            return self::FAILURE;
        }

        $isDryRun = (bool) $this->option('dry-run');
        $isExecute = (bool) $this->option('execute');

        if (!$isDryRun && !$isExecute) {
            $this->error('Operation mode required. Pass either --dry-run to inspect or --execute to perform cleanup.');
            $this->line('Example: php artisan ayc:complete-order-cleanup --dry-run');
            $this->line('Example: php artisan ayc:complete-order-cleanup --execute');
            return self::FAILURE;
        }

        $batchId = (string) ($this->option('batch-id') ?: 'CLEANUP_BATCH_' . date('Ymd_His') . '_' . substr(md5(uniqid('', true)), 0, 7));

        $lock = Cache::lock('ayc_complete_order_cleanup_lock', 300);
        if (!$lock->get()) {
            $this->error('Another cleanup execution is already holding the exclusive lock. Aborting to prevent concurrent mutations.');
            return self::FAILURE;
        }

        try {
            return $this->executeCleanupPipeline($isDryRun, $isExecute, $batchId);
        } finally {
            optional($lock)->release();
        }
    }

    protected function executeCleanupPipeline(bool $isDryRun, bool $isExecute, string $batchId): int
    {

        $this->info('================================================================');
        $this->info('  AYAAN CLOTHING (AYC) — COMPLETE ORDER CLEANUP & INVENTORY RECONCILIATION');
        $this->info('  Batch ID: ' . $batchId);
        $this->info('  Mode:     ' . ($isExecute ? 'EXECUTE (MUTATIONS ENABLED)' : 'DRY-RUN (SIMULATION ONLY)'));
        $this->info('================================================================');

        $dbConnection = config('database.default');
        $dbName = config("database.connections.{$dbConnection}.database");
        $this->line("Target Database: <comment>{$dbName}</comment> (Connection: {$dbConnection})");

        // 1. Super Admin Validation
        $superAdmin = User::withTrashed()
            ->where('role', User::ROLE_ADMIN)
            ->where('is_super_admin', true)
            ->first();

        if (!$superAdmin) {
            $this->error('FATAL: Super Administrator account (is_super_admin=true) not found. Aborting.');
            return self::FAILURE;
        }

        $this->info("Super Admin Identified: [ID: {$superAdmin->id}] {$superAdmin->name} <{$superAdmin->email}>");

        // 2. Initial Census
        $census = $this->gatherCensus();
        $this->table(['Operational Entity', 'Live Database Count'], [
            ['Total Orders', $census['orders_total']],
            ['Orders with Decremented Stock', $census['orders_decremented']],
            ['Order Items', $census['order_items']],
            ['Order Payments', $census['payments']],
            ['Order Refunds', $census['refunds']],
            ['Order Status Events', $census['status_events']],
            ['Order Email Dispatches', $census['email_dispatches']],
            ['Order Idempotency Keys', $census['idempotency_keys']],
            ['Order-Linked Notifications', $census['order_notifications']],
            ['Customer Accounts (Preserved)', $census['customers_total']],
            ['Administrator Accounts (Preserved)', $census['admins_total']],
            ['Product Catalog (Products Preserved)', $census['products_total']],
            ['Total Sellable Stock Units', $census['total_inventory_quantity']],
        ]);

        // 3. Identify Orders Requiring Inventory Restoration
        $allOrders = Order::with('items')->orderBy('id', 'asc')->get();
        $ordersToRestore = [];
        $totalUnitsToRestore = 0;
        $orderAuditTable = [];

        foreach ($allOrders as $order) {
            $details = is_array($order->payment_details) ? $order->payment_details : (json_decode($order->payment_details, true) ?: []);
            $isDecremented = !empty($details['inventory_decremented']);
            $isRestored = !empty($details['inventory_restored']);
            $isPartiallyRestored = !empty($details['inventory_partially_restored']);
            $restoredIds = $details['restored_item_ids'] ?? [];

            $requiresRestoration = false;
            $unitsToRestoreForOrder = 0;
            $orderEligibleItems = [];

            if ($isDecremented && !$isRestored) {
                foreach ($order->items as $item) {
                    if (in_array($item->id, $restoredIds, true)) {
                        continue; // Already restored item
                    }
                    $requiresRestoration = true;
                    $unitsToRestoreForOrder += (int) $item->quantity;
                    $orderEligibleItems[] = [
                        'item_id' => $item->id,
                        'product_id' => $item->product_id,
                        'variant_id' => $item->product_variant_id,
                        'product_name' => $item->product_name,
                        'quantity' => (int) $item->quantity,
                    ];
                }
            }

            if ($requiresRestoration) {
                $ordersToRestore[] = [
                    'order' => $order,
                    'units' => $unitsToRestoreForOrder,
                    'items' => $orderEligibleItems,
                ];
                $totalUnitsToRestore += $unitsToRestoreForOrder;
            }

            $orderAuditTable[] = [
                'ID' => $order->id,
                'Order Number' => $order->order_number,
                'Status' => $order->status,
                'Payment Status' => $order->payment_status,
                'Fulfillment' => $order->fulfillment_status,
                'Decremented' => $isDecremented ? 'Yes' : 'No',
                'Restored' => $isRestored ? 'Yes' : ($isPartiallyRestored ? 'Partial' : 'No'),
                'Stock to Restore' => $unitsToRestoreForOrder,
            ];
        }

        $this->info("\n--- PHASE 1 & 2: INVENTORY RESTORATION AUDIT ---");
        $this->table(['ID', 'Order Number', 'Status', 'Payment Status', 'Fulfillment', 'Decremented', 'Restored', 'Restock Qty'], $orderAuditTable);
        $this->info("Total Orders Found: <comment>{$allOrders->count()}</comment>");
        $this->info("Orders Requiring Restoration: <comment>" . count($ordersToRestore) . "</comment>");
        $this->info("Total Physical Stock Units to Restore: <comment>{$totalUnitsToRestore}</comment> units");

        // 4. Physical Document Census
        $docStats = $this->gatherDocumentStats();
        $this->info("\n--- ORDER-GENERATED DOCUMENTS CENSUS ---");
        $this->line("Cached order document directories: {$docStats['order_doc_dirs']}");
        $this->line("Payment receipts files (public):    {$docStats['receipt_files']}");

        if ($isDryRun) {
            $this->warn("\n[DRY RUN COMPLETE] Simulated audit passed with zero mutations.");
            $this->line("Run with --execute to perform physical inventory restoration and complete order cleanup.");
            return self::SUCCESS;
        }

        // 5. EXECUTION PHASE
        $this->info("\n--- BEGINNING ATOMIC RESTORATION & CLEANUP EXECUTION ---");

        DB::beginTransaction();
        try {
            // Step 5.1: Restore Physical Inventory on Decremented Orders
            $this->line("\n[Step 1/4] Restoring Physical Inventory on Decremented Orders...");
            $restoredCount = 0;
            $restoredUnitsVerified = 0;
            $affectedProductIds = [];

            foreach ($ordersToRestore as $entry) {
                /** @var Order $order */
                $order = $entry['order'];
                $order->refresh();

                $auditReason = "Administrative complete order cleanup — inventory restoration [Batch: {$batchId}]";
                $restored = $order->restoreInventory($superAdmin->id, $auditReason, isDeliveredReturn: true);

                if (!$restored) {
                    throw new \RuntimeException("FATAL: Failed to restore inventory on Order #{$order->order_number} (ID: {$order->id})");
                }

                $restoredCount++;
                foreach ($entry['items'] as $itemInfo) {
                    $restoredUnitsVerified += $itemInfo['quantity'];
                    $affectedProductIds[] = $itemInfo['product_id'];
                }

                $this->line(" [✔] Restored {$entry['units']} units on Order #{$order->order_number}");
            }

            $this->info("Successfully restored inventory for {$restoredCount} orders ({$restoredUnitsVerified} units).");

            // Step 5.2: Invalidate Product Caches for Restored Items
            foreach (array_unique($affectedProductIds) as $pId) {
                $p = Product::find($pId);
                if ($p) {
                    CatalogCacheService::invalidateProduct($p);
                }
            }

            // Step 5.3: Remove Order-Generated Files on Disk
            $this->line("\n[Step 2/4] Cleaning Up Customer Order Documents on Disk...");
            $this->cleanupDocumentFiles();
            $this->line(" [✔] Order document directories and payment receipts cleaned up from active storage.");

            // Step 5.4: Delete Orders and all Child Dependencies
            $this->line("\n[Step 3/4] Removing Orders & Dependent Records from Database...");

            $orderIds = $allOrders->pluck('id')->all();

            if (!empty($orderIds)) {
                if (Schema::hasTable('order_email_dispatches')) {
                    $deletedDispatches = DB::table('order_email_dispatches')->whereIn('order_id', $orderIds)->delete();
                    $this->line(" [✔] Deleted {$deletedDispatches} order email dispatches");
                }

                if (Schema::hasTable('order_idempotency_keys')) {
                    $deletedKeys = DB::table('order_idempotency_keys')->whereIn('order_id', $orderIds)->delete();
                    $this->line(" [✔] Deleted {$deletedKeys} order idempotency keys");
                }

                if (Schema::hasTable('order_status_events')) {
                    $deletedEvents = DB::table('order_status_events')->whereIn('order_id', $orderIds)->delete();
                    $this->line(" [✔] Deleted {$deletedEvents} order status events");
                }

                if (Schema::hasTable('order_refunds')) {
                    $deletedRefunds = DB::table('order_refunds')->whereIn('order_id', $orderIds)->delete();
                    $this->line(" [✔] Deleted {$deletedRefunds} order refunds");
                }

                if (Schema::hasTable('payments')) {
                    $deletedPayments = DB::table('payments')->whereIn('order_id', $orderIds)->delete();
                    $this->line(" [✔] Deleted {$deletedPayments} payments");
                }

                if (Schema::hasTable('order_items')) {
                    $deletedItems = DB::table('order_items')->whereIn('order_id', $orderIds)->delete();
                    $this->line(" [✔] Deleted {$deletedItems} order items");
                }

                // Nullify any quotation reference to converted order
                if (Schema::hasTable('quotations')) {
                    DB::table('quotations')->whereIn('converted_order_id', $orderIds)->update(['converted_order_id' => null]);
                }

                $deletedOrders = DB::table('orders')->whereIn('id', $orderIds)->delete();
                $this->line(" [✔] Deleted {$deletedOrders} operational orders");
            }

            if (Schema::hasTable('notifications')) {
                $deletedNotifications = DB::table('notifications')
                    ->whereIn('type', [
                        'App\\Notifications\\OrderLifecycleNotification',
                        'App\\Notifications\\PaymentProofReceivedNotification',
                        'App\\Notifications\\PaymentRejectedNotification',
                    ])
                    ->delete();
                $this->line(" [✔] Deleted {$deletedNotifications} order-related notifications");
            }

            // Step 5.5: Assert Invariants & Customer Account Integrity
            $this->line("\n[Step 4/4] Verifying Post-Cleanup System State & Invariants...");
            $postCensus = $this->gatherCensus();

            $this->table(['Operational Entity', 'Pre-Cleanup', 'Post-Cleanup', 'Expected State'], [
                ['Total Orders', $census['orders_total'], $postCensus['orders_total'], '0'],
                ['Order Items', $census['order_items'], $postCensus['order_items'], '0'],
                ['Payments', $census['payments'], $postCensus['payments'], '0'],
                ['Order Refunds', $census['refunds'], $postCensus['refunds'], '0'],
                ['Status Events', $census['status_events'], $postCensus['status_events'], '0'],
                ['Email Dispatches', $census['email_dispatches'], $postCensus['email_dispatches'], '0'],
                ['Order Notifications', $census['order_notifications'], $postCensus['order_notifications'], '0'],
                ['Customer Accounts', $census['customers_total'], $postCensus['customers_total'], (string) $census['customers_total']],
                ['Admin Accounts', $census['admins_total'], $postCensus['admins_total'], (string) $census['admins_total']],
                ['Product Catalog', $census['products_total'], $postCensus['products_total'], (string) $census['products_total']],
                ['Inventory Stock', $census['total_inventory_quantity'], $postCensus['total_inventory_quantity'], (string) ($census['total_inventory_quantity'] + $totalUnitsToRestore)],
            ]);

            if ($postCensus['orders_total'] !== 0) {
                throw new \RuntimeException("INVARIANT VIOLATION: Orders count ({$postCensus['orders_total']}) is not 0.");
            }
            if ($postCensus['order_items'] !== 0) {
                throw new \RuntimeException("INVARIANT VIOLATION: Order items count ({$postCensus['order_items']}) is not 0.");
            }
            if ($postCensus['customers_total'] !== $census['customers_total']) {
                throw new \RuntimeException("CRITICAL SAFETY VIOLATION: Customer accounts were altered! Expected {$census['customers_total']}, found {$postCensus['customers_total']}");
            }
            if ($postCensus['admins_total'] !== $census['admins_total']) {
                throw new \RuntimeException("CRITICAL SAFETY VIOLATION: Admin accounts were altered! Expected {$census['admins_total']}, found {$postCensus['admins_total']}");
            }

            DB::commit();
            $this->info("\n================================================================");
            $this->info("✔ [CLEANUP SUCCESSFUL] All operational orders cleaned up.");
            $this->info("  Batch ID: {$batchId}");
            $this->info("  Total Orders Deleted: {$allOrders->count()}");
            $this->info("  Total Inventory Units Restored: {$totalUnitsToRestore}");
            $this->info("  Customer Accounts Intact: {$postCensus['customers_total']}");
            $this->info("================================================================");

            return self::SUCCESS;
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error("\n✖ FATAL ERROR: Cleanup transaction failed and was rolled back!");
            $this->error($e->getMessage());
            $this->error($e->getTraceAsString());
            return self::FAILURE;
        }
    }

    /**
     * Gathers database census for validation.
     */
    protected function gatherCensus(): array
    {
        return [
            'orders_total'              => Schema::hasTable('orders') ? DB::table('orders')->count() : 0,
            'orders_decremented'        => Schema::hasTable('orders')
                ? DB::table('orders')->whereRaw("payment_details->>'inventory_decremented' = 'true'")->count()
                : 0,
            'order_items'               => Schema::hasTable('order_items') ? DB::table('order_items')->count() : 0,
            'payments'                  => Schema::hasTable('payments') ? DB::table('payments')->count() : 0,
            'refunds'                   => Schema::hasTable('order_refunds') ? DB::table('order_refunds')->count() : 0,
            'status_events'             => Schema::hasTable('order_status_events') ? DB::table('order_status_events')->count() : 0,
            'email_dispatches'          => Schema::hasTable('order_email_dispatches') ? DB::table('order_email_dispatches')->count() : 0,
            'idempotency_keys'          => Schema::hasTable('order_idempotency_keys') ? DB::table('order_idempotency_keys')->count() : 0,
            'order_notifications'       => Schema::hasTable('notifications')
                ? DB::table('notifications')->whereIn('type', [
                    'App\\Notifications\\OrderLifecycleNotification',
                    'App\\Notifications\\PaymentProofReceivedNotification',
                    'App\\Notifications\\PaymentRejectedNotification',
                ])->count()
                : 0,
            'customers_total'           => DB::table('users')->where('role', User::ROLE_CUSTOMER)->count(),
            'admins_total'              => DB::table('users')->where('role', User::ROLE_ADMIN)->count(),
            'products_total'            => DB::table('products')->count(),
            'total_inventory_quantity'  => (int) (Schema::hasTable('inventories') ? DB::table('inventories')->sum('quantity') : 0),
        ];
    }

    /**
     * Gathers document directory and file counts.
     */
    protected function gatherDocumentStats(): array
    {
        $docDirCount = 0;
        $docCachePath = storage_path('app/private/documents_cache');
        if (File::isDirectory($docCachePath)) {
            $dirs = File::directories($docCachePath);
            foreach ($dirs as $dir) {
                if (preg_match('/\/order_\d+$/', $dir)) {
                    $docDirCount++;
                }
            }
        }

        $receiptFilesCount = 0;
        $receiptPath = storage_path('app/public/order-receipts');
        if (File::isDirectory($receiptPath)) {
            $files = File::allFiles($receiptPath);
            $receiptFilesCount = count($files);
        }

        return [
            'order_doc_dirs' => $docDirCount,
            'receipt_files'  => $receiptFilesCount,
        ];
    }

    /**
     * Cleans up customer-visible order documents from active storage.
     */
    protected function cleanupDocumentFiles(): void
    {
        // 1. Remove cached order document PDFs under private/documents_cache/order_*
        $docCachePath = storage_path('app/private/documents_cache');
        if (File::isDirectory($docCachePath)) {
            $dirs = File::directories($docCachePath);
            foreach ($dirs as $dir) {
                if (preg_match('/\/order_\d+$/', $dir)) {
                    File::deleteDirectory($dir);
                }
            }
        }

        // 2. Remove payment receipts under public/order-receipts
        $receiptPath = storage_path('app/public/order-receipts');
        if (File::isDirectory($receiptPath)) {
            File::cleanDirectory($receiptPath);
        }
    }
}
