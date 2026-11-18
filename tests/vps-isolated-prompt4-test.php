<?php
/**
 * Isolated Verification Test for Prompt 4: POS Handover & Invoice Tax Display
 * Runs safely in /tmp on VPS with in-memory SQLite and zero production mutations.
 */

require_once '/var/www/ayaan/current/backend/vendor/autoload.php';

// Bootstrap Laravel in testing environment
$app = require_once '/var/www/ayaan/current/backend/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\View;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use App\Models\User;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusEvent;

echo "=== STARTING ISOLATED PROMPT 4 VERIFICATION TEST ===\n";

// Configure in-memory SQLite for testing
config(['database.default' => 'sqlite_testing']);
config(['database.connections.sqlite_testing' => [
    'driver' => 'sqlite',
    'database' => ':memory:',
    'prefix' => '',
]]);
DB::purge('sqlite_testing');
DB::reconnect('sqlite_testing');

// Create test schema
Schema::create('users', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('email')->unique();
    $table->string('password')->default('test');
    $table->string('role')->default('admin');
    $table->boolean('is_super_admin')->default(false);
    $table->timestamps();
});

Schema::create('roles', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('slug')->unique();
    $table->boolean('is_active')->default(true);
    $table->timestamps();
});

Schema::create('admin_roles', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('user_id');
    $table->unsignedBigInteger('role_id');
    $table->unsignedBigInteger('assigned_by')->nullable();
    $table->timestamp('assigned_at')->nullable();
    $table->timestamps();
});

Schema::create('permissions', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('slug')->unique();
    $table->timestamps();
});

Schema::create('role_permissions', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('role_id');
    $table->unsignedBigInteger('permission_id');
    $table->timestamps();
});

Schema::create('admin_permissions', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('user_id');
    $table->unsignedBigInteger('permission_id');
    $table->timestamps();
});

Schema::create('activity_logs', function (Blueprint $table) {
    $table->id();
    $table->string('log_name')->nullable();
    $table->text('description')->nullable();
    $table->nullableMorphs('subject');
    $table->nullableMorphs('causer');
    $table->json('properties')->nullable();
    $table->timestamps();
});

Schema::create('orders', function (Blueprint $table) {
    $table->id();
    $table->string('order_number')->unique();
    $table->unsignedBigInteger('user_id')->nullable();
    $table->unsignedBigInteger('created_by_admin_id')->nullable();
    $table->string('order_source')->default('storefront');
    $table->string('status')->default('pending');
    $table->string('payment_status')->default('pending');
    $table->string('fulfillment_status')->default('unfulfilled');
    $table->decimal('subtotal', 12, 2)->default(0.00);
    $table->decimal('tax_rate', 5, 2)->nullable()->default(0.00);
    $table->decimal('tax_amount', 12, 2)->default(0.00);
    $table->decimal('shipping_cost', 12, 2)->default(0.00);
    $table->decimal('other_charges', 12, 2)->default(0.00);
    $table->decimal('discount_amount', 12, 2)->default(0.00);
    $table->decimal('total_amount', 12, 2)->default(0.00);
    $table->decimal('paid_amount', 12, 2)->default(0.00);
    $table->decimal('balance_due', 12, 2)->default(0.00);
    $table->string('currency')->default('USD');
    $table->string('shipping_name')->nullable();
    $table->string('shipping_phone')->nullable();
    $table->string('shipping_address1')->nullable();
    $table->string('shipping_address2')->nullable();
    $table->string('shipping_city')->nullable();
    $table->string('shipping_region')->nullable();
    $table->string('shipping_postal_code')->nullable();
    $table->string('shipping_country_code')->nullable();
    $table->string('shipping_method')->nullable();
    $table->string('carrier')->nullable();
    $table->string('payment_method')->nullable();
    $table->json('payment_details')->nullable();
    $table->json('document_snapshot')->nullable();
    $table->timestamp('payment_confirmed_at')->nullable();
    $table->unsignedBigInteger('payment_confirmed_by')->nullable();
    $table->text('notes')->nullable();
    $table->timestamp('placed_at')->nullable();
    $table->softDeletes();
    $table->timestamps();
});

Schema::create('order_items', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('order_id');
    $table->unsignedBigInteger('product_id')->nullable();
    $table->unsignedBigInteger('product_variant_id')->nullable();
    $table->string('product_name');
    $table->string('product_slug')->nullable();
    $table->string('sku')->nullable();
    $table->string('variant_title')->nullable();
    $table->string('size')->nullable();
    $table->string('color')->nullable();
    $table->string('product_image_url')->nullable();
    $table->decimal('unit_price', 10, 2)->default(0.00);
    $table->decimal('buying_price_at_sale', 10, 2)->default(0.00);
    $table->integer('quantity')->default(1);
    $table->decimal('line_total', 12, 2)->default(0.00);
    $table->string('fulfillment_status')->default('unfulfilled');
    $table->timestamp('delivered_at')->nullable();
    $table->unsignedBigInteger('delivered_by_admin_id')->nullable();
    $table->json('package_breakdown')->nullable();
    $table->softDeletes();
    $table->timestamps();
});

Schema::create('order_status_events', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('order_id');
    $table->unsignedBigInteger('user_id')->nullable();
    $table->string('event_type');
    $table->text('message');
    $table->timestamps();
});

Schema::create('payments', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('order_id');
    $table->decimal('amount', 12, 2)->default(0.00);
    $table->string('status')->default('confirmed');
    $table->string('transaction_id')->nullable();
    $table->timestamps();
});

Schema::create('order_refunds', function (Blueprint $table) {
    $table->id();
    $table->unsignedBigInteger('order_id');
    $table->decimal('amount', 12, 2)->default(0.00);
    $table->string('status')->default('completed');
    $table->timestamps();
});

Schema::create('system_settings', function (Blueprint $table) {
    $table->id();
    $table->string('key')->unique();
    $table->text('value')->nullable();
    $table->string('type')->default('string');
    $table->string('group')->default('general');
    $table->timestamps();
});

// Create Admin User
$admin = User::create([
    'name' => 'Store Administrator',
    'email' => 'admin@ayaanclothing.com',
    'password' => bcrypt('password123'),
    'role' => 'admin',
    'is_super_admin' => true,
]);

$superRoleId = DB::table('roles')->insertGetId([
    'name' => 'Super Administrator',
    'slug' => 'super-admin',
    'is_active' => 1,
    'created_at' => now(),
    'updated_at' => now(),
]);
DB::table('admin_roles')->insert([
    'user_id' => $admin->id,
    'role_id' => $superRoleId,
    'created_at' => now(),
    'updated_at' => now(),
]);

// Include modified classes from isolated work directory
require_once __DIR__ . '/OrderController.php';

$auth = app(\App\Services\Rbac\AdminAuthorizationService::class);
$controller = new App\Http\Controllers\Api\V1\Admin\OrderController($auth);

$passed = 0;
$failed = 0;

$assert = function ($condition, $msg) use (&$passed, &$failed) {
    if ($condition) {
        echo "  [PASS] {$msg}\n";
        $passed++;
    } else {
        echo "  [FAIL] {$msg}\n";
        $failed++;
    }
};

// -------------------------------------------------------------------------
// TEST 1: POS Order Handover Workflow
// -------------------------------------------------------------------------
echo "\nTest 1: POS Order Handover Workflow\n";
$posOrder = Order::create([
    'order_number' => 'POS-ISO-001',
    'user_id' => $admin->id,
    'created_by_admin_id' => $admin->id,
    'order_source' => 'pos',
    'status' => 'processing',
    'payment_status' => 'paid',
    'fulfillment_status' => 'unfulfilled',
    'subtotal' => 200.00,
    'tax_amount' => 50.00,
    'total_amount' => 250.00,
    'paid_amount' => 250.00,
    'balance_due' => 0.00,
    'shipping_name' => 'Walk-in Buyer',
    'payment_details' => [
        'payment_method' => 'pos_cash',
        'paid_amount' => 250.00,
        'inventory_decremented' => true,
    ],
]);

OrderItem::create([
    'order_id' => $posOrder->id,
    'product_name' => 'Linen Shirt',
    'quantity' => 2,
    'unit_price' => 100.00,
    'line_total' => 200.00,
    'fulfillment_status' => 'unfulfilled',
]);

$req = Request::create("/api/v1/admin/orders/{$posOrder->id}/handover", 'POST', [
    'note' => 'Goods inspected and handed over at counter.'
]);
$req->setUserResolver(fn() => $admin);

$resp = $controller->handover($req, $posOrder->id);
echo "DEBUG RESP STATUS: " . $resp->getStatusCode() . "\n";
echo "DEBUG RESP CONTENT: " . $resp->getContent() . "\n";
$assert($resp->getStatusCode() === 200, "Handover endpoint returns HTTP 200");

$fresh = $posOrder->fresh(['items', 'statusEvents']);
$assert($fresh->status === 'delivered', "Order status transitioned to 'delivered'");
$assert($fresh->fulfillment_status === 'handed_over', "Fulfillment status transitioned to 'handed_over'");
$assert($fresh->payment_status === 'paid', "Payment status strictly preserved as 'paid'");
$assert($fresh->items->first()->fulfillment_status === 'delivered', "Item fulfillment status updated to 'delivered'");
$assert(!empty($fresh->payment_details['handed_over_at']), "payment_details records handed_over_at timestamp");
$assert($fresh->payment_details['handed_over_by'] == $admin->id, "payment_details records admin ID");
$assert($fresh->payment_details['handed_over_note'] === 'Goods inspected and handed over at counter.', "payment_details records handover note");

$event = $fresh->statusEvents->where('event_type', 'pos_handed_over')->first();
$assert($event !== null, "OrderStatusEvent created with event_type === 'pos_handed_over'");
$assert(str_contains($event->message, 'handed over to customer in-store'), "OrderStatusEvent message includes handover details");

// -------------------------------------------------------------------------
// TEST 2: Handover Guard: Reject Non-POS Orders
// -------------------------------------------------------------------------
echo "\nTest 2: Handover Guard: Reject Non-POS Orders\n";
$webOrder = Order::create([
    'order_number' => 'WEB-ISO-002',
    'order_source' => 'storefront',
    'status' => 'confirmed',
    'payment_status' => 'paid',
    'fulfillment_status' => 'unfulfilled',
    'subtotal' => 500.00,
    'total_amount' => 500.00,
]);

$webReq = Request::create("/api/v1/admin/orders/{$webOrder->id}/handover", 'POST');
$webReq->setUserResolver(fn() => $admin);
$webResp = $controller->handover($webReq, $webOrder->id);
$assert($webResp->getStatusCode() === 422, "Non-POS order handover returns HTTP 422");
$webJson = json_decode($webResp->getContent(), true);
$assert(str_contains($webJson['message'] ?? '', 'only available for Point of Sale'), "Error message explicitly identifies POS restriction");

// -------------------------------------------------------------------------
// TEST 3: Handover Guard: Reject Duplicate Handover
// -------------------------------------------------------------------------
echo "\nTest 3: Handover Guard: Reject Duplicate Handover\n";
$dupReq = Request::create("/api/v1/admin/orders/{$posOrder->id}/handover", 'POST');
$dupReq->setUserResolver(fn() => $admin);
$dupResp = $controller->handover($dupReq, $posOrder->id);
$assert($dupResp->getStatusCode() === 422, "Duplicate handover returns HTTP 422");
$dupJson = json_decode($dupResp->getContent(), true);
$assert(str_contains($dupJson['message'] ?? '', 'already been handed over'), "Error message explains order is already handed over");

// -------------------------------------------------------------------------
// TEST 4: Proforma Invoice & Commercial Invoice Fixed Tax Display
// -------------------------------------------------------------------------
echo "\nTest 4: Proforma Invoice & Commercial Invoice Fixed Tax Display\n";
require_once __DIR__ . '/ProformaInvoiceService.php';
require_once __DIR__ . '/CommercialInvoiceService.php';

$piService = new App\Services\Documents\ProformaInvoiceService();
$ciService = new App\Services\Documents\CommercialInvoiceService();

// Create order with fixed tax ($50.00) and no percentage rate (tax_rate = 0.00)
$fixedTaxOrder = Order::create([
    'order_number' => 'ORD-TAX-FIXED',
    'order_source' => 'pos',
    'subtotal' => 1000.00,
    'discount_amount' => 0.00,
    'tax_rate' => 0.00,
    'tax_amount' => 50.00,
    'shipping_cost' => 0.00,
    'total_amount' => 1050.00,
]);

$piDoc = $piService->generateForOrder($fixedTaxOrder);
$assert($piDoc['tax_label'] === 'Tax', "PI tax_label is 'Tax' (never 'Tax (0.00%)')");
$assert((float) $piDoc['tax'] === 50.00, "PI tax amount is 50.00");
$assert((float) $piDoc['total_payable'] === 1050.00, "PI total_payable is 1050.00");

$ciDoc = $ciService->generateForOrder($fixedTaxOrder);
$assert($ciDoc['tax_label'] === 'Tax', "CI tax_label is 'Tax' (never 'Tax (0.00%)')");
$assert((float) $ciDoc['tax'] === 50.00, "CI tax amount is 50.00");
$assert((float) $ciDoc['grandTotal'] === 1050.00, "CI grandTotal is 1050.00");

// -------------------------------------------------------------------------
// TEST 5: Percentage-Based Tax Rate Preservation
// -------------------------------------------------------------------------
echo "\nTest 5: Percentage-Based Tax Rate Preservation\n";
$rateOrder = Order::create([
    'order_number' => 'ORD-TAX-RATE',
    'subtotal' => 1000.00,
    'discount_amount' => 0.00,
    'tax_rate' => 7.50,
    'tax_amount' => 75.00,
    'shipping_cost' => 0.00,
    'total_amount' => 1075.00,
]);

$piRateDoc = $piService->generateForOrder($rateOrder);
$assert($piRateDoc['tax_label'] === 'Tax (7.50%)', "PI correctly formats percentage label 'Tax (7.50%)'");

$ciRateDoc = $ciService->generateForOrder($rateOrder);
$assert($ciRateDoc['tax_label'] === 'Tax (7.50%)', "CI correctly formats percentage label 'Tax (7.50%)'");

echo "\n=== TEST RESULTS ===\n";
echo "TOTAL PASSED: {$passed}\n";
echo "TOTAL FAILED: {$failed}\n";

if ($failed > 0) {
    exit(1);
}
echo "ALL TESTS PASSED SUCCESSFULLY!\n";
