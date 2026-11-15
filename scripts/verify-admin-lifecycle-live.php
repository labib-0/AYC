<?php

$backendDir = is_dir(__DIR__ . '/current/backend') 
    ? __DIR__ . '/current/backend' 
    : (is_dir(__DIR__ . '/backend') ? __DIR__ . '/backend' : __DIR__ . '/../backend');

require $backendDir . '/vendor/autoload.php';
$app = require_once $backendDir . '/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use App\Models\User;
use App\Models\Role;
use App\Http\Controllers\Api\V1\Admin\AdminUserController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

echo "=== AYAAN CLOTHING PRODUCTION LIVE VERIFICATION ===\n";

// 1. Check Super Admin
$superAdmin = User::where('email', 'ayaanclproject26@gmail.com')->first();
if (!$superAdmin || !$superAdmin->isSuperAdmin()) {
    echo "FAIL: Super admin not found or not super admin\n";
    exit(1);
}
echo "PASS: Super Admin verified (ID: {$superAdmin->id}, email: {$superAdmin->email})\n";

// 2. Test Super Admin Protection
$controller = app(AdminUserController::class);

// 2a. Attempt self-deletion by Super Admin
$requestSelf = Request::create('/api/v1/admin/administrators/' . $superAdmin->id, 'DELETE');
$requestSelf->setUserResolver(function() use ($superAdmin) {
    return $superAdmin;
});
$responseSelf = $controller->destroy($requestSelf, $superAdmin->id);
$dataSelf = json_decode($responseSelf->getContent(), true);
if ($responseSelf->getStatusCode() === 422) {
    echo "PASS: Self-deletion of Super Admin blocked with status 422 ({$dataSelf['message']})\n";
} else {
    echo "FAIL: Self-deletion was not blocked with 422! Status: {$responseSelf->getStatusCode()}\n";
    exit(1);
}

// 2b. Attempt deletion of Super Admin by a non-self actor (testing line 591 protection)
$dummyAdmin = new User();
$dummyAdmin->id = 999999;
$dummyAdmin->role = User::ROLE_ADMIN;
$dummyAdmin->is_super_admin = true;

$requestOther = Request::create('/api/v1/admin/administrators/' . $superAdmin->id, 'DELETE');
$requestOther->setUserResolver(function() use ($dummyAdmin) {
    return $dummyAdmin;
});
$responseOther = $controller->destroy($requestOther, $superAdmin->id);
$dataOther = json_decode($responseOther->getContent(), true);
if ($responseOther->getStatusCode() === 403) {
    echo "PASS: Super Admin deletion by another actor blocked with status 403 ({$dataOther['message']})\n";
} else {
    echo "FAIL: Super Admin deletion by another actor not blocked with 403! Status: {$responseOther->getStatusCode()}\n";
    exit(1);
}

// 3. Invite a new test administrator
$testEmail = 'audit-verify-admin@ayaanclothing.com';
// Clean up if left from previous runs
User::where('email', $testEmail)->forceDelete();
DB::table('password_reset_tokens')->where('email', $testEmail)->delete();

$inviteRequest = Request::create('/api/v1/admin/administrators', 'POST', [
    'name' => 'Audit Verify Admin',
    'email' => $testEmail,
    'role_slugs' => ['order_manager'],
    'send_invitation' => true,
]);
$inviteRequest->setUserResolver(function() use ($superAdmin) {
    return $superAdmin;
});
$inviteResponse = $controller->store($inviteRequest);
if ($inviteResponse->getStatusCode() !== 201) {
    echo "FAIL: Admin creation/invitation failed: " . $inviteResponse->getContent() . "\n";
    exit(1);
}
$createdAdmin = User::where('email', $testEmail)->first();
echo "PASS: Test admin created (ID: {$createdAdmin->id}, Status: {$createdAdmin->status}, Invitation: {$createdAdmin->invitation_status})\n";

// 4. Generate/verify invitation token
$token = \Illuminate\Support\Facades\Password::broker('users')->createToken($createdAdmin);
$tokenRecord = DB::table('password_reset_tokens')->where('email', $testEmail)->first();
if (!$tokenRecord) {
    echo "FAIL: No password reset / invitation token found in password_reset_tokens\n";
    exit(1);
}
echo "PASS: Invitation token generated and recorded successfully in password_reset_tokens\n";

// 5. Complete Account Setup via AuthController::setupAdminAccount endpoint
$authController = app(\App\Http\Controllers\Api\V1\AuthController::class);
$setupRequest = Request::create('/api/v1/auth/admin/setup-account', 'POST', [
    'email' => $testEmail,
    'token' => $token,
    'password' => 'SecureTestPass123!@#',
    'password_confirmation' => 'SecureTestPass123!@#',
]);
$setupResponse = $authController->setupAdminAccount($setupRequest);
if ($setupResponse->getStatusCode() !== 200) {
    echo "FAIL: setupAdminAccount failed: " . $setupResponse->getContent() . "\n";
    exit(1);
}
$createdAdmin->refresh();
if ($createdAdmin->status !== 'active' || $createdAdmin->invitation_status !== 'completed') {
    echo "FAIL: Account setup did not activate admin: status={$createdAdmin->status}, inv={$createdAdmin->invitation_status}\n";
    exit(1);
}
echo "PASS: Account setup completed successfully via public API (Status: {$createdAdmin->status}, Invitation: {$createdAdmin->invitation_status})\n";

// 6. Test Hard Delete
$deleteRequest = Request::create('/api/v1/admin/administrators/' . $createdAdmin->id, 'DELETE');
$deleteRequest->setUserResolver(function() use ($superAdmin) {
    return $superAdmin;
});
$deleteResponse = $controller->destroy($deleteRequest, $createdAdmin->id);
if ($deleteResponse->getStatusCode() !== 200) {
    echo "FAIL: Admin deletion failed: " . $deleteResponse->getContent() . "\n";
    exit(1);
}
$existsInDb = DB::table('users')->where('email', $testEmail)->exists();
if ($existsInDb) {
    echo "FAIL: Admin was not hard deleted! Still exists in database table 'users'\n";
    exit(1);
}
echo "PASS: Administrator successfully hard-deleted (0 rows in 'users' table)\n";

// 7. Verify Immediate Re-invitation / Re-use of the SAME Email
$reInviteResponse = $controller->store($inviteRequest);
if ($reInviteResponse->getStatusCode() !== 201) {
    echo "FAIL: Re-invitation with same email failed! Status: " . $reInviteResponse->getStatusCode() . " - " . $reInviteResponse->getContent() . "\n";
    exit(1);
}
$reCreatedAdmin = User::where('email', $testEmail)->first();
echo "PASS: Email reuse confirmed: Re-created admin with SAME email (New ID: {$reCreatedAdmin->id})\n";

// 8. Clean up: Delete the re-created test admin so database stays 100% clean
$cleanDeleteRequest = Request::create('/api/v1/admin/administrators/' . $reCreatedAdmin->id, 'DELETE');
$cleanDeleteRequest->setUserResolver(function() use ($superAdmin) {
    return $superAdmin;
});
$cleanDeleteResponse = $controller->destroy($cleanDeleteRequest, $reCreatedAdmin->id);
if ($cleanDeleteResponse->getStatusCode() !== 200) {
    echo "FAIL: Clean delete failed: " . $cleanDeleteResponse->getContent() . "\n";
    exit(1);
}
echo "PASS: Final cleanup successful. Test admin hard-deleted.\n";

// 9. Census Verification
$totalUsers = DB::table('users')->count();
$totalOrders = DB::table('orders')->count();
$activeProducts = DB::table('products')->whereNull('deleted_at')->count();
$totalVariants = DB::table('product_variants')->count();
$totalCategories = DB::table('categories')->count();
$totalBrands = DB::table('brands')->count();
$productStockSum = (int) DB::table('products')->whereNull('deleted_at')->sum('stock');
$warehouseInventorySum = (int) DB::table('inventories')->sum('quantity');

echo "\n--- FINAL PRODUCTION CENSUS ---\n";
echo "Total Users in DB:          {$totalUsers} (Expected: 1)\n";
echo "Total Orders in DB:         {$totalOrders} (Expected: 0)\n";
echo "Active Products:            {$activeProducts} (Expected: 149)\n";
echo "Total Variants:             {$totalVariants} (Expected: 81)\n";
echo "Total Categories:           {$totalCategories} (Expected: 50)\n";
echo "Total Brands:               {$totalBrands} (Expected: 124)\n";
echo "Product Table Stock Sum:    {$productStockSum} (Expected: 245361)\n";
echo "Physical Warehouse Stock:   {$warehouseInventorySum} (Expected: 314924)\n";

if ($totalUsers === 1 && $totalOrders === 0 && $activeProducts === 149 && $totalVariants === 81 && $totalCategories === 50 && $totalBrands === 124 && $warehouseInventorySum === 314924 && $productStockSum === 245361) {
    echo "\n🎉 ALL PRODUCTION AUDIT INVARIANTS 100% CONFIRMED!\n";
} else {
    echo "\nFAIL: Census mismatch!\n";
    exit(1);
}
