<?php

namespace Tests\Feature\Security;

use App\Models\User;
use App\Services\Security\AdminStorefrontPreviewGrantService;
use App\Services\Security\StorefrontCountryAccessService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Stevebauman\Location\Facades\Location;
use Stevebauman\Location\Position;
use Tests\TestCase;

class ApiRoutePolicyMatrixTest extends TestCase
{
    use RefreshDatabase;

    protected User $activeAdmin;
    protected User $inactiveAdmin;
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
        $this->activeAdmin = User::factory()->create([
            'name' => 'Active Matrix Admin',
            'email' => 'active.matrix.admin@ayaan-test.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        // Inactive Administrator
        $this->inactiveAdmin = User::factory()->create([
            'name' => 'Inactive Matrix Admin',
            'email' => 'inactive.matrix.admin@ayaan-test.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'inactive',
        ]);

        // Verified Customer
        $this->customer = User::factory()->create([
            'name' => 'Matrix Customer',
            'email' => 'matrix.customer@ayaan-test.local',
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
        ]);

        // Configure GeoIP simulation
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

        // Enable regional blocking for Bangladesh
        $this->countryAccessService->setBlockEnabled(true);
    }

    /**
     * Category 1: Public Operational & System Endpoints
     * Rationale: Vital operational and informational routes must remain accessible globally
     * to support legal compliance, edge geo-detection, and infrastructure health monitoring.
     */
    public function test_public_operational_routes_remain_globally_accessible(): void
    {
        $operationalEndpoints = [
            '/api/health',
            '/api/v1/health',
            '/api/v1/settings/public',
            '/api/v1/faqs',
            '/api/v1/geolocation/detect',
            '/api/v1/shipping/settings',
        ];

        foreach ($operationalEndpoints as $endpoint) {
            $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
                ->getJson($endpoint);

            $response->assertStatus(200);
        }
    }

    /**
     * Category 2: Public Storefront Catalog Endpoints
     * Rationale: Catalog routes must return HTTP 403 GEO_BLOCKED_BANGLADESH to unauthenticated
     * visitors from Bangladesh, but allow unrestricted access for international visitors and
     * authenticated administrators with preview grants.
     */
    public function test_public_catalog_routes_enforce_storefront_country_access(): void
    {
        $catalogEndpoints = [
            '/api/v1/homepage',
            '/api/v1/products',
            '/api/v1/categories',
            '/api/v1/brands',
            '/api/v1/pages/footer',
            '/api/v1/search/suggestions?q=denim',
        ];

        // 1. Unauthenticated Bangladesh visitor is blocked
        foreach ($catalogEndpoints as $endpoint) {
            $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
                ->getJson($endpoint);

            $response->assertStatus(403);
            $response->assertJson([
                'success' => false,
                'error_code' => 'GEO_BLOCKED_BANGLADESH',
            ]);
            $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        }

        // 2. Unauthenticated US visitor is allowed (HTTP 200)
        foreach ($catalogEndpoints as $endpoint) {
            $response = $this->withServerVariables(['REMOTE_ADDR' => self::US_IPV4])
                ->getJson($endpoint);

            $response->assertStatus(200);
        }

        // 3. Bangladesh visitor with active Admin Preview Grant is allowed (HTTP 200)
        $issued = $this->grantService->issueGrant($this->activeAdmin);
        $this->flushHeaders();
        auth()->forgetGuards();

        foreach ($catalogEndpoints as $endpoint) {
            $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
                ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
                ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
                ->getJson($endpoint);

            $response->assertStatus(200);
            $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
            $this->assertStringContainsString('private', (string) $response->headers->get('Cache-Control'));
        }
    }

    /**
     * Category 3a: Customer Mutation Shielding Endpoints
     * Rationale: Preview grants are strictly READ-ONLY. All buyer mutations (cart modifications,
     * order checkout, form submissions, and shipping quotes) from Bangladesh must fail closed with 403.
     */
    public function test_customer_mutation_endpoints_shielded_against_preview_grants(): void
    {
        $issued = $this->grantService->issueGrant($this->activeAdmin);
        $this->flushHeaders();
        auth()->forgetGuards();

        // 1. Cart Item Add
        $resCart = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/cart', ['product_id' => 999, 'quantity' => 1]);
        $resCart->assertStatus(403);
        $resCart->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);

        // 2. Public Form Submission
        $resForm = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/public/forms/contact_sales/submissions', ['name' => 'Test', 'email' => 'test@example.com']);
        $resForm->assertStatus(403);
        $resForm->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);

        // 3. Shipping Quote Calculation
        $resQuote = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/shipping/quote', ['destination_country' => 'US']);
        $resQuote->assertStatus(403);
        $resQuote->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);

        // 4. Order Checkout Submission
        $resOrder = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/orders', ['items' => []]);
        $this->assertContains($resOrder->getStatusCode(), [401, 403]);
    }

    /**
     * Customer authenticated mutations from Bangladesh with an active preview grant cookie
     * MUST return HTTP 403 GEO_BLOCKED_BANGLADESH, proving that preview grants never bypass
     * geo-blocking on commercial mutations even when valid customer credentials are present.
     */
    public function test_customer_authenticated_mutations_blocked_even_with_preview_grant(): void
    {
        $customerToken = $this->customer->createToken('matrix_customer_token')->plainTextToken;
        $issued = $this->grantService->issueGrant($this->activeAdmin);
        $this->flushHeaders();
        auth()->forgetGuards();

        // 1. POST /api/v1/cart
        $resCart = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('Authorization', 'Bearer ' . $customerToken)
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/cart', ['product_id' => 1, 'quantity' => 1]);
        $resCart->assertStatus(403);
        $resCart->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);

        // 2. POST /api/v1/orders
        $resOrder = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('Authorization', 'Bearer ' . $customerToken)
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/orders', ['items' => []]);
        $resOrder->assertStatus(403);
        $resOrder->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);

        // 3. POST /api/v1/addresses
        $resAddress = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('Authorization', 'Bearer ' . $customerToken)
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/addresses', ['street' => 'Test Street']);
        $resAddress->assertStatus(403);
        $resAddress->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);

        // 4. POST /api/v1/rfq (Customer Request for Quotation)
        $resRfq = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('Authorization', 'Bearer ' . $customerToken)
            ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
            ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']])
            ->postJson('/api/v1/rfq', ['product_id' => 1, 'quantity' => 500]);
        $resRfq->assertStatus(403);
        $resRfq->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);
    }

    /**
     * Category 3b: Explicitly Blocked Routes Under Preview Grants
     * Rationale: The preview allowlist is strictly limited to approved public GET/HEAD routes.
     * Non-allowlisted routes (including cart inspection, order tracking, search history mutations,
     * and bulk offer sheet generation) must fail closed with HTTP 403 GEO_BLOCKED_BANGLADESH
     * even when a valid admin preview grant is present.
     */
    public function test_non_allowlisted_routes_fail_closed_under_preview_grants(): void
    {
        $issued = $this->grantService->issueGrant($this->activeAdmin);
        $this->flushHeaders();
        auth()->forgetGuards();

        $blockedUnderPreview = [
            // 1. GET /api/v1/cart (cart prefix excluded from allowlist)
            ['GET', '/api/v1/cart', []],
            // 2. GET /api/v1/orders/{id}/tracking (orders prefix excluded from allowlist)
            ['GET', '/api/v1/orders/1/tracking', []],
            // 3. POST /api/v1/search/history (POST method is not GET/HEAD)
            ['POST', '/api/v1/search/history', ['query' => 'shirts']],
            // 4. DELETE /api/v1/search/history (DELETE method is not GET/HEAD)
            ['DELETE', '/api/v1/search/history', []],
            // 5. POST /api/v1/products/bulk-offer-sheet (POST method is not GET/HEAD)
            ['POST', '/api/v1/products/bulk-offer-sheet', ['product_ids' => [1, 2]]],
        ];

        foreach ($blockedUnderPreview as [$method, $endpoint, $payload]) {
            $req = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
                ->withCookie(AdminStorefrontPreviewGrantService::COOKIE_NAME, $issued['raw_grant'])
                ->withHeaders(['X-Admin-Preview-Grant' => $issued['raw_grant']]);

            $response = match ($method) {
                'GET' => $req->getJson($endpoint),
                'POST' => $req->postJson($endpoint, $payload),
                'DELETE' => $req->deleteJson($endpoint, $payload),
                default => throw new \InvalidArgumentException("Unsupported method: {$method}"),
            };

            $response->assertStatus(403);
            $response->assertJson([
                'success' => false,
                'error_code' => 'GEO_BLOCKED_BANGLADESH',
            ]);
        }
    }

    /**
     * Category 4: Customer Account & Protected Data Endpoints
     * Rationale: Protected customer endpoints require customer Sanctum auth and are blocked
     * when accessed by Bangladesh customers while storefront restriction is active.
     */
    public function test_customer_account_routes_blocked_for_bangladesh_customers(): void
    {
        $customerToken = $this->customer->createToken('matrix_customer_token')->plainTextToken;

        $customerEndpoints = [
            '/api/v1/users/me',
            '/api/v1/addresses',
            '/api/v1/orders',
            '/api/v1/wishlist',
            '/api/v1/notifications',
            '/api/v1/quotations',
            '/api/v1/rfqs',
        ];

        foreach ($customerEndpoints as $endpoint) {
            $response = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
                ->withHeader('Authorization', 'Bearer ' . $customerToken)
                ->getJson($endpoint);

            $response->assertStatus(403);
            $response->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);
        }
    }

    /**
     * Category 5: Admin Suite Endpoints & Inactive Admin Governance
     * Rationale: Dedicated administrative routes are isolated under role:admin.
     * Active administrators can access administrative endpoints and bypass storefront restrictions.
     * Inactive administrators are rejected from storefront bypass and cannot acquire preview grants.
     */
    public function test_admin_suite_endpoints_and_inactive_admin_governance(): void
    {
        $activeAdminToken = $this->activeAdmin->createToken('active_matrix_token')->plainTextToken;
        $inactiveAdminToken = $this->inactiveAdmin->createToken('inactive_matrix_token')->plainTextToken;

        // 1. Active admin can access admin dashboard (HTTP 200)
        $resActive = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('Authorization', 'Bearer ' . $activeAdminToken)
            ->getJson('/api/v1/admin/dashboard');
        $resActive->assertStatus(200);

        // 2. Inactive admin is blocked from storefront under Bangladesh restriction
        $this->flushHeaders();
        auth()->forgetGuards();

        $resInactive = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('Authorization', 'Bearer ' . $inactiveAdminToken)
            ->getJson('/api/v1/homepage');
        $resInactive->assertStatus(403);
        $resInactive->assertJson(['error_code' => 'GEO_BLOCKED_BANGLADESH']);
    }

    /**
     * Inactive administrator cannot acquire a storefront preview grant
     */
    public function test_inactive_admin_cannot_acquire_storefront_preview_grant(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        $this->grantService->issueGrant($this->inactiveAdmin);
    }

    /**
     * Category 6: Internal Server-to-Server Endpoints
     * Rationale: Internal endpoints are guarded by X-Internal-Secret and must reject public requests.
     */
    public function test_internal_server_endpoints_reject_unauthorized_external_callers(): void
    {
        // Public call without secret
        $resPublic = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/internal/storefront/access-check');
        $this->assertContains($resPublic->getStatusCode(), [401, 403]);

        // External call with invalid secret
        $resInvalid = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->withHeader('X-Internal-Secret', 'invalid_forged_secret')
            ->getJson('/api/v1/internal/storefront/access-check');
        $this->assertContains($resInvalid->getStatusCode(), [401, 403]);
    }
}
