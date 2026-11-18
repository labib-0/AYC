<?php

require __DIR__ . '/vendor/autoload.php';
$app = require_once __DIR__ . '/bootstrap/app.php';
require_once __DIR__ . '/app/Http/Controllers/Api/V1/RfqController.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

// ========================================================
// STRICT DATABASE ISOLATION ENFORCEMENT
// ========================================================
config([
    'cache.default' => 'array',
    'database.default' => 'sqlite',
    'database.connections.sqlite' => [
        'driver' => 'sqlite',
        'database' => ':memory:',
        'prefix' => '',
        'foreign_key_constraints' => true,
    ],
]);
\Illuminate\Support\Facades\DB::purge();
\Illuminate\Support\Facades\DB::setDefaultConnection('sqlite');

$effectiveConn = config('database.default');
$effectiveDb = config("database.connections.{$effectiveConn}.database");
if ($effectiveConn !== 'sqlite' || $effectiveDb !== ':memory:') {
    echo "FATAL ISOLATION ERROR: Database connection is NOT isolated SQLite :memory:! ({$effectiveConn} -> {$effectiveDb})\n";
    exit(1);
}

// Build SQLite tables for isolated test
\Illuminate\Support\Facades\Schema::create('users', function ($t) {
    $t->id();
    $t->string('name');
    $t->string('email')->unique();
    $t->string('password')->default('secret');
    $t->string('role')->default('customer');
    $t->boolean('is_super_admin')->default(false);
    $t->string('company_name')->nullable();
    $t->softDeletes();
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('brands', function ($t) {
    $t->id();
    $t->string('name');
    $t->string('slug')->unique();
    $t->boolean('is_active')->default(true);
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('categories', function ($t) {
    $t->id();
    $t->string('name');
    $t->string('slug')->unique();
    $t->boolean('is_active')->default(true);
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('products', function ($t) {
    $t->id();
    $t->string('name');
    $t->string('slug')->unique();
    $t->string('sku')->unique();
    $t->foreignId('brand_id')->nullable();
    $t->foreignId('category_id')->nullable();
    $t->decimal('wholesale_price', 10, 2)->default(0);
    $t->decimal('bulk_price', 10, 2)->default(0);
    $t->boolean('bulk_pricing_enabled')->default(false);
    $t->text('package_assortment_message')->nullable();
    $t->integer('moq')->default(1);
    $t->integer('stock')->default(0);
    $t->string('status')->default('published');
    $t->softDeletes();
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('quotes', function ($t) {
    $t->id();
    $t->foreignId('user_id')->nullable();
    $t->string('rfq_number')->unique();
    $t->string('buyer_name');
    $t->string('buyer_email');
    $t->string('buyer_phone')->nullable();
    $t->string('company_name')->nullable();
    $t->string('business_type')->nullable();
    $t->string('website')->nullable();
    $t->string('tax_number')->nullable();
    $t->string('destination_country');
    $t->string('destination_city')->nullable();
    $t->string('shipping_port')->nullable();
    $t->date('target_delivery_date')->nullable();
    $t->string('request_title')->nullable();
    $t->text('general_notes')->nullable();
    $t->string('status')->default('SUBMITTED');
    $t->softDeletes();
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('quote_items', function ($t) {
    $t->id();
    $t->foreignId('quote_id');
    $t->foreignId('product_id')->nullable();
    $t->string('product_name')->nullable();
    $t->string('sku')->nullable();
    $t->integer('quantity')->default(1);
    $t->decimal('target_price', 10, 2)->nullable();
    $t->json('specifications')->nullable();
    $t->text('notes')->nullable();
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('quote_item_attachments', function ($t) {
    $t->id();
    $t->foreignId('quote_item_id');
    $t->string('file_path');
    $t->string('original_filename')->nullable();
    $t->string('mime_type')->nullable();
    $t->integer('file_size')->nullable();
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('product_images', function ($t) {
    $t->id();
    $t->foreignId('product_id');
    $t->string('image_path');
    $t->integer('sort_order')->default(0);
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('rfq_messages', function ($t) {
    $t->id();
    $t->foreignId('quote_id');
    $t->foreignId('sender_id')->nullable();
    $t->string('sender_role')->default('customer');
    $t->text('message');
    $t->timestamps();
});

\Illuminate\Support\Facades\Schema::create('quotations', function ($t) {
    $t->id();
    $t->foreignId('quote_id');
    $t->string('quotation_number')->nullable();
    $t->decimal('total_amount', 12, 2)->default(0);
    $t->string('status')->default('DRAFT');
    $t->timestamps();
});

echo "===============================================================================\n";
echo "BACKEND PHPUNIT/ISOLATED TEST: RFQ ADMIN TRASH MANAGEMENT & UX REPAIR\n";
echo "===============================================================================\n\n";

$passed = 0;
$failed = 0;

function check(bool $condition, string $description, ?string $detail = null) {
    global $passed, $failed;
    if ($condition) {
        $passed++;
        echo "  [PASS] {$description}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$description}" . ($detail ? " -- {$detail}" : "") . "\n";
    }
}

use App\Models\User;
use App\Models\Quote;
use App\Models\QuoteItem;
use App\Models\Product;
use App\Models\Brand;
use App\Models\Category;
use Illuminate\Http\Request;
use App\Http\Controllers\Api\V1\RfqController;

// 1. Seed Users
$customer = User::create([
    'name' => 'Kareem Abdul',
    'email' => 'kareem@gulfapparels.ae',
    'role' => 'customer',
    'company_name' => 'Gulf Apparels FZE',
]);

$admin = User::create([
    'name' => 'Commercial Director',
    'email' => 'commercial@ayaanclothing.com',
    'role' => 'admin',
    'is_super_admin' => true,
]);

// 2. Seed Catalog
$brand = Brand::create(['name' => 'Ayaan Mfg', 'slug' => 'ayaan-mfg']);
$category = Category::create(['name' => 'Knits', 'slug' => 'knits']);
$product = Product::create([
    'name' => 'Pima Cotton Polo',
    'slug' => 'pima-cotton-polo',
    'sku' => 'PCP-001',
    'brand_id' => $brand->id,
    'category_id' => $category->id,
    'wholesale_price' => 15.00,
    'bulk_price' => 13.50,
    'moq' => 100,
    'stock' => 500,
]);

// 3. Test Active and Soft-Deleted Quotes
$quoteActive1 = Quote::create([
    'user_id' => $customer->id,
    'rfq_number' => 'RFQ-202611-1001',
    'buyer_name' => 'Kareem Abdul',
    'buyer_email' => 'kareem@gulfapparels.ae',
    'company_name' => 'Gulf Apparels FZE',
    'destination_country' => 'United Arab Emirates',
    'status' => 'PENDING',
]);

$quoteActive2 = Quote::create([
    'user_id' => $customer->id,
    'rfq_number' => 'RFQ-202611-1002',
    'buyer_name' => 'Kareem Abdul',
    'buyer_email' => 'kareem@gulfapparels.ae',
    'company_name' => 'Gulf Apparels FZE',
    'destination_country' => 'United Arab Emirates',
    'status' => 'APPROVED',
]);

$quoteTrashed = Quote::create([
    'user_id' => $customer->id,
    'rfq_number' => 'RFQ-202611-1003',
    'buyer_name' => 'Kareem Abdul',
    'buyer_email' => 'kareem@gulfapparels.ae',
    'company_name' => 'Gulf Apparels FZE',
    'destination_country' => 'United Arab Emirates',
    'status' => 'UNDER_REVIEW',
]);

$item = QuoteItem::create([
    'quote_id' => $quoteTrashed->id,
    'product_id' => $product->id,
    'product_name' => 'Pima Cotton Polo',
    'sku' => 'PCP-001',
    'quantity' => 250,
    'target_price' => 13.00,
]);

// Perform soft-delete
$quoteTrashed->delete();

// CHECK 1: Eloquent SoftDeletes isolation
check(Quote::count() === 2, "Test 1: Quote::count() strictly excludes soft-deleted records (2 active)");
check(Quote::onlyTrashed()->count() === 1, "Test 2: Quote::onlyTrashed()->count() returns exactly 1 soft-deleted record");

// CHECK 2: Summary API endpoint
$controller = app()->make(RfqController::class);

// Admin summary query
$reqAdmin = Request::create('/api/v1/admin/rfqs/summary', 'GET');
$reqAdmin->setUserResolver(function () use ($admin) { return $admin; });
$resAdmin = $controller->summary($reqAdmin);
$summaryData = json_decode($resAdmin->getContent(), true);

check($resAdmin->getStatusCode() === 200, "Test 3: Admin summary endpoint returns HTTP 200");
check($summaryData['data']['totalRfqs'] === 2, "Test 4: Summary totalRfqs = 2 (active only)");
check($summaryData['data']['pending'] === 1, "Test 5: Summary pending = 1 (active only)");
check($summaryData['data']['approved'] === 1, "Test 6: Summary approved = 1 (active only)");
check($summaryData['data']['deleted'] === 1, "Test 7: Summary deleted = 1 (soft-deleted count)");

// Customer summary query (must be forbidden)
$reqCust = Request::create('/api/v1/admin/rfqs/summary', 'GET');
$reqCust->setUserResolver(function () use ($customer) { return $customer; });
$resCust = $controller->summary($reqCust);
check($resCust->getStatusCode() === 403, "Test 8: Customer calling summary endpoint receives HTTP 403 Forbidden");

// CHECK 3: Customer trying to query trash via index
$reqCustTrash = Request::create('/api/v1/rfq', 'GET', ['status' => 'DELETED']);
$reqCustTrash->setUserResolver(function () use ($customer) { return $customer; });
$resCustTrash = $controller->index($reqCustTrash);
check($resCustTrash->getStatusCode() === 403, "Test 9: Customer calling index with status=DELETED receives HTTP 403 Forbidden");

// CHECK 4: Admin query deleted RFQs
$reqAdminDeleted = Request::create('/api/v1/admin/rfqs/deleted', 'GET');
$reqAdminDeleted->setUserResolver(function () use ($admin) { return $admin; });
$resAdminDeleted = $controller->deleted($reqAdminDeleted);
$deletedData = json_decode($resAdminDeleted->getContent(), true);

check($resAdminDeleted->getStatusCode() === 200, "Test 10: Admin deleted endpoint returns HTTP 200");
$deletedRfqs = $deletedData['data'];
check(count($deletedRfqs) === 1, "Test 11: Admin deleted listing contains exactly 1 soft-deleted RFQ");
check($deletedRfqs[0]['rfq_number'] === 'RFQ-202611-1003', "Test 12: Deleted listing returns RFQ-202611-1003");

// CHECK 5: Admin inspects soft-deleted RFQ
$reqShow = Request::create('/api/v1/admin/rfqs/' . $quoteTrashed->id, 'GET');
$reqShow->setUserResolver(function () use ($admin) { return $admin; });
$resShow = $controller->show($reqShow, (string) $quoteTrashed->id);
check($resShow->getStatusCode() === 200, "Test 13: Admin can view detail of soft-deleted RFQ");

// CHECK 6: Admin restores soft-deleted RFQ
$reqRestore = Request::create('/api/v1/admin/rfqs/' . $quoteTrashed->id . '/restore', 'POST');
$reqRestore->setUserResolver(function () use ($admin) { return $admin; });
$resRestore = $controller->restore($reqRestore, (string) $quoteTrashed->id);
check($resRestore->getStatusCode() === 200, "Test 14: Admin restore endpoint returns HTTP 200");

// Verify in database
$restoredQuote = Quote::find($quoteTrashed->id);
check($restoredQuote !== null, "Test 15: Restored quote is now present in active scope");
check($restoredQuote->deleted_at === null, "Test 16: Restored quote deleted_at is null");
check($restoredQuote->status === 'UNDER_REVIEW', "Test 17: Restored quote preserves original status 'UNDER_REVIEW'");
check($restoredQuote->items()->count() === 1, "Test 18: Restored quote preserves related QuoteItem");
check($restoredQuote->items()->first()->sku === 'PCP-001', "Test 19: Preserved item SKU is PCP-001");
check($restoredQuote->items()->first()->quantity === 250, "Test 20: Preserved item quantity is 250");

// Verify counters updated
check(Quote::count() === 3, "Test 21: Active quote count increased from 2 to 3");
check(Quote::onlyTrashed()->count() === 0, "Test 22: Trashed quote count decreased from 1 to 0");

echo "\n===============================================================================\n";
echo "SUMMARY: {$passed} PASSED, {$failed} FAILED\n";
echo "===============================================================================\n";

exit($failed > 0 ? 1 : 0);
