<?php

namespace Tests\Feature\Documents;

use App\Models\Permission;
use App\Models\Role;
use App\Models\SystemSetting;
use App\Models\User;
use Database\Seeders\RbacPermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DocumentSettingsApiTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $authorizedAdmin;
    private User $unauthorizedAdmin;
    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RbacPermissionCatalogSeeder::class);

        // Ensure documents.manage permission exists and is linked
        $perm = Permission::firstOrCreate([
            'slug' => 'documents.manage',
        ], [
            'name' => 'Manage Commercial Documents & Tax Settings',
            'module' => 'documents',
            'action' => 'manage',
            'description' => 'Permission to configure exporter details, bank details, tax rates, and document settings.',
        ]);

        $superAdminRole = Role::where('slug', 'super_admin')->first();
        if ($superAdminRole) {
            $superAdminRole->permissions()->syncWithoutDetaching([$perm->id]);
        }

        $this->superAdmin = User::factory()->create([
            'name' => 'Super Administrator',
            'email' => 'superadmin@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => true,
        ]);
        if ($superAdminRole) {
            $this->superAdmin->rbacRoles()->syncWithoutDetaching([$superAdminRole->id]);
        }

        // Authorized admin with documents.manage
        $customRole = Role::firstOrCreate(['slug' => 'document_manager'], ['name' => 'Document Manager']);
        $customRole->permissions()->syncWithoutDetaching([$perm->id]);

        $this->authorizedAdmin = User::factory()->create([
            'name' => 'Document Manager Admin',
            'email' => 'docmgr@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => false,
        ]);
        $this->authorizedAdmin->rbacRoles()->syncWithoutDetaching([$customRole->id]);

        // Unauthorized admin
        $emptyRole = Role::firstOrCreate(['slug' => 'restricted_admin'], ['name' => 'Restricted Admin']);
        $this->unauthorizedAdmin = User::factory()->create([
            'name' => 'Restricted Admin',
            'email' => 'restricted@ayaanclothing.com',
            'role' => 'admin',
            'is_super_admin' => false,
        ]);
        $this->unauthorizedAdmin->rbacRoles()->syncWithoutDetaching([$emptyRole->id]);

        // Standard customer
        $this->customer = User::factory()->create([
            'name' => 'Foreign Buyer',
            'email' => 'buyer@example.test',
            'role' => 'customer',
        ]);
    }

    public function test_01_super_admin_can_retrieve_document_settings(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/document-settings');

        $response->assertStatus(200)
            ->assertJsonStructure([
                'status',
                'data' => [
                    'exporter' => [
                        'company_name',
                        'company_tagline',
                        'office_address',
                        'country_of_origin',
                        'contact_email',
                        'whatsapp_display',
                        'reg_number',
                    ],
                    'bank' => [
                        'bank_name',
                        'account_title',
                        'account_number',
                        'swift_code',
                        'branch_name',
                        'routing_number',
                        'bank_address',
                        'currency',
                    ],
                    'tax' => [
                        'tax_rate_percent',
                        'tax_display_name',
                        'tax_is_enabled',
                        'default_rate',
                    ],
                    'presentation' => [
                        'pi_validity_days',
                        'pi_shipping_terms',
                        'pi_payment_terms',
                        'ci_customs_declaration',
                    ],
                ],
            ]);

        $data = $response->json('data');
        $this->assertEquals(0.00, (float) $data['tax']['tax_rate_percent']);
        $this->assertIsString($data['bank']['account_number']);
        $this->assertEquals('1788-901-044316', $data['bank']['account_number']);
    }

    public function test_02_authorized_admin_can_retrieve_document_settings(): void
    {
        $response = $this->actingAs($this->authorizedAdmin, 'sanctum')
            ->getJson('/api/v1/admin/document-settings');

        $response->assertStatus(200);
    }

    public function test_03_unauthorized_admin_is_forbidden(): void
    {
        $response = $this->actingAs($this->unauthorizedAdmin, 'sanctum')
            ->getJson('/api/v1/admin/document-settings');

        $response->assertStatus(403);
    }

    public function test_04_unauthenticated_request_is_unauthorized(): void
    {
        $response = $this->getJson('/api/v1/admin/document-settings');
        $response->assertStatus(401);
    }

    public function test_05_admin_can_atomically_update_document_settings(): void
    {
        $payload = [
            'exporter' => [
                'company_name' => 'AYAAN CLOTHING GLOBAL LTD',
                'company_tagline' => 'Premium RMG Exporter',
                'office_address' => 'Plot 45, Sector 3, Uttara, Dhaka-1230, Bangladesh',
                'country_of_origin' => 'Bangladesh',
                'contact_email' => 'export@ayaanclothing.com',
                'whatsapp_display' => '+880 1700-112233',
                'reg_number' => 'TRAD/DNCC/999888/2026',
            ],
            'bank' => [
                'bank_name' => 'Standard Chartered Bank',
                'account_title' => 'M/S AYAAN CLOTHING GLOBAL',
                'account_number' => '01-2345678-01', // Exact string with hyphen and leading zero
                'swift_code' => 'SCBLBDDX',
                'branch_name' => 'Gulshan Branch',
                'routing_number' => '215271899',
                'bank_address' => "67 Gulshan Avenue,\nDhaka-1212,\nBangladesh",
                'currency' => 'USD',
            ],
            'tax' => [
                'tax_rate_percent' => 5.00,
                'tax_display_name' => 'Export VAT',
                'tax_is_enabled' => true,
            ],
            'presentation' => [
                'pi_validity_days' => 21,
                'pi_shipping_terms' => 'CFR',
                'pi_payment_terms' => '30% Advance, 70% against BL copy',
                'ci_customs_declaration' => 'Customs verified export declaration.',
            ],
        ];

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson('/api/v1/admin/document-settings', $payload);

        $response->assertStatus(200);

        // Verify updated values in response
        $data = $response->json('data');
        $this->assertEquals('AYAAN CLOTHING GLOBAL LTD', $data['exporter']['company_name']);
        $this->assertEquals('01-2345678-01', $data['bank']['account_number']);
        $this->assertIsString($data['bank']['account_number']);
        $this->assertEquals(5.00, (float) $data['tax']['tax_rate_percent']);
        $this->assertEquals('Export VAT', $data['tax']['tax_display_name']);
        // pi_validity_days is strictly clamped/enforced to canonical 7 days per approved commercial export policy
        $this->assertEquals(\App\Services\Documents\ProformaInvoiceService::DEFAULT_VALIDITY_DAYS, $data['presentation']['pi_validity_days']);

        // Verify persistence in SystemSetting model
        $this->assertEquals('AYAAN CLOTHING GLOBAL LTD', SystemSetting::get('company_name'));
        $this->assertEquals('01-2345678-01', SystemSetting::get('bank_account_number'));
        $this->assertEquals(5.00, (float) SystemSetting::get('tax_rate_percent'));
        $this->assertEquals(7, (int) SystemSetting::get('pi_validity_days'));
    }

    public function test_07_pi_validity_days_is_locked_to_seven_days(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson('/api/v1/admin/document-settings', [
                'presentation' => [
                    'pi_validity_days' => 15, // Attempting to override to 15 days
                ],
            ]);

        $response->assertStatus(200);
        $this->assertEquals(7, $response->json('data.presentation.pi_validity_days'));
        $this->assertEquals(7, (int) SystemSetting::get('pi_validity_days'));
    }

    public function test_06_validation_rejects_invalid_tax_rates(): void
    {
        // Negative tax rate
        $resNegative = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson('/api/v1/admin/document-settings', [
                'tax' => ['tax_rate_percent' => -2.5],
            ]);
        $resNegative->assertStatus(422)
            ->assertJsonValidationErrors(['tax.tax_rate_percent']);
        $errorsNeg = $resNegative->json('errors');
        $this->assertStringContainsString('cannot be negative', $errorsNeg['tax.tax_rate_percent'][0] ?? '');

        // Tax rate > 100
        $resExcessive = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson('/api/v1/admin/document-settings', [
                'tax' => ['tax_rate_percent' => 105.00],
            ]);
        $resExcessive->assertStatus(422)
            ->assertJsonValidationErrors(['tax.tax_rate_percent']);
        $errorsExcess = $resExcessive->json('errors');
        $this->assertStringContainsString('cannot exceed 100', $errorsExcess['tax.tax_rate_percent'][0] ?? '');

        // Preview calculation rejection with negative rate
        $resPreviewNeg = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/document-settings/preview', [
                'tax_rate' => -5.00,
            ]);
        $resPreviewNeg->assertStatus(422)
            ->assertJsonValidationErrors(['tax_rate']);
    }

    public function test_07_preview_calculation_matches_exact_statutory_accounting(): void
    {
        $payload = [
            'subtotal' => 2964.00,
            'discount' => 222.30,
            'tax_rate' => 5.00,
            'shipping_cost' => 50.00,
        ];

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/document-settings/preview', $payload);

        $response->assertStatus(200);

        $data = $response->json('data');
        $this->assertEquals(2964.00, $data['subtotal']);
        $this->assertEquals(222.30, $data['discount']);
        $this->assertEquals(2741.70, $data['net_merchandise_value']);
        $this->assertEquals(5.00, $data['tax_rate_percent']);
        $this->assertEquals(137.09, $data['tax_amount']); // 2741.70 * 0.05 = 137.085 -> 137.09
        $this->assertEquals(50.00, $data['shipping_cost']);
        $this->assertEquals(2928.79, $data['total_payable']); // 2741.70 + 137.09 + 50 = 2928.79
    }
}

