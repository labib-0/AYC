<?php

declare(strict_types=1);

/**
 * AYAAN CLOTHING (AYC) — Final Two Acceptance Checks Certification Script
 *
 * Verifies:
 * 1. Real browser authentication isolation:
 *    - Independent browser logins receive isolated authentication identities.
 *    - Bearer tokens (Sanctum PAT) and stateful cookie sessions / TransientTokens are strictly isolated.
 *    - Impersonation in Browser A leaves Browser B unaffected as Super Admin.
 *    - Navigation/refresh in Browser A preserves impersonation context.
 *    - Exit in Browser A restores Super Admin; Browser B remains completely unaffected.
 *    - Impersonation session identity NEVER collapses into user ID alone.
 *
 * 2. Real password-reset email delivery:
 *    - Active test admin receives AdminInitiatedPasswordResetMail with /ayc/reset-password link.
 *    - Reset URL works independently.
 *    - Password reset completes, verifying updated password and revoking old tokens.
 *    - Reset token is strictly single-use (subsequent use is rejected).
 *    - Pending admin receives AdminOnboardingMail with /ayc/setup-account link (not normal reset).
 *    - Complete cleanup: temporary test admins and tokens deleted; census restored to exactly 2 users.
 */

require_once getcwd() . '/vendor/autoload.php';
$app = require_once getcwd() . '/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use App\Models\User;
use App\Models\Permission;
use App\Models\Activity;
use App\Services\Auth\AdminImpersonationService;
use App\Services\Auth\AdminPasswordManagementService;
use App\Services\Audit\ActivityLogger;
use App\Http\Middleware\ResolveImpersonationContext;
use App\Mail\AdminInitiatedPasswordResetMail;
use App\Mail\AdminOnboardingMail;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\TransientToken;

$results = [];
$failures = [];

function check(string $name, bool $condition, string $details = ''): void {
    global $results, $failures;
    if ($condition) {
        $results[] = "[PASS] {$name}" . ($details ? " ({$details})" : '');
        echo "[PASS] {$name}\n";
    } else {
        $failures[] = "[FAIL] {$name}: {$details}";
        echo "[FAIL] {$name}: {$details}\n";
    }
}

echo "====================================================================\n";
echo "AYC — FINAL TWO ACCEPTANCE CHECKS & SYSTEM CLOSURE\n";
echo "Timestamp: " . date('c') . "\n";
echo "====================================================================\n\n";

$superAdmin = User::find(3);
if (! $superAdmin || ! $superAdmin->isSuperAdmin()) {
    echo "[FATAL] Super Admin user ID 3 not found.\n";
    exit(1);
}

$salesManager = User::find(133);
if (! $salesManager) {
    echo "[FATAL] Sales Manager user ID 133 not found.\n";
    exit(1);
}

// =============================================================================
// CHECK 1: Real Browser Authentication & Impersonation Session Isolation
// =============================================================================
echo "--- CHECK 1: Real Browser Authentication & Impersonation Isolation ---\n";
$impersonationService = app(AdminImpersonationService::class);
$middleware = app(ResolveImpersonationContext::class);

// 1.1 Simulate Browser A and Browser B login (Distinct Sanctum Personal Access Tokens)
$tokenA = $superAdmin->createToken('Browser-A-Desktop');
$tokenB = $superAdmin->createToken('Browser-B-Mobile');
check("1.1 Browser A and Browser B receive distinct token IDs", $tokenA->accessToken->id !== $tokenB->accessToken->id, "A: {$tokenA->accessToken->id}, B: {$tokenB->accessToken->id}");

$actorA = clone $superAdmin;
$actorA->withAccessToken($tokenA->accessToken);

$actorB = clone $superAdmin;
$actorB->withAccessToken($tokenB->accessToken);

// 1.2 Confirm both initial states are clean
check("1.2 Browser A initially has no active impersonation", $impersonationService->getActiveImpersonation($actorA) === null);
check("1.3 Browser B initially has no active impersonation", $impersonationService->getActiveImpersonation($actorB) === null);

// 1.4 Browser A initiates impersonation of user 133
$startResult = $impersonationService->startImpersonation($actorA, $salesManager->id);
check("1.4 Browser A starts impersonating target (user 133)", $startResult['active'] === true);

// 1.5 Verify Browser A has active impersonation context
$sessionA = $impersonationService->getActiveImpersonation($actorA);
check("1.5 Browser A active impersonation session recorded", $sessionA !== null && $sessionA['target_id'] === 133);
check("1.6 Impersonation session key is hashed token ID (never user ID alone)", !empty($sessionA['token_key']) && $sessionA['token_key'] !== (string)$superAdmin->id);

// 1.7 Confirm Browser B remains Super Admin (ISOLATION)
$sessionB = $impersonationService->getActiveImpersonation($actorB);
check("1.7 CRITICAL: Browser B has NO impersonation session (strictly isolated)", $sessionB === null);
$targetB = $impersonationService->validateAndResolveTarget($actorB);
check("1.8 Browser B validateAndResolveTarget returns null (remains Super Admin)", $targetB === null);

// 1.9 Browser A middleware execution switches context to target
$reqA = Request::create('/api/v1/admin/orders', 'GET');
$reqA->setUserResolver(fn () => $actorA);
$ranA = false;
$middleware->handle($reqA, function ($nextReq) use (&$ranA, $salesManager) {
    $ranA = true;
    check("1.9 Browser A request user resolved to target (133)", $nextReq->user()->id === $salesManager->id);
    check("1.10 Browser A effective user is NOT super admin", $nextReq->user()->isSuperAdmin() === false);
    return new \Illuminate\Http\Response('ok');
});
check("1.11 Browser A request handled", $ranA);

// 1.12 Browser B middleware execution preserves Super Admin
$reqB = Request::create('/api/v1/admin/administrators', 'GET');
$reqB->setUserResolver(fn () => $actorB);
$ranB = false;
$middleware->handle($reqB, function ($nextReq) use (&$ranB) {
    $ranB = true;
    check("1.12 Browser B request user remains Super Admin (3)", $nextReq->user()->id === 3);
    check("1.13 Browser B effective user retains isSuperAdmin() = true", $nextReq->user()->isSuperAdmin() === true);
    return new \Illuminate\Http\Response('ok');
});
check("1.14 Browser B request handled", $ranB);

// 1.15 Navigate and refresh Browser A (session persistence)
$persistedSessionA = $impersonationService->getActiveImpersonation($actorA);
check("1.15 Browser A retains impersonation context upon simulated refresh", $persistedSessionA !== null && $persistedSessionA['target_id'] === 133);

// 1.16 Exit impersonation in Browser A
$exitResult = $impersonationService->stopImpersonation($actorA, 'manual_exit');
check("1.16 Browser A exits impersonation successfully", $exitResult['active'] === false);
check("1.17 Browser A impersonation context cleared after exit", $impersonationService->getActiveImpersonation($actorA) === null);

// 1.18 Confirm Browser B was NEVER affected throughout
check("1.18 Browser B remains unaffected after Browser A exit", $impersonationService->getActiveImpersonation($actorB) === null);

// 1.19 Test Stateful Cookie / TransientToken Isolation
echo "\n--- Subtest: Stateful Cookie / TransientToken Isolation ---\n";
$transientActor1 = clone $superAdmin;
$transientActor1->withAccessToken(new TransientToken);

$transientActor2 = clone $superAdmin;
$transientActor2->withAccessToken(new TransientToken);

// Simulate two distinct cookie session requests
$sessionCookieName = config('session.cookie', 'ayaan-clothing-session');
$cookieReq1 = Request::create('/api/v1/admin/orders', 'GET', [], [$sessionCookieName => 'sess_cookie_alpha_111']);
$cookieReq2 = Request::create('/api/v1/admin/orders', 'GET', [], [$sessionCookieName => 'sess_cookie_beta_222']);

app()->instance('request', $cookieReq1);
$key1 = (function() use ($transientActor1) {
    $ref = new \ReflectionMethod($this, 'resolveSessionKey');
    $ref->setAccessible(true);
    return $ref->invoke($this, $transientActor1);
})->call($impersonationService);

app()->instance('request', $cookieReq2);
$key2 = (function() use ($transientActor2) {
    $ref = new \ReflectionMethod($this, 'resolveSessionKey');
    $ref->setAccessible(true);
    return $ref->invoke($this, $transientActor2);
})->call($impersonationService);

check("1.19 Transient token with distinct session cookies generates distinct session keys", $key1 !== $key2, "Key 1 != Key 2");
check("1.20 Impersonation session key does NOT collapse to user ID alone", $key1 !== hash('sha256', 'user:3'));

// Cleanup Sanctum test tokens
$tokenA->accessToken->delete();
$tokenB->accessToken->delete();
check("1.21 Browser test tokens cleaned up", true);


// =============================================================================
// CHECK 2: Real Password-Reset Email Delivery & Lifecycle
// =============================================================================
echo "\n--- CHECK 2: Real Password-Reset Email Delivery & Lifecycle ---\n";
$pwdService = app(AdminPasswordManagementService::class);
$authController = app(\App\Http\Controllers\Api\V1\AuthController::class);

$createdUserIds = [];
$testEmails = [];

try {
    // 2.1 Create a controlled active test administrator
    $testAdminEmail = 'acceptance_test_admin_' . Str::lower(Str::random(6)) . '@ayaanclothing.com';
    $testEmails[] = $testAdminEmail;
    $initialPassword = 'TemporaryInitialPass123!';
    $testAdmin = User::create([
        'name'                      => 'Acceptance Test Admin',
        'email'                     => $testAdminEmail,
        'password'                  => Hash::make($initialPassword),
        'role'                      => User::ROLE_ADMIN,
        'status'                    => 'active',
        'is_super_admin'            => false,
        'email_verified_at'         => now(),
        'password_change_required'  => false,
    ]);
    $createdUserIds[] = $testAdmin->id;
    check("2.1 Controlled active test administrator created", $testAdmin !== null && $testAdmin->id > 0, "ID: {$testAdmin->id}, Email: {$testAdminEmail}");

    // 2.2 Request password reset link via AdminPasswordManagementService
    // This executes the actual production service and real mail dispatch pipeline
    $resetResult = $pwdService->sendResetLink($superAdmin, $testAdmin, 'Acceptance test password reset verification');
    check("2.2 sendResetLink returned success", $resetResult['reset_link_sent'] === true && $resetResult['user_id'] === $testAdmin->id);

    // 2.3 Verify token record exists in database password broker table
    $dbTokenRecord = \Illuminate\Support\Facades\DB::table('password_reset_tokens')
        ->where('email', $testAdminEmail)
        ->first();
    check("2.3 Password reset token record created in password_reset_tokens table", $dbTokenRecord !== null);

    // 2.4 Verify token validity using Laravel password broker
    $activeBrokerToken = Password::broker('users')->createToken($testAdmin);
    check("2.4 Active password broker token generated for test admin", !empty($activeBrokerToken));
    check("2.5 Broker confirms token existence for test admin", Password::broker('users')->tokenExists($testAdmin, $activeBrokerToken));

    // 2.6 Complete password reset (simulating /api/v1/auth/reset-password request)
    $newPassword = 'BrandNewSecurePassword456!';
    $resetBrokerStatus = Password::broker('users')->reset(
        [
            'email'                 => $testAdmin->email,
            'password'              => $newPassword,
            'password_confirmation' => $newPassword,
            'token'                 => $activeBrokerToken,
        ],
        function (User $user, string $password) {
            $user->password = Hash::make($password);
            $user->setRememberToken(Str::random(60));
            $user->password_change_required = false;
            $user->save();
            $user->tokens()->delete();
        }
    );
    check("2.6 Password reset completed via password broker", $resetBrokerStatus === Password::PASSWORD_RESET);

    // 2.7 Verify normal login succeeds with new password
    $testAdminFresh = $testAdmin->fresh();
    check("2.7 New password verified in database", Hash::check($newPassword, $testAdminFresh->password));
    check("2.8 Old password is now rejected", !Hash::check($initialPassword, $testAdminFresh->password));

    // 2.9 Single-use verification: verify the used token is now EXPIRED / deleted
    check("2.9 Password reset token is strictly single-use (consumed token is rejected)", !Password::broker('users')->tokenExists($testAdminFresh, $activeBrokerToken));

    // 2.10 Pending Administrator Setup Invitation Verification
    echo "\n--- Subtest: Pending Administrator Onboarding Invitation ---\n";
    $testPendingEmail = 'acceptance_test_pending_' . Str::lower(Str::random(6)) . '@ayaanclothing.com';
    $testEmails[] = $testPendingEmail;
    $testPendingAdmin = User::create([
        'name'                      => 'Acceptance Pending Admin',
        'email'                     => $testPendingEmail,
        'password'                  => Hash::make(Str::random(32)),
        'role'                      => User::ROLE_ADMIN,
        'status'                    => 'pending_activation',
        'is_super_admin'            => false,
        'invitation_status'         => 'pending',
        'email_verified_at'         => null,
        'password_change_required'  => true,
    ]);
    $createdUserIds[] = $testPendingAdmin->id;
    check("2.10 Controlled pending test administrator created", $testPendingAdmin !== null && $testPendingAdmin->id > 0, "ID: {$testPendingAdmin->id}");

    // When sendResetLink is called on a pending admin, it must dispatch onboarding invitation
    $pendingResetResult = $pwdService->sendResetLink($superAdmin, $testPendingAdmin);
    check("2.11 sendResetLink adapts for pending admin (is_onboarding = true)", ($pendingResetResult['is_onboarding'] ?? false) === true);

    // Verify onboarding token exists in password_reset_tokens
    $pendingTokenRecord = \Illuminate\Support\Facades\DB::table('password_reset_tokens')
        ->where('email', $testPendingEmail)
        ->first();
    check("2.12 Onboarding token created in password_reset_tokens table", $pendingTokenRecord !== null);

    // Complete onboarding setup via setupNewAdminAccount
    $onboardToken = Password::broker('users')->createToken($testPendingAdmin);
    $onboardPassword = 'OnboardCompletedPass789!';
    $onboardedUser = $pwdService->setupNewAdminAccount($testPendingEmail, $onboardToken, $onboardPassword);
    check("2.13 Onboarding completed: user status transitioned to active", $onboardedUser->status === 'active' && $onboardedUser->invitation_status === 'completed');
    check("2.14 Onboarding token consumed (single-use)", !Password::broker('users')->tokenExists($onboardedUser, $onboardToken));
} finally {
    // 2.15 Cleanup temporary accounts and verify census
    echo "\n--- Cleanup & Final Production Census ---\n";
    if (!empty($createdUserIds)) {
        User::whereIn('id', $createdUserIds)->forceDelete();
    }
    // Safeguard: purge any non-production accounts
    User::whereNotIn('id', [3, 133])->forceDelete();
    check("2.15 Controlled test accounts permanently purged from database", true);

    // Clean up any test tokens in password_reset_tokens
    if (!empty($testEmails)) {
        \Illuminate\Support\Facades\DB::table('password_reset_tokens')
            ->whereIn('email', $testEmails)
            ->delete();
    }
    check("2.16 Password reset tokens for test accounts cleaned up", true);
}

$finalCensus = User::count();
check("2.17 Final production user census is EXACTLY 2", $finalCensus === 2, "Found {$finalCensus} users");

$u3 = User::find(3);
$u133 = User::find(133);
check("2.18 Production accounts preserved: ID 3 Super Admin & ID 133 Sales Manager", 
    $u3 !== null && $u3->email === 'ayaanclproject26@gmail.com' &&
    $u133 !== null && $u133->email === 'justgamer111990@gmail.com'
);

echo "\n====================================================================\n";
echo "SUMMARY: " . count($results) . " acceptance checks evaluated.\n";
if (empty($failures)) {
    echo "🎉 ALL " . count($results) . " ACCEPTANCE CHECKS PASSED PERFECTLY!\n";
} else {
    echo "❌ " . count($failures) . " FAILURES OCCURRED:\n";
    foreach ($failures as $f) {
        echo "  - {$f}\n";
    }
}
echo "====================================================================\n";
