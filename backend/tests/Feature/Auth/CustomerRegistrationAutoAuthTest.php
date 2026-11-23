<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class CustomerRegistrationAutoAuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_registration_with_verification_enabled_returns_token_and_authenticates(): void
    {
        Config::set('auth.verification.enabled', true);
        Notification::fake();

        $payload = [
            'name' => 'Auto Auth Customer',
            'email' => 'autoauth@ayaanclothing.com',
            'password' => 'SecurePass123!',
            'password_confirmation' => 'SecurePass123!',
            'phone' => '+8801700000000',
            'company_name' => 'Global Retailers Ltd',
            'role' => 'customer',
        ];

        $response = $this->postJson('/api/v1/auth/register', $payload);

        $response->assertStatus(201)
            ->assertJson([
                'success' => true,
                'data' => [
                    'requires_verification' => true,
                    'user' => [
                        'name' => 'Auto Auth Customer',
                        'email' => 'autoauth@ayaanclothing.com',
                        'role' => 'customer',
                    ],
                ],
            ]);

        $token = $response->json('data.token');
        $this->assertNotEmpty($token, 'A valid Sanctum personal access token must be returned upon customer registration.');

        // Verify the customer can immediately query /api/v1/auth/me using the returned token
        $meResponse = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/auth/me');

        $meResponse->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'email' => 'autoauth@ayaanclothing.com',
                    'role' => 'customer',
                ],
            ]);

        // Verify database user record
        $user = User::where('email', 'autoauth@ayaanclothing.com')->first();
        $this->assertNotNull($user);
        $this->assertNull($user->email_verified_at, 'Customer must remain unverified until clicking verification link.');
        $this->assertCount(1, $user->tokens, 'Customer should have exactly 1 active personal access token.');
    }

    public function test_customer_registration_with_verification_disabled_returns_token_and_authenticates(): void
    {
        Config::set('auth.verification.enabled', false);

        $payload = [
            'name' => 'Direct Auth Customer',
            'email' => 'directauth@ayaanclothing.com',
            'password' => 'SecurePass123!',
            'password_confirmation' => 'SecurePass123!',
            'role' => 'customer',
        ];

        $response = $this->postJson('/api/v1/auth/register', $payload);

        $response->assertStatus(201)
            ->assertJson([
                'success' => true,
                'data' => [
                    'requires_verification' => false,
                    'user' => [
                        'email' => 'directauth@ayaanclothing.com',
                        'role' => 'customer',
                    ],
                ],
            ]);

        $token = $response->json('data.token');
        $this->assertNotEmpty($token);

        $meResponse = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/auth/me');

        $meResponse->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'email' => 'directauth@ayaanclothing.com',
                ],
            ]);
    }

    public function test_registration_does_not_leak_password_in_payload(): void
    {
        $payload = [
            'name' => 'Privacy Customer',
            'email' => 'privacy@ayaanclothing.com',
            'password' => 'Secret123Pass!',
            'password_confirmation' => 'Secret123Pass!',
        ];

        $response = $this->postJson('/api/v1/auth/register', $payload);
        $response->assertStatus(201);
        $this->assertArrayNotHasKey('password', $response->json('data.user'));
    }
}
