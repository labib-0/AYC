<?php

namespace Tests\Feature\Admin;

use App\Models\CmsFormSubmission;
use App\Models\CmsPage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class CmsPageFormSubmissionsTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;
    protected User $customer;
    protected CmsPage $publishedPage;
    protected array $formSection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->superAdmin = User::factory()->create([
            'name'           => 'Ayaan Super Admin',
            'email'          => 'admin@ayaanclothing.com',
            'role'           => 'admin',
            'is_super_admin' => true,
            'status'         => 'active',
        ]);

        $this->customer = User::factory()->create([
            'name'   => 'Customer Jane',
            'email'  => 'customer@example.com',
            'role'   => 'customer',
            'status' => 'active',
        ]);

        $this->formSection = [
            'id'         => 'sec_form_test_01',
            'type'       => 'form',
            'is_visible' => true,
            'data'       => [
                'formKey'          => 'form_wholesale_test_key',
                'title'            => 'Wholesale Inquiry Test',
                'description'      => 'Submit inquiry for wholesale apparel pricing.',
                'submitButtonText' => 'Submit',
                'successMessage'   => 'Thank you! Your response has been submitted successfully.',
                'fields'           => [
                    [
                        'id'          => 'fld_name',
                        'type'        => 'short_text',
                        'label'       => 'Full Name',
                        'required'    => true,
                        'placeholder' => 'John Doe',
                    ],
                    [
                        'id'          => 'fld_email',
                        'type'        => 'email',
                        'label'       => 'Email Address',
                        'required'    => true,
                        'placeholder' => 'john@example.com',
                    ],
                    [
                        'id'          => 'fld_phone',
                        'type'        => 'phone',
                        'label'       => 'Phone Number',
                        'required'    => false,
                        'placeholder' => '+15551234567',
                    ],
                    [
                        'id'          => 'fld_message',
                        'type'        => 'paragraph',
                        'label'       => 'Project Requirements',
                        'required'    => true,
                        'placeholder' => 'Order details...',
                    ],
                    [
                        'id'          => 'fld_category',
                        'type'        => 'dropdown',
                        'label'       => 'Category',
                        'required'    => true,
                        'options'     => [
                            ['id' => 'opt_knit', 'label' => 'Knitwear', 'value' => 'knitwear'],
                            ['id' => 'opt_woven', 'label' => 'Woven', 'value' => 'woven'],
                        ],
                    ],
                    [
                        'id'          => 'fld_tier',
                        'type'        => 'single_choice',
                        'label'       => 'Volume Tier',
                        'required'    => false,
                        'options'     => [
                            ['id' => 'opt_sm', 'label' => 'Small (< 1000 pcs)', 'value' => 'small'],
                            ['id' => 'opt_lg', 'label' => 'Large (1000+ pcs)', 'value' => 'large'],
                        ],
                    ],
                    [
                        'id'          => 'fld_services',
                        'type'        => 'multiple_choice',
                        'label'       => 'Services Needed',
                        'required'    => false,
                        'options'     => [
                            ['id' => 'opt_emb', 'label' => 'Embroidery', 'value' => 'embroidery'],
                            ['id' => 'opt_prt', 'label' => 'Printing', 'value' => 'printing'],
                        ],
                    ],
                    [
                        'id'          => 'fld_agree',
                        'type'        => 'checkbox',
                        'label'       => 'I agree to the terms',
                        'required'    => true,
                    ],
                ],
            ],
        ];

        $this->publishedPage = CmsPage::create([
            'title'        => 'Contact Wholesale',
            'slug'         => 'contact-wholesale',
            'status'       => CmsPage::STATUS_PUBLISHED,
            'published_at' => now()->subDay(),
            'sections'     => [$this->formSection],
            'created_by'   => $this->superAdmin->id,
            'updated_by'   => $this->superAdmin->id,
        ]);
    }

    /**
     * Helper to submit form with a generated idempotency key if not explicitly set.
     */
    protected function postSubmission(string $formKey, array $payload, array $headers = [])
    {
        if (!isset($payload['idempotency_key']) && !isset($headers['X-Idempotency-Key']) && !isset($payload['_ayc_hp_email'])) {
            $payload['idempotency_key'] = (string) Str::uuid();
        }

        return $this->postJson("/api/v1/public/forms/{$formKey}/submissions", $payload, $headers);
    }

    /**
     * 1. Valid submission is persisted.
     */
    public function test_valid_submission_is_persisted(): void
    {
        $idempKey = (string) Str::uuid();
        $payload = [
            'idempotency_key' => $idempKey,
            'responses'       => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_phone'    => '+1 (555) 987-6543',
                'fld_message'  => 'Need quote for 2500 hoodies.',
                'fld_category' => 'knitwear',
                'fld_tier'     => 'large',
                'fld_services' => ['embroidery', 'printing'],
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(200);
        $response->assertJson(['success' => true]);

        $this->assertDatabaseHas('cms_form_submissions', [
            'form_key'        => 'form_wholesale_test_key',
            'idempotency_key' => $idempKey,
            'submitter_name'  => 'Jane Doe',
            'submitter_email' => 'jane@company.com',
            'status'          => 'new',
        ]);

        $sub = CmsFormSubmission::where('idempotency_key', $idempKey)->first();
        $this->assertNotNull($sub);
        $this->assertEquals('Jane Doe', $sub->responses['fld_name']);
        $this->assertEquals(['embroidery', 'printing'], $sub->responses['fld_services']);
        $this->assertEquals('Full Name', $sub->field_labels['fld_name']);
    }

    /**
     * 2. Missing required field is rejected.
     */
    public function test_missing_required_field_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => '', // Missing required
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['fld_name']]);
    }

    /**
     * 3. Invalid email format is rejected.
     */
    public function test_invalid_email_format_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'not-an-email',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['fld_email']]);
    }

    /**
     * 4. Invalid phone format is rejected.
     */
    public function test_invalid_phone_format_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_phone'    => 'invalid!!chars&&',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['fld_phone']]);
    }

    /**
     * 5. Unknown field identifier is rejected.
     */
    public function test_unknown_field_id_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'         => 'Jane Doe',
                'fld_email'        => 'jane@company.com',
                'fld_message'      => 'Test message',
                'fld_category'     => 'knitwear',
                'fld_agree'        => true,
                'unregistered_fld' => 'Hacker payload',
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
    }

    /**
     * 6. Unknown dropdown value is rejected.
     */
    public function test_unknown_dropdown_value_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'non_existent_category',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['fld_category']]);
    }

    /**
     * 7. Invalid multiple choice selection is rejected.
     */
    public function test_invalid_multiple_choice_selection_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_services' => ['embroidery', 'illegal_option'],
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['fld_services']]);
    }

    /**
     * 8. Required checkbox consent is enforced.
     */
    public function test_required_checkbox_consent_is_enforced(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => false, // Checkbox required
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['fld_agree']]);
    }

    /**
     * 9. Hidden form rejects submissions.
     */
    public function test_hidden_form_rejects_submissions(): void
    {
        $hiddenSection = $this->formSection;
        $hiddenSection['is_visible'] = false;

        $this->publishedPage->sections = [$hiddenSection];
        $this->publishedPage->save();

        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(404);
    }

    /**
     * 10. Unpublished or draft page rejects submissions.
     */
    public function test_unpublished_draft_page_rejects_submissions(): void
    {
        $this->publishedPage->status = CmsPage::STATUS_DRAFT;
        $this->publishedPage->save();

        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postSubmission('form_wholesale_test_key', $payload);

        $response->assertStatus(404);
    }

    /**
     * 11. Honeypot traps bots and silently returns success without persisting.
     */
    public function test_honeypot_silently_discards_spam(): void
    {
        $payload = [
            '_ayc_hp_email' => 'spambot@spammer.net',
            'responses'     => [
                'fld_name' => 'Bot Spammer',
            ],
        ];

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

        $response->assertStatus(200);
        $this->assertDatabaseMissing('cms_form_submissions', [
            'submitter_name' => 'Bot Spammer',
        ]);
    }

    /**
     * 12. Missing idempotency key is rejected with HTTP 422.
     */
    public function test_missing_idempotency_key_is_rejected(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

        $response->assertStatus(422);
        $this->assertStringContainsString('idempotency key', strtolower($response->json('message')));
    }

    /**
     * 13. Invalid idempotency key length is rejected with HTTP 422.
     */
    public function test_short_idempotency_key_is_rejected(): void
    {
        $payload = [
            'idempotency_key' => 'short-key', // < 16 chars
            'responses'       => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

        $response->assertStatus(422);
    }

    /**
     * 14. Exact idempotent replay returns original success without creating duplicate row.
     */
    public function test_exact_idempotent_replay_returns_success_without_duplicate(): void
    {
        $idempKey = (string) Str::uuid();
        $payload = [
            'idempotency_key' => $idempKey,
            'responses'       => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message for replay',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        // First submission
        $res1 = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);
        $res1->assertStatus(200);
        $res1->assertJson([
            'success' => true,
            'data'    => [
                'idempotent_replay' => false,
            ],
        ]);

        // Immediate retry with exact same key and payload
        $res2 = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);
        $res2->assertStatus(200);
        $res2->assertJson([
            'success' => true,
            'data'    => [
                'idempotent_replay' => true,
            ],
        ]);

        // Database must contain exactly 1 submission row
        $this->assertEquals(1, CmsFormSubmission::where('idempotency_key', $idempKey)->count());
    }

    /**
     * 15. Same idempotency key with differing payload is rejected with HTTP 409 Conflict.
     */
    public function test_same_idempotency_key_with_differing_payload_conflicts(): void
    {
        $idempKey = (string) Str::uuid();
        $payload1 = [
            'idempotency_key' => $idempKey,
            'responses'       => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Original order specifications',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $res1 = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload1);
        $res1->assertStatus(200);

        // Second submission uses same key but different message
        $payload2 = [
            'idempotency_key' => $idempKey,
            'responses'       => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Altered message with conflicting content',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $res2 = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload2);
        $res2->assertStatus(409);
        $this->assertStringContainsString('conflict', strtolower($res2->json('message')));
    }

    /**
     * 16. Different idempotency keys with identical payloads create separate submissions.
     */
    public function test_different_idempotency_keys_create_separate_submissions(): void
    {
        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Standard quote inquiry',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        $res1 = $this->postSubmission('form_wholesale_test_key', $payload);
        $res1->assertStatus(200);

        $res2 = $this->postSubmission('form_wholesale_test_key', $payload);
        $res2->assertStatus(200);

        $this->assertEquals(2, CmsFormSubmission::where('form_key', 'form_wholesale_test_key')->count());
    }

    /**
     * 17. Admin can list form submissions.
     */
    public function test_admin_can_list_form_submissions(): void
    {
        CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_wholesale_test_key',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'Wholesale Inquiry Test',
            'responses'       => ['fld_name' => 'Alex White'],
            'field_labels'    => ['fld_name' => 'Full Name'],
            'submitter_name'  => 'Alex White',
            'submitter_email' => 'alex@example.com',
            'status'          => 'new',
            'submitted_at'    => now(),
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions');

        $response->assertStatus(200);
        $response->assertJson(['success' => true]);
        $this->assertNotEmpty($response->json('data.data'));
    }

    /**
     * 18. Admin index enforces data minimization (omits responses, field_labels, ip_address, user_agent).
     */
    public function test_admin_index_enforces_data_minimization(): void
    {
        CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_wholesale_test_key',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'Wholesale Inquiry Test',
            'responses'       => ['fld_name' => 'Minimization Candidate', 'fld_secret' => 'confidential'],
            'field_labels'    => ['fld_name' => 'Full Name', 'fld_secret' => 'Confidential Note'],
            'submitter_name'  => 'Minimization Candidate',
            'submitter_email' => 'min@example.com',
            'ip_address'      => '203.0.113.195',
            'user_agent'      => 'Mozilla/5.0 Test Agent',
            'status'          => 'new',
            'submitted_at'    => now(),
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions');

        $response->assertStatus(200);
        $firstItem = $response->json('data.data.0');

        $this->assertNotNull($firstItem);
        $this->assertEquals('Minimization Candidate', $firstItem['submitter_name']);

        // Data Minimization asserts:
        $this->assertArrayNotHasKey('responses', $firstItem);
        $this->assertArrayNotHasKey('field_labels', $firstItem);
        $this->assertArrayNotHasKey('ip_address', $firstItem);
        $this->assertArrayNotHasKey('user_agent', $firstItem);
    }

    /**
     * 19. Admin show retrieves full responses and field_labels while omitting ip_address and user_agent.
     */
    public function test_admin_show_retrieves_detail_while_protecting_privacy(): void
    {
        $sub = CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_wholesale_test_key',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'Wholesale Inquiry Test',
            'responses'       => ['fld_name' => 'Detail Submitter', 'fld_qty' => '10000 pcs'],
            'field_labels'    => ['fld_name' => 'Full Name', 'fld_qty' => 'Quantity'],
            'submitter_name'  => 'Detail Submitter',
            'submitter_email' => 'detail@example.com',
            'ip_address'      => '198.51.100.44',
            'user_agent'      => 'Mozilla/5.0 Secret Browser',
            'status'          => 'new',
            'submitted_at'    => now(),
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson("/api/v1/admin/form-submissions/{$sub->id}");

        $response->assertStatus(200);
        $data = $response->json('data');

        $this->assertEquals('Detail Submitter', $data['submitter_name']);
        $this->assertEquals(['fld_name' => 'Detail Submitter', 'fld_qty' => '10000 pcs'], $data['responses']);
        $this->assertEquals(['fld_name' => 'Full Name', 'fld_qty' => 'Quantity'], $data['field_labels']);

        // Privacy minimization:
        $this->assertArrayNotHasKey('ip_address', $data);
        $this->assertArrayNotHasKey('user_agent', $data);
    }

    /**
     * 20. Unauthenticated user cannot view admin form submissions.
     */
    public function test_unauthenticated_user_cannot_view_admin_submissions(): void
    {
        $response = $this->getJson('/api/v1/admin/form-submissions');
        $response->assertStatus(401);
    }

    /**
     * 21. Customer cannot access admin form submissions.
     */
    public function test_customer_cannot_access_admin_submissions(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions');

        $response->assertStatus(403);
    }

    /**
     * 22. Admin can update submission status to read.
     */
    public function test_admin_can_update_submission_status(): void
    {
        $sub = CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_wholesale_test_key',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'Wholesale Inquiry Test',
            'responses'       => ['fld_name' => 'Alex White'],
            'submitter_name'  => 'Alex White',
            'status'          => 'new',
            'submitted_at'    => now(),
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->patchJson("/api/v1/admin/form-submissions/{$sub->id}/status", [
                'status' => 'read',
            ]);

        $response->assertStatus(200);
        $this->assertDatabaseHas('cms_form_submissions', [
            'id'     => $sub->id,
            'status' => 'read',
        ]);
    }

    /**
     * 23. Server-side pagination scenario across >100 records.
     */
    public function test_server_side_pagination_across_large_dataset(): void
    {
        // Seed 105 submissions
        $records = [];
        $now = now();
        for ($i = 1; $i <= 105; $i++) {
            $records[] = [
                'uuid'            => (string) Str::uuid(),
                'idempotency_key' => (string) Str::uuid(),
                'form_key'        => ($i % 2 === 0) ? 'form_wholesale_test_key' : 'form_contact_other',
                'page_id'         => $this->publishedPage->id,
                'section_id'      => 'sec_form_test_01',
                'form_title'      => ($i % 2 === 0) ? 'Wholesale Inquiry Test' : 'General Contact',
                'responses'       => json_encode(['fld_name' => "User {$i}"]),
                'field_labels'    => json_encode(['fld_name' => 'Full Name']),
                'submitter_name'  => "User {$i}",
                'submitter_email' => "user{$i}@company.com",
                'status'          => ($i <= 10) ? 'new' : 'read',
                'ip_address'      => '127.0.0.1',
                'user_agent'      => 'Seeder Agent',
                'submitted_at'    => $now->copy()->subMinutes(110 - $i),
                'created_at'      => $now->copy()->subMinutes(110 - $i),
                'updated_at'      => $now->copy()->subMinutes(110 - $i),
            ];
        }
        CmsFormSubmission::insert($records);

        // Page 1 with per_page = 15
        $resPage1 = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions?page=1&per_page=15');
        $resPage1->assertStatus(200);
        $this->assertEquals(105, $resPage1->json('data.total'));
        $this->assertEquals(7, $resPage1->json('data.last_page'));
        $this->assertCount(15, $resPage1->json('data.data'));
        $this->assertEquals(1, $resPage1->json('data.from'));
        $this->assertEquals(15, $resPage1->json('data.to'));

        // Page 7 with per_page = 15
        $resPage7 = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions?page=7&per_page=15');
        $resPage7->assertStatus(200);
        $this->assertCount(15, $resPage7->json('data.data'));
        $this->assertEquals(91, $resPage7->json('data.from'));
        $this->assertEquals(105, $resPage7->json('data.to'));

        // Filter by form_key
        $resFormFilter = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions?form_key=form_wholesale_test_key&per_page=100');
        $resFormFilter->assertStatus(200);
        $this->assertEquals(52, $resFormFilter->json('data.total'));

        // Filter by status = new
        $resStatusFilter = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions?status=new');
        $resStatusFilter->assertStatus(200);
        $this->assertEquals(10, $resStatusFilter->json('data.total'));

        // Search submitter
        $resSearch = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions?search=user10@company.com');
        $resSearch->assertStatus(200);
        $this->assertEquals(1, $resSearch->json('data.total'));
    }

    /**
     * 24. Forms list endpoint returns distinct forms with aggregated counts.
     */
    public function test_forms_list_endpoint_returns_aggregates(): void
    {
        CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_wholesale_test_key',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'Wholesale Inquiry Test',
            'responses'       => ['fld_name' => 'Buyer 1'],
            'submitter_name'  => 'Buyer 1',
            'status'          => 'new',
            'submitted_at'    => now(),
        ]);

        CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_wholesale_test_key',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'Wholesale Inquiry Test',
            'responses'       => ['fld_name' => 'Buyer 2'],
            'submitter_name'  => 'Buyer 2',
            'status'          => 'read',
            'submitted_at'    => now()->subHour(),
        ]);

        CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
            'idempotency_key' => (string) Str::uuid(),
            'form_key'        => 'form_general_feedback',
            'page_id'         => $this->publishedPage->id,
            'form_title'      => 'General Feedback',
            'responses'       => ['fld_name' => 'Customer 3'],
            'submitter_name'  => 'Customer 3',
            'status'          => 'new',
            'submitted_at'    => now()->subHours(2),
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions/forms');

        $response->assertStatus(200);
        $response->assertJson([
            'success' => true,
            'data'    => [
                'counts' => [
                    'total' => 3,
                    'new'   => 2,
                    'read'  => 1,
                ],
            ],
        ]);

        $forms = $response->json('data.forms');
        $this->assertCount(2, $forms);
    }
}
