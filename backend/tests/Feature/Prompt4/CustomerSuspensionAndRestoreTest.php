<?php

namespace Tests\Feature\Prompt4;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class CustomerSuspensionAndRestoreTest extends TestCase
{
    use RefreshDatabase;

    private User $superAdmin;
    private User $adminWithoutPermission;
    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => true,
            'status' => 'active',
        ]);

        $this->adminWithoutPermission = User::factory()->create([
            'role' => User::ROLE_ADMIN,
            'is_super_admin' => false,
            'status' => 'active',
        ]);

        $this->customer = User::factory()->create([
            'role' => User::ROLE_CUSTOMER,
            'status' => 'active',
            'email' => 'client@target.com',
            'password' => Hash::make('CurrentValidPassword123!'),
        ]);
    }

    /**
     * Test Super Admin directly setting customer password.
     */
    public function test_admin_can_set_customer_password(): void
    {
        $response = $this->actingAs($this->superAdmin, 'sanctum')->postJson("/api/v1/admin/customers/{$this->customer->id}/set-password", [
            'password' => 'BrandNewSecurePassword2026!',
            'password_confirmation' => 'BrandNewSecurePassword2026!',
            'reason' => 'Customer requested direct reset',
        ]);

        $response->assertOk();

        // Customer can now log in with the new password
        $loginResponse = $this->postJson('/api/v1/auth/customer/login', [
            'email' => 'client@target.com',
            'password' => 'BrandNewSecurePassword2026!',
        ]);

        $loginResponse->assertOk();
    }

    /**
     * Test customer suspension immediately revokes tokens and prevents subsequent login.
     */
    public function test_customer_suspension_revokes_tokens_and_blocks_login(): void
    {
        // 1. Customer logs in and generates a personal access token
        $token = $this->customer->createToken('test_token')->plainTextToken;
        $this->assertCount(1, $this->customer->fresh()->tokens);

        // 2. Admin suspends customer
        $suspendResponse = $this->actingAs($this->superAdmin, 'sanctum')->postJson("/api/v1/admin/customers/{$this->customer->id}/suspend", [
            'reason' => 'Compliance verification pending',
        ]);

        $suspendResponse->assertOk();
        $this->assertEquals('suspended', $this->customer->fresh()->status);

        // Token must be revoked immediately
        $this->assertCount(0, $this->customer->fresh()->tokens);

        // Subsequent login attempt must be rejected with 422 or 403
        $loginResponse = $this->postJson('/api/v1/auth/customer/login', [
            'email' => 'client@target.com',
            'password' => 'CurrentValidPassword123!',
        ]);

        $loginResponse->assertStatus(422);
        $this->assertStringContainsString('suspended', strtolower($loginResponse->json('message') ?? ''));
    }

    /**
     * Test customer soft delete and restoration preserving historical data.
     */
    public function test_customer_soft_delete_and_restoration(): void
    {
        // 1. Soft delete customer
        $deleteResponse = $this->actingAs($this->superAdmin, 'sanctum')->deleteJson("/api/v1/admin/customers/{$this->customer->id}");
        $deleteResponse->assertOk();

        // Assert customer is soft-deleted
        $this->assertSoftDeleted('users', [
            'id' => $this->customer->id,
            'email' => 'client@target.com',
        ]);

        // Trashed customer appears in deleted list
        $deletedListResponse = $this->actingAs($this->superAdmin, 'sanctum')->getJson('/api/v1/admin/customers/deleted');
        $deletedListResponse->assertOk();
        $deletedIds = collect($deletedListResponse->json('data.data') ?? $deletedListResponse->json('data'))->pluck('id')->all();
        $this->assertContains($this->customer->id, $deletedIds);

        // 2. Restore customer
        $restoreResponse = $this->actingAs($this->superAdmin, 'sanctum')->postJson("/api/v1/admin/customers/{$this->customer->id}/restore");
        $restoreResponse->assertOk();

        // Assert customer is no longer soft deleted
        $this->assertNotSoftDeleted('users', [
            'id' => $this->customer->id,
            'email' => 'client@target.com',
        ]);
    }
}
