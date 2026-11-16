<?php

namespace Tests\Feature\Admin;

use App\Models\CmsPage;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CmsPageHeroBannerRichTextTest extends TestCase
{
    use RefreshDatabase;

    protected User $superAdmin;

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
    }

    /**
     * Test 1: Storing a CMS page draft with rich HTML subtitle in hero_banner section.
     */
    public function test_can_store_cms_page_with_rich_html_hero_banner_subtitle(): void
    {
        $richHtml = '<p>Discover <strong>premium wholesale apparel</strong> direct from Dhaka.</p>' .
                    '<ul><li>Low MOQ options</li><li><u>Custom private label</u></li></ul>';

        $payload = [
            'title'          => 'Wholesale Overview',
            'slug'           => 'wholesale-overview',
            'status'         => 'draft',
            'sections'       => [
                [
                    'id'         => 'sec_hero_101',
                    'type'       => 'hero_banner',
                    'is_visible' => true,
                    'data'       => [
                        'title'          => 'Export-Ready Garments',
                        'subtitle'       => $richHtml,
                        'alignment'      => 'center',
                        'overlayOpacity' => 50,
                    ],
                ],
            ],
            'draft_sections' => [
                [
                    'id'         => 'sec_hero_101',
                    'type'       => 'hero_banner',
                    'is_visible' => true,
                    'data'       => [
                        'title'          => 'Export-Ready Garments',
                        'subtitle'       => $richHtml,
                        'alignment'      => 'center',
                        'overlayOpacity' => 50,
                    ],
                ],
            ],
        ];

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson('/api/v1/admin/pages', $payload);

        $response->assertStatus(201);
        $this->assertDatabaseHas('cms_pages', [
            'slug'   => 'wholesale-overview',
            'status' => 'draft',
        ]);

        $created = CmsPage::where('slug', 'wholesale-overview')->firstOrFail();
        $this->assertEquals($richHtml, $created->sections[0]['data']['subtitle']);
        $this->assertEquals($richHtml, $created->draft_sections[0]['data']['subtitle']);
    }

    /**
     * Test 2: Updating an existing page draft with modified rich-text content.
     */
    public function test_can_update_cms_page_draft_with_modified_rich_text(): void
    {
        $page = CmsPage::create([
            'title'          => 'Return Policy',
            'slug'           => 'return-policy',
            'status'         => 'draft',
            'sections'       => [],
            'draft_sections' => [],
            'created_by'     => $this->superAdmin->id,
            'updated_by'     => $this->superAdmin->id,
        ]);

        $updatedRichHtml = '<p>We stand by <em>100% export quality</em>.</p>' .
                           '<p>Check our <a href="https://ayaanclothing.com/products" target="_blank" rel="noopener noreferrer">catalog</a>.</p>';

        $updatePayload = [
            'title'          => 'Return Policy & Guarantee',
            'draft_sections' => [
                [
                    'id'         => 'sec_hero_return',
                    'type'       => 'hero_banner',
                    'is_visible' => true,
                    'data'       => [
                        'title'          => 'Guaranteed Excellence',
                        'subtitle'       => $updatedRichHtml,
                        'alignment'      => 'left',
                        'overlayOpacity' => 60,
                    ],
                ],
            ],
        ];

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->putJson("/api/v1/admin/pages/{$page->id}", $updatePayload);

        $response->assertStatus(200);

        $page->refresh();
        $this->assertEquals('Return Policy & Guarantee', $page->title);
        $this->assertEquals($updatedRichHtml, $page->draft_sections[0]['data']['subtitle']);
    }

    /**
     * Test 3: Publishing draft promotes draft_sections to live sections.
     */
    public function test_publish_promotes_rich_text_draft_sections_to_live_sections(): void
    {
        $richHtml = '<p>Direct manufacturer supply for <strong>global retailers</strong>.</p>';

        $page = CmsPage::create([
            'title'          => 'Custom Manufacturing',
            'slug'           => 'custom-manufacturing',
            'status'         => 'draft',
            'sections'       => [],
            'draft_sections' => [
                [
                    'id'         => 'sec_hero_custom',
                    'type'       => 'hero_banner',
                    'is_visible' => true,
                    'data'       => [
                        'title'    => 'OEM & ODM Garment Production',
                        'subtitle' => $richHtml,
                    ],
                ],
            ],
            'created_by'     => $this->superAdmin->id,
            'updated_by'     => $this->superAdmin->id,
        ]);

        $response = $this->actingAs($this->superAdmin, 'sanctum')
            ->postJson("/api/v1/admin/pages/{$page->id}/publish");

        $response->assertStatus(200);

        $page->refresh();
        $this->assertEquals(CmsPage::STATUS_PUBLISHED, $page->status);
        $this->assertNotNull($page->published_at);
        $this->assertEquals($richHtml, $page->sections[0]['data']['subtitle']);
    }

    /**
     * Test 4: Public API delivers published rich-text sections byte-for-byte.
     */
    public function test_public_api_serves_rich_text_hero_banner_subtitle(): void
    {
        $richHtml = '<p>Discover <strong>certified</strong> organic knitwear with <em>zero compromise</em>.</p>';

        CmsPage::create([
            'title'        => 'Sustainability',
            'slug'         => 'sustainability',
            'status'       => 'published',
            'published_at' => now(),
            'sections'     => [
                [
                    'id'         => 'sec_hero_sust',
                    'type'       => 'hero_banner',
                    'is_visible' => true,
                    'data'       => [
                        'title'    => 'Sustainable Apparel Manufacturing',
                        'subtitle' => $richHtml,
                    ],
                ],
            ],
        ]);

        $response = $this->getJson('/api/v1/pages/sustainability');

        $response->assertStatus(200);
        $response->assertJsonPath('data.sections.0.data.subtitle', $richHtml);
    }

    /**
     * Test 5: Backward compatibility: plain-text descriptions load and persist without corruption.
     */
    public function test_plain_text_legacy_descriptions_persist_without_corruption(): void
    {
        $plainText = 'Standard plain text hero description without any HTML tags.';

        $page = CmsPage::create([
            'title'        => 'Legacy Terms',
            'slug'         => 'legacy-terms',
            'status'       => 'published',
            'published_at' => now(),
            'sections'     => [
                [
                    'id'         => 'sec_hero_legacy',
                    'type'       => 'hero_banner',
                    'is_visible' => true,
                    'data'       => [
                        'title'    => 'Legal Terms',
                        'subtitle' => $plainText,
                    ],
                ],
            ],
        ]);

        $response = $this->getJson('/api/v1/pages/legacy-terms');

        $response->assertStatus(200);
        $response->assertJsonPath('data.sections.0.data.subtitle', $plainText);
    }

    /**
     * Test: Storing and updating Hero Banner with semantic HTML heading levels (H1-H6).
     */
    public function test_can_store_hero_banner_with_semantic_heading_level(): void
    {
        foreach (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as $tag) {
            $payload = [
                'title'          => "Heading {$tag} Test",
                'slug'           => "heading-{$tag}-test",
                'status'         => 'draft',
                'sections'       => [
                    [
                        'id'         => "sec_hero_{$tag}",
                        'type'       => 'hero_banner',
                        'is_visible' => true,
                        'data'       => [
                            'title'        => "Hero Headline with {$tag}",
                            'headingLevel' => $tag,
                            'headingTag'   => $tag,
                            'subtitle'     => 'Wholesale apparel exports direct from Dhaka.',
                        ],
                    ],
                ],
                'draft_sections' => [
                    [
                        'id'         => "sec_hero_{$tag}",
                        'type'       => 'hero_banner',
                        'is_visible' => true,
                        'data'       => [
                            'title'        => "Hero Headline with {$tag}",
                            'headingLevel' => $tag,
                            'headingTag'   => $tag,
                            'subtitle'     => 'Wholesale apparel exports direct from Dhaka.',
                        ],
                    ],
                ],
            ];

            $response = $this->actingAs($this->superAdmin, 'sanctum')
                ->postJson('/api/v1/admin/pages', $payload);

            $response->assertStatus(201);
            $response->assertJsonPath('data.draft_sections.0.data.headingLevel', $tag);
            $response->assertJsonPath('data.draft_sections.0.data.headingTag', $tag);
        }
    }
}
