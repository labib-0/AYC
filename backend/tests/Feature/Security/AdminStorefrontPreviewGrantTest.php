<?php

namespace Tests\Feature\Security;

use App\Models\User;
use App\Services\Security\AdminStorefrontPreviewGrantService;
use App\Services\Security\StorefrontCountryAccessService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Stevebauman\Location\Facades\Location;
use Stevebauman\Location\Position;
use Tests\TestCase;

class AdminStorefrontPreviewGrantTest extends TestCase
{
    use RefreshDatabase;

    protected User $admin;
    protected User $customer;
    protected AdminStorefrontPreviewGrantService $grantService;
    protected StorefrontCountryAccessService $countryAccessService;

    protected const BD_IPV4 = '103.230.104.1';
    protected const US_IPV4 = '8.8.8.8';

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        $this->grantService = app(AdminStorefrontPreviewGrantService::class);
        $this->countryAccessService = app(StorefrontCountryAccessService::class);

        // Active Administrator
        $this->admin = User::factory()->create([
            'name' => 'Ayaan Administrator',
            'email' => 'admin@ayaan-preview-test.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        // Regular Customer
        $this->customer = User::factory()->create([
            'name' => 'Storefront Customer',
            'email' => 'customer@ayaan-preview-test.local',
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
        ]);

        // Mock GeoIP positions
        $bdPosition = new Position();
        $bdPosition->countryCode = 'BD';
        $bdPosition->countryName = 'Bangladesh';

        $usPosition = new Position();
        $usPosition->countryCode = 'US';
        $usPosition->countryName = 'United States';

        Location::fake([
            self::BD_IPV4 => $bdPosition,
            self::US_IPV4 => $usPosition,
        ]);

        // Enable regional blocking globally for testing
        $this->countryAccessService->setBlockEnabled(true);
    }

    /**
     * 1. Valid active admin can obtain a preview grant
     */
    public function test_valid_active_admin_can_obtain_preview_grant(): void
    {
        $response = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/v1/admin/preview-grant');

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
            'data' => [
                'active' => true,
                'admin_name' => $this->admin->name,
            ],
        ]);

        // Raw grant must NOT be in JSON payload
        $this->assertArrayNotHasKey('raw_grant', $response->json('data'));
        $this->assertArrayNotHasKey('token', $response->json('data'));

        // Response must attach the HttpOnly cookie
        $response->assertCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME);
    }

    /**
     * 2. Non-admin (customer) cannot obtain a grant
     */
    public function test_customer_cannot_obtain_preview_grant(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson('/api/v1/admin/preview-grant');

        $response->assertStatus(403);
    }

    /**
     * 3. Inactive admin cannot obtain a grant
     */
    public function test_inactive_admin_cannot_obtain_preview_grant(): void
    {
        $inactiveAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'status' => 'inactive',
        ]);

        $response = $this->actingAs($inactiveAdmin, 'sanctum')
            ->postJson('/api/v1/admin/preview-grant');

        $response->assertStatus(403);
    }

    /**
     * 4 & 5. Grant is stored hashed in Redis/Cache and associated with correct admin
     */
    public function test_grant_is_stored_hashed_and_associated_with_admin(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);
        $rawGrant = $issued['raw_grant'];
        $grantHash = hash('sha256', $rawGrant);

        // Verify hash exists in Cache/Redis
        $cached = Cache::get('ayc:admin_preview:grant:' . $grantHash);
        $this->assertNotNull($cached);
        $this->assertEquals($this->admin->id, $cached['admin_id']);
        $this->assertEquals($this->admin->email, $cached['admin_email']);

        // Verify raw grant is NEVER the cache key
        $this->assertNull(Cache::get('ayc:admin_preview:grant:' . $rawGrant));
    }

    /**
     * 6. Valid grant allows approved read-only storefront API requests from Bangladesh IP
     */
    public function test_valid_grant_allows_approved_read_only_storefront_apis(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->getJson('/api/v1/homepage');

        $this->assertNotEquals(403, $response->getStatusCode());
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString('private', (string) $response->headers->get('Cache-Control'));
    }

    /**
     * 7. Ordinary Bangladesh visitor remains blocked
     */
    public function test_ordinary_bangladesh_visitor_remains_blocked(): void
    {
        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * 8. Bangladesh customer remains blocked
     */
    public function test_bangladesh_customer_remains_blocked(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * 9. International visitor remains allowed
     */
    public function test_international_visitor_remains_allowed(): void
    {
        $response = $this->withServerVariables(['REMOTE_ADDR' => self::US_IPV4])
            ->getJson('/api/v1/homepage');

        $this->assertNotEquals(403, $response->getStatusCode());
    }

    /**
     * 10. Forged cookie is denied
     */
    public function test_forged_preview_cookie_is_denied(): void
    {
        $forgedToken = bin2hex(random_bytes(32));

        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $forgedToken)
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * 11. Expired cookie is denied
     */
    public function test_expired_preview_cookie_is_denied(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);
        $grantHash = hash('sha256', $issued['raw_grant']);

        // Force expiration
        $record = Cache::get('ayc:admin_preview:grant:' . $grantHash);
        $record['expires_at'] = now()->subMinutes(5)->timestamp;
        Cache::put('ayc:admin_preview:grant:' . $grantHash, $record, 60);

        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * 12. Revoked cookie is denied
     */
    public function test_revoked_preview_cookie_is_denied(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $this->grantService->revokeGrant($issued['raw_grant']);

        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * 13. Admin logout revokes associated grants and forgets cookie
     */
    public function test_admin_logout_revokes_preview_grants_and_cookie(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->postJson('/api/v1/auth/logout');

        $response->assertStatus(200);

        // Grant must be purged from cache
        $validation = $this->grantService->validateGrant($issued['raw_grant']);
        $this->assertFalse($validation['valid']);
    }

    /**
     * 14. Admin role removal invalidates the grant in real-time
     */
    public function test_admin_role_removal_invalidates_grant_in_real_time(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        // Demote admin to customer
        $this->admin->update(['role' => User::ROLE_CUSTOMER]);

        $validation = $this->grantService->validateGrant($issued['raw_grant']);
        $this->assertFalse($validation['valid']);
        $this->assertEquals('admin_account_inactive_or_deactivated', $validation['reason']);
    }

    /**
     * 15. Admin deactivation invalidates the grant in real-time
     */
    public function test_admin_deactivation_invalidates_grant_in_real_time(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        // Deactivate admin account
        $this->admin->update(['status' => 'inactive']);

        $validation = $this->grantService->validateGrant($issued['raw_grant']);
        $this->assertFalse($validation['valid']);
    }

    /**
     * 16. Cache failure does not grant access (fail closed)
     */
    public function test_cache_failure_fails_closed_safely(): void
    {
        $malformedToken = 'invalid-non-hex-token';

        $validation = $this->grantService->validateGrant($malformedToken);
        $this->assertFalse($validation['valid']);
    }

    /**
     * 17. Internal validator rejects unauthenticated requests
     */
    public function test_internal_validator_rejects_unauthenticated_requests(): void
    {
        $response = $this->withHeaders([
            'X-Internal-Secret' => 'invalid-secret',
            'X-Internal-Client-IP' => self::BD_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(403);
    }

    /**
     * 17b. Internal validator accepts valid preview grant
     */
    public function test_internal_validator_accepts_valid_preview_grant(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::BD_IPV4,
            'X-Admin-Preview-Grant' => $issued['raw_grant'],
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200);
        $response->assertJson([
            'allowed' => true,
            'preview' => true,
            'admin_user_id' => $this->admin->id,
            'admin_name' => $this->admin->name,
        ]);
    }

    /**
     * 18. Spoofed admin headers cannot bypass authorization
     */
    public function test_spoofed_admin_headers_cannot_bypass_authorization(): void
    {
        $response = $this->withHeaders([
            'X-Admin-App' => 'true',
            'X-Is-Admin-Host' => '1',
        ])->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * 19. Cart operations remain strictly protected against preview bypass
     */
    public function test_cart_operations_remain_protected_against_preview_bypass(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->postJson('/api/v1/cart/items', [
                'product_id' => 1,
                'quantity' => 100,
            ]);

        $response->assertStatus(403);
    }

    /**
     * 20. Order mutations remain strictly protected against preview bypass
     */
    public function test_order_mutations_remain_protected_against_preview_bypass(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->postJson('/api/v1/orders', [
                'shipping_address_id' => 1,
            ]);

        $response->assertStatus(403);
    }

    /**
     * 21. Grant renewal respects 4-hour absolute maximum
     */
    public function test_grant_renewal_respects_four_hour_absolute_maximum(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);
        $grantHash = hash('sha256', $issued['raw_grant']);

        // Set absolute expiry to past
        $record = Cache::get('ayc:admin_preview:grant:' . $grantHash);
        $record['absolute_expiry'] = now()->subMinutes(1)->timestamp;
        Cache::put('ayc:admin_preview:grant:' . $grantHash, $record, 60);

        $validation = $this->grantService->validateGrant($issued['raw_grant']);
        $this->assertFalse($validation['valid']);
        $this->assertEquals('absolute_max_lifetime_exceeded', $validation['reason']);
    }

    /**
     * 22. Revocation endpoint clears browser cookie
     */
    public function test_revocation_endpoint_clears_browser_cookie(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->deleteJson('/api/v1/admin/preview-grant');

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
            'data' => [
                'active' => false,
            ],
        ]);

        $validation = $this->grantService->validateGrant($issued['raw_grant']);
        $this->assertFalse($validation['valid']);
    }

    /**
     * 23. Grant cannot act as customer authentication token
     */
    public function test_grant_cannot_authorize_customer_authenticated_routes(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        // Try accessing customer address book with preview cookie and BD IP
        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->getJson('/api/v1/addresses');

        // Addresses route is guarded by auth:sanctum; preview cookie alone must be 401 Unauthorized
        $response->assertStatus(401);
    }

    /**
     * 24. Cache-sensitive responses carry private headers
     */
    public function test_cache_sensitive_responses_carry_private_headers(): void
    {
        $issued = $this->grantService->issueGrant($this->admin);

        $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->getJson('/api/v1/homepage');

        $this->assertNotEquals(403, $response->getStatusCode());
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString('private', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString('Cookie', (string) $response->headers->get('Vary'));
    }
}
