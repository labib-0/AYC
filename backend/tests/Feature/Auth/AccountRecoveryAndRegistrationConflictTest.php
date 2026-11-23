<?php

namespace Tests\Feature\Auth;

use App\Mail\AdminInitiatedPasswordResetMail;
use App\Mail\CustomerPasswordResetMail;
use App\Models\Role;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class AccountRecoveryAndRegistrationConflictTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Scenario 1: Existing customer requests password reset -> Valid reset process
     */
    public function test_scenario_1_existing_customer_requests_password_reset_success(): void
    {
        Mail::fake();

        $customer = User::factory()->create([
            'email'  => 'valid.buyer@example.com',
            'role'   => User::ROLE_CUSTOMER,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'valid.buyer@example.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        $this->assertDatabaseHas('password_reset_tokens', [
            'email' => 'valid.buyer@example.com',
        ]);

        Mail::assertQueued(CustomerPasswordResetMail::class, function ($mail) use ($customer) {
            return $mail->hasTo($customer->email) &&
                   str_contains($mail->resetUrl, '/reset-password?token=');
        });
    }

    /**
     * Scenario 2: Unknown email requests customer reset -> Generic response
     */
    public function test_scenario_2_unknown_email_requests_customer_reset_neutral_response(): void
    {
        Mail::fake();

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'completely.unknown@example.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'completely.unknown@example.com',
        ]);

        Mail::assertNothingSent();
    }

    /**
     * Scenario 3: Administrator-only email requests customer reset -> Same generic response without token
     */
    public function test_scenario_3_admin_email_requests_customer_reset_neutral_response(): void
    {
        Mail::fake();

        $admin = User::factory()->create([
            'email'  => 'mdejmulislam12@gmail.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'mdejmulislam12@gmail.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        // Must NOT issue customer reset token for an administrator
        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'mdejmulislam12@gmail.com',
        ]);

        Mail::assertNothingSent();
    }

    /**
     * Scenario 4: Existing customer tries to register again -> Duplicate prevented
     */
    public function test_scenario_4_existing_customer_tries_to_register_again(): void
    {
        User::factory()->create([
            'email' => 'existing.customer@example.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Duplicate Customer',
            'email'                 => 'existing.customer@example.com',
            'password'              => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $errorMsg = $response->json('errors.email.0');
        $this->assertStringContainsString('This email cannot be used for a new registration', $errorMsg);
    }

    /**
     * Scenario 5: Administrator-only email tries customer registration -> Duplicate prevented without role leak
     */
    public function test_scenario_5_admin_tries_customer_registration_duplicate_prevented(): void
    {
        User::factory()->create([
            'email'  => 'mdejmulislam12@gmail.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Md Ejmul Islam',
            'email'                 => 'mdejmulislam12@gmail.com',
            'password'              => 'NewCustomerPassword123!',
            'password_confirmation' => 'NewCustomerPassword123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $errorMsg = $response->json('errors.email.0');
        $this->assertStringContainsString('This email cannot be used for a new registration', $errorMsg);
        // Privacy rule: must not reveal that the account is an administrator
        $this->assertStringNotContainsStringIgnoringCase('admin', $errorMsg);
    }

    /**
     * Scenario 6: New unused email registers -> Successful registration
     */
    public function test_scenario_6_new_unused_email_registers_successfully(): void
    {
        $response = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Fresh New Customer',
            'email'                 => 'brand.new.customer@example.com',
            'password'              => 'SecretPass123!',
            'password_confirmation' => 'SecretPass123!',
        ]);

        $response->assertStatus(201);
        $this->assertDatabaseHas('users', [
            'email' => 'brand.new.customer@example.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);
    }

    /**
     * Scenario 7: Email submitted with different letter case -> Correct duplicate detection
     */
    public function test_scenario_7_email_with_different_letter_case_detected_as_duplicate(): void
    {
        User::factory()->create([
            'email'  => 'mdejmulislam12@gmail.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'active',
        ]);

        $response = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Ejmul Islam',
            'email'                 => 'MdEjmulIslam12@Gmail.Com',
            'password'              => 'Pass123!456',
            'password_confirmation' => 'Pass123!456',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $errorMsg = $response->json('errors.email.0');
        $this->assertStringContainsString('This email cannot be used for a new registration', $errorMsg);
    }

    /**
     * Scenario 8: Email submitted with whitespace -> Correct normalization
     */
    public function test_scenario_8_email_with_whitespace_normalized_and_duplicate_detected(): void
    {
        User::factory()->create([
            'email' => 'whitespace.test@example.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'Whitespace User',
            'email'                 => "  whitespace.test@example.com  \t",
            'password'              => 'Pass123!456',
            'password_confirmation' => 'Pass123!456',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $errorMsg = $response->json('errors.email.0');
        $this->assertStringContainsString('This email cannot be used for a new registration', $errorMsg);
    }

    /**
     * Scenario 9: Customer reset token used twice -> Second use rejected
     */
    public function test_scenario_9_customer_reset_token_single_use(): void
    {
        $customer = User::factory()->create([
            'email'    => 'single.use@example.com',
            'password' => Hash::make('OldPassword1!'),
            'role'     => User::ROLE_CUSTOMER,
        ]);

        $token = Password::broker('users')->createToken($customer);

        // First reset succeeds
        $first = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'single.use@example.com',
            'password'              => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ]);
        $first->assertStatus(200);

        // Reusing same token must fail
        $second = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'single.use@example.com',
            'password'              => 'AnotherPassword456!',
            'password_confirmation' => 'AnotherPassword456!',
        ]);
        $second->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    /**
     * Scenario 10: Expired reset token -> Rejected
     */
    public function test_scenario_10_expired_reset_token_rejected(): void
    {
        $customer = User::factory()->create([
            'email'    => 'expired.token@example.com',
            'password' => Hash::make('OldPassword1!'),
            'role'     => User::ROLE_CUSTOMER,
        ]);

        $token = Password::broker('users')->createToken($customer);

        // Artificially age the token past 60 minutes
        DB::table('password_reset_tokens')
            ->where('email', 'expired.token@example.com')
            ->update(['created_at' => Carbon::now()->subMinutes(120)]);

        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'expired.token@example.com',
            'password'              => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    /**
     * Scenario 11: Invalid reset token -> Rejected
     */
    public function test_scenario_11_invalid_reset_token_rejected(): void
    {
        $customer = User::factory()->create([
            'email' => 'invalid.token@example.com',
            'role'  => User::ROLE_CUSTOMER,
        ]);

        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => 'completely-invalid-bogus-token-xyz',
            'email'                 => 'invalid.token@example.com',
            'password'              => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }

    /**
     * Scenario 12: Admin-only reset through customer endpoint -> Rejected safely
     */
    public function test_scenario_12_admin_reset_through_customer_endpoint_rejected(): void
    {
        $admin = User::factory()->create([
            'email'    => 'admin.victim@example.com',
            'password' => Hash::make('AdminOriginal1!'),
            'role'     => User::ROLE_ADMIN,
            'status'   => 'active',
        ]);

        $token = Password::broker('users')->createToken($admin);

        $response = $this->postJson('/api/v1/auth/reset-password', [
            'token'                 => $token,
            'email'                 => 'admin.victim@example.com',
            'password'              => 'HackedPass123!',
            'password_confirmation' => 'HackedPass123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        // Admin original password intact
        $this->assertTrue(Hash::check('AdminOriginal1!', $admin->fresh()->password));
    }

    /**
     * Scenario 13: Customer reset through admin-only endpoint -> Rejected safely
     */
    public function test_scenario_13_customer_reset_through_admin_endpoint_rejected(): void
    {
        $customer = User::factory()->create([
            'email'    => 'customer.victim@example.com',
            'password' => Hash::make('CustomerOriginal1!'),
            'role'     => User::ROLE_CUSTOMER,
            'status'   => 'active',
        ]);

        $token = Password::broker('users')->createToken($customer);

        $response = $this->postJson('/api/v1/auth/admin/reset-password', [
            'token'                 => $token,
            'email'                 => 'customer.victim@example.com',
            'password'              => 'HackedPass123!',
            'password_confirmation' => 'HackedPass123!',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        $this->assertTrue(Hash::check('CustomerOriginal1!', $customer->fresh()->password));
    }

    /**
     * Scenario 14: Disabled/suspended account requests reset -> Safe generic response
     */
    public function test_scenario_14_disabled_account_requests_reset_safe_generic_response(): void
    {
        Mail::fake();

        $suspended = User::factory()->create([
            'email'  => 'suspended.account@example.com',
            'role'   => User::ROLE_CUSTOMER,
            'status' => 'suspended',
        ]);

        $response = $this->postJson('/api/v1/auth/forgot-password', [
            'email' => 'suspended.account@example.com',
        ]);

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'message' => 'If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.',
            ]);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'suspended.account@example.com',
        ]);

        Mail::assertNothingSent();
    }

    /**
     * Scenario 16: Mandatory password change required -> Existing enforcement preserved
     */
    public function test_scenario_16_mandatory_password_change_enforcement_preserved(): void
    {
        $admin = User::factory()->create([
            'email'                    => 'temp.admin@example.com',
            'password'                 => Hash::make('TemporaryPass1!'),
            'role'                     => User::ROLE_ADMIN,
            'status'                   => 'active',
            'password_change_required' => true,
        ]);

        // Login succeeds and reports requires_password_change = true
        $loginRes = $this->postJson('/api/v1/auth/admin/login', [
            'email'    => 'temp.admin@example.com',
            'password' => 'TemporaryPass1!',
        ]);

        $loginRes->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data'    => [
                    'requires_password_change' => true,
                ],
            ]);

        $token = $loginRes->json('data.token');

        // Accessing general admin endpoints without changing password returns 403 PASSWORD_CHANGE_REQUIRED
        $dashboardRes = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/admin/dashboard');

        $dashboardRes->assertStatus(403)
            ->assertJson([
                'code' => 'PASSWORD_CHANGE_REQUIRED',
            ]);
    }

    /**
     * Scenario 17: Existing RBAC assignments -> Remain unchanged
     */
    public function test_scenario_17_existing_rbac_assignments_remain_unchanged(): void
    {
        $role = Role::firstOrCreate(['slug' => 'product_upload'], ['name' => 'Product Upload']);

        $admin = User::factory()->create([
            'email'  => 'rbac.admin@example.com',
            'role'   => User::ROLE_ADMIN,
            'status' => 'active',
        ]);

        $admin->rbacRoles()->attach($role->id);

        $this->assertEquals(1, $admin->fresh()->rbacRoles()->count());
        $this->assertEquals('product_upload', $admin->fresh()->rbacRoles()->first()->slug);

        // Attempting registration with same email fails
        $regRes = $this->postJson('/api/v1/auth/register', [
            'name'                  => 'RBAC Admin',
            'email'                 => 'rbac.admin@example.com',
            'password'              => 'AnotherPassword123!',
            'password_confirmation' => 'AnotherPassword123!',
        ]);
        $regRes->assertStatus(422);

        // Admin roles remain strictly unchanged
        $this->assertEquals(1, $admin->fresh()->rbacRoles()->count());
        $this->assertEquals('product_upload', $admin->fresh()->rbacRoles()->first()->slug);
        $this->assertEquals(User::ROLE_ADMIN, $admin->fresh()->role);
    }
}
