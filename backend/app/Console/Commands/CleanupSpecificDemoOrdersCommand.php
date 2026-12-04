<?php

namespace App\Console\Commands;

use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use App\Services\Cache\CatalogCacheService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class CleanupSpecificDemoOrdersCommand extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'ayaan:cleanup-specific-demo-orders
        {--order-number=* : Exact order reference(s) to permanently delete (character-for-character match)}
        {--customer-id= : Target customer user ID owning the orders}
        {--customer-email= : Target customer email owning the orders}
        {--preserve-order-number=* : Exact order reference(s) that MUST remain completely untouched}
        {--dry-run : Audit targets, inventory reconciliation, and documents without mutating data}
        {--execute : Execute atomic cleanup (inventory reconciliation, file deletion, and DB removal)}
        {--batch-id= : Optional custom audit batch identifier}';

    /**
     * The console command description.
     */
    protected $description = 'Safely delete explicitly listed demo orders for a verified customer with accurate idempotent inventory reconciliation and scoped document cleanup.';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        if (app()->environment('production') && !$this->option('dry-run')) {
            $this->error('SAFETY ABORT: demo order deletion cannot execute in production.');
            return self::FAILURE;
        }

        $isDryRunOption = (bool) $this->option('dry-run');
        $isExecute = (bool) $this->option('execute');

        if ($isDryRunOption && $isExecute) {
            $this->error('Cannot pass both --dry-run and --execute simultaneously.');
            return self::FAILURE;
        }

        $isDryRun = !$isExecute;
        $batchId = $this->option('batch-id') ?: ('SPEC_CLEANUP_' . now()->format('Ymd_His') . '_' . Str::lower(Str::random(6)));

        $targetOrderNumbers = $this->parseOrderNumbers((array) $this->option('order-number'));
        $preserveOrderNumbers = $this->parseOrderNumbers((array) $this->option('preserve-order-number'));

        if ($targetOrderNumbers === null || empty($targetOrderNumbers)) {
            $this->error('At least one valid exact --order-number must be supplied (wildcards are prohibited).');
            return self::FAILURE;
        }

        if ($preserveOrderNumbers === null) {
            $this->error('Invalid wildcard or empty value in --preserve-order-number.');
            return self::FAILURE;
        }

        $overlap = array_values(array_intersect($targetOrderNumbers, $preserveOrderNumbers));
        if (!empty($overlap)) {
            $this->error('SAFETY ABORT: Protected order(s) cannot be targeted for deletion: ' . implode(', ', $overlap));
            return self::FAILURE;
        }

        $targetCustomer = $this->resolveTargetCustomer();
        if (!$targetCustomer) {
            return self::FAILURE;
        }

        $superAdmin = User::where('role', User::ROLE_ADMIN)
            ->where('is_super_admin', true)
            ->whereNull('deleted_at')
            ->first()
            ?: User::where('role', User::ROLE_ADMIN)->whereNull('deleted_at')->first();

        if (!$superAdmin) {
            $this->error('FATAL: Active Administrator account not found for audit attribution. Aborting.');
            return self::FAILURE;
        }

        $lock = Cache::lock('ayaan_cleanup_specific_demo_orders_lock', 300);
        if (!$lock->get()) {
            $this->error('Another cleanup execution is already running (lock held). Aborting.');
            return self::FAILURE;
        }

        try {
            return $this->runWithLock(
                $targetCustomer,
                $superAdmin,
                $targetOrderNumbers,
                $preserveOrderNumbers,
                $isDryRun,
                $batchId
            );
        } finally {
            $lock->release();
        }
    }

    /**
     * Execute verified audit and optional deletion inside concurrency lock.
     */
    protected function runWithLock(
        User $targetCustomer,
        User $superAdmin,
        array $targetOrderNumbers,
        array $preserveOrderNumbers,
        bool $isDryRun,
        string $batchId
    ): int {
        $this->info('================================================================');
        $this->info('  AYAAN CLOTHING — TARGETED DEMO ORDER CLEANUP & AUDIT');
        $this->info("  Batch ID: {$batchId}");
        $this->info("  Mode: " . ($isDryRun ? 'DRY-RUN (READ-ONLY AUDIT)' : 'EXECUTE (TRANSACTIONAL CLEANUP)'));
        $this->info("  Verified Customer: [ID: {$targetCustomer->id}] {$targetCustomer->name} <{$targetCustomer->email}>");
        $this->info("  Executor Admin: [ID: {$superAdmin->id}] {$superAdmin->name}");
        $this->info('================================================================');

        // 1. Capture protected order baselines strictly BEFORE any operations
        $preservedBaselines = $this->capturePreservedOrderBaselines($preserveOrderNumbers);
        if ($preservedBaselines === null) {
            return self::FAILURE;
        }

        // 2. Character-by-character exact order lookup (never fuzzy matching)
        $rawMatched = Order::withTrashed()
            ->with(['items', 'payments'])
            ->whereIn('order_number', $targetOrderNumbers)
            ->orderBy('id', 'asc')
            ->get()
            ->filter(fn (Order $order) => in_array($order->order_number, $targetOrderNumbers, true))
            ->values();

        $groupedByNumber = $rawMatched->groupBy('order_number');

        // 3. Ownership and safety invariants on all matched orders
        if (!$this->validateMatchedOrders($rawMatched, $groupedByNumber, $targetCustomer)) {
            return self::FAILURE;
        }

        // 4. Reconcile exact inventory plan + build audit summary
        ['plan_rows' => $planRows, 'restore_eligible' => $restoreEligibleOrders, 'expected_units' => $expectedRestoredUnits] =
            $this->buildTargetPlan($targetOrderNumbers, $groupedByNumber);

        $this->renderAuditSummary($planRows, $preservedBaselines);

        // 5. Discover order-scoped storage artifacts & pre-cleanup census
        $preCensus = $this->gatherCensus($rawMatched);
        $scopedArtifacts = $this->collectScopedDocumentArtifacts($rawMatched);
        $this->renderArtifactPreview($scopedArtifacts, $preCensus['matching_notifications']);

        if ($isDryRun) {
            $this->warn("\n[DRY-RUN COMPLETE] Zero database records, inventory quantities, or files were modified.");
            return self::SUCCESS;
        }

        if ($rawMatched->isEmpty()) {
            $this->warn("\n[IDEMPOTENT COMPLETE] All requested order references are already absent (0 deleted, 0 stock modified).");
            return self::SUCCESS;
        }

        // 6. Execute atomic transaction
        $deletedOrderIds = $rawMatched->pluck('id')->map(fn ($id) => (int) $id)->all();
        $deletedOrderNumbers = $rawMatched->pluck('order_number')->values()->all();

        $txResult = $this->executeCleanupTransaction(
            $targetCustomer,
            $superAdmin,
            $deletedOrderIds,
            $deletedOrderNumbers,
            $restoreEligibleOrders,
            $expectedRestoredUnits,
            $preservedBaselines,
            $preCensus,
            $batchId
        );

        if ($txResult === null) {
            return self::FAILURE;
        }

        // 7. Post-commit order-scoped storage cleanup + cache invalidation + audit log
        $this->finalizePostCommitCleanup(
            $targetCustomer,
            $deletedOrderIds,
            $deletedOrderNumbers,
            $preservedBaselines,
            $scopedArtifacts,
            $txResult['affected_product_ids'],
            $txResult['restored_orders'],
            $expectedRestoredUnits,
            $batchId
        );

        return self::SUCCESS;
    }

    /**
     * Validate duplicate, ownership, and delivered-order guards before planning.
     */
    protected function validateMatchedOrders($rawMatched, $groupedByNumber, User $targetCustomer): bool
    {
        foreach ($groupedByNumber as $num => $group) {
            if ($group->count() > 1) {
                $this->error("AMBIGUITY ABORT: Multiple order records found for exact reference '{$num}'.");
                return false;
            }
        }

        foreach ($rawMatched as $order) {
            if ((int) $order->user_id !== (int) $targetCustomer->id) {
                $this->error(
                    "OWNERSHIP ABORT: Order #{$order->order_number} (ID: {$order->id}) belongs to user_id={$order->user_id}, expected user_id={$targetCustomer->id}. Zero mutations performed."
                );
                return false;
            }

            if ($order->status === 'delivered') {
                $this->error(
                    "DELIVERED GUARD ABORT: Order #{$order->order_number} (ID: {$order->id}) has status 'delivered' and cannot be deleted via targeted demo cleanup."
                );
                return false;
            }
        }

        return true;
    }

    /**
     * Build display plan and identify orders needing inventory restoration.
     *
     * @return array{plan_rows: array<int, array<int, mixed>>, restore_eligible: array<int, array<string, mixed>>, expected_units: int}
     */
    protected function buildTargetPlan(array $targetOrderNumbers, $groupedByNumber): array
    {
        $planRows = [];
        $restoreEligibleOrders = [];
        $expectedRestoredUnits = 0;

        foreach ($targetOrderNumbers as $requestedNumber) {
            /** @var Order|null $order */
            $order = $groupedByNumber->get($requestedNumber)?->first();
            if (!$order) {
                $planRows[] = ['—', $requestedNumber, 0, 0, '$0.00', '—', 'NO_CHANGE (NOT FOUND)', 'IDEMPOTENT_SKIP'];
                continue;
            }

            $plan = $this->classifyInventoryReconciliation($order);
            if ($plan['requires_restore']) {
                $restoreEligibleOrders[] = [
                    'order' => $order,
                    'expected_units' => $plan['units_to_restore'],
                    'product_ids' => $plan['product_ids'],
                ];
                $expectedRestoredUnits += $plan['units_to_restore'];
            }

            $planRows[] = [
                $order->id,
                $order->order_number,
                $order->items->count(),
                (int) $order->items->sum('quantity'),
                '$' . number_format((float) $order->total_amount, 2),
                "{$order->status} / {$order->payment_status}",
                $plan['label'] . ($plan['units_to_restore'] > 0 ? " (+{$plan['units_to_restore']} pcs)" : ''),
                $order->trashed() ? 'DELETE_TRASHED' : 'DELETE_ACTIVE',
            ];
        }

        return [
            'plan_rows' => $planRows,
            'restore_eligible' => $restoreEligibleOrders,
            'expected_units' => $expectedRestoredUnits,
        ];
    }

    /**
     * Render target and protected order tables.
     */
    protected function renderAuditSummary(array $planRows, array $preservedBaselines): void
    {
        $this->table(
            ['Order ID', 'Exact Order Number', 'Items', 'Units', 'Total', 'Status / Payment', 'Inventory Action', 'Action'],
            $planRows
        );

        if (empty($preservedBaselines)) {
            return;
        }

        $this->info('Protected Order Baselines (Verified Untouched Guarantee):');
        $this->table(
            ['Order ID', 'Order Number', 'Owner User ID', 'Items', 'Units', 'Total', 'Status / Payment'],
            array_map(fn (array $b) => [
                $b['id'],
                $b['order_number'],
                $b['user_id'],
                $b['item_count'],
                $b['qty_sum'],
                '$' . number_format($b['total_amount'], 2),
                "{$b['status']} / {$b['payment_status']}",
            ], $preservedBaselines)
        );
    }

    /**
     * Display scoped document directories, receipt paths, and notification counts.
     */
    protected function renderArtifactPreview(array $scopedArtifacts, int $matchingNotifications): void
    {
        $this->line('Order-specific cached directories to remove: ' . count($scopedArtifacts['order_dirs']));
        foreach ($scopedArtifacts['order_dirs'] as $dir) {
            $this->line(" - {$dir}");
        }
        $this->line('Order-specific receipt files to remove: ' . count($scopedArtifacts['receipt_files']));
        foreach ($scopedArtifacts['receipt_files'] as $file) {
            $this->line(" - {$file}");
        }
        $this->line("Order-scoped notifications matching targets: {$matchingNotifications}");
    }

    /**
     * Execute inventory reconciliation and scoped DB deletions atomically.
     *
     * @return array{affected_product_ids: array<int, int>, restored_orders: int}|null
     */
    protected function executeCleanupTransaction(
        User $targetCustomer,
        User $superAdmin,
        array $deletedOrderIds,
        array $deletedOrderNumbers,
        array $restoreEligibleOrders,
        int $expectedRestoredUnits,
        array $preservedBaselines,
        array $preCensus,
        string $batchId
    ): ?array {
        $affectedProductIds = [];
        $actualRestoredOrders = 0;

        DB::beginTransaction();
        try {
            $lockedOrders = Order::withTrashed()
                ->with(['items', 'payments'])
                ->whereIn('id', $deletedOrderIds)
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            foreach ($deletedOrderIds as $targetId) {
                $lockedOrder = $lockedOrders->get($targetId);
                if (!$lockedOrder) {
                    throw new \RuntimeException("Concurrent modification: Order ID {$targetId} disappeared before lock.");
                }
                if ((int) $lockedOrder->user_id !== (int) $targetCustomer->id) {
                    throw new \RuntimeException("Ownership changed concurrently for Order ID {$targetId}.");
                }
                if ($lockedOrder->status === 'delivered') {
                    throw new \RuntimeException("Order ID {$targetId} transitioned to 'delivered' concurrently.");
                }
            }

            foreach ($restoreEligibleOrders as $entry) {
                /** @var Order $orderModel */
                $orderModel = $lockedOrders->get($entry['order']->id);
                $reason = "Targeted demo order cleanup: Order #{$orderModel->order_number} deleted, stock restored [Batch: {$batchId}]";
                $didRestore = $orderModel->restoreInventory($superAdmin->id, $reason);

                if (!$didRestore && $entry['expected_units'] > 0) {
                    throw new \RuntimeException("Failed to restore expected {$entry['expected_units']} inventory units on Order #{$orderModel->order_number}.");
                }

                if ($didRestore) {
                    $actualRestoredOrders++;
                    $affectedProductIds = array_merge($affectedProductIds, $entry['product_ids']);
                }
            }

            $this->deleteDependentOrderRows($deletedOrderIds);
            $this->deleteScopedOrderNotifications($deletedOrderIds, $deletedOrderNumbers);

            $deletedRows = DB::table('orders')->whereIn('id', $deletedOrderIds)->delete();
            if ($deletedRows !== count($deletedOrderIds)) {
                throw new \RuntimeException(
                    "Deleted row count mismatch: expected " . count($deletedOrderIds) . ", deleted {$deletedRows}."
                );
            }

            $this->assertPostDeleteInvariants($deletedOrderNumbers, $preservedBaselines, $preCensus, $expectedRestoredUnits);

            DB::commit();

            return [
                'affected_product_ids' => $affectedProductIds,
                'restored_orders' => $actualRestoredOrders,
            ];
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error("✖ FATAL ERROR: Cleanup transaction rolled back cleanly: {$e->getMessage()}");
            return null;
        }
    }

    /**
     * Delete child table rows strictly scoped to targeted order IDs.
     */
    protected function deleteDependentOrderRows(array $deletedOrderIds): void
    {
        foreach (['order_email_dispatches', 'order_idempotency_keys', 'order_status_events', 'order_refunds', 'payments', 'order_items'] as $table) {
            if (Schema::hasTable($table)) {
                DB::table($table)->whereIn('order_id', $deletedOrderIds)->delete();
            }
        }

        if (Schema::hasTable('quotations') && Schema::hasColumn('quotations', 'converted_order_id')) {
            DB::table('quotations')
                ->whereIn('converted_order_id', $deletedOrderIds)
                ->update(['converted_order_id' => null]);
        }
    }

    /**
     * Verify all deletion, protection, account, and inventory invariants before commit.
     */
    protected function assertPostDeleteInvariants(
        array $deletedOrderNumbers,
        array $preservedBaselines,
        array $preCensus,
        int $expectedRestoredUnits
    ): void {
        $remainingTargeted = DB::table('orders')->whereIn('order_number', $deletedOrderNumbers)->count();
        if ($remainingTargeted !== 0) {
            throw new \RuntimeException("Invariant failed: {$remainingTargeted} targeted order(s) still remain.");
        }

        if (!$this->verifyPreservedOrderBaselines($preservedBaselines)) {
            throw new \RuntimeException('CRITICAL INVARIANT FAILURE: Protected order baseline changed.');
        }

        $postCensus = $this->gatherCensus(collect());
        if ($postCensus['customers_total'] !== $preCensus['customers_total']) {
            throw new \RuntimeException('CRITICAL SAFETY FAILURE: Customer count altered during cleanup.');
        }
        if ($postCensus['admins_total'] !== $preCensus['admins_total']) {
            throw new \RuntimeException('CRITICAL SAFETY FAILURE: Admin count altered during cleanup.');
        }
        if ($postCensus['products_total'] !== $preCensus['products_total']) {
            throw new \RuntimeException('CRITICAL SAFETY FAILURE: Product count altered during cleanup.');
        }

        $expectedInventoryTotal = $preCensus['total_inventory_quantity'] + $expectedRestoredUnits;
        if ($postCensus['total_inventory_quantity'] !== $expectedInventoryTotal) {
            throw new \RuntimeException(
                "Inventory invariant mismatch: pre={$preCensus['total_inventory_quantity']}, expected={$expectedInventoryTotal}, actual={$postCensus['total_inventory_quantity']}."
            );
        }
    }

    /**
     * Remove scoped document artifacts, clear PDF lock keys, invalidate affected caches, and log audit event.
     */
    protected function finalizePostCommitCleanup(
        User $targetCustomer,
        array $deletedOrderIds,
        array $deletedOrderNumbers,
        array $preservedBaselines,
        array $scopedArtifacts,
        array $affectedProductIds,
        int $actualRestoredOrders,
        int $expectedRestoredUnits,
        string $batchId
    ): void {
        $removedDirs = [];
        foreach ($scopedArtifacts['order_dirs'] as $dir) {
            if (File::isDirectory($dir) && File::deleteDirectory($dir)) {
                $removedDirs[] = $dir;
            }
        }

        $removedFiles = [];
        foreach ($scopedArtifacts['receipt_files'] as $filePath) {
            if (File::isFile($filePath) && File::delete($filePath)) {
                $removedFiles[] = $filePath;
            }
        }

        foreach ($deletedOrderIds as $id) {
            foreach (['PROFORMA_INVOICE', 'OFFER_SHEET', 'ORDER_SHEET', 'ORDER_OFFER_SHEET', 'COMMERCIAL_INVOICE'] as $docType) {
                Cache::forget("pdf_lock_order_{$id}_{$docType}");
            }
        }

        foreach (array_unique($affectedProductIds) as $pId) {
            $product = Product::find($pId);
            if ($product) {
                CatalogCacheService::invalidateProduct($product);
            }
        }

        ActivityLogger::log('order.specific_demo_cleanup', $targetCustomer, [
            'batch_id' => $batchId,
            'customer_id' => $targetCustomer->id,
            'customer_email' => $targetCustomer->email,
            'deleted_order_ids' => $deletedOrderIds,
            'deleted_order_numbers' => $deletedOrderNumbers,
            'preserved_order_numbers' => array_column($preservedBaselines, 'order_number'),
            'inventory_orders_restored' => $actualRestoredOrders,
            'inventory_units_restored' => $expectedRestoredUnits,
            'removed_document_dirs' => $removedDirs,
            'removed_receipt_files' => $removedFiles,
        ]);

        $this->info("\n✔ [TARGETED CLEANUP COMPLETE]");
        $this->info("  Batch ID: {$batchId}");
        $this->info("  Deleted Orders (" . count($deletedOrderNumbers) . "): " . implode(', ', $deletedOrderNumbers));
        $this->info("  Inventory Units Restored: {$expectedRestoredUnits}");
        $this->info("  Removed Document Directories: " . count($removedDirs));
        $this->info("  Removed Receipt Files: " . count($removedFiles));
        if (!empty($preservedBaselines)) {
            $this->info("  Preserved Genuine Orders Verified: " . implode(', ', array_column($preservedBaselines, 'order_number')));
        }
    }

    /**
     * Parse exact order numbers without permitting wildcards.
     *
     * @return array<int, string>|null
     */
    protected function parseOrderNumbers(array $rawOptions): ?array
    {
        $parsed = [];
        foreach ($rawOptions as $entry) {
            foreach (explode(',', (string) $entry) as $part) {
                $trimmed = trim($part);
                if ($trimmed === '') {
                    continue;
                }
                if (strpbrk($trimmed, "*?% \t\n\r") !== false) {
                    return null;
                }
                $parsed[] = $trimmed;
            }
        }

        return array_values(array_unique($parsed));
    }

    /**
     * Resolve and strictly validate the target customer account.
     */
    protected function resolveTargetCustomer(): ?User
    {
        $customerIdOption = $this->option('customer-id');
        $customerEmailOption = $this->option('customer-email');

        if (($customerIdOption === null || $customerIdOption === '') && ($customerEmailOption === null || trim((string) $customerEmailOption) === '')) {
            $this->error('Ownership verification required: provide --customer-id and/or --customer-email.');
            return null;
        }

        $byId = null;
        if ($customerIdOption !== null && $customerIdOption !== '') {
            if (!ctype_digit((string) $customerIdOption)) {
                $this->error("Invalid --customer-id '{$customerIdOption}'.");
                return null;
            }
            $byId = User::where('id', (int) $customerIdOption)->whereNull('deleted_at')->first();
            if (!$byId) {
                $this->error("Active customer account not found for --customer-id={$customerIdOption}.");
                return null;
            }
        }

        $byEmail = null;
        if ($customerEmailOption !== null && trim((string) $customerEmailOption) !== '') {
            $normalizedEmail = User::normalizeEmail((string) $customerEmailOption);
            $emailMatches = User::whereNull('deleted_at')
                ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
                ->get();

            if ($emailMatches->count() !== 1) {
                $this->error("Customer lookup by email '{$normalizedEmail}' matched {$emailMatches->count()} active accounts (expected exactly 1).");
                return null;
            }
            $byEmail = $emailMatches->first();
        }

        if ($byId && $byEmail && (int) $byId->id !== (int) $byEmail->id) {
            $this->error("Customer conflict: --customer-id={$byId->id} and --customer-email={$byEmail->email} resolve to different users.");
            return null;
        }

        return $byId ?: $byEmail;
    }

    /**
     * Capture baselines for all protected order references before cleanup.
     *
     * @return array<int, array<string, mixed>>|null
     */
    protected function capturePreservedOrderBaselines(array $preserveOrderNumbers): ?array
    {
        if (empty($preserveOrderNumbers)) {
            return [];
        }

        $preservedOrders = Order::with(['items', 'payments', 'statusEvents'])
            ->whereIn('order_number', $preserveOrderNumbers)
            ->get()
            ->filter(fn (Order $o) => in_array($o->order_number, $preserveOrderNumbers, true))
            ->keyBy('order_number');

        $baselines = [];
        foreach ($preserveOrderNumbers as $num) {
            /** @var Order|null $order */
            $order = $preservedOrders->get($num);
            if (!$order) {
                $this->error("PROTECTED ORDER MISSING: Preserved order '{$num}' was not found among active orders. Aborting.");
                return null;
            }

            $baselines[] = [
                'id' => (int) $order->id,
                'order_number' => (string) $order->order_number,
                'user_id' => (int) $order->user_id,
                'status' => (string) $order->status,
                'payment_status' => (string) $order->payment_status,
                'total_amount' => round((float) $order->total_amount, 2),
                'item_count' => $order->items->count(),
                'qty_sum' => (int) $order->items->sum('quantity'),
                'payment_count' => $order->payments->count(),
                'event_count' => $order->statusEvents->count(),
            ];
        }

        return $baselines;
    }

    /**
     * Verify protected orders remained 100% unchanged after cleanup mutations.
     */
    protected function verifyPreservedOrderBaselines(array $baselines): bool
    {
        foreach ($baselines as $expected) {
            $actual = Order::with(['items', 'payments', 'statusEvents'])
                ->where('id', $expected['id'])
                ->whereNull('deleted_at')
                ->first();

            if (!$actual) {
                return false;
            }

            $matches = ((string) $actual->order_number === $expected['order_number'])
                && ((int) $actual->user_id === $expected['user_id'])
                && ((string) $actual->status === $expected['status'])
                && ((string) $actual->payment_status === $expected['payment_status'])
                && (round((float) $actual->total_amount, 2) === $expected['total_amount'])
                && ($actual->items->count() === $expected['item_count'])
                && ((int) $actual->items->sum('quantity') === $expected['qty_sum'])
                && ($actual->payments->count() === $expected['payment_count'])
                && ($actual->statusEvents->count() === $expected['event_count']);

            if (!$matches) {
                return false;
            }
        }

        return true;
    }

    /**
     * Classify an order's exact inventory state across Cases A/B/C/D.
     *
     * @return array{requires_restore: bool, units_to_restore: int, product_ids: array<int, int>, label: string}
     */
    protected function classifyInventoryReconciliation(Order $order): array
    {
        $details = is_array($order->payment_details)
            ? $order->payment_details
            : (json_decode((string) $order->payment_details, true) ?: []);

        $isDecremented = !empty($details['inventory_decremented']);
        $isRestored = !empty($details['inventory_restored']);

        if (!$isDecremented) {
            return [
                'requires_restore' => false,
                'units_to_restore' => 0,
                'product_ids' => [],
                'label' => 'NO_CHANGE (CASE_D_NEVER_DECREMENTED)',
            ];
        }

        if ($isRestored) {
            return [
                'requires_restore' => false,
                'units_to_restore' => 0,
                'product_ids' => [],
                'label' => 'NO_CHANGE (CASE_C_ALREADY_RESTORED)',
            ];
        }

        $alreadyRestoredItemIds = !empty($details['restored_item_ids']) && is_array($details['restored_item_ids'])
            ? $details['restored_item_ids']
            : [];

        $unitsToRestore = 0;
        $productIds = [];

        foreach ($order->items as $item) {
            $qty = (int) $item->quantity;
            if ($qty <= 0 || in_array($item->id, $alreadyRestoredItemIds, true)) {
                continue;
            }
            if (in_array($item->fulfillment_status, ['shipped', 'delivered'], true)) {
                continue;
            }
            $product = $item->product_id ? Product::find($item->product_id) : null;
            if ($product?->is_preorder) {
                continue;
            }

            $unitsToRestore += $qty;
            if ($item->product_id) {
                $productIds[] = (int) $item->product_id;
            }
        }

        return [
            'requires_restore' => true,
            'units_to_restore' => $unitsToRestore,
            'product_ids' => array_values(array_unique($productIds)),
            'label' => $unitsToRestore > 0 ? 'RESTORE_ELIGIBLE' : 'NO_CHANGE (NO_ELIGIBLE_ITEMS)',
        ];
    }

    /**
     * Collect storage paths scoped strictly to the matched target orders.
     *
     * @param \Illuminate\Support\Collection<int, Order> $orders
     * @return array{order_dirs: array<int, string>, receipt_files: array<int, string>}
     */
    protected function collectScopedDocumentArtifacts($orders): array
    {
        $orderIds = $orders->pluck('id')->map(fn ($id) => (int) $id)->all();
        $orderDirs = [];
        $candidateRelPaths = [];

        foreach ($orders as $order) {
            $dir = storage_path("app/private/documents_cache/order_{$order->id}");
            if (File::isDirectory($dir)) {
                $orderDirs[] = $dir;
            }

            if (!empty($order->payment_proof_url)) {
                $rel = $this->normalizePublicStoragePath((string) $order->payment_proof_url);
                if ($rel !== null) {
                    $candidateRelPaths[$rel] = true;
                }
            }

            foreach ($order->payments as $payment) {
                foreach ([$payment->receipt_path, $payment->receipt_url] as $rawPath) {
                    if (!empty($rawPath)) {
                        $rel = $this->normalizePublicStoragePath((string) $rawPath);
                        if ($rel !== null) {
                            $candidateRelPaths[$rel] = true;
                        }
                    }
                }
            }
        }

        $receiptFiles = [];
        if (!empty($candidateRelPaths)) {
            $publicRoot = realpath(storage_path('app/public'));
            foreach (array_keys($candidateRelPaths) as $relPath) {
                $stillReferencedElsewhere = DB::table('orders')
                    ->whereNotIn('id', $orderIds)
                    ->where('payment_proof_url', 'like', "%{$relPath}%")
                    ->exists()
                    || DB::table('payments')
                        ->whereNotIn('order_id', $orderIds)
                        ->where(function ($q) use ($relPath) {
                            $q->where('receipt_path', 'like', "%{$relPath}%")
                              ->orWhere('receipt_url', 'like', "%{$relPath}%");
                        })
                        ->exists();

                if ($stillReferencedElsewhere) {
                    continue;
                }

                $fullPath = storage_path("app/public/{$relPath}");
                $realFull = realpath($fullPath);
                if ($publicRoot && $realFull && str_starts_with($realFull, $publicRoot . DIRECTORY_SEPARATOR) && is_file($realFull)) {
                    $receiptFiles[] = $realFull;
                }
            }
        }

        return [
            'order_dirs' => $orderDirs,
            'receipt_files' => $receiptFiles,
        ];
    }

    /**
     * Safely resolve a relative path inside public storage from stored URL or path.
     */
    protected function normalizePublicStoragePath(string $rawPath): ?string
    {
        $path = parse_url(trim($rawPath), PHP_URL_PATH) ?: trim($rawPath);
        $path = ltrim($path, '/');
        if (str_starts_with($path, 'storage/')) {
            $path = substr($path, strlen('storage/'));
        }
        if ($path === '' || str_contains($path, '..') || str_contains($path, "\0")) {
            return null;
        }

        return $path;
    }

    /**
     * Gather pre/post invariants census.
     *
     * @param \Illuminate\Support\Collection<int, Order> $matchedOrders
     */
    protected function gatherCensus($matchedOrders): array
    {
        $targetIds = $matchedOrders->pluck('id')->map(fn ($id) => (int) $id)->all();
        $targetNumbers = $matchedOrders->pluck('order_number')->values()->all();

        return [
            'customers_total' => DB::table('users')->where('role', User::ROLE_CUSTOMER)->count(),
            'admins_total' => DB::table('users')->where('role', User::ROLE_ADMIN)->count(),
            'products_total' => DB::table('products')->count(),
            'total_inventory_quantity' => (int) (Schema::hasTable('inventories') ? DB::table('inventories')->sum('quantity') : 0),
            'matching_notifications' => count($this->findScopedNotificationIds($targetIds, $targetNumbers)),
        ];
    }

    /**
     * Identify exact notification IDs belonging to deleted target orders using JSON decoding.
     *
     * @return array<int, string|int>
     */
    protected function findScopedNotificationIds(array $orderIds, array $orderNumbers): array
    {
        if (!Schema::hasTable('notifications') || (empty($orderIds) && empty($orderNumbers))) {
            return [];
        }

        $matchingIds = [];
        $rows = DB::table('notifications')->get(['id', 'data']);
        foreach ($rows as $row) {
            $decoded = is_array($row->data) ? $row->data : (json_decode((string) $row->data, true) ?: []);
            $payloadOrderId = isset($decoded['order_id']) ? (int) $decoded['order_id'] : null;
            $payloadOrderNumber = isset($decoded['order_number']) ? (string) $decoded['order_number'] : null;

            if (
                ($payloadOrderId !== null && in_array($payloadOrderId, $orderIds, true))
                || ($payloadOrderNumber !== null && $payloadOrderNumber !== '' && in_array($payloadOrderNumber, $orderNumbers, true))
            ) {
                $matchingIds[] = $row->id;
            }
        }

        return $matchingIds;
    }

    /**
     * Delete only notifications explicitly bound to targeted orders.
     */
    protected function deleteScopedOrderNotifications(array $orderIds, array $orderNumbers): int
    {
        $notificationIds = $this->findScopedNotificationIds($orderIds, $orderNumbers);
        if (empty($notificationIds)) {
            return 0;
        }

        return DB::table('notifications')->whereIn('id', $notificationIds)->delete();
    }
}
