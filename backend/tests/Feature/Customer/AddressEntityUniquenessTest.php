<?php

namespace Tests\Feature\Customer;

use App\Models\Address;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AddressEntityUniquenessTest extends TestCase
{
    use RefreshDatabase;

    protected User $customerA;
    protected User $customerB;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customerA = User::factory()->create([
            'email' => 'customera@ayaanclothing.com',
            'role' => 'customer',
        ]);

        $this->customerB = User::factory()->create([
            'email' => 'customerb@ayaanclothing.com',
            'role' => 'customer',
        ]);
    }

    public function test_customer_can_create_address_and_it_becomes_default_if_first(): void
    {
        $response = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Office',
            'name' => 'Alice Commercial',
            'company_name' => 'Alice Imports',
            'email' => 'alice@example.com',
            'phone' => '+1 555 123 4567',
            'address_line_1' => '100 Business Ave',
            'city' => 'New York',
            'postal_code' => '10001',
            'country_code' => 'US',
        ]);

        $response->assertStatus(201);
        $this->assertTrue($response->json('data.is_default'));
        $this->assertEquals('Office', $response->json('data.label'));
    }

    public function test_customer_cannot_create_duplicate_address_entity_case_and_whitespace_insensitive(): void
    {
        // First address: "Office"
        $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Office',
            'name' => 'Alice Commercial',
            'address_line_1' => '100 Business Ave',
            'city' => 'New York',
            'postal_code' => '10001',
            'country_code' => 'US',
        ])->assertStatus(201);

        // Attempt second address with lowercase "office" and different street
        $response1 = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'office',
            'name' => 'Alice Branch',
            'address_line_1' => '200 Different Street',
            'city' => 'New York',
            'postal_code' => '10002',
            'country_code' => 'US',
        ]);

        $response1->assertStatus(422);
        $response1->assertJson([
            'success' => false,
            'error_code' => 'DUPLICATE_ADDRESS_ENTITY',
        ]);

        // Attempt third address with uppercase and padded whitespace "  OFFICE  "
        $response2 = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => '  OFFICE  ',
            'name' => 'Alice HQ',
            'address_line_1' => '300 Third Street',
            'city' => 'New York',
            'postal_code' => '10003',
            'country_code' => 'US',
        ]);

        $response2->assertStatus(422);
        $response2->assertJson([
            'success' => false,
            'error_code' => 'DUPLICATE_ADDRESS_ENTITY',
        ]);
    }

    public function test_different_customers_can_use_the_same_address_label(): void
    {
        // Customer A creates "Office"
        $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Office',
            'name' => 'Alice Commercial',
            'address_line_1' => '100 Business Ave',
            'city' => 'New York',
            'postal_code' => '10001',
            'country_code' => 'US',
        ])->assertStatus(201);

        // Customer B can also create "Office" without conflict
        $responseB = $this->actingAs($this->customerB, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Office',
            'name' => 'Bob Enterprise',
            'address_line_1' => '500 Commerce Way',
            'city' => 'Los Angeles',
            'postal_code' => '90001',
            'country_code' => 'US',
        ]);

        $responseB->assertStatus(201);
        $this->assertEquals('Office', $responseB->json('data.label'));
    }

    public function test_customer_can_update_their_address_without_label_conflict_on_self(): void
    {
        $createRes = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Warehouse',
            'name' => 'Alice Warehouse',
            'address_line_1' => '400 Logistics Blvd',
            'city' => 'Chicago',
            'postal_code' => '60601',
            'country_code' => 'US',
        ]);
        $addressId = $createRes->json('data.id');

        // Updating contact details while keeping label "Warehouse" should succeed
        $updateRes = $this->actingAs($this->customerA, 'sanctum')->putJson("/api/v1/addresses/{$addressId}", [
            'label' => 'Warehouse',
            'name' => 'Alice Logistics Manager',
            'phone' => '+1 312 555 9999',
        ]);

        $updateRes->assertStatus(200);
        $this->assertEquals('Alice Logistics Manager', $updateRes->json('data.name'));
    }

    public function test_customer_cannot_update_address_to_collide_with_another_existing_label(): void
    {
        // Create Address 1: "Office"
        $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Office',
            'name' => 'Alice Office',
            'address_line_1' => '100 Business Ave',
            'city' => 'New York',
            'postal_code' => '10001',
            'country_code' => 'US',
        ])->assertStatus(201);

        // Create Address 2: "Warehouse"
        $res2 = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Warehouse',
            'name' => 'Alice Warehouse',
            'address_line_1' => '400 Logistics Blvd',
            'city' => 'Chicago',
            'postal_code' => '60601',
            'country_code' => 'US',
        ]);
        $res2->assertStatus(201);
        $addr2Id = $res2->json('data.id');

        // Try updating Address 2's label to "office" (collides with Address 1)
        $collidingRes = $this->actingAs($this->customerA, 'sanctum')->putJson("/api/v1/addresses/{$addr2Id}", [
            'label' => 'office',
        ]);

        $collidingRes->assertStatus(422);
        $collidingRes->assertJson([
            'success' => false,
            'error_code' => 'DUPLICATE_ADDRESS_ENTITY',
        ]);
    }

    public function test_deleting_default_address_promotes_remaining_address_to_default(): void
    {
        // Create Address 1 (becomes default)
        $res1 = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Office',
            'name' => 'Alice Office',
            'address_line_1' => '100 Business Ave',
            'city' => 'New York',
            'postal_code' => '10001',
            'country_code' => 'US',
        ]);
        $addr1Id = $res1->json('data.id');
        $this->assertTrue($res1->json('data.is_default'));

        // Create Address 2 (not default)
        $res2 = $this->actingAs($this->customerA, 'sanctum')->postJson('/api/v1/addresses', [
            'label' => 'Store',
            'name' => 'Alice Store',
            'address_line_1' => '500 Retail St',
            'city' => 'Boston',
            'postal_code' => '02101',
            'country_code' => 'US',
        ]);
        $addr2Id = $res2->json('data.id');
        $this->assertFalse($res2->json('data.is_default'));

        // Delete Address 1 (the default)
        $delRes = $this->actingAs($this->customerA, 'sanctum')->deleteJson("/api/v1/addresses/{$addr1Id}");
        $delRes->assertStatus(200);

        // Address 2 should now be promoted to default
        $remaining = Address::find($addr2Id);
        $this->assertNotNull($remaining);
        $this->assertTrue($remaining->is_default);
    }

    public function test_database_level_unique_index_prevents_duplicate_labels_for_same_user(): void
    {
        Address::create([
            'user_id' => $this->customerA->id,
            'label' => 'Warehouse',
            'name' => 'Alice Warehouse',
            'address_line_1' => '100 Business Ave',
            'city' => 'New York',
            'postal_code' => '10001',
            'country_code' => 'US',
            'is_default' => true,
        ]);

        $this->expectException(\Illuminate\Database\QueryException::class);

        // Attempt direct low-level insert with lowercase 'warehouse'
        Address::create([
            'user_id' => $this->customerA->id,
            'label' => 'warehouse',
            'name' => 'Alice Duplicate Warehouse',
            'address_line_1' => '200 Different Street',
            'city' => 'New York',
            'postal_code' => '10002',
            'country_code' => 'US',
            'is_default' => false,
        ]);
    }
}
