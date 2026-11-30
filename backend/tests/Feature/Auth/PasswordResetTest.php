<?php

namespace Tests\Feature\Auth;

use App\Mail\AdminInitiatedPasswordResetMail;
use App\Mail\CustomerPasswordResetMail;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    // ──────────────────────────────────────────────────────────────────────────
    // CUSTOMER PASSWORD RECOVERY
    // ──────────────────────────────────────────────────────────────────────────

    public function test_registered_customer_requests_reset_and_email_is_dispatched(): void
    {
        Mail::fake();

        $customer = User::factory()->create([
            'email' => 'buyer@ayaanclothing.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'buyer@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        $this->assertDatabaseHas('password_reset_tokens', [
            'email' => 'buyer@ayaanclothing.com',
        ]);

        Mail::assertQueued(CustomerPasswordResetMail::class, function ($mail) use ($customer) {
            return $mail->hasTo($customer->email) &&
                   str_contains($mail->resetUrl, '/reset-password?token=') &&
                   str_contains($mail->resetUrl, 'email=' . urlencode($customer->email));
        });
    }

    public function test_customer_forgot_password_alias_endpoint_also_works(): void
    {
        Mail::fake();

        $customer = User::factory()->create([
            'email' => 'alias_buyer@ayaanclothing.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/password/forgot', [
            'email' => 'alias_buyer@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
            ]);

        Mail::assertQueued(CustomerPasswordResetMail::class);
    }

    public function test_unknown_customer_email_returns_neutral_response_without_email_dispatch(): void
    {
        Mail::fake();

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'nonexistent_customer@ayaanclothing.com',
        ]);

        // Prevents account enumeration: returns generic 200 success without dispatching email
        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'nonexistent_customer@ayaanclothing.com',
        ]);

        Mail::assertNothingSent();
    }

    public function test_customer_forgot_password_endpoint_ignores_administrator_accounts_with_neutral_response(): void
    {
        Mail::fake();

        $admin = User::factory()->create([
            'email'  => 'admin_target@ayaanclothing.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'admin_target@ayaanclothing.com',
        ]);

        // Customer endpoint only queries customer accounts; admin receives identical neutral response
        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        // Customer mail and customer reset token must NEVER be issued for an administrator
        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'admin_target@ayaanclothing.com',
        ]);

        Mail::assertNothingSent();
    }

    public function test_ineligible_customer_returns_neutral_response_without_email_dispatch(): void
    {
        Mail::fake();

        $bannedCustomer = User::factory()->create([
            'email'  => 'banned_buyer@ayaanclothing.com',
            'role'   => User::ROLE_CUSTOMER,
            'status' => 'banned',
        ]);

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'banned_buyer@ayaanclothing.com',
        ]);

        // Ineligible accounts receive the identical neutral response without dispatch
        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'banned_buyer@ayaanclothing.com',
        ]);

        Mail::assertNothingSent();
    }

    public function test_customer_can_reset_password_with_valid_token_and_authenticate(): void
    {
        $customer = User::factory()->create([
            'email'    => 'valid_buyer@ayaanclothing.com',
            'password' => Hash::make('OldPassword123!'),
            'role'     => User::ROLE_CUSTOMER,
        ]);

        $token = Password::broker('users')->createToken($customer);

        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'valid_buyer@ayaanclothing.com',
            'password'              => 'NewSecretPassword456!',
            'password_confirmation' => 'NewSecretPassword456!',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
            ]);

        // Verify password updated in database
        $freshCustomer = $customer->fresh();
        $this->assertTrue(Hash::check('NewSecretPassword456!', $freshCustomer->password));
        $this->assertFalse(Hash::check('OldPassword123!', $freshCustomer->password));

        // Verify authentication with new credentials works
        $loginRes = $this->postJson('/api/v1/auth/customer/login', [
            'email'    => 'valid_buyer@ayaanclothing.com',
            'password' => 'NewSecretPassword456!',
        ]);
        $loginRes->assertStatus(200);

        // Verify old credentials fail
        $failedLogin = $this->postJson('/api/v1/auth/customer/login', [
            'email'    => 'valid_buyer@ayaanclothing.com',
            'password' => 'OldPassword123!',
        ]);
        $failedLogin->assertStatus(422);
    }

    public function test_customer_reset_password_fails_with_invalid_token(): void
    {
        $customer = User::factory()->create([
            'email' => 'invalid_tok_buyer@ayaanclothing.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => 'invalid-token-12345',
            'email'                 => 'invalid_tok_buyer@ayaanclothing.com',
            'password'              => 'NewPassword789!',
            'password_confirmation' => 'NewPassword789!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_customer_reset_password_fails_with_expired_token(): void
    {
        $customer = User::factory()->create([
            'email' => 'expired_buyer@ayaanclothing.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $token = Password::broker('users')->createToken($customer);

        // Travel 65 minutes into the future (past default 60m expiry)
        $this->travel(65)->minutes();

        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'expired_buyer@ayaanclothing.com',
            'password'              => 'NewPassword789!',
            'password_confirmation' => 'NewPassword789!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_customer_reset_token_is_single_use_and_cannot_be_reused(): void
    {
        $customer = User::factory()->create([
            'email'    => 'single_use_buyer@ayaanclothing.com',
            'password' => Hash::make('FirstPassword1!'),
            'role'     => User::ROLE_CUSTOMER,
        ]);

        $token = Password::broker('users')->createToken($customer);

        // First reset with token succeeds
        $firstRes = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'single_use_buyer@ayaanclothing.com',
            'password'              => 'SecondPassword2@',
            'password_confirmation' => 'SecondPassword2@',
        ]);
        $firstRes->assertStatus(200);

        // Second reset attempting to reuse the same token must fail
        $secondRes = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'single_use_buyer@ayaanclothing.com',
            'password'              => 'ThirdPassword3#',
            'password_confirmation' => 'ThirdPassword3#',
        ]);
        $secondRes->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    public function test_customer_reset_endpoint_cannot_reset_an_administrator_password(): void
    {
        $admin = User::factory()->create([
            'email'    => 'admin_victim@ayaanclothing.com',
            'password' => Hash::make('AdminOriginalPassword1!'),
            'role'     => User::ROLE_ADMIN,
            'status'   => 'active',
        ]);

        $token = Password::broker('users')->createToken($admin);

        // Attempting to reset admin via customer endpoint must be rejected
        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'admin_victim@ayaanclothing.com',
            'password'              => 'HackedAdminPassword2@',
            'password_confirmation' => 'HackedAdminPassword2@',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        // Admin original password must remain intact
        $this->assertTrue(Hash::check('AdminOriginalPassword1!', $admin->fresh()->password));
    }

    // ──────────────────────────────────────────────────────────────────────────
    // ADMINISTRATOR PASSWORD RECOVERY
    // ──────────────────────────────────────────────────────────────────────────

    public function test_active_administrator_requests_reset_and_admin_mail_is_dispatched(): void
    {
        Mail::fake();

        $admin = User::factory()->create([
            'email'  => 'admin_staff@ayaanclothing.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/v1/auth/admin/forgot-password', [
            'email' => 'admin_staff@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible administrator account exists for this email address, password recovery instructions will be sent. Please check your inbox.',
            ]);

        $this->assertDatabaseHas('password_reset_tokens', [
            'email' => 'admin_staff@ayaanclothing.com',
        ]);

        Mail::assertQueued(AdminInitiatedPasswordResetMail::class, function ($mail) use ($admin) {
            return $mail->hasTo($admin->email) &&
                   str_contains($mail->resetUrl, '/efg27/reset-password?token=') &&
                   str_contains($mail->resetUrl, 'email=' . urlencode($admin->email));
        });
    }

    public function test_admin_forgot_password_unknown_email_returns_neutral_response(): void
    {
        Mail::fake();

        $response = $this->postJson('/api/v1/auth/admin/forgot-password', [
            'email' => 'unknown_admin@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible administrator account exists for this email address, password recovery instructions will be sent. Please check your inbox.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'unknown_admin@ayaanclothing.com',
        ]);

        Mail::assertNothingSent();
    }

    public function test_admin_forgot_password_customer_email_returns_neutral_response_without_mail(): void
    {
        Mail::fake();

        $customer = User::factory()->create([
            'email' => 'regular_customer@ayaanclothing.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/admin/forgot-password', [
            'email' => 'regular_customer@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible administrator account exists for this email address, password recovery instructions will be sent. Please check your inbox.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'regular_customer@ayaanclothing.com',
        ]);

        // Customer must never receive admin reset email
        Mail::assertNothingSent();
    }

    public function test_pending_administrator_cannot_bypass_onboarding_via_forgot_password(): void
    {
        Mail::fake();

        $pendingAdmin = User::factory()->create([
            'email'             => 'pending_admin@ayaanclothing.com',
            'role'              => User::ROLE_ADMIN,
            'status'            => 'pending_activation',
            'invitation_status' => 'pending',
        ]);

        $response = $this->postJson('/api/v1/auth/admin/forgot-password', [
            'email' => 'pending_admin@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible administrator account exists for this email address, password recovery instructions will be sent. Please check your inbox.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'pending_admin@ayaanclothing.com',
        ]);

        // Must NOT dispatch self-service reset mail; onboarding invitation token is required
        Mail::assertNothingSent();
    }

    public function test_inactive_administrator_cannot_bypass_restrictions_via_forgot_password(): void
    {
        Mail::fake();

        $inactiveAdmin = User::factory()->create([
            'email'  => 'suspended_admin@ayaanclothing.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'inactive',
        ]);

        $response = $this->postJson('/api/v1/auth/admin/forgot-password', [
            'email' => 'suspended_admin@ayaanclothing.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible administrator account exists for this email address, password recovery instructions will be sent. Please check your inbox.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'suspended_admin@ayaanclothing.com',
        ]);

        Mail::assertNothingSent();
    }

    public function test_active_administrator_can_reset_password_with_valid_token(): void
    {
        $admin = User::factory()->create([
            'email'    => 'active_admin@ayaanclothing.com',
            'password' => Hash::make('AdminOldPass123!'),
            'role'     => User::ROLE_ADMIN,
            'status'   => 'active',
        ]);

        $token = Password::broker('users')->createToken($admin);

        $response = $this->postJson('/api/v1/auth/admin/reset-password', [
            'token'                 => $token,
            'email'                 => 'active_admin@ayaanclothing.com',
            'password'              => 'AdminNewPass456!',
            'password_confirmation' => 'AdminNewPass456!',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
            ]);

        // Verify password updated in database
        $freshAdmin = $admin->fresh();
        $this->assertTrue(Hash::check('AdminNewPass456!', $freshAdmin->password));
        $this->assertFalse(Hash::check('AdminOldPass123!', $freshAdmin->password));

        // Verify admin authentication with new password succeeds
        $loginRes = $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'active_admin@ayaanclothing.com',
            'password' => 'AdminNewPass456!',
        ]);
        $loginRes->assertStatus(200);

        // Verify old password fails
        $failedLogin = $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'active_admin@ayaanclothing.com',
            'password' => 'AdminOldPass123!',
        ]);
        $failedLogin->assertStatus(422);
    }

    public function test_admin_reset_endpoint_cannot_reset_a_customer_password(): void
    {
        $customer = User::factory()->create([
            'email'    => 'customer_target@ayaanclothing.com',
            'password' => Hash::make('CustomerOriginalPass1!'),
            'role'     => User::ROLE_CUSTOMER,
        ]);

        $token = Password::broker('users')->createToken($customer);

        // Admin reset endpoint must reject customer account
        $response = $this->postJson('/api/v1/auth/admin/reset-password', [
            'token'                 => $token,
            'email'                 => 'customer_target@ayaanclothing.com',
            'password'              => 'HackedCustomerPass2@',
            'password_confirmation' => 'HackedCustomerPass2@',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $this->assertTrue(Hash::check('CustomerOriginalPass1!', $customer->fresh()->password));
    }

    public function test_admin_reset_token_cannot_be_reused(): void
    {
        $admin = User::factory()->create([
            'email'    => 'reused_tok_admin@ayaanclothing.com',
            'password' => Hash::make('AdminPassOne1!'),
            'role'     => User::ROLE_ADMIN,
            'status'   => 'active',
        ]);

        $token = Password::broker('users')->createToken($admin);

        // First reset succeeds
        $firstRes = $this->postJson('/api/v1/auth/admin/reset-password', [
            'token'                 => $token,
            'email'                 => 'reused_tok_admin@ayaanclothing.com',
            'password'              => 'AdminPassTwo2@',
            'password_confirmation' => 'AdminPassTwo2@',
        ]);
        $firstRes->assertStatus(200);

        // Second reset attempting reuse fails
        $secondRes = $this->postJson('/api/v1/auth/admin/reset-password', [
            'token'                 => $token,
            'email'                 => 'reused_tok_admin@ayaanclothing.com',
            'password'              => 'AdminPassThree3#',
            'password_confirmation' => 'AdminPassThree3#',
        ]);
        $secondRes->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }
}
