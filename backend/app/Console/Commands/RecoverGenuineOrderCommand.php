<?php

namespace App\Console\Commands;

use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use App\Services\Cache\CatalogCacheService;
use App\Services\Documents\CommercialPdfArtifactService;
use App\Services\Documents\ProductOfferSheetService;
use App\Services\Documents\ProformaInvoiceService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class RecoverGenuineOrderCommand extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'ayaan:recover-genuine-order
                            {--source-file= : Path to verified JSON recovery snapshot extracted from pre-cleanup backup}
                            {--order-id=* : Restrict recovery to specific original order ID(s)}
                            {--target-user-id= : Override target active customer user ID}
                            {--dry-run : Validate snapshot, customer mapping, conflicts, and inventory reconciliation without mutating}
                            {--execute : Execute atomic database restoration and document cache recovery}';

    /**
     * The console command description.
     */
    protected $description = 'Safely and idempotently recover specific deleted customer order(s) from a pre-cleanup backup snapshot with full inventory and commercial document reconciliation.';

    public function handle(): int
    {
        $isDryRun = (bool) $this->option('dry-run');
        $isExecute = (bool) $this->option('execute');
        $sourceFile = (string) ($this->option('source-file') ?? '');

        if (!$isDryRun && !$isExecute) {
            $this->error('Operation mode required. Pass --dry-run to audit or --execute to perform recovery.');
            return self::FAILURE;
        }

        if ($sourceFile === '' || !is_file($sourceFile)) {
            $this->error("Valid --source-file JSON snapshot path is required. Provided: '{$sourceFile}'");
            return self::FAILURE;
        }

        $lock = Cache::lock('ayaan_recover_genuine_order_lock', 300);
        if (!$lock->get()) {
            $this->error('Another genuine order recovery process holds the exclusive lock. Aborting.');
            return self::FAILURE;
        }

        try {
            return $this->runRecovery($sourceFile, $isDryRun);
        } finally {
            optional($lock)->release();
        }
    }

    protected function runRecovery(string $sourceFile, bool $isDryRun): int
    {
        $raw = file_get_contents($sourceFile);
        $snapshot = json_decode((string) $raw, true);

        if (!is_array($snapshot) || empty($snapshot['orders']) || !is_array($snapshot['orders'])) {
            $this->error('Invalid snapshot JSON structure: non-empty "orders" array is required.');
            return self::FAILURE;
        }

        $opId = 'RECOVER_OP_' . date('Ymd_His') . '_' . substr(md5(uniqid('', true)), 0, 7);

        $superAdmin = User::withTrashed()
            ->where('role', User::ROLE_ADMIN)
            ->where('is_super_admin', true)
            ->first();

        if (!$superAdmin) {
            $this->error('FATAL: Super Administrator account not found.');
            return self::FAILURE;
        }

        $filterOrderIds = array_map('intval', array_filter((array) $this->option('order-id')));
        $targetUserId = $this->option('target-user-id')
            ? (int) $this->option('target-user-id')
            : (int) ($snapshot['target_user_id'] ?? 0);

        if ($targetUserId <= 0) {
            $this->error('Target active customer ID (--target-user-id or snapshot.target_user_id) is required.');
            return self::FAILURE;
        }

        $targetCustomer = User::where('id', $targetUserId)->whereNull('deleted_at')->first();
        if (!$targetCustomer || $targetCustomer->role !== User::ROLE_CUSTOMER) {
            $this->error("Target customer ID {$targetUserId} is not an active customer account.");
            return self::FAILURE;
        }

        if (!empty($snapshot['expected_customer_email'])) {
            $expectedEmail = User::normalizeEmail((string) $snapshot['expected_customer_email']);
            $actualEmail = User::normalizeEmail((string) $targetCustomer->email);
            if ($expectedEmail !== $actualEmail) {
                $this->error("Customer email mismatch: snapshot expects '{$expectedEmail}', target account holds '{$actualEmail}'.");
                return self::FAILURE;
            }
        }

        $ordersToProcess = array_values(array_filter(
            $snapshot['orders'],
            fn(array $o) => empty($filterOrderIds) || in_array((int) ($o['id'] ?? 0), $filterOrderIds, true)
        ));

        if (empty($ordersToProcess)) {
            $this->error('No matching orders selected in snapshot after --order-id filter.');
            return self::FAILURE;
        }

        $itemsByOrder = collect($snapshot['order_items'] ?? [])->groupBy('order_id');
        $paymentsByOrder = collect($snapshot['payments'] ?? [])->groupBy('order_id');
        $eventsByOrder = collect($snapshot['order_status_events'] ?? [])->groupBy('order_id');
        $dispatchesByOrder = collect($snapshot['order_email_dispatches'] ?? [])->groupBy('order_id');

        $planRows = [];
        $oldUserId = isset($snapshot['old_user_id']) ? (int) $snapshot['old_user_id'] : null;

        // Pre-recovery conflict and product integrity audit
        foreach ($ordersToProcess as $orderRow) {
            $origId = (int) ($orderRow['id'] ?? 0);
            $orderNum = (string) ($orderRow['order_number'] ?? '');
            $orderItems = $itemsByOrder->get($origId, collect())->all();

            if ($origId <= 0 || $orderNum === '' || empty($orderItems)) {
                $this->error("Order #{$origId} ('{$orderNum}') lacks valid ID, reference, or line items.");
                return self::FAILURE;
            }

            $existingById = DB::table('orders')->where('id', $origId)->first();
            $existingByNumber = DB::table('orders')->where('order_number', $orderNum)->first();

            $stateLabel = 'RESTORE';
            if ($existingById || $existingByNumber) {
                $existing = $existingById ?: $existingByNumber;
                $matchesIdentity = ((int) $existing->id === $origId)
                    && ($existing->order_number === $orderNum)
                    && ((int) $existing->user_id === $targetCustomer->id)
                    && (round((float) $existing->total_amount, 2) === round((float) $orderRow['total_amount'], 2));

                if (!$matchesIdentity) {
                    $this->error("CONFLICT: Order ID {$origId} / '{$orderNum}' collides with an unrelated order (existing ID {$existing->id}, ref '{$existing->order_number}', user {$existing->user_id}). Aborting safely.");
                    return self::FAILURE;
                }
                $stateLabel = 'ALREADY_RESTORED (IDEMPOTENT SKIP)';
            }

            foreach ($orderItems as $itemRow) {
                $pId = $itemRow['product_id'] ?? null;
                if ($pId) {
                    $prod = Product::where('id', (int) $pId)->whereNull('deleted_at')->first();
                    if (!$prod) {
                        $this->error("Product conflict: Order {$orderNum} references missing or soft-deleted Product ID {$pId}.");
                        return self::FAILURE;
                    }
                }
                $vId = $itemRow['product_variant_id'] ?? null;
                if ($vId) {
                    $var = ProductVariant::where('id', (int) $vId)->whereNull('deleted_at')->first();
                    if (!$var) {
                        $this->error("Variant conflict: Order {$orderNum} references missing or soft-deleted Variant ID {$vId}.");
                        return self::FAILURE;
                    }
                }
            }

            $pd = is_array($orderRow['payment_details'] ?? null)
                ? $orderRow['payment_details']
                : (json_decode((string) ($orderRow['payment_details'] ?? ''), true) ?: []);
            $needsDeduct = !empty($pd['inventory_decremented']) && empty($pd['inventory_restored']);

            $planRows[] = [
                $origId,
                $orderNum,
                count($orderItems),
                '$' . number_format((float) $orderRow['total_amount'], 2),
                "{$orderRow['status']} / {$orderRow['payment_status']}",
                $needsDeduct ? 'REAPPLY DEDUCTION' : '0 CHANGE (NEVER DECREMENTED)',
                $stateLabel,
            ];
        }

        $this->info('================================================================');
        $this->info('  AYAAN CLOTHING — GENUINE CUSTOMER ORDER RECOVERY PLAN');
        $this->info("  Operation ID: {$opId}");
        $this->info("  Target Customer: [{$targetCustomer->id}] {$targetCustomer->name} <{$targetCustomer->email}>");
        $this->info('  Mode: ' . ($isDryRun ? 'DRY-RUN (AUDIT ONLY)' : 'EXECUTE (TRANSACTIONAL RESTORE)'));
        $this->info('================================================================');
        $this->table(
            ['Orig ID', 'Order Number', 'Items', 'Total', 'Status / Payment', 'Inventory Action', 'Action'],
            $planRows
        );

        if ($isDryRun) {
            $this->warn('[DRY RUN COMPLETE] Conflict checks and inventory reconciliation passed with zero mutations.');
            return self::SUCCESS;
        }

        $orderCols = array_flip(Schema::getColumnListing('orders'));
        $itemCols = array_flip(Schema::getColumnListing('order_items'));
        $paymentCols = array_flip(Schema::getColumnListing('payments'));
        $eventCols = array_flip(Schema::getColumnListing('order_status_events'));
        $dispatchCols = Schema::hasTable('order_email_dispatches') ? array_flip(Schema::getColumnListing('order_email_dispatches')) : [];

        $restoredIds = [];
        $skippedIds = [];

        DB::beginTransaction();
        try {
            Order::withoutEvents(function () use (
                $ordersToProcess,
                $itemsByOrder,
                $paymentsByOrder,
                $eventsByOrder,
                $dispatchesByOrder,
                $targetCustomer,
                $oldUserId,
                $superAdmin,
                $opId,
                $orderCols,
                $itemCols,
                $paymentCols,
                $eventCols,
                $dispatchCols,
                &$restoredIds,
                &$skippedIds
            ) {
                foreach ($ordersToProcess as $orderRow) {
                    $origId = (int) $orderRow['id'];
                    $orderNum = (string) $orderRow['order_number'];

                    if (DB::table('orders')->where('id', $origId)->exists()) {
                        $skippedIds[] = $origId;
                        continue;
                    }

                    $pd = is_array($orderRow['payment_details'] ?? null)
                        ? $orderRow['payment_details']
                        : (json_decode((string) ($orderRow['payment_details'] ?? ''), true) ?: []);
                    $needsStockDeduction = !empty($pd['inventory_decremented']) && empty($pd['inventory_restored']);

                    $insertOrder = array_intersect_key($orderRow, $orderCols);
                    $insertOrder['user_id'] = $targetCustomer->id;
                    $insertOrder = $this->encodeJsonColumns($insertOrder, ['billing_address', 'shipping_snapshot', 'payment_details', 'document_snapshot']);

                    if ($needsStockDeduction) {
                        $tempPd = $pd;
                        unset($tempPd['inventory_decremented'], $tempPd['inventory_decremented_at']);
                        $insertOrder['payment_details'] = empty($tempPd) ? null : json_encode($tempPd);
                    }

                    DB::table('orders')->insert($insertOrder);

                    foreach ($itemsByOrder->get($origId, collect()) as $itemRow) {
                        $insertItem = array_intersect_key($itemRow, $itemCols);
                        $insertItem = $this->encodeJsonColumns($insertItem, ['package_breakdown']);
                        DB::table('order_items')->insert($insertItem);
                    }

                    foreach ($paymentsByOrder->get($origId, collect()) as $payRow) {
                        $insertPay = array_intersect_key($payRow, $paymentCols);
                        if (array_key_exists('customer_id', $insertPay) && $insertPay['customer_id'] !== null) {
                            $insertPay['customer_id'] = $targetCustomer->id;
                        }
                        $insertPay = $this->encodeJsonColumns($insertPay, ['payload']);
                        if (!DB::table('payments')->where('id', (int) $insertPay['id'])->exists()) {
                            DB::table('payments')->insert($insertPay);
                        }
                    }

                    foreach ($eventsByOrder->get($origId, collect()) as $evtRow) {
                        $insertEvt = array_intersect_key($evtRow, $eventCols);
                        if (!empty($insertEvt['user_id'])) {
                            $uId = (int) $insertEvt['user_id'];
                            if ($oldUserId && $uId === $oldUserId) {
                                $insertEvt['user_id'] = $targetCustomer->id;
                            } elseif (!DB::table('users')->where('id', $uId)->exists()) {
                                $insertEvt['user_id'] = null;
                            }
                        }
                        if (!DB::table('order_status_events')->where('id', (int) $insertEvt['id'])->exists()) {
                            DB::table('order_status_events')->insert($insertEvt);
                        }
                    }

                    if (!empty($dispatchCols)) {
                        foreach ($dispatchesByOrder->get($origId, collect()) as $dispRow) {
                            $insertDisp = array_intersect_key($dispRow, $dispatchCols);
                            $insertDisp = $this->encodeJsonColumns($insertDisp, ['attachments_summary']);
                            if (!DB::table('order_email_dispatches')->where('id', (int) $insertDisp['id'])->exists()) {
                                DB::table('order_email_dispatches')->insert($insertDisp);
                            }
                        }
                    }

                    if ($needsStockDeduction) {
                        $restoredModel = Order::with('items')->findOrFail($origId);
                        $restoredModel->decrementInventory(
                            $superAdmin->id,
                            "Genuine order recovery inventory reconciliation for #{$orderNum} [Op: {$opId}]"
                        );
                    }

                    $restoredIds[] = $origId;
                }
            });

            if (DB::connection()->getDriverName() === 'pgsql') {
                foreach (['orders', 'order_items', 'payments', 'order_status_events', 'order_email_dispatches'] as $tbl) {
                    if (Schema::hasTable($tbl)) {
                        DB::statement("SELECT setval(pg_get_serial_sequence('{$tbl}', 'id'), COALESCE((SELECT MAX(id) FROM {$tbl}), 1), (SELECT COUNT(*) > 0 FROM {$tbl}))");
                    }
                }
            }

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error('✖ FATAL: Order recovery rolled back: ' . $e->getMessage());
            return self::FAILURE;
        }

        // Record audit trail without sending customer emails or notifications
        ActivityLogger::log('order.recovered_from_backup', $targetCustomer, [
            'operation_id' => $opId,
            'target_customer_id' => $targetCustomer->id,
            'target_customer_email' => $targetCustomer->email,
            'old_customer_id' => $oldUserId,
            'restored_order_ids' => $restoredIds,
            'idempotent_skipped_ids' => $skippedIds,
            'source_file' => basename($sourceFile),
        ]);

        // Recover / assemble commercial documents cleanly without summary cover page
        $piService = app(ProformaInvoiceService::class);
        $artifactService = app(CommercialPdfArtifactService::class);
        $offerSheetService = app(ProductOfferSheetService::class);

        $allOrderIds = array_values(array_unique(array_merge($restoredIds, $skippedIds)));
        foreach ($allOrderIds as $orderId) {
            $order = Order::with(['items.product.brand', 'items.product.images', 'items.product.shippingPackageProfiles', 'user', 'statusEvents', 'payments'])->find($orderId);
            if (!$order) {
                continue;
            }
            $piPayload = $piService->generateForOrder($order);
            $piArtifact = $artifactService->getOrGenerateForOrder($order, 'PROFORMA_INVOICE', $piPayload, true);
            $osArtifact = $offerSheetService->getOrGenerateForOrder($order);

            $piSize = strlen((string) ($piArtifact['content'] ?? ''));
            $osSize = (int) ($osArtifact['filesize'] ?? strlen((string) ($osArtifact['content'] ?? '')));
            $this->line(" [✔] Order #{$order->order_number} (ID {$order->id}) documents ready — PI: {$piSize} B, Offer Sheet: {$osSize} B");
        }

        $this->info("✔ Recovery completed [Op: {$opId}]. Restored: " . count($restoredIds) . ", Idempotent skipped: " . count($skippedIds));
        return self::SUCCESS;
    }

    protected function encodeJsonColumns(array $row, array $jsonCols): array
    {
        foreach ($jsonCols as $col) {
            if (array_key_exists($col, $row) && is_array($row[$col])) {
                $row[$col] = json_encode($row[$col]);
            }
        }
        return $row;
    }
}
