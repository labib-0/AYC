<?php

namespace Tests\Feature\Security;

use App\Models\User;
use App\Notifications\CustomerVerifyEmailNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\InvalidStateException;
use Laravel\Socialite\Two\User as SocialiteUser;
use Mockery;
use Tests\TestCase;

class GoogleOAuthVerifiedEmailTrustTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Config::set('services.google.client_id', 'google-test-client-id.apps.googleusercontent.com');
        Config::set('services.google.client_secret', 'google-test-client-secret');
        Config::set('services.google.redirect', 'https://ayaanclothing.com/api/v1/auth/google/callback');
        Config::set('app.customer_frontend_url', 'https://ayaanclothing.com');
    }

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }

    /**
     * Helper to mock Google Socialite provider response
     */
    protected function mockGoogleUser(
        string $id = 'google-id-12345',
        string $email = 'buyer@ayaan.test',
        string $name = 'Verified Buyer',
        bool $emailVerified = true,
        ?string $avatar = 'https://lh3.googleusercontent.com/avatar.jpg'
    ): void {
        $socialiteUser = Mockery::mock(SocialiteUser::class);
        $socialiteUser->shouldReceive('getId')->andReturn($id);
        $socialiteUser->shouldReceive('getEmail')->andReturn($email);
        $socialiteUser->shouldReceive('getName')->andReturn($name);
        $socialiteUser->shouldReceive('getAvatar')->andReturn($avatar);
        $socialiteUser->shouldReceive('getNickname')->andReturn(null);
        $socialiteUser->user = [
            'email_verified' => $emailVerified,
        ];

        $provider = Mockery::mock(GoogleProvider::class);
        $provider->shouldReceive('user')->andReturn($socialiteUser);

        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
    }

    /**
     * 1. Verified Google email creates customer with email_verified_at set, without extra verification email
     */
    public function test_verified_google_email_login_succeeds_without_additional_verification(): void
    {
        Notification::fake();

        $this->mockGoogleUser(
            id: 'google-buyer-101',
            email: 'verified_buyer@ayaan.test',
            name: 'Verified Buyer',
            emailVerified: true
        );

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);
        $response->assertCookie('google_auth_ticket');

        $user = User::where('email', 'verified_buyer@ayaan.test')->first();
        $this->assertNotNull($user);
        $this->assertEquals(User::ROLE_CUSTOMER, $user->role);
        $this->assertNotNull($user->email_verified_at, 'Google verified email claim must auto-verify account.');

        // No separate verification notification dispatched
        Notification::assertNothingSent();

        // One-time ticket exchange succeeds
        $ticket = $response->getCookie('google_auth_ticket')->getValue();
        $exchangeRes = $this->withCookie('google_auth_ticket', $ticket)
            ->postJson('/api/v1/auth/google/exchange');

        $exchangeRes->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.user.email', 'verified_buyer@ayaan.test');
    }

    /**
     * 2. Unverified Google email is rejected with 403 Forbidden
     */
    public function test_unverified_google_email_is_rejected(): void
    {
        $this->mockGoogleUser(
            id: 'google-buyer-102',
            email: 'unverified_buyer@ayaan.test',
            name: 'Unverified Buyer',
            emailVerified: false
        );

        $response = $this->get('/api/v1/auth/google/callback');

        // Rejected with 403 or redirect with error
        $response->assertStatus(302);
        $this->assertStringContainsString('error=', $response->headers->get('Location'));

        $this->assertDatabaseMissing('users', [
            'email' => 'unverified_buyer@ayaan.test',
        ]);
    }

    /**
     * 3. Invalid OAuth state is rejected safely
     */
    public function test_invalid_oauth_state_is_rejected(): void
    {
        $provider = Mockery::mock(GoogleProvider::class);
        $provider->shouldReceive('user')->andThrow(new InvalidStateException());
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);
        $this->assertStringContainsString('error=', $response->headers->get('Location'));
    }

    /**
     * 4. Invalid provider response or missing email is rejected
     */
    public function test_missing_google_email_is_rejected(): void
    {
        $socialiteUser = Mockery::mock(SocialiteUser::class);
        $socialiteUser->shouldReceive('getId')->andReturn('google-no-email');
        $socialiteUser->shouldReceive('getEmail')->andReturn(null);
        $socialiteUser->shouldReceive('getName')->andReturn('No Email');
        $socialiteUser->shouldReceive('getAvatar')->andReturn(null);
        $socialiteUser->shouldReceive('getNickname')->andReturn(null);
        $socialiteUser->user = [];

        $provider = Mockery::mock(GoogleProvider::class);
        $provider->shouldReceive('user')->andReturn($socialiteUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);
        $this->assertStringContainsString('error=', $response->headers->get('Location'));
    }

    /**
     * 5. Existing customer account with matching email is linked and verified
     */
    public function test_existing_customer_account_is_linked_and_verified(): void
    {
        $existing = User::factory()->create([
            'email' => 'existing_customer@ayaan.test',
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
            'google_id' => null,
            'email_verified_at' => null,
        ]);

        $this->mockGoogleUser(
            id: 'google-linked-555',
            email: 'existing_customer@ayaan.test',
            name: 'Existing Customer',
            emailVerified: true
        );

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);

        $existing->refresh();
        $this->assertEquals('google-linked-555', $existing->google_id);
        $this->assertNotNull($existing->email_verified_at);
    }

    /**
     * 6. Email collision with an administrator account is strictly rejected
     */
    public function test_google_login_collision_with_admin_is_rejected(): void
    {
        $admin = User::factory()->create([
            'email' => 'admin_account@ayaan.test',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $this->mockGoogleUser(
            id: 'google-attacker-attempt',
            email: 'admin_account@ayaan.test',
            name: 'Attacker Impersonator',
            emailVerified: true
        );

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);
        $this->assertStringContainsString('error=', $response->headers->get('Location'));

        // Admin google_id must not be linked
        $admin->refresh();
        $this->assertNull($admin->google_id);
    }

    /**
     * 7. Inactive or deactivated user cannot sign in via Google
     */
    public function test_deactivated_customer_cannot_sign_in_via_google(): void
    {
        $inactive = User::factory()->create([
            'email' => 'inactive_customer@ayaan.test',
            'role' => User::ROLE_CUSTOMER,
            'status' => 'inactive',
            'google_id' => 'google-inactive-999',
        ]);

        $this->mockGoogleUser(
            id: 'google-inactive-999',
            email: 'inactive_customer@ayaan.test',
            name: 'Inactive Customer',
            emailVerified: true
        );

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);
        $this->assertStringContainsString('error=', $response->headers->get('Location'));
    }

    /**
     * 8. Google login does not grant administrator access
     */
    public function test_google_login_never_grants_admin_access(): void
    {
        $this->mockGoogleUser(
            id: 'google-buyer-nonadmin',
            email: 'buyer_nonadmin@ayaan.test',
            name: 'Non Admin Buyer',
            emailVerified: true
        );

        $response = $this->get('/api/v1/auth/google/callback');
        $response->assertStatus(302);

        $ticket = $response->getCookie('google_auth_ticket')->getValue();
        $exchange = $this->withCookie('google_auth_ticket', $ticket)
            ->postJson('/api/v1/auth/google/exchange');

        $token = $exchange->json('data.token');
        $this->assertNotEmpty($token);

        // Attempting to access admin dashboard with this token fails with 403
        $adminAttempt = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/admin/dashboard');

        $adminAttempt->assertStatus(403);
    }

    /**
     * 9. Standard email/password registration still requires email verification
     */
    public function test_standard_registration_still_requires_email_verification(): void
    {
        Notification::fake();

        $response = $this->postJson('/api/v1/auth/register', [
            'name' => 'Standard Email User',
            'email' => 'standard_user@ayaan.test',
            'password' => 'SecurePass2026!',
            'password_confirmation' => 'SecurePass2026!',
        ]);

        $response->assertStatus(201);

        $user = User::where('email', 'standard_user@ayaan.test')->first();
        $this->assertNotNull($user);
        $this->assertNull($user->email_verified_at, 'Standard registration must NOT auto-verify.');
        Notification::assertSentTo($user, CustomerVerifyEmailNotification::class);
    }
}
