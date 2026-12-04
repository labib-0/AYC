<?php

namespace App\Console\Commands;

use App\Models\Address;
use App\Models\AdminInventoryAdjustment;
use App\Models\Brand;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\CouponAdminBinding;
use App\Models\EmailVerificationToken;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderEmailDispatch;
use App\Models\OrderIdempotencyKey;
use App\Models\OrderItem;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\RfqMessage;
use App\Models\User;
use App\Models\Wishlist;
use App\Models\WishlistItem;
use App\Services\Rbac\AdminAuthorizationService;
use App\Services\Cache\CouponSalesCacheService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

class ResetTestBusinessDataCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'ayc:reset-test-business-data
                            {--dry-run : Simulate data reset without persisting changes}
                            {--execute : Execute full test business data reset and inventory reconciliation}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Reconciles physical inventory from test orders, removes all test data, resets documents, and preserves catalog and super admin';

    /**
     * Expected baseline product catalog counts for invariant assertion.
     */
    protected const EXPECTED_PRODUCTS_COUNT = 149;
    protected const EXPECTED_VARIANTS_COUNT = 81;
    protected const EXPECTED_CATEGORIES_COUNT = 50;
    protected const EXPECTED_BRANDS_COUNT = 124;

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        if (app()->environment('production') && !$this->option('dry-run')) {
            $this->error('SAFETY ABORT: test business data reset cannot execute in production.');
            return self::FAILURE;
        }

        $isDryRun = (bool) $this->option('dry-run');
        $isExecute = (bool) $this->option('execute');

        if (!$isDryRun && !$isExecute) {
            $this->error('Operation mode required. Pass either --dry-run to inspect or --execute to perform reset.');
            $this->line('Example: php artisan ayc:reset-test-business-data --dry-run');
            $this->line('Example: php artisan ayc:reset-test-business-data --execute');
            return self::FAILURE;
        }

        $this->info('================================================================');
        $this->info('  AYAAN CLOTHING (AYC) — BUSINESS TEST DATA RESET & RECONCILIATION');
        $this->info('  Mode: ' . ($isExecute ? 'EXECUTE (DESTRUCTIVE RESET)' : 'DRY-RUN (SIMULATION ONLY)'));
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
        $this->table(['Entity', 'Live Database Count'], [
            ['Total Orders', $census['orders_total']],
            ['Orders with Decremented Stock', $census['orders_decremented']],
            ['Order Items', $census['order_items']],
            ['Order Payments', $census['payments']],
            ['Order Status Events', $census['status_events']],
            ['Order Email Dispatches', $census['email_dispatches']],
            ['Order Idempotency Keys', $census['idempotency_keys']],
            ['Quotes / RFQs', $census['quotes']],
            ['Quote Items', $census['quote_items']],
            ['Customer Accounts (All)', $census['customers_total']],
            ['Non-Super Admin Accounts (All)', $census['non_super_admins_total']],
            ['Super Admin Accounts', $census['super_admins_total']],
            ['Product Catalog (Products)', $census['products']],
            ['Product Catalog (Variants)', $census['variants']],
            ['Product Catalog (Categories)', $census['categories']],
            ['Product Catalog (Brands)', $census['brands']],
            ['Total Inventory Units (Stock)', $census['total_inventory_quantity']],
        ]);

        // 3. Inventory Reconciliation Audit
        $decrementedOrders = Order::with('items')
            ->whereRaw("payment_details->>'inventory_decremented' = 'true'")
            ->where(function ($q) {
                $q->whereNull("payment_details->>'inventory_restored'")
                  ->orWhereRaw("payment_details->>'inventory_restored' != 'true'");
            })
            ->get();

        $this->info("\n--- INVENTORY RECONCILIATION AUDIT ---");
        $this->line("Found {$decrementedOrders->count()} orders requiring inventory restoration.");

        $ordersReconciliationTable = [];
        $totalUnitsToRestore = 0;

        foreach ($decrementedOrders as $order) {
            $orderQty = 0;
            foreach ($order->items as $item) {
                $orderQty += (int) $item->quantity;
            }
            $totalUnitsToRestore += $orderQty;
            $ordersReconciliationTable[] = [
                'ID'             => $order->id,
                'Order Number'   => $order->order_number,
                'Status'         => $order->status,
                'Payment Status' => $order->payment_status,
                'Items Count'    => $order->items->count(),
                'Stock to Restore' => $orderQty,
            ];
        }

        $this->table(['ID', 'Order Number', 'Status', 'Payment Status', 'Items', 'Units to Restore'], $ordersReconciliationTable);
        $this->info("Total Physical Stock Units to Restore: <comment>{$totalUnitsToRestore}</comment> units");

        // 4. Order-Generated Documents Census
        $documentStats = $this->gatherDocumentStats();
        $this->info("\n--- ORDER-GENERATED DOCUMENTS CENSUS ---");
        $this->line("Cached order document directories: {$documentStats['order_doc_dirs']}");
        $this->line("Payment receipts files (public):    {$documentStats['receipt_files']}");

        if ($isDryRun) {
            $this->warn("\n[DRY RUN] No changes were persisted. Use --execute to perform reset.");
            return self::SUCCESS;
        }

        // 5. EXECUTION PHASE
        $this->info("\n--- BEGINNING TRANSACTIONAL EXECUTION ---");

        DB::beginTransaction();
        try {
            // Step 5.1: Restore inventory on decremented orders
            $this->line("\n[1/5] Restoring Physical Inventory on Decremented Orders...");
            $restoredCount = 0;
            $restoredUnitsVerified = 0;

            foreach ($decrementedOrders as $order) {
                // Ensure order is not marked deleted_at so restoreInventory works smoothly
                $order->refresh();
                $restored = $order->restoreInventory($superAdmin->id, 'AYC Business Reset: Reconciling test order stock', isDeliveredReturn: true);
                if (!$restored) {
                    throw new \RuntimeException("Failed to restore inventory on Order #{$order->order_number} (ID: {$order->id})");
                }
                $restoredCount++;
                foreach ($order->items as $item) {
                    $restoredUnitsVerified += (int) $item->quantity;
                }
                $this->line(" [✓] Restored Order #{$order->order_number}");
            }
            $this->info("Successfully restored inventory for {$restoredCount} orders ({$restoredUnitsVerified} units).");

            // Step 5.2: Remove order-generated files from disk
            $this->line("\n[2/5] Cleaning Up Order-Generated Files on Disk...");
            $this->cleanupDocumentFiles();
            $this->line(" [✓] Order documents and payment receipts cleaned up from disk.");

            // Step 5.3: Delete Orders, Quotes, and their children
            $this->line("\n[3/5] Deleting Orders, RFQs, Quotes, and Associated Records...");
            
            // Delete order dependencies
            if (Schema::hasTable('order_email_dispatches')) {
                $deletedDispatches = DB::table('order_email_dispatches')->delete();
                $this->line(" [✓] Deleted {$deletedDispatches} order email dispatches");
            }
            if (Schema::hasTable('order_idempotency_keys')) {
                $deletedKeys = DB::table('order_idempotency_keys')->delete();
                $this->line(" [✓] Deleted {$deletedKeys} order idempotency keys");
            }
            if (Schema::hasTable('order_status_events')) {
                $deletedEvents = DB::table('order_status_events')->delete();
                $this->line(" [✓] Deleted {$deletedEvents} order status events");
            }
            if (Schema::hasTable('payments')) {
                $deletedPayments = DB::table('payments')->delete();
                $this->line(" [✓] Deleted {$deletedPayments} payments");
            }
            if (Schema::hasTable('order_items')) {
                $deletedItems = DB::table('order_items')->delete();
                $this->line(" [✓] Deleted {$deletedItems} order items");
            }
            if (Schema::hasTable('orders')) {
                $deletedOrders = DB::table('orders')->delete();
                $this->line(" [✓] Deleted {$deletedOrders} orders");
            }

            // Delete quotes / RFQs
            if (Schema::hasTable('rfq_messages')) {
                $deletedRfq = DB::table('rfq_messages')->delete();
                $this->line(" [✓] Deleted {$deletedRfq} RFQ messages");
            }
            if (Schema::hasTable('quote_items')) {
                $deletedQuoteItems = DB::table('quote_items')->delete();
                $this->line(" [✓] Deleted {$deletedQuoteItems} quote items");
            }
            if (Schema::hasTable('quotes')) {
                $deletedQuotes = DB::table('quotes')->delete();
                $this->line(" [✓] Deleted {$deletedQuotes} quotes");
            }

            // Step 5.4: Delete Test Customers and Associated Data
            $this->line("\n[4/5] Deleting Test Customer Accounts & Associated Data...");
            $customerIds = User::withTrashed()
                ->where('role', User::ROLE_CUSTOMER)
                ->pluck('id')
                ->all();

            $customerEmails = User::withTrashed()
                ->where('role', User::ROLE_CUSTOMER)
                ->pluck('email')
                ->all();

            if (!empty($customerIds)) {
                // Remove cart items & carts
                $cartIds = DB::table('carts')->whereIn('user_id', $customerIds)->pluck('id')->all();
                if (!empty($cartIds)) {
                    DB::table('cart_items')->whereIn('cart_id', $cartIds)->delete();
                }
                DB::table('carts')->whereIn('user_id', $customerIds)->delete();

                // Remove wishlist items & wishlists
                $wishlistIds = DB::table('wishlists')->whereIn('user_id', $customerIds)->pluck('id')->all();
                if (!empty($wishlistIds)) {
                    DB::table('wishlist_items')->whereIn('wishlist_id', $wishlistIds)->delete();
                }
                DB::table('wishlists')->whereIn('user_id', $customerIds)->delete();

                // Remove addresses
                DB::table('addresses')->whereIn('user_id', $customerIds)->delete();

                // Remove email verification tokens
                if (Schema::hasTable('email_verification_tokens')) {
                    DB::table('email_verification_tokens')->whereIn('user_id', $customerIds)->delete();
                }

                // Remove tokens
                DB::table('personal_access_tokens')
                    ->where('tokenable_type', 'App\Models\User')
                    ->whereIn('tokenable_id', $customerIds)
                    ->delete();

                // Remove password reset tokens
                if (!empty($customerEmails)) {
                    DB::table('password_reset_tokens')->whereIn('email', $customerEmails)->delete();
                }

                // Remove customer activities
                if (Schema::hasTable('activities')) {
                    DB::table('activities')->whereIn('user_id', $customerIds)->delete();
                }

                // Force delete customer users
                $deletedCustomers = User::withTrashed()
                    ->where('role', User::ROLE_CUSTOMER)
                    ->forceDelete();

                $this->line(" [✓] Force-deleted {$deletedCustomers} test customer records");
            }

            // Step 5.5: Delete Non-Super-Admin Accounts
            $this->line("\n[5/5] Deleting Non-Super-Admin Administrator Accounts...");
            $nonSuperAdmins = User::withTrashed()
                ->where('role', User::ROLE_ADMIN)
                ->where('is_super_admin', false)
                ->get();

            $authService = app(AdminAuthorizationService::class);

            foreach ($nonSuperAdmins as $admin) {
                // Detach RBAC roles
                $admin->rbacRoles()->detach();

                // Clear coupons and bindings
                Coupon::where('commission_owner_user_id', $admin->id)->update(['commission_owner_user_id' => null]);
                CouponAdminBinding::where('admin_user_id', $admin->id)->delete();
                CouponSalesCacheService::invalidateForBinding($admin->id);

                // Reassign inventory adjustments to super admin
                AdminInventoryAdjustment::where('admin_user_id', $admin->id)
                    ->update(['admin_user_id' => $superAdmin->id]);

                // Invalidate authorization cache
                $authService->invalidateUser($admin);

                // Revoke tokens
                $admin->tokens()->delete();
                DB::table('password_reset_tokens')->where('email', $admin->email)->delete();

                // Hard delete admin user
                $adminEmail = $admin->email;
                $admin->forceDelete();
                $this->line(" [✓] Force-deleted admin <{$adminEmail}>");
            }

            // 6. Invariant Assertions
            $this->line("\n--- VERIFYING CATALOG INVARIANTS & INTEGRITY ---");
            $postCensus = $this->gatherCensus();

            $this->line("Products:   {$postCensus['products']} (Expected: " . self::EXPECTED_PRODUCTS_COUNT . ")");
            $this->line("Variants:   {$postCensus['variants']} (Expected: " . self::EXPECTED_VARIANTS_COUNT . ")");
            $this->line("Categories: {$postCensus['categories']} (Expected: " . self::EXPECTED_CATEGORIES_COUNT . ")");
            $this->line("Brands:     {$postCensus['brands']} (Expected: " . self::EXPECTED_BRANDS_COUNT . ")");
            $this->line("Users:      {$postCensus['users_total']} (Expected: 1 Super Admin)");

            if ($postCensus['products'] !== self::EXPECTED_PRODUCTS_COUNT) {
                throw new \RuntimeException("INVARIANT VIOLATION: Product count ({$postCensus['products']}) does not match expected " . self::EXPECTED_PRODUCTS_COUNT);
            }
            if ($postCensus['variants'] !== self::EXPECTED_VARIANTS_COUNT) {
                throw new \RuntimeException("INVARIANT VIOLATION: Variant count ({$postCensus['variants']}) does not match expected " . self::EXPECTED_VARIANTS_COUNT);
            }
            if ($postCensus['categories'] !== self::EXPECTED_CATEGORIES_COUNT) {
                throw new \RuntimeException("INVARIANT VIOLATION: Category count ({$postCensus['categories']}) does not match expected " . self::EXPECTED_CATEGORIES_COUNT);
            }
            if ($postCensus['brands'] !== self::EXPECTED_BRANDS_COUNT) {
                throw new \RuntimeException("INVARIANT VIOLATION: Brand count ({$postCensus['brands']}) does not match expected " . self::EXPECTED_BRANDS_COUNT);
            }
            if ($postCensus['super_admins_total'] !== 1 || $postCensus['non_super_admins_total'] !== 0 || $postCensus['customers_total'] !== 0) {
                throw new \RuntimeException("INVARIANT VIOLATION: User census mismatch. Super: {$postCensus['super_admins_total']}, NonSuper: {$postCensus['non_super_admins_total']}, Customers: {$postCensus['customers_total']}");
            }
            if ($postCensus['orders_total'] !== 0) {
                throw new \RuntimeException("INVARIANT VIOLATION: Orders remaining: {$postCensus['orders_total']}");
            }

            DB::commit();
            $this->info("\nDatabase Transaction Committed Successfully!");

        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error("\nFATAL ERROR DURING RESET: " . $e->getMessage());
            $this->line($e->getTraceAsString());
            return self::FAILURE;
        }

        // 7. Clear Application Caches
        $this->line("\n--- CLEARING APPLICATION CACHES ---");
        try {
            Artisan::call('cache:clear');
            Artisan::call('config:clear');
            Artisan::call('route:clear');
            $this->info("Application caches flushed.");
        } catch (\Throwable $e) {
            $this->warn("Cache clear warning: " . $e->getMessage());
        }

        // 8. Post-Execution Summary Table
        $this->info("\n================================================================");
        $this->info("  RESET COMPLETED SUCCESSFULLY");
        $this->info("================================================================");
        $this->table(['Metric', 'Before Reset', 'After Reset'], [
            ['Total Orders', $census['orders_total'], $postCensus['orders_total']],
            ['Order Items', $census['order_items'], $postCensus['order_items']],
            ['Payments', $census['payments'], $postCensus['payments']],
            ['Status Events', $census['status_events'], $postCensus['status_events']],
            ['Customer Accounts', $census['customers_total'], $postCensus['customers_total']],
            ['Non-Super Admin Accounts', $census['non_super_admins_total'], $postCensus['non_super_admins_total']],
            ['Super Admin Accounts', $census['super_admins_total'], $postCensus['super_admins_total']],
            ['Products (Catalog)', $census['products'], $postCensus['products']],
            ['Variants (Catalog)', $census['variants'], $postCensus['variants']],
            ['Categories', $census['categories'], $postCensus['categories']],
            ['Brands', $census['brands'], $postCensus['brands']],
            ['Total Physical Inventory Units', $census['total_inventory_quantity'], $postCensus['total_inventory_quantity']],
            ['Net Stock Restored', '—', "+{$totalUnitsToRestore} units"],
        ]);

        return self::SUCCESS;
    }

    /**
     * Snapshot live database counts.
     */
    protected function gatherCensus(): array
    {
        return [
            'orders_total'             => Schema::hasTable('orders') ? DB::table('orders')->count() : 0,
            'orders_decremented'       => Schema::hasTable('orders')
                ? DB::table('orders')->whereRaw("payment_details->>'inventory_decremented' = 'true'")->count() : 0,
            'order_items'              => Schema::hasTable('order_items') ? DB::table('order_items')->count() : 0,
            'payments'                 => Schema::hasTable('payments') ? DB::table('payments')->count() : 0,
            'status_events'            => Schema::hasTable('order_status_events') ? DB::table('order_status_events')->count() : 0,
            'email_dispatches'         => Schema::hasTable('order_email_dispatches') ? DB::table('order_email_dispatches')->count() : 0,
            'idempotency_keys'         => Schema::hasTable('order_idempotency_keys') ? DB::table('order_idempotency_keys')->count() : 0,
            'quotes'                   => Schema::hasTable('quotes') ? DB::table('quotes')->count() : 0,
            'quote_items'              => Schema::hasTable('quote_items') ? DB::table('quote_items')->count() : 0,
            'customers_total'          => User::withTrashed()->where('role', User::ROLE_CUSTOMER)->count(),
            'non_super_admins_total'   => User::withTrashed()->where('role', User::ROLE_ADMIN)->where('is_super_admin', false)->count(),
            'super_admins_total'       => User::withTrashed()->where('role', User::ROLE_ADMIN)->where('is_super_admin', true)->count(),
            'users_total'              => User::withTrashed()->count(),
            'products'                 => Schema::hasTable('products') ? DB::table('products')->whereNull('deleted_at')->count() : 0,
            'variants'                 => Schema::hasTable('product_variants') ? DB::table('product_variants')->count() : 0,
            'categories'               => Schema::hasTable('categories') ? DB::table('categories')->count() : 0,
            'brands'                   => Schema::hasTable('brands') ? DB::table('brands')->count() : 0,
            'total_inventory_quantity' => Schema::hasTable('inventories') ? (int) DB::table('inventories')->sum('quantity') : 0,
        ];
    }

    /**
     * Gather file statistics for order-generated artifacts.
     */
    protected function gatherDocumentStats(): array
    {
        $docCachePath = storage_path('app/private/documents_cache');
        $orderDocDirs = 0;
        if (File::isDirectory($docCachePath)) {
            foreach (File::directories($docCachePath) as $dir) {
                if (str_starts_with(basename($dir), 'order_')) {
                    $orderDocDirs++;
                }
            }
        }

        $receiptsPath = storage_path('app/public/order-receipts');
        $receiptFiles = 0;
        if (File::isDirectory($receiptsPath)) {
            $receiptFiles = count(File::allFiles($receiptsPath));
        }

        return [
            'order_doc_dirs' => $orderDocDirs,
            'receipt_files'  => $receiptFiles,
        ];
    }

    /**
     * Cleanup order document directories and payment receipts.
     */
    protected function cleanupDocumentFiles(): void
    {
        // 1. Delete order_* folders inside private/documents_cache/
        $docCachePath = storage_path('app/private/documents_cache');
        if (File::isDirectory($docCachePath)) {
            foreach (File::directories($docCachePath) as $dir) {
                $dirName = basename($dir);
                if (str_starts_with($dirName, 'order_')) {
                    File::deleteDirectory($dir);
                }
            }
        }

        // 2. Delete public/order-receipts files while preserving folder structure
        $receiptsPath = storage_path('app/public/order-receipts');
        if (File::isDirectory($receiptsPath)) {
            foreach (File::files($receiptsPath) as $file) {
                File::delete($file->getPathname());
            }
            $originalsPath = $receiptsPath . '/originals';
            if (File::isDirectory($originalsPath)) {
                foreach (File::files($originalsPath) as $file) {
                    File::delete($file->getPathname());
                }
            }
        }
    }
}
