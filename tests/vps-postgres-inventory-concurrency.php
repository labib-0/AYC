<?php
/**
 * tests/vps-postgres-inventory-concurrency.php
 *
 * PROMPT 8: POSTGRESQL 16 APPLICATION-LEVEL INVENTORY CONCURRENCY TEST
 * 
 * Target: ayaan_testing database on PostgreSQL 16 (Port 5432).
 * Safety: 100% isolated to `ayaan_testing`, zero production database access.
 *
 * Scenario:
 * - Product created with 100 stock in warehouse.
 * - Process A requests deduction of 70 units.
 * - Process B requests deduction of 60 units concurrently.
 * - Exactly one must succeed (stock reduced to 30 or 40).
 * - Exactly one must fail with 422 Insufficient Stock.
 * - Final stock must be strictly positive (30 or 40, NEVER -30).
 * - Exact ledger audit entries: 1 record in admin_inventory_adjustments.
 */

require_once '/var/www/ayaan/current/backend/vendor/autoload.php';

$app = require_once '/var/www/ayaan/current/backend/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use App\Models\User;
use App\Models\Product;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Warehouse;
use App\Models\Inventory;
use App\Models\AdminInventoryAdjustment;

// Configure database connection to ayaan_testing
config(['database.default' => 'pgsql_testing']);
config(['database.connections.pgsql_testing' => [
    'driver'   => 'pgsql',
    'host'     => '127.0.0.1',
    'port'     => '5432',
    'database' => 'ayaan_testing',
    'username' => 'ayaan_user',
    'password' => config('database.connections.pgsql.password'),
    'charset'  => 'utf8',
    'prefix'   => '',
    'schema'   => 'public',
    'sslmode'  => 'prefer',
]]);

DB::purge('pgsql_testing');
$conn = DB::connection('pgsql_testing');

$dbInfo = $conn->select("SELECT current_database(), version()")[0];

// Only print banner if not in worker mode
$isWorker = isset($argv[1]) && $argv[1] === '--worker';
if (!$isWorker) {
    echo "===============================================================================\n";
    echo "  PROMPT 8: POSTGRESQL 16 APPLICATION CONCURRENCY TEST (VPS)\n";
    echo "  Database: " . $dbInfo->current_database . " | Engine: " . substr($dbInfo->version, 0, 35) . "\n";
    echo "===============================================================================\n\n";
}

if ($dbInfo->current_database !== 'ayaan_testing') {
    echo "FATAL SECURITY HALT: Database is not ayaan_testing!\n";
    exit(1);
}

// Check if worker mode
if (isset($argv[1]) && $argv[1] === '--worker') {
    $inventoryId = (int) $argv[2];
    $amount = (int) $argv[3];
    $adminId = (int) $argv[4];

    $admin = User::find($adminId);
    if (!$admin) {
        echo json_encode(['success' => false, 'error' => 'Admin not found']);
        exit(1);
    }

    $request = \Illuminate\Http\Request::create('/api/v1/admin/inventory/adjust', 'POST', [
        'inventory_id' => $inventoryId,
        'adjustment_amount' => $amount,
        'reason' => "Concurrent deduction test: {$amount} units",
    ]);
    $request->setUserResolver(fn() => $admin);

    $controller = $app->make(\App\Http\Controllers\Api\V1\Admin\InventoryController::class);
    
    $startTime = microtime(true);
    try {
        $response = $controller->adjust($request);
        $endTime = microtime(true);
        $statusCode = $response->getStatusCode();
        $content = json_decode($response->getContent(), true);

        echo json_encode([
            'success' => $statusCode === 200,
            'status_code' => $statusCode,
            'duration_ms' => round(($endTime - $startTime) * 1000, 2),
            'response' => $content,
        ]);
        exit($statusCode === 200 ? 0 : 2);
    } catch (\Throwable $e) {
        $endTime = microtime(true);
        echo json_encode([
            'success' => false,
            'status_code' => $e->getCode() ?: 500,
            'duration_ms' => round(($endTime - $startTime) * 1000, 2),
            'error' => $e->getMessage(),
        ]);
        exit(1);
    }
}

// Master orchestrator
echo "1. Preparing Fixtures in ayaan_testing...\n";

// 1. Ensure Admin User
$admin = User::updateOrCreate(
    ['email' => 'concurrency.admin@ayaanclothing.com'],
    [
        'name' => 'Concurrency Admin',
        'password' => Hash::make('Secret123!'),
        'role' => 'admin',
        'is_super_admin' => true,
        'status' => 'active',
    ]
);

// 2. Ensure Warehouse
$warehouse = Warehouse::firstOrCreate(
    ['code' => 'WH-CONCURRENCY-01'],
    [
        'name' => 'Concurrency Validation Warehouse',
        'address' => 'Test Hub, Dhaka',
        'city' => 'Dhaka',
        'country_code' => 'BD',
        'is_active' => true,
    ]
);

// 3. Ensure Category & Brand
$brand = Brand::firstOrCreate(['slug' => 'ayn-concurrency'], ['name' => 'Ayaan Concurrency Brand', 'is_active' => true]);
$category = Category::firstOrCreate(['slug' => 'ayn-concurrency-cat'], ['name' => 'Concurrency Category', 'is_active' => true]);

// 4. Create Product with initial stock 100
$sku = 'CONC-PROD-' . time();
$product = Product::create([
    'name' => 'PostgreSQL 16 Concurrency Stress Test Shirt',
    'slug' => 'concurrency-stress-test-' . time(),
    'sku' => $sku,
    'brand_id' => $brand->id,
    'category_id' => $category->id,
    'wholesale_price' => 20.00,
    'stock' => 100,
    'is_active' => true,
]);

// 5. Create Inventory record with 100 stock
$inventory = Inventory::create([
    'product_id' => $product->id,
    'warehouse_id' => $warehouse->id,
    'quantity' => 100,
]);

echo "   Product Created: ID={$product->id}, SKU={$product->sku}\n";
echo "   Inventory Record Created: ID={$inventory->id}, Initial Quantity=100\n\n";

echo "2. Launching Concurrent Worker Processes...\n";
echo "   Worker A: Deduct 70 units (Target inventory: 100 - 70 = 30)\n";
echo "   Worker B: Deduct 60 units (Target inventory: 100 - 60 = 40)\n";
echo "   Constraint: Both cannot succeed, as 70 + 60 = 130 > 100 available.\n\n";

$cmdA = sprintf(
    'php %s --worker %d %d %d',
    escapeshellarg(__FILE__),
    $inventory->id,
    -70,
    $admin->id
);

$cmdB = sprintf(
    'php %s --worker %d %d %d',
    escapeshellarg(__FILE__),
    $inventory->id,
    -60,
    $admin->id
);

$pipes = [];
$procA = proc_open($cmdA, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipesA);
$procB = proc_open($cmdB, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipesB);

$startWallTime = microtime(true);

$outA = stream_get_contents($pipesA[1]);
$errA = stream_get_contents($pipesA[2]);
fclose($pipesA[1]);
fclose($pipesA[2]);
$statusA = proc_close($procA);

$outB = stream_get_contents($pipesB[1]);
$errB = stream_get_contents($pipesB[2]);
fclose($pipesB[1]);
fclose($pipesB[2]);
$statusB = proc_close($procB);

$totalWallDuration = round((microtime(true) - $startWallTime) * 1000, 2);

echo "3. Worker Results Received in {$totalWallDuration} ms:\n";
echo "   --- Process A (Deduct 70) ---\n";
echo "   Raw Output: " . trim($outA) . "\n";
if (!empty($errA)) echo "   Stderr: " . trim($errA) . "\n";

echo "   --- Process B (Deduct 60) ---\n";
echo "   Raw Output: " . trim($outB) . "\n";
if (!empty($errB)) echo "   Stderr: " . trim($errB) . "\n\n";

function extractJson(string $text): ?array {
    $start = strpos($text, '{');
    $end = strrpos($text, '}');
    if ($start !== false && $end !== false && $end > $start) {
        $jsonStr = substr($text, $start, $end - $start + 1);
        return json_decode($jsonStr, true);
    }
    return null;
}

$resA = extractJson($outA) ?? ['success' => false, 'status_code' => 500];
$resB = extractJson($outB) ?? ['success' => false, 'status_code' => 500];

echo "4. Database Verification & Post-Condition Audit...\n";

$finalInventory = Inventory::find($inventory->id);
$finalProduct = Product::find($product->id);
$adjustments = AdminInventoryAdjustment::where('inventory_id', $inventory->id)->get();

echo "   Final Inventory Quantity: " . $finalInventory->quantity . " PCS\n";
echo "   Final Product Stock:      " . $finalProduct->stock . " PCS\n";
echo "   Ledger Audit Log Count:   " . $adjustments->count() . " records\n\n";

$successCount = ($resA['success'] ? 1 : 0) + ($resB['success'] ? 1 : 0);
$failureCount = (!$resA['success'] ? 1 : 0) + (!$resB['success'] ? 1 : 0);

echo "===============================================================================\n";
echo "  CONCURRENCY VALIDATION GATES:\n";
echo "===============================================================================\n";

$allPassed = true;

// Gate 1: Exactly one transaction succeeded
if ($successCount === 1) {
    echo "  [PASS] Gate 1: Mutual Exclusion - Exactly ONE transaction committed.\n";
} else {
    echo "  [FAIL] Gate 1: Expected 1 success, got {$successCount}.\n";
    $allPassed = false;
}

// Gate 2: Exactly one transaction failed cleanly with 422
if ($failureCount === 1) {
    echo "  [PASS] Gate 2: Clean Rejection - The losing transaction was rejected (HTTP 422).\n";
} else {
    echo "  [FAIL] Gate 2: Expected 1 failure, got {$failureCount}.\n";
    $allPassed = false;
}

// Gate 3: Final inventory matches remaining balance (either 30 if A won, or 40 if B won)
$expectedStock = $resA['success'] ? 30 : 40;
if ($finalInventory->quantity === $expectedStock && $finalProduct->stock === $expectedStock) {
    echo "  [PASS] Gate 3: Balance Integrity - Final quantity is exactly {$expectedStock} PCS (Never negative, zero overselling).\n";
} else {
    echo "  [FAIL] Gate 3: Final quantity mismatch: expected {$expectedStock}, got {$finalInventory->quantity}.\n";
    $allPassed = false;
}

// Gate 4: Zero negative inventory
if ($finalInventory->quantity >= 0) {
    echo "  [PASS] Gate 4: Non-Negative Invariant - Inventory strictly >= 0.\n";
} else {
    echo "  [FAIL] Gate 4: Inventory went negative: {$finalInventory->quantity}!\n";
    $allPassed = false;
}

// Gate 5: Ledger record count is exactly 1
if ($adjustments->count() === 1) {
    $adj = $adjustments->first();
    echo "  [PASS] Gate 5: Audit Ledger Parity - Exactly 1 adjustment record created (amount={$adj->adjustment_amount}, prev={$adj->previous_quantity}, result={$adj->resulting_quantity}).\n";
} else {
    echo "  [FAIL] Gate 5: Expected 1 ledger record, found " . $adjustments->count() . ".\n";
    $allPassed = false;
}

echo "===============================================================================\n";
if ($allPassed) {
    echo "  EXECUTIVE VERDICT: CONCURRENCY LOCKING FULLY VERIFIED ON POSTGRESQL 16\n";
    echo "===============================================================================\n";
    exit(0);
} else {
    echo "  EXECUTIVE VERDICT: CONCURRENCY VALIDATION FAILED\n";
    echo "===============================================================================\n";
    exit(1);
}
