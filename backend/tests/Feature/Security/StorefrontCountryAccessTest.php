<?php

namespace Tests\Feature\Security;

use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use App\Services\Security\StorefrontCountryAccessService;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Stevebauman\Location\Facades\Location;
use Stevebauman\Location\Position;
use Tests\TestCase;

class StorefrontCountryAccessTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $customer;
    protected StorefrontCountryAccessService $service;

    protected const BD_IPV4 = '103.230.104.1';
    protected const BD_IPV4_ALT = '118.179.0.1';
    protected const BD_IPV6 = '2400:c600:452f:11e1:3cd2:400d:95c5:e35f';
    protected const IN_IPV4 = '49.36.0.1';
    protected const IN_IPV4_ALT = '103.168.23.196';
    protected const IN_IPV6 = '2405:201::1';
    protected const IN_IPV6_ALT = '2401:4900::1';
    protected const US_IPV4 = '8.8.8.8';
    protected const US_IPV6 = '2001:4860:4860::8888';
    protected const GB_IPV4 = '81.2.69.142';

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);
        $this->service = app(StorefrontCountryAccessService::class);

        // Super Admin (has super admin bypass / permissions)
        $this->superAdmin = User::factory()->create([
            'name' => 'Super Administrator',
            'email' => 'superadmin@ayaan-test.local',
            'role' => 'admin',
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        // Regular customer
        $this->customer = User::factory()->create([
            'name' => 'Customer User',
            'email' => 'customer@ayaan-test.local',
            'role' => 'customer',
            'status' => 'active',
        ]);

        // Setup Location::fake with predictable country positions (never call real external network)
        $bdPosition = new Position();
        $bdPosition->countryCode = 'BD';
        $bdPosition->countryName = 'Bangladesh';

        $inPosition = new Position();
        $inPosition->countryCode = 'IN';
        $inPosition->countryName = 'India';

        $usPosition = new Position();
        $usPosition->countryCode = 'US';
        $usPosition->countryName = 'United States';

        $gbPosition = new Position();
        $gbPosition->countryCode = 'GB';
        $gbPosition->countryName = 'United Kingdom';

        Location::fake([
            self::BD_IPV4 => $bdPosition,
            self::BD_IPV4_ALT => $bdPosition,
            self::BD_IPV6 => $bdPosition,
            self::IN_IPV4 => $inPosition,
            self::IN_IPV4_ALT => $inPosition,
            self::IN_IPV6 => $inPosition,
            self::IN_IPV6_ALT => $inPosition,
            self::US_IPV4 => $usPosition,
            self::US_IPV6 => $usPosition,
            self::GB_IPV4 => $gbPosition,
        ]);
    }

    /**
     * 1. Block OFF + Bangladesh -> ALLOWED
     */
    public function test_block_off_with_bangladesh_ip_is_allowed(): void
    {
        $this->service->setBlockEnabled(false);

        $decision = $this->service->checkAccess(self::BD_IPV4);

        $this->assertFalse($decision['enabled']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);

        // Test via internal endpoint
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::BD_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)
            ->assertJson([
                'allowed' => true,
            ]);
    }

    /**
     * 2. Block ON + Bangladesh -> BLOCKED
     */
    public function test_block_on_with_bangladesh_ip_is_blocked(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::BD_IPV4);

        $this->assertTrue($decision['enabled']);
        $this->assertEquals('BD', $decision['country']);
        $this->assertTrue($decision['blocked']);
        $this->assertFalse($decision['allowed']);

        // Test via internal endpoint
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::BD_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)
            ->assertJson([
                'allowed' => false,
            ]);
    }

    /**
     * 3. Block ON + Non-Bangladesh -> ALLOWED
     */
    public function test_block_on_with_non_bangladesh_ip_is_allowed(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::US_IPV4);

        $this->assertTrue($decision['enabled']);
        $this->assertEquals('US', $decision['country']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);

        // Test via internal endpoint
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::US_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)
            ->assertJson([
                'allowed' => true,
            ]);
    }

    /**
     * IPv6: Block ON + Bangladesh IPv6 -> BLOCKED
     */
    public function test_block_on_with_bangladesh_ipv6_is_blocked(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::BD_IPV6);

        $this->assertTrue($decision['enabled']);
        $this->assertEquals('BD', $decision['country']);
        $this->assertTrue($decision['blocked']);
        $this->assertFalse($decision['allowed']);

        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::BD_IPV6,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)
            ->assertJson([
                'allowed' => false,
            ]);
    }

    /**
     * 4. Admin route + Bangladesh -> ALLOWED
     * Regardless of block state, /efg27 and admin endpoints remain accessible.
     */
    public function test_admin_route_with_bangladesh_ip_remains_accessible(): void
    {
        $this->service->setBlockEnabled(true);

        // Authenticated admin accessing admin homepage endpoints from BD IP
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/admin/homepage/bangladesh-storefront-access');

        $response->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'enabled' => true,
                ],
            ]);
    }

    /**
     * 5. API route + Bangladesh -> Existing behavior
     * Public and customer REST APIs are NOT blocked by storefront country lock.
     */
    public function test_api_route_with_bangladesh_ip_preserves_existing_behavior(): void
    {
        $this->service->setBlockEnabled(true);

        // Public health endpoint
        $healthResponse = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/health');

        $healthResponse->assertStatus(200);

        // Public settings endpoint (unrestricted buyer operational route)
        $settingsResponse = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/settings/public');

        $this->assertNotEquals(403, $settingsResponse->getStatusCode());
    }

    /**
     * 6. Storage route + Bangladesh -> Existing behavior
     */
    public function test_storage_and_media_routes_preserve_existing_behavior(): void
    {
        $this->service->setBlockEnabled(true);

        // Non-storefront media/upload routes remain governed by their own auth
        $unauthUpload = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->postJson('/api/v1/upload');

        $unauthUpload->assertStatus(401);
    }

    /**
     * 7. GeoIP lookup failure -> FAIL OPEN (ALLOWED)
     * If GeoIP service is down or returns null, visitors are not randomly blocked.
     */
    public function test_geoip_lookup_failure_preserves_storefront_access_fail_open(): void
    {
        $this->service->setBlockEnabled(true);

        // IP that cannot be resolved (not in fake table)
        $unknownIp = '198.51.100.99';

        $decision = $this->service->checkAccess($unknownIp);

        $this->assertTrue($decision['enabled']);
        $this->assertNull($decision['country']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);

        // Via internal endpoint
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => $unknownIp,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)
            ->assertJson([
                'allowed' => true,
            ]);
    }

    /**
     * 8. Unauthorized Admin toggle -> FORBIDDEN
     */
    public function test_unauthorized_user_cannot_toggle_setting(): void
    {
        // Unauthenticated
        $this->patchJson('/api/v1/admin/homepage/bangladesh-storefront-access', [
            'enabled' => true,
        ])->assertStatus(401);

        // Customer
        $this->actingAs($this->customer, 'sanctum')
            ->patchJson('/api/v1/admin/homepage/bangladesh-storefront-access', [
                'enabled' => true,
            ])->assertStatus(403);

        // Restricted admin without homepage.banner.edit permission
        $restrictedAdmin = User::factory()->create([
            'name' => 'Restricted Admin',
            'email' => 'restricted@ayaan-demo.local',
            'role' => 'admin',
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $this->actingAs($restrictedAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/homepage/bangladesh-storefront-access', [
                'enabled' => true,
            ])->assertStatus(403);
    }

    /**
     * 8b. Restricted Admin WITH permission CAN toggle
     */
    public function test_restricted_admin_with_permission_can_toggle(): void
    {
        $admin = User::factory()->create([
            'name' => 'Homepage Admin',
            'email' => 'homepage_admin@ayaan-demo.local',
            'role' => 'admin',
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $role = Role::create([
            'name' => 'Homepage Editor',
            'slug' => 'role_homepage_editor_' . uniqid(),
            'is_system' => false,
            'is_active' => true,
        ]);

        $perm = Permission::where('slug', 'homepage.banner.edit')->first();
        if ($perm) {
            $role->permissions()->attach($perm->id);
            $admin->rbacRoles()->attach($role->id, [
                'assigned_by' => $this->superAdmin->id,
                'assigned_at' => now(),
            ]);
        }

        Cache::flush();

        $this->actingAs($admin, 'sanctum')
            ->patchJson('/api/v1/admin/homepage/bangladesh-storefront-access', [
                'enabled' => true,
            ])
            ->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'enabled' => true,
                ],
            ]);
    }

    /**
     * 9. Authorized Admin toggle -> SUCCESS
     */
    public function test_authorized_admin_can_toggle_setting(): void
    {
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/homepage/bangladesh-storefront-access', [
                'enabled' => true,
            ])
            ->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'enabled' => true,
                ],
            ]);

        $this->assertTrue($this->service->isBlockEnabled());

        // Toggle back OFF
        $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson('/api/v1/admin/homepage/bangladesh-storefront-access', [
                'enabled' => false,
            ])
            ->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'enabled' => false,
                ],
            ]);

        $this->assertFalse($this->service->isBlockEnabled());
    }

    /**
     * 10. Toggle persistence in database
     */
    public function test_toggle_persistence_in_database(): void
    {
        $this->service->setBlockEnabled(true);

        $this->assertDatabaseHas('system_settings', [
            'key' => 'bangladesh_storefront_block_enabled',
            'value' => '1',
        ]);

        $this->service->setBlockEnabled(false);

        $this->assertDatabaseHas('system_settings', [
            'key' => 'bangladesh_storefront_block_enabled',
            'value' => '0',
        ]);
    }

    /**
     * 11. Cache invalidation after toggle
     */
    public function test_cache_invalidation_after_toggle(): void
    {
        $this->service->setBlockEnabled(true);

        // Check for BD IP gives blocked
        $decision1 = $this->service->checkAccess(self::BD_IPV4);
        $this->assertTrue($decision1['blocked']);

        // Toggle OFF
        $this->service->setBlockEnabled(false);

        // Next check for the same BD IP immediately returns allowed
        $decision2 = $this->service->checkAccess(self::BD_IPV4);
        $this->assertFalse($decision2['blocked']);
        $this->assertTrue($decision2['allowed']);
    }

    /**
     * 12. Internal endpoint cannot be abused publicly
     */
    public function test_internal_endpoint_cannot_be_abused_without_valid_secret(): void
    {
        // No header
        $this->getJson('/api/v1/internal/storefront/access-check')
            ->assertStatus(403)
            ->assertJson([
                'error' => 'Unauthorized internal request.',
            ]);

        // Wrong secret
        $this->withHeaders([
            'X-Internal-Secret' => 'invalid-fake-secret',
            'X-Internal-Client-IP' => self::BD_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check')
            ->assertStatus(403)
            ->assertJson([
                'error' => 'Unauthorized internal request.',
            ]);
    }

    /**
     * 13. Internal endpoint strictly rejects query parameter IP spoofing
     */
    public function test_internal_endpoint_strictly_rejects_query_parameter_ip_spoofing(): void
    {
        // Even with valid secret, attempting to pass ?ip= is rejected
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::BD_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check?ip=8.8.8.8');

        $response->assertStatus(400)
            ->assertJson([
                'error' => 'Query parameter ip is forbidden. Client IP must be supplied via trusted internal header.',
            ]);
    }

    /**
     * 14. Internal endpoint requires valid X-Internal-Client-IP header
     */
    public function test_internal_endpoint_requires_valid_internal_client_ip_header(): void
    {
        // Missing X-Internal-Client-IP header
        $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
        ])->getJson('/api/v1/internal/storefront/access-check')
            ->assertStatus(400)
            ->assertJson([
                'error' => 'Missing or invalid X-Internal-Client-IP header.',
            ]);

        // Malformed IP in header
        $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => 'invalid-ip-format',
        ])->getJson('/api/v1/internal/storefront/access-check')
            ->assertStatus(400)
            ->assertJson([
                'error' => 'Missing or invalid X-Internal-Client-IP header.',
            ]);
    }

    /**
     * 15. Block ON + Non-Bangladesh IPv6 -> ALLOWED
     */
    public function test_block_on_with_non_bangladesh_ipv6_is_allowed(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::US_IPV6);

        $this->assertTrue($decision['enabled']);
        $this->assertEquals('US', $decision['country']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);

        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::US_IPV6,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)
            ->assertJson([
                'allowed' => true,
            ]);
    }

    /**
     * 16. Invalid IP format -> returns null and fails open safely
     */
    public function test_invalid_ip_format_returns_null_and_fails_open_safely(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess('not-a-valid-ip');

        $this->assertTrue($decision['enabled']);
        $this->assertNull($decision['country']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);
    }

    /**
     * 17. geoip:status artisan command outputs metadata and succeeds
     */
    public function test_geoip_status_artisan_command_returns_success_and_metadata(): void
    {
        $this->artisan('geoip:status')
            ->assertExitCode(0)
            ->expectsOutputToContain('MAXMIND GEOIP DATABASE DIAGNOSTIC STATUS')
            ->expectsOutputToContain('HEALTHY');
    }

    /**
     * 18. geoip:status --json outputs valid JSON structure
     */
    public function test_geoip_status_json_option_returns_valid_json(): void
    {
        $output = '';
        \Illuminate\Support\Facades\Artisan::call('geoip:status', ['--json' => true]);
        $output = \Illuminate\Support\Facades\Artisan::output();

        $decoded = json_decode($output, true);
        $this->assertIsArray($decoded);
        $this->assertArrayHasKey('database_exists', $decoded);
        $this->assertArrayHasKey('health_status', $decoded);
        $this->assertArrayHasKey('is_valid', $decoded);
        $this->assertTrue($decoded['is_valid']);
        $this->assertEquals('GeoLite2-Country', $decoded['metadata']['database_type']);
    }

    /**
     * 19. GeoIpDatabaseManager validates authentic database and rejects corrupted file
     */
    public function test_geoip_database_manager_validates_authentic_file_and_rejects_corrupted_file(): void
    {
        $manager = app(\App\Services\Security\GeoIpDatabaseManager::class);
        $activeDbPath = $manager->getDatabasePath();

        // Active database must validate successfully
        $this->assertTrue($manager->validateDatabaseFile($activeDbPath));

        // Create a temporary corrupted file (small random text)
        $corruptFile = tempnam(sys_get_temp_dir(), 'corrupt_mmdb_');
        file_put_contents($corruptFile, 'not-a-real-maxmind-database');

        $this->assertFalse($manager->validateDatabaseFile($corruptFile));

        @unlink($corruptFile);
    }

    /**
     * 20. Invalidate GeoIP cache bumps version salt
     */
    public function test_geoip_cache_invalidation_bumps_cache_salt(): void
    {
        $manager = app(\App\Services\Security\GeoIpDatabaseManager::class);

        $initialSalt = (int) Cache::get(\App\Services\Security\GeoIpDatabaseManager::CACHE_SALT_KEY, 1);
        $manager->invalidateGeoIpCache();
        $newSalt = (int) Cache::get(\App\Services\Security\GeoIpDatabaseManager::CACHE_SALT_KEY, 1);

        $this->assertGreaterThan($initialSalt, $newSalt);
    }

    /**
     * Regression Suite: Requirement 1 — Bangladesh IP + restriction ON -> BLOCKED
     */
    public function test_regression_bangladesh_ip_with_restriction_on_is_blocked(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::BD_IPV4_ALT);
        $this->assertTrue($decision['blocked']);
        $this->assertFalse($decision['allowed']);
        $this->assertEquals('BD', $decision['country']);
    }

    /**
     * Regression Suite: Requirement 2 — India IP + restriction ON -> ALLOWED
     */
    public function test_regression_india_ip_with_restriction_on_is_allowed(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::IN_IPV4);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);
        $this->assertEquals('IN', $decision['country']);

        // Internal endpoint returns allowed: true
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::IN_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)->assertJson(['allowed' => true]);
    }

    /**
     * Regression Suite: Requirement 3 — United States IP + restriction ON -> ALLOWED
     */
    public function test_regression_united_states_ip_with_restriction_on_is_allowed(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::US_IPV4);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);
        $this->assertEquals('US', $decision['country']);
    }

    /**
     * Regression Suite: Requirement 4 — Another verified non-Bangladesh IP (UK) + restriction ON -> ALLOWED
     */
    public function test_regression_other_non_bangladesh_ip_with_restriction_on_is_allowed(): void
    {
        $this->service->setBlockEnabled(true);

        $decision = $this->service->checkAccess(self::GB_IPV4);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);
        $this->assertEquals('GB', $decision['country']);

        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => self::GB_IPV4,
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)->assertJson(['allowed' => true]);
    }

    /**
     * Regression Suite: Requirement 5 — Any country + restriction OFF -> ALLOWED
     */
    public function test_regression_any_country_with_restriction_off_is_allowed(): void
    {
        $this->service->setBlockEnabled(false);

        // BD is allowed when restriction is OFF
        $decisionBd = $this->service->checkAccess(self::BD_IPV4);
        $this->assertTrue($decisionBd['allowed']);
        $this->assertFalse($decisionBd['blocked']);

        // IN is allowed when restriction is OFF
        $decisionIn = $this->service->checkAccess(self::IN_IPV4);
        $this->assertTrue($decisionIn['allowed']);
        $this->assertFalse($decisionIn['blocked']);
    }

    /**
     * Regression Suite: Requirement 6 — India IPv4 lookup is handled correctly
     */
    public function test_regression_india_ipv4_lookup_handled_correctly(): void
    {
        $country = $this->service->resolveCountry(self::IN_IPV4);
        $this->assertEquals('IN', $country);

        $altCountry = $this->service->resolveCountry(self::IN_IPV4_ALT);
        $this->assertEquals('IN', $altCountry);
    }

    /**
     * Regression Suite: Requirement 7 — India IPv6 lookup is handled correctly (including bracket notation)
     */
    public function test_regression_india_ipv6_lookup_handled_correctly(): void
    {
        $country = $this->service->resolveCountry(self::IN_IPV6);
        $this->assertEquals('IN', $country);

        // IPv6 with brackets
        $bracketedCountry = $this->service->resolveCountry('[' . self::IN_IPV6 . ']');
        $this->assertEquals('IN', $bracketedCountry);

        // Access check via internal endpoint with bracketed IPv6
        $response = $this->withHeaders([
            'X-Internal-Secret' => config('services.internal.secret'),
            'X-Internal-Client-IP' => '[' . self::IN_IPV6 . ']',
        ])->getJson('/api/v1/internal/storefront/access-check');

        $response->assertStatus(200)->assertJson(['allowed' => true]);
    }

    /**
     * Regression Suite: Requirement 8 — Unknown IP follows fail-open policy
     */
    public function test_regression_unknown_ip_follows_fail_open_policy(): void
    {
        $this->service->setBlockEnabled(true);

        $unknownIp = '198.51.100.99'; // RFC 5737 TEST-NET
        $decision = $this->service->checkAccess($unknownIp);

        $this->assertNull($decision['country']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);
    }

    /**
     * Regression Suite: Requirement 9 — Corrected country results not masked by stale cache
     */
    public function test_regression_corrected_country_results_not_masked_by_stale_cache(): void
    {
        $this->service->setBlockEnabled(true);

        // Populate cache for IN IP
        $this->service->resolveCountry(self::IN_IPV4);

        // Bump cache salt (as done during database update or targeted invalidation)
        app(\App\Services\Security\GeoIpDatabaseManager::class)->invalidateGeoIpCache();

        // Fresh lookup resolves properly
        $freshCountry = $this->service->resolveCountry(self::IN_IPV4);
        $this->assertEquals('IN', $freshCountry);

        $decision = $this->service->checkAccess(self::IN_IPV4);
        $this->assertTrue($decision['allowed']);
        $this->assertFalse($decision['blocked']);
    }

    /**
     * Regression Suite: Real MaxMind binary mmdb file resolution verification
     */
    public function test_real_maxmind_database_resolves_india_and_bangladesh_accurately(): void
    {
        $manager = app(\App\Services\Security\GeoIpDatabaseManager::class);
        $dbPath = $manager->getDatabasePath();

        $this->assertFileExists($dbPath);

        $reader = new \MaxMind\Db\Reader($dbPath);

        // Verify India IPv4
        $recIn = $reader->get(self::IN_IPV4);
        $this->assertEquals('IN', $recIn['country']['iso_code'] ?? null);

        // Verify India IPv6
        $recInV6 = $reader->get(self::IN_IPV6);
        $this->assertEquals('IN', $recInV6['country']['iso_code'] ?? null);

        // Verify Bangladesh IPv4
        $recBd = $reader->get(self::BD_IPV4);
        $this->assertEquals('BD', $recBd['country']['iso_code'] ?? null);

        // Verify United States IPv4
        $recUs = $reader->get(self::US_IPV4);
        $this->assertEquals('US', $recUs['country']['iso_code'] ?? null);

        // Verify United Kingdom IPv4
        $recGb = $reader->get(self::GB_IPV4);
        $this->assertEquals('GB', $recGb['country']['iso_code'] ?? null);

        $reader->close();
    }

    /**
     * End-to-End Regression Test: Public catalog APIs are blocked for Bangladesh IP when restriction is ON
     */
    public function test_public_catalog_apis_are_blocked_for_bangladesh_ip_when_restriction_is_on(): void
    {
        $this->service->setBlockEnabled(true);

        $endpoints = [
            '/api/v1/homepage',
            '/api/v1/products',
            '/api/v1/products/featured',
            '/api/v1/categories',
            '/api/v1/brands',
            '/api/v1/search/suggestions?q=denim',
        ];

        foreach ($endpoints as $endpoint) {
            $response = $this->withServerVariables([
                'REMOTE_ADDR' => self::BD_IPV4,
            ])->getJson($endpoint);

            $response->assertStatus(403);
            $response->assertJson([
                'success' => false,
                'message' => 'Storefront access is restricted in Bangladesh.',
                'error_code' => 'GEO_BLOCKED_BANGLADESH',
            ]);
            $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        }
    }

    /**
     * End-to-End Regression Test: Public catalog APIs are allowed for Bangladesh IP when restriction is OFF
     */
    public function test_public_catalog_apis_are_allowed_for_bangladesh_ip_when_restriction_is_off(): void
    {
        $this->service->setBlockEnabled(false);

        $endpoints = [
            '/api/v1/homepage',
            '/api/v1/products',
            '/api/v1/categories',
            '/api/v1/brands',
        ];

        foreach ($endpoints as $endpoint) {
            $response = $this->withServerVariables([
                'REMOTE_ADDR' => self::BD_IPV4,
            ])->getJson($endpoint);

            $this->assertNotEquals(403, $response->getStatusCode(), "Endpoint {$endpoint} should not return 403 when restriction is OFF");
        }
    }

    /**
     * End-to-End Regression Test: Public catalog APIs remain allowed for other countries when restriction is ON
     */
    public function test_public_catalog_apis_remain_allowed_for_other_countries_when_restriction_is_on(): void
    {
        $this->service->setBlockEnabled(true);

        $otherCountryIps = [
            self::US_IPV4,
            self::IN_IPV4,
            self::GB_IPV4,
        ];

        foreach ($otherCountryIps as $ip) {
            $response = $this->withServerVariables([
                'REMOTE_ADDR' => $ip,
            ])->getJson('/api/v1/homepage');

            $this->assertNotEquals(403, $response->getStatusCode(), "IP {$ip} should not be blocked when restriction is ON");
        }
    }

    /**
     * End-to-End Regression Test: Authenticated admin can access catalog APIs even from Bangladesh when restriction is ON
     */
    public function test_authenticated_admin_can_access_catalog_apis_even_from_bangladesh_when_restriction_is_on(): void
    {
        $this->service->setBlockEnabled(true);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->withServerVariables([
                'REMOTE_ADDR' => self::BD_IPV4,
            ])->getJson('/api/v1/homepage');

        $this->assertNotEquals(403, $response->getStatusCode(), 'Admin should not be blocked by storefront restriction');
    }

    /**
     * End-to-End Regression Test: Unauthenticated request cannot bypass with spoofed headers or parameters
     */
    public function test_unauthenticated_request_cannot_bypass_with_spoofed_headers_or_parameters(): void
    {
        $this->service->setBlockEnabled(true);

        // Attempting to spoof admin or bypass headers
        $response = $this->withHeaders([
            'X-Admin-App' => 'true',
            'X-Is-Admin-Host' => '1',
            'X-Forwarded-For' => self::US_IPV4,
        ])->withServerVariables([
            'REMOTE_ADDR' => self::BD_IPV4,
        ])->getJson('/api/v1/homepage?bypass=1&ip=' . self::US_IPV4);

        $response->assertStatus(403);
        $response->assertJson([
            'success' => false,
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * End-to-End Regression Test: Buyer operational routes remain accessible from Bangladesh when restriction is ON
     */
    public function test_buyer_operational_routes_remain_accessible_from_bangladesh_when_restriction_is_on(): void
    {
        $this->service->setBlockEnabled(true);

        // Public settings & legal routes
        $respSettings = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])->getJson('/api/v1/settings/public');
        $this->assertNotEquals(403, $respSettings->getStatusCode());

        // Geolocation detection
        $respGeo = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])->getJson('/api/v1/geolocation/detect');
        $this->assertNotEquals(403, $respGeo->getStatusCode());

        // Shipping settings
        $respShip = $this->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])->getJson('/api/v1/shipping/settings');
        $this->assertNotEquals(403, $respShip->getStatusCode());
    }

    /**
     * Architectural Policy Test: Unresolvable IP fails open safely in StorefrontCountryAccessService
     * to protect legitimate international visitors whose IP addresses are unmapped or private
     */
    public function test_geoip_unresolvable_ip_fails_open_safely_for_international_visitors(): void
    {
        $this->service->setBlockEnabled(true);

        // Unknown IP not registered in Location::fake
        $unknownIp = '198.51.100.42';
        $decision = $this->service->checkAccess($unknownIp);

        $this->assertTrue($decision['enabled']);
        $this->assertNull($decision['country']);
        $this->assertFalse($decision['blocked']);
        $this->assertTrue($decision['allowed']);
    }

    /**
     * Administrative Security Guard: Inactive administrator with a valid Sanctum token is blocked under regional geo-blocking
     */
    public function test_inactive_admin_with_sanctum_token_is_blocked_under_regional_geoblocking(): void
    {
        $this->service->setBlockEnabled(true);

        $inactiveAdmin = User::factory()->create([
            'name' => 'Inactive Administrator',
            'email' => 'inactive.guard@ayaan-test.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'inactive',
        ]);

        $token = $inactiveAdmin->createToken('inactive_guard_token')->plainTextToken;

        $response = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/homepage');

        $response->assertStatus(403);
        $response->assertJson([
            'success' => false,
            'error_code' => 'GEO_BLOCKED_BANGLADESH',
        ]);
    }

    /**
     * Administrative Security Guard: Active administrator with a valid Sanctum token retains access under regional geo-blocking
     */
    public function test_active_admin_with_sanctum_token_retains_access_under_regional_geoblocking(): void
    {
        $this->service->setBlockEnabled(true);

        $activeAdmin = User::factory()->create([
            'name' => 'Active Administrator',
            'email' => 'active.guard@ayaan-test.local',
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $token = $activeAdmin->createToken('active_guard_token')->plainTextToken;

        $response = $this->withHeader('Authorization', 'Bearer ' . $token)
            ->withServerVariables(['REMOTE_ADDR' => self::BD_IPV4])
            ->getJson('/api/v1/homepage');

        $this->assertNotEquals(403, $response->getStatusCode());
    }
}
