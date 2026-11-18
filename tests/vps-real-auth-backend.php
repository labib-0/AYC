<?php

/**
 * VPS Real Backend Authentication Verification
 * Prompt 9: Final Deployment Readiness & Pre-Production Release Gate
 *
 * Verifies real email/password authentication against the Laravel API backend
 * in ayaan_testing database:
 * 1. Real Customer authentication with valid credentials -> returns Sanctum plainTextToken.
 * 2. Invalid password rejection (HTTP 422).
 * 3. Role boundary enforcement: Admin credentials rejected on Customer login endpoint.
 * 4. Real Admin authentication with valid credentials -> returns Sanctum token.
 * 5. Role boundary enforcement: Customer credentials rejected on Admin login endpoint.
 * 6. Suspended account rejection (HTTP 422).
 */

$backendDir = is_dir('/var/www/ayaan/current/backend')
    ? '/var/www/ayaan/current/backend'
    : dirname(__DIR__) . '/backend';

require_once $backendDir . '/vendor/autoload.php';

$app = require_once $backendDir . '/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

echo "=== AYAAN CLOTHING: REAL BACKEND AUTHENTICATION VERIFICATION ===\n\n";

$authController = app(\App\Http\Controllers\Api\V1\AuthController::class);

// 1. Prepare disposable test users in ayaan_testing
$customerEmail = 'prompt9.customer@ayaanclothing.com';
$adminEmail = 'prompt9.admin@ayaanclothing.com';
$password = 'SecretPass123!@#';

User::where('email', $customerEmail)->forceDelete();
User::where('email', $adminEmail)->forceDelete();

$customer = User::create([
    'name' => 'Prompt 9 Customer',
    'email' => $customerEmail,
    'password' => Hash::make($password),
    'role' => User::ROLE_CUSTOMER,
    'status' => 'active',
    'email_verified_at' => now(),
]);

$admin = User::create([
    'name' => 'Prompt 9 Admin',
    'email' => $adminEmail,
    'password' => Hash::make($password),
    'role' => User::ROLE_ADMIN,
    'status' => 'active',
    'access_level' => 'admin',
    'is_super_admin' => false,
    'email_verified_at' => now(),
]);

echo "Created test users:\n";
echo "  - Customer: {$customerEmail} (ID: {$customer->id})\n";
echo "  - Admin:    {$adminEmail} (ID: {$admin->id})\n\n";

$passed = 0;
$failed = 0;

function assertCheck($cond, $label) {
    global $passed, $failed;
    if ($cond) {
        echo "  [PASS] {$label}\n";
        $passed++;
    } else {
        echo "  [FAIL] {$label}\n";
        $failed++;
    }
}

// ── Test 1: Customer Login with Valid Credentials ──
echo "--- Test 1: Real Customer Login with Valid Credentials ---\n";
try {
    $req = \App\Http\Requests\Auth\LoginRequest::create('/api/v1/auth/login', 'POST', [
        'email' => $customerEmail,
        'password' => $password,
    ]);
    $req->setContainer(app())->validateResolved();

    $response = $authController->login($req);
    $data = $response->getData(true);

    assertCheck($response->getStatusCode() === 200, "Customer login returns HTTP 200 OK");
    assertCheck(!empty($data['data']['token']), "Customer login returns non-empty Sanctum plainTextToken");
    assertCheck($data['data']['user']['role'] === 'customer', "Authenticated user role is 'customer'");
    assertCheck($customer->tokens()->count() >= 1, "Sanctum personal_access_tokens record persisted in database");
} catch (\Exception $e) {
    assertCheck(false, "Customer login failed with exception: " . $e->getMessage());
}

// ── Test 2: Customer Login with Invalid Password ──
echo "\n--- Test 2: Customer Login with Invalid Password ---\n";
try {
    $req = \App\Http\Requests\Auth\LoginRequest::create('/api/v1/auth/login', 'POST', [
        'email' => $customerEmail,
        'password' => 'WrongPassword999!',
    ]);
    $req->setContainer(app())->validateResolved();

    $authController->login($req);
    assertCheck(false, "Invalid password was unexpectedly accepted");
} catch (ValidationException $e) {
    $errors = $e->errors();
    assertCheck(isset($errors['email']), "ValidationException raised for invalid credentials");
    assertCheck(str_contains($errors['email'][0], 'do not match'), "Error message contains 'do not match our records'");
}

// ── Test 3: Customer Login Endpoint Rejects Admin Credentials ──
echo "\n--- Test 3: Customer Login Endpoint Rejects Admin Account ---\n";
try {
    $req = \App\Http\Requests\Auth\LoginRequest::create('/api/v1/auth/login', 'POST', [
        'email' => $adminEmail,
        'password' => $password,
    ]);
    $req->setContainer(app())->validateResolved();

    $authController->login($req);
    assertCheck(false, "Admin account was unexpectedly permitted on customer login");
} catch (ValidationException $e) {
    $errors = $e->errors();
    assertCheck(isset($errors['email']), "ValidationException raised for admin on customer endpoint");
    assertCheck(str_contains($errors['email'][0], 'cannot be used for customer login'), "Strict error message: 'These credentials cannot be used for customer login.'");
}

// ── Test 4: Admin Login Endpoint Authenticates Admin Account ──
echo "\n--- Test 4: Real Admin Login with Valid Credentials ---\n";
try {
    $req = \App\Http\Requests\Auth\LoginRequest::create('/api/v1/auth/admin/login', 'POST', [
        'email' => $adminEmail,
        'password' => $password,
    ]);
    $req->setContainer(app())->validateResolved();

    // Bind bot protection service override that validates clean
    app()->bind(\App\Services\Security\NativeBotProtectionService::class, function () {
        return new class extends \App\Services\Security\NativeBotProtectionService {
            public function validateSubmission(\Illuminate\Http\Request $request, string $expectedAction, int $minSeconds = 2, int $maxSeconds = 900, bool $requireToken = true): ?string {
                return null;
            }
        };
    });

    $response = $authController->adminLogin($req);
    $data = $response->getData(true);

    assertCheck($response->getStatusCode() === 200, "Admin login returns HTTP 200 OK");
    assertCheck(!empty($data['data']['token']), "Admin login returns valid Sanctum plainTextToken");
    assertCheck($data['data']['user']['role'] === 'admin', "Authenticated admin user role is 'admin'");
} catch (\Exception $e) {
    assertCheck(false, "Admin login failed with exception: " . $e->getMessage());
}

// ── Test 5: Admin Login Endpoint Rejects Customer Credentials ──
echo "\n--- Test 5: Admin Login Endpoint Rejects Customer Account ---\n";
try {
    $req = \App\Http\Requests\Auth\LoginRequest::create('/api/v1/auth/admin/login', 'POST', [
        'email' => $customerEmail,
        'password' => $password,
    ]);
    $req->setContainer(app())->validateResolved();

    $authController->adminLogin($req);
    assertCheck(false, "Customer account was unexpectedly permitted on admin login");
} catch (ValidationException $e) {
    $errors = $e->errors();
    assertCheck(isset($errors['email']), "ValidationException raised for customer on admin endpoint");
    assertCheck(str_contains($errors['email'][0], 'cannot be used for administrator login'), "Strict error message: 'These credentials cannot be used for administrator login.'");
}

// ── Test 6: Suspended Account Rejection ──
echo "\n--- Test 6: Suspended Customer Account Rejection ---\n";
$customer->update(['status' => 'suspended']);
try {
    $req = \App\Http\Requests\Auth\LoginRequest::create('/api/v1/auth/login', 'POST', [
        'email' => $customerEmail,
        'password' => $password,
    ]);
    $req->setContainer(app())->validateResolved();

    $authController->login($req);
    assertCheck(false, "Suspended account was unexpectedly permitted to log in");
} catch (ValidationException $e) {
    $errors = $e->errors();
    assertCheck(isset($errors['email']), "ValidationException raised for suspended account");
    assertCheck(str_contains($errors['email'][0], 'suspended'), "Error message contains 'suspended'");
}

// Cleanup
$customer->tokens()->delete();
$admin->tokens()->delete();
$customer->forceDelete();
$admin->forceDelete();

echo "\n===============================================================================\n";
echo "AUTHENTICATION VERIFICATION SUMMARY: {$passed} PASSED | {$failed} FAILED\n";
echo "===============================================================================\n";

if ($failed === 0) {
    echo "EXECUTIVE VERDICT: REAL BACKEND EMAIL/PASSWORD AUTHENTICATION FULLY VERIFIED\n";
} else {
    exit(1);
}
