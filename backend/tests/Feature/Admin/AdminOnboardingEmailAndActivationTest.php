<?php

namespace Tests\Feature\Admin;

use App\Mail\AdminOnboardingMail;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

/**
 * AdminOnboardingEmailAndActivationTest — Feature test suite for Requirement 02:
 * New administrator creation email, single-use activation token, account lifecycle, and resend safeguards.
 */
class AdminOnboardingEmailAndActivationTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $regularAdmin;
    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->superAdmin = User::factory()->create([
            'name'           => 'Super Admin Operator',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
            'email'          => 'super_' . uniqid() . '@ayaan.test',
        ]);

        $this->regularAdmin = User::factory()->create([
            'name'           => 'Regular Administrator',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status'         => 'active',
            'email'          => 'admin_' . uniqid() . '@ayaan.test',
        ]);

        $this->customer = User::factory()->create([
            'name'           => 'Customer User',
            'role'           => User::ROLE_CUSTOMER,
            'is_super_admin' => false,
            'status'         => 'active',
            'email'          => 'customer_' . uniqid() . '@ayaan.test',
        ]);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 1. Authorization
    // ──────────────────────────────────────────────────────────────────────────

    public function test_unauthenticated_user_cannot_create_administrator(): void
    {
        $response = $this->postJson('/api/v1/admin/administrators', [
            'name'  => 'Hacker Admin',
            'email' => 'hacker@ayaan.test',
        ]);

        $response->assertStatus(401);
    }

    public function test_customer_cannot_create_administrator(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/admin/administrators', [
                'name'  => 'Hacker Admin',
                'email' => 'hacker@ayaan.test',
            ]);

        $response->assertStatus(403);
    }

    public function test_regular_admin_without_permission_cannot_create_administrator(): void
    {
        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->postJson('/api/v1/admin/administrators', [
                'name'  => 'New Admin',
                'email' => 'newadmin@ayaan.test',
            ]);

        $response->assertStatus(403);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 2. New Administrator Creation & Onboarding Email Dispatch
    // ──────────────────────────────────────────────────────────────────────────

    public function test_super_admin_creating_admin_without_password_dispatches_onboarding_email(): void
    {
        Mail::fake();

        $newEmail = 'invited_admin_' . uniqid() . '@ayaan.test';

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/administrators', [
                'name'            => 'Invited Administrator',
                'email'           => $newEmail,
                'phone'           => '+880 1700-000000',
                'send_invitation' => true,
            ]);

        $response->assertStatus(201)
            ->assertJsonPath('success', true);

        // Verify database state: status is pending_activation, password_change_required is true
        $created = User::where('email', $newEmail)->first();
        $this->assertNotNull($created);
        $this->assertEquals(User::ROLE_ADMIN, $created->role);
        $this->assertEquals('pending_activation', $created->status);
        $this->assertTrue($created->password_change_required);
        $this->assertEquals('sent', $created->invitation_status);
        $this->assertNotNull($created->invitation_sent_at);

        // Verify setup token exists in password_reset_tokens
        $hasToken = DB::table('password_reset_tokens')
            ->where('email', $newEmail)
            ->exists();
        $this->assertTrue($hasToken);

        // Verify Mail dispatched with setup link and NO plaintext password
        Mail::assertQueued(AdminOnboardingMail::class, function (AdminOnboardingMail $mail) use ($newEmail) {
            $rendered = $mail->render();
            return $mail->hasTo($newEmail) &&
                   str_contains($mail->setupUrl, '/ayc/setup-account?token=') &&
                   str_contains($rendered, 'Activate Admin Account') &&
                   !str_contains($rendered, 'password');
        });
    }

    public function test_duplicate_submission_does_not_create_duplicate_administrators(): void
    {
        Mail::fake();

        $existingEmail = $this->regularAdmin->email;

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/administrators', [
                'name'  => 'Duplicate Admin',
                'email' => $existingEmail,
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        // Verify no extra emails dispatched
        Mail::assertNothingSent();
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 3. Account Setup & Activation Flow
    // ──────────────────────────────────────────────────────────────────────────

    public function test_invited_admin_can_activate_account_using_valid_token(): void
    {
        $newAdmin = User::factory()->create([
            'role'                     => User::ROLE_ADMIN,
            'is_super_admin'           => false,
            'status'                   => 'pending_activation',
            'password_change_required' => true,
            'invitation_status'        => 'sent',
            'invitation_sent_at'       => now(),
            'email'                    => 'activate_' . uniqid() . '@ayaan.test',
        ]);

        // Generate token through broker
        $plainToken = Password::broker('users')->createToken($newAdmin);

        // Submit activation
        $response = $this->postJson('/api/v1/auth/setup-account', [
            'email'                 => $newAdmin->email,
            'token'                 => $plainToken,
            'password'              => 'MyNewPrivatePassword2026!',
            'password_confirmation' => 'MyNewPrivatePassword2026!',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        // Verify account is now active and invitation completed
        $newAdmin->refresh();
        $this->assertEquals('active', $newAdmin->status);
        $this->assertEquals('completed', $newAdmin->invitation_status);
        $this->assertFalse($newAdmin->password_change_required);
        $this->assertTrue(Hash::check('MyNewPrivatePassword2026!', $newAdmin->password));

        // Verify token is single-use and was destroyed
        $tokenStillExists = DB::table('password_reset_tokens')
            ->where('email', $newAdmin->email)
            ->exists();
        $this->assertFalse($tokenStillExists);

        // Attempting to reuse the same token must fail
        $reuseResponse = $this->postJson('/api/v1/auth/setup-account', [
            'email'                 => $newAdmin->email,
            'token'                 => $plainToken,
            'password'              => 'AnotherPassword999!',
            'password_confirmation' => 'AnotherPassword999!',
        ]);

        $reuseResponse->assertStatus(422)
            ->assertJsonValidationErrors(['token']);
    }

    public function test_expired_token_is_rejected(): void
    {
        $newAdmin = User::factory()->create([
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'pending_activation',
            'password_change_required' => true,
            'invitation_status'        => 'sent',
            'email'                    => 'expired_' . uniqid() . '@ayaan.test',
        ]);

        $plainToken = Password::broker('users')->createToken($newAdmin);

        // Artificially age the token past 60 minutes
        DB::table('password_reset_tokens')
            ->where('email', $newAdmin->email)
            ->update(['created_at' => Carbon::now()->subMinutes(120)]);

        $response = $this->postJson('/api/v1/auth/setup-account', [
            'email'                 => $newAdmin->email,
            'token'                 => $plainToken,
            'password'              => 'MyNewPrivatePassword2026!',
            'password_confirmation' => 'MyNewPrivatePassword2026!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['token']);
    }

    public function test_pending_activation_admin_cannot_log_in_before_setup(): void
    {
        $pendingAdmin = User::factory()->create([
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'pending_activation',
            'password'                 => Hash::make('TemporaryPassword123!'),
            'password_change_required' => true,
            'email'                    => 'pending_login_' . uniqid() . '@ayaan.test',
        ]);

        $response = $this->postJson('/api/v1/auth/login', [
            'email'    => $pendingAdmin->email,
            'password' => 'TemporaryPassword123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 4. Resend Invitation Flow
    // ──────────────────────────────────────────────────────────────────────────

    public function test_super_admin_can_resend_onboarding_invitation(): void
    {
        Mail::fake();

        $pendingAdmin = User::factory()->create([
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'pending_activation',
            'password_change_required' => true,
            'invitation_status'        => 'sent',
            'invitation_sent_at'       => Carbon::now()->subMinutes(10),
            'email'                    => 'resend_' . uniqid() . '@ayaan.test',
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/administrators/{$pendingAdmin->id}/resend-invitation");

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        // Verify no duplicate account was created
        $count = User::where('email', $pendingAdmin->email)->count();
        $this->assertEquals(1, $count);

        // Verify mail dispatched
        Mail::assertQueued(AdminOnboardingMail::class, function (AdminOnboardingMail $mail) use ($pendingAdmin) {
            return $mail->hasTo($pendingAdmin->email);
        });
    }

    public function test_resend_invitation_enforces_rate_limiting(): void
    {
        Mail::fake();

        $pendingAdmin = User::factory()->create([
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'pending_activation',
            'password_change_required' => true,
            'invitation_status'        => 'sent',
            'invitation_sent_at'       => Carbon::now()->subMinutes(10),
            'email'                    => 'resend_cooldown_' . uniqid() . '@ayaan.test',
        ]);

        // First attempt succeeds
        $first = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/administrators/{$pendingAdmin->id}/resend-invitation");
        $first->assertStatus(200);

        // Immediate retry within 60s cooldown fails with 429
        $second = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/administrators/{$pendingAdmin->id}/resend-invitation");
        $second->assertStatus(429);
    }
}

