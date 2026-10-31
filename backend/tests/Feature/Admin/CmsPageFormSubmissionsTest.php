<?php

namespace Tests\Feature\Admin;

use App\Models\CmsFormSubmission;
use App\Models\CmsPage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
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
     * 1. Valid submission is persisted.
     */
    public function test_valid_submission_is_persisted(): void
    {
        $payload = [
            'responses' => [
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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

        $response->assertStatus(200);
        $response->assertJson(['success' => true]);

        $this->assertDatabaseHas('cms_form_submissions', [
            'form_key'        => 'form_wholesale_test_key',
            'submitter_name'  => 'Jane Doe',
            'submitter_email' => 'jane@company.com',
            'status'          => 'new',
        ]);

        $sub = CmsFormSubmission::where('form_key', 'form_wholesale_test_key')->first();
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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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
                'fld_name'          => 'Jane Doe',
                'fld_email'         => 'jane@company.com',
                'fld_message'       => 'Test message',
                'fld_category'      => 'knitwear',
                'fld_agree'         => true,
                'unregistered_fld'  => 'Hacker payload',
            ],
        ];

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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

        $response = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);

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
     * 12. Duplicate submission lock prevents rapid duplicate entries.
     */
    public function test_duplicate_submission_lock(): void
    {
        Cache::flush();

        $payload = [
            'responses' => [
                'fld_name'     => 'Jane Doe',
                'fld_email'    => 'jane@company.com',
                'fld_message'  => 'Test message',
                'fld_category' => 'knitwear',
                'fld_agree'    => true,
            ],
        ];

        // First submission
        $res1 = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);
        $res1->assertStatus(200);

        // Immediate duplicate retry
        $res2 = $this->postJson('/api/v1/public/forms/form_wholesale_test_key/submissions', $payload);
        $res2->assertStatus(200);

        // Exactly 1 submission row should exist in the database
        $this->assertEquals(1, CmsFormSubmission::where('form_key', 'form_wholesale_test_key')->count());
    }

    /**
     * 13. Admin can list form submissions.
     */
    public function test_admin_can_list_form_submissions(): void
    {
        CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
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
     * 14. Unauthenticated user cannot view admin form submissions.
     */
    public function test_unauthenticated_user_cannot_view_admin_submissions(): void
    {
        $response = $this->getJson('/api/v1/admin/form-submissions');
        $response->assertStatus(401);
    }

    /**
     * 15. Customer cannot access admin form submissions.
     */
    public function test_customer_cannot_access_admin_submissions(): void
    {
        $response = $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/v1/admin/form-submissions');

        $response->assertStatus(403);
    }

    /**
     * 16. Admin can update submission status to read.
     */
    public function test_admin_can_update_submission_status(): void
    {
        $sub = CmsFormSubmission::create([
            'uuid'            => (string) Str::uuid(),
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
}
