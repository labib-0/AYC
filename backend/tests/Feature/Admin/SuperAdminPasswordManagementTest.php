<?php

namespace Tests\Feature\Admin;

use App\Mail\AdminInitiatedPasswordResetMail;
use App\Mail\UserPasswordChangedMail;
use App\Models\Activity;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

/**
 * SuperAdminPasswordManagementTest — Feature test suite for Requirement 01:
 * Super Admin Password Management across Customer, Regular Admin, and Super Admin accounts.
 */
class SuperAdminPasswordManagementTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $secondSuperAdmin;
    private User $regularAdmin;
    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(\Database\Seeders\RbacPermissionCatalogSeeder::class);

        $this->superAdmin = User::factory()->create([
            'name'           => 'Primary Super Admin',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
            'email'          => 'super1_' . uniqid() . '@ayaan.test',
        ]);

        $this->secondSuperAdmin = User::factory()->create([
            'name'           => 'Secondary Super Admin',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status'         => 'active',
            'email'          => 'super2_' . uniqid() . '@ayaan.test',
        ]);

        $this->regularAdmin = User::factory()->create([
            'name'           => 'Regular Administrator',
            'role'           => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status'         => 'active',
            'email'          => 'admin_' . uniqid() . '@ayaan.test',
        ]);

        $this->customer = User::factory()->create([
            'name'           => 'Commercial Customer',
            'role'           => User::ROLE_CUSTOMER,
            'is_super_admin' => false,
            'status'         => 'active',
            'email'          => 'customer_' . uniqid() . '@ayaan.test',
        ]);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 1. Authorization Boundaries (Backend Server-Side Enforcement)
    // ──────────────────────────────────────────────────────────────────────────

    public function test_unauthenticated_request_is_denied(): void
    {
        $response = $this->postJson("/api/v1/admin/users/{$this->customer->id}/set-password", [
            'password'              => 'NewSecurePass123!',
            'password_confirmation' => 'NewSecurePass123!',
        ]);

        $response->assertStatus(401);
    }

    public function test_customer_user_is_denied_password_management(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->regularAdmin->id}/set-password", [
                'password'              => 'NewSecurePass123!',
                'password_confirmation' => 'NewSecurePass123!',
            ]);

        $response->assertStatus(403);
    }

    public function test_regular_admin_is_denied_password_management(): void
    {
        $response = $this->actingAs($this->regularAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/set-password", [
                'password'              => 'NewSecurePass123!',
                'password_confirmation' => 'NewSecurePass123!',
            ]);

        $response->assertStatus(403);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 2. Set Password Action (Direct Administrative Password Change)
    // ──────────────────────────────────────────────────────────────────────────

    public function test_super_admin_can_set_customer_password(): void
    {
        Mail::fake();

        // Create initial Sanctum tokens to verify revocation
        $this->customer->createToken('old_device_1');
        $this->customer->createToken('old_device_2');
        $this->assertEquals(2, $this->customer->tokens()->count());

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/set-password", [
                'password'              => 'NewClientPassword2026!',
                'password_confirmation' => 'NewClientPassword2026!',
                'force_password_change' => true,
                'reason'                => 'Customer account recovery request',
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        // Verify password hash updated in DB
        $this->customer->refresh();
        $this->assertTrue(Hash::check('NewClientPassword2026!', $this->customer->password));
        $this->assertTrue($this->customer->password_change_required);

        // Verify all old tokens are revoked
        $this->assertEquals(0, $this->customer->tokens()->count());

        // Verify notification mail dispatched without plaintext password
        Mail::assertQueued(UserPasswordChangedMail::class, function (UserPasswordChangedMail $mail) {
            $rendered = $mail->render();
            return $mail->hasTo($this->customer->email) &&
                   !str_contains($rendered, 'NewClientPassword2026!');
        });

        // Verify audit log created with zero secret values
        $this->assertDatabaseHas('activities', [
            'subject_id'   => $this->customer->id,
            'subject_type' => User::class,
            'action'       => 'user.password.administratively_set',
        ]);

        $activity = Activity::where('subject_id', $this->customer->id)
            ->where('action', 'user.password.administratively_set')
            ->first();
        $this->assertNotNull($activity);
        $this->assertStringNotContainsString('NewClientPassword2026!', json_encode($activity->properties));
    }

    public function test_super_admin_can_set_regular_admin_password(): void
    {
        Mail::fake();

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/administrators/{$this->regularAdmin->id}/set-password", [
                'password'              => 'AdminPass998877!',
                'password_confirmation' => 'AdminPass998877!',
                'force_password_change' => true,
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        $this->regularAdmin->refresh();
        $this->assertTrue(Hash::check('AdminPass998877!', $this->regularAdmin->password));
        $this->assertTrue($this->regularAdmin->password_change_required);
    }

    public function test_super_admin_modifying_another_super_admin_requires_confirmation_and_reason(): void
    {
        Mail::fake();

        // Attempt without confirmation or reason -> must fail
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->secondSuperAdmin->id}/set-password", [
                'password'              => 'NewSuperPassword123!',
                'password_confirmation' => 'NewSuperPassword123!',
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['confirm_super_admin', 'reason']);

        // With explicit confirmation and administrative reason -> succeeds
        $responseSuccess = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->secondSuperAdmin->id}/set-password", [
                'password'              => 'NewSuperPassword123!',
                'password_confirmation' => 'NewSuperPassword123!',
                'confirm_super_admin'   => true,
                'reason'                => 'Scheduled IT credential rotation per security directive',
            ]);

        $responseSuccess->assertStatus(200);

        $this->secondSuperAdmin->refresh();
        $this->assertTrue(Hash::check('NewSuperPassword123!', $this->secondSuperAdmin->password));
    }

    public function test_validation_rejects_passwords_under_eight_characters(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/set-password", [
                'password'              => 'short7',
                'password_confirmation' => 'short7',
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['password']);
    }

    public function test_validation_rejects_mismatched_password_confirmation(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/set-password", [
                'password'              => 'ValidPassword123!',
                'password_confirmation' => 'DifferentPassword123!',
            ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['password_confirmation']);
    }

    public function test_last_active_super_admin_cannot_be_locked_out(): void
    {
        // Deactivate second super admin leaving only one active
        $this->secondSuperAdmin->update(['status' => 'inactive']);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->superAdmin->id}/set-password", [
                'password'              => 'NewSelfPassword123!',
                'password_confirmation' => 'NewSelfPassword123!',
                'confirm_super_admin'   => true,
                'reason'                => 'Self update',
            ]);

        // Self-update is allowed
        $response->assertStatus(200);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // 3. Reset Password Action (Expiring Single-Use Password Reset Link)
    // ──────────────────────────────────────────────────────────────────────────

    public function test_super_admin_can_send_reset_link_to_customer(): void
    {
        Mail::fake();

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/send-reset-link", [
                'reason' => 'Customer clicked forgot password',
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        // Verify token created in password_reset_tokens table
        $tokenRecord = DB::table('password_reset_tokens')
            ->where('email', $this->customer->email)
            ->first();
        $this->assertNotNull($tokenRecord);

        // Verify single-use reset email dispatched
        Mail::assertQueued(AdminInitiatedPasswordResetMail::class, function (AdminInitiatedPasswordResetMail $mail) {
            return $mail->hasTo($this->customer->email);
        });

        // Verify audit log created
        $this->assertDatabaseHas('activities', [
            'subject_id'   => $this->customer->id,
            'subject_type' => User::class,
            'action'       => 'user.password.reset_link_dispatched',
        ]);
    }

    public function test_super_admin_can_send_reset_link_to_admin(): void
    {
        Mail::fake();

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/administrators/{$this->regularAdmin->id}/send-reset-link", [
                'reason' => 'Routine key rollover',
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('success', true);

        Mail::assertQueued(AdminInitiatedPasswordResetMail::class, function (AdminInitiatedPasswordResetMail $mail) {
            return $mail->hasTo($this->regularAdmin->email);
        });
    }

    public function test_reset_link_rate_limiting_enforces_cooldown(): void
    {
        Mail::fake();

        // First attempt succeeds
        $first = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/send-reset-link");
        $first->assertStatus(200);

        // Immediate second attempt within 60s cooldown fails with 429
        $second = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/users/{$this->customer->id}/send-reset-link");
        $second->assertStatus(429);
    }
}

