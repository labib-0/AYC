<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class CmsPage extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'cms_pages';

    public const STATUS_DRAFT = 'draft';
    public const STATUS_PUBLISHED = 'published';
    public const STATUS_ARCHIVED = 'archived';

    /**
     * Authoritative list of reserved slugs that cannot be claimed by CMS pages.
     * Prevents collisions with core application routes and system endpoints.
     */
    public const RESERVED_SLUGS = [
        'admin',
        'ayc',
        'api',
        'auth',
        'cart',
        'checkout',
        'compliance',
        'dashboard',
        'faq',
        'login',
        'order-access',
        'privacy-policy',
        'products',
        'profile',
        'rfq',
        'search',
        'signup',
        'terms-and-conditions',
        'wishlist',
        'sitemap',
        'robots',
        'manifest',
        'favicon',
        'images',
        'assets',
        'static',
    ];

    protected $fillable = [
        'title',
        'slug',
        'status',
        'sections',
        'draft_sections',
        'parent_id',
        'breadcrumb_label',
        'show_in_footer',
        'footer_label',
        'footer_sort_order',
        'meta_title',
        'meta_description',
        'canonical_url',
        'og_image_url',
        'is_indexable',
        'scheduled_publish_at',
        'scheduled_unpublish_at',
        'published_at',
        'created_by',
        'updated_by',
        'previous_slugs',
    ];

    protected function casts(): array
    {
        return [
            'sections'               => 'array',
            'draft_sections'         => 'array',
            'previous_slugs'         => 'array',
            'show_in_footer'         => 'boolean',
            'is_indexable'           => 'boolean',
            'footer_sort_order'      => 'integer',
            'published_at'           => 'datetime',
            'scheduled_publish_at'   => 'datetime',
            'scheduled_unpublish_at' => 'datetime',
        ];
    }

    /* ─── SCOPES ─── */

    public function scopePublished(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_PUBLISHED)
            ->where(function ($q) {
                $q->whereNull('scheduled_unpublish_at')
                  ->orWhere('scheduled_unpublish_at', '>', now());
            });
    }

    public function scopeFooterVisible(Builder $query): Builder
    {
        return $query->published()
            ->where('show_in_footer', true)
            ->orderBy('footer_sort_order', 'asc')
            ->orderBy('title', 'asc');
    }

    public function scopeIndexable(Builder $query): Builder
    {
        return $query->published()->where('is_indexable', true);
    }

    /* ─── RELATIONSHIPS ─── */

    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    /* ─── BUSINESS HELPERS ─── */

    public function isPublished(): bool
    {
        return $this->status === self::STATUS_PUBLISHED;
    }

    /**
     * Normalize a single CMS section into the canonical contract.
     */
    public static function normalizeSection(array $section, int $index = 0): array
    {
        $id = $section['id'] ?? ('sec_' . round(microtime(true) * 1000) . "_{$index}");
        $type = $section['type'] ?? 'rich_text';
        $isVisible = $section['is_visible'] ?? true;
        $rawData = isset($section['data']) && is_array($section['data'])
            ? array_merge($section, $section['data'])
            : $section;

        $normalizedData = $rawData;

        if ($type === 'hero_banner') {
            $title = trim((string) ($rawData['title'] ?? $rawData['headline'] ?? $rawData['heading'] ?? ''));
            $subtitle = trim((string) ($rawData['subtitle'] ?? $rawData['description'] ?? $rawData['subheadline'] ?? $rawData['content'] ?? ''));
            $badge = isset($rawData['badge']) ? trim((string)$rawData['badge']) : (isset($rawData['eyebrow']) ? trim((string)$rawData['eyebrow']) : null);
            $rawTag = strtolower((string) ($rawData['headingLevel'] ?? $rawData['headingTag'] ?? $rawData['heading_level'] ?? $rawData['heading_tag'] ?? 'h1'));
            $headingLevel = in_array($rawTag, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'], true) ? $rawTag : 'h1';
            $alignment = in_array($rawData['alignment'] ?? '', ['left', 'center', 'right'], true) ? $rawData['alignment'] : 'center';
            $overlayOpacity = isset($rawData['overlayOpacity']) ? (int) $rawData['overlayOpacity'] : (isset($rawData['overlay_opacity']) ? (int) $rawData['overlay_opacity'] : 40);

            $normalizedData = [
                'title'             => $title,
                'headingLevel'      => $headingLevel,
                'headingTag'        => $headingLevel,
                'subtitle'          => $subtitle,
                'badge'             => $badge,
                'imageUrl'          => $rawData['imageUrl'] ?? $rawData['image_url'] ?? null,
                'mobileImageUrl'    => $rawData['mobileImageUrl'] ?? $rawData['mobile_image_url'] ?? null,
                'alignment'         => $alignment,
                'overlayOpacity'    => max(0, min(100, $overlayOpacity)),
                'ctaText'           => $rawData['ctaText'] ?? $rawData['cta_primary_label'] ?? $rawData['cta_text'] ?? null,
                'ctaUrl'            => $rawData['ctaUrl'] ?? $rawData['cta_primary_url'] ?? $rawData['cta_url'] ?? null,
                'ctaVariant'        => in_array($rawData['ctaVariant'] ?? '', ['primary', 'secondary', 'outline'], true) ? $rawData['ctaVariant'] : 'primary',
                'secondaryCtaText'  => $rawData['secondaryCtaText'] ?? $rawData['cta_secondary_label'] ?? $rawData['secondary_cta_text'] ?? null,
                'secondaryCtaUrl'   => $rawData['secondaryCtaUrl'] ?? $rawData['cta_secondary_url'] ?? $rawData['secondary_cta_url'] ?? null,
            ];
            if ($title !== '') {
                $normalizedData['headline'] = $title;
                $normalizedData['heading'] = $title;
            }
            if ($subtitle !== '') {
                $normalizedData['description'] = $subtitle;
                $normalizedData['subheadline'] = $subtitle;
                $normalizedData['content'] = $subtitle;
            }
        } elseif ($type === 'rich_text') {
            $normalizedData = [
                'heading'    => $rawData['heading'] ?? $rawData['title'] ?? null,
                'subheading' => $rawData['subheading'] ?? $rawData['subtitle'] ?? null,
                'content'    => trim((string) ($rawData['content'] ?? $rawData['body'] ?? $rawData['text'] ?? '')),
                'maxWidth'   => in_array($rawData['maxWidth'] ?? '', ['narrow', 'normal', 'full'], true) ? $rawData['maxWidth'] : 'normal',
            ];
        } elseif ($type === 'image_text') {
            $heading = trim((string) ($rawData['heading'] ?? $rawData['title'] ?? ''));
            $content = trim((string) ($rawData['content'] ?? $rawData['description'] ?? $rawData['body'] ?? ''));
            $normalizedData = [
                'heading'       => $heading,
                'title'         => $heading,
                'content'       => $content,
                'description'   => $content,
                'imageUrl'      => $rawData['imageUrl'] ?? $rawData['image_url'] ?? $rawData['image'] ?? null,
                'imageAlt'      => $rawData['imageAlt'] ?? $rawData['image_alt'] ?? $rawData['alt'] ?? null,
                'imagePosition' => ($rawData['imagePosition'] ?? '') === 'right' ? 'right' : 'left',
                'ctaText'       => $rawData['ctaText'] ?? $rawData['cta_text'] ?? null,
                'ctaUrl'        => $rawData['ctaUrl'] ?? $rawData['cta_url'] ?? null,
                'badge'         => $rawData['badge'] ?? $rawData['eyebrow'] ?? null,
            ];
        } elseif ($type === 'feature_grid') {
            $rawItems = $rawData['items'] ?? $rawData['features'] ?? [];
            $items = [];
            if (is_array($rawItems)) {
                foreach ($rawItems as $i => $item) {
                    if (is_array($item)) {
                        $items[] = [
                            'id'          => $item['id'] ?? ('f_' . round(microtime(true) * 1000) . "_{$i}"),
                            'title'       => $item['title'] ?? $item['heading'] ?? '',
                            'description' => $item['description'] ?? $item['content'] ?? '',
                            'icon'        => $item['icon'] ?? null,
                            'linkUrl'     => $item['linkUrl'] ?? $item['link_url'] ?? null,
                        ];
                    }
                }
            }
            $cols = isset($rawData['columns']) ? (int)$rawData['columns'] : 3;
            $cols = in_array($cols, [2, 3, 4], true) ? $cols : 3;
            $heading = $rawData['heading'] ?? $rawData['title'] ?? null;
            $normalizedData = [
                'heading'    => $heading,
                'title'      => $heading,
                'subheading' => $rawData['subheading'] ?? $rawData['subtitle'] ?? null,
                'columns'    => $cols,
                'items'      => $items,
                'features'   => $items,
            ];
        } elseif ($type === 'faq_accordion') {
            $rawItems = $rawData['items'] ?? $rawData['faqs'] ?? [];
            $items = [];
            if (is_array($rawItems)) {
                foreach ($rawItems as $i => $item) {
                    if (is_array($item)) {
                        $items[] = [
                            'id'       => $item['id'] ?? ('faq_' . round(microtime(true) * 1000) . "_{$i}"),
                            'question' => $item['question'] ?? $item['q'] ?? '',
                            'answer'   => $item['answer'] ?? $item['a'] ?? '',
                        ];
                    }
                }
            }
            $heading = $rawData['heading'] ?? $rawData['title'] ?? null;
            $normalizedData = [
                'heading'    => $heading,
                'title'      => $heading,
                'subheading' => $rawData['subheading'] ?? $rawData['subtitle'] ?? null,
                'items'      => $items,
            ];
        } elseif ($type === 'gallery_grid') {
            $rawItems = $rawData['items'] ?? $rawData['images'] ?? [];
            $items = [];
            if (is_array($rawItems)) {
                foreach ($rawItems as $i => $item) {
                    if (is_array($item)) {
                        $items[] = [
                            'id'       => $item['id'] ?? ('gal_' . round(microtime(true) * 1000) . "_{$i}"),
                            'imageUrl' => $item['imageUrl'] ?? $item['image_url'] ?? $item['url'] ?? '',
                            'caption'  => $item['caption'] ?? null,
                            'alt'      => $item['alt'] ?? null,
                        ];
                    }
                }
            }
            $cols = isset($rawData['columns']) ? (int)$rawData['columns'] : 3;
            $cols = in_array($cols, [2, 3, 4], true) ? $cols : 3;
            $heading = $rawData['heading'] ?? $rawData['title'] ?? null;
            $normalizedData = [
                'heading'    => $heading,
                'title'      => $heading,
                'subheading' => $rawData['subheading'] ?? $rawData['subtitle'] ?? null,
                'columns'    => $cols,
                'items'      => $items,
                'images'     => $items,
            ];
        } elseif ($type === 'call_to_action') {
            $primaryText = $rawData['primaryBtnText'] ?? $rawData['primaryCtaText'] ?? $rawData['ctaText'] ?? $rawData['btn_text'] ?? null;
            $primaryUrl = $rawData['primaryBtnUrl'] ?? $rawData['primaryCtaUrl'] ?? $rawData['ctaUrl'] ?? $rawData['btn_url'] ?? null;
            $bg = in_array($rawData['backgroundColor'] ?? '', ['navy', 'orange', 'slate', 'default'], true) ? $rawData['backgroundColor'] : 'default';
            $normalizedData = [
                'title'            => $rawData['title'] ?? $rawData['heading'] ?? '',
                'subtitle'         => $rawData['subtitle'] ?? $rawData['description'] ?? null,
                'primaryBtnText'   => $primaryText,
                'primaryBtnUrl'    => $primaryUrl,
                'secondaryBtnText' => $rawData['secondaryBtnText'] ?? $rawData['secondaryCtaText'] ?? null,
                'secondaryBtnUrl'  => $rawData['secondaryBtnUrl'] ?? $rawData['secondaryCtaUrl'] ?? null,
                'backgroundColor'  => $bg,
                'primaryCtaText'   => $primaryText,
                'primaryCtaUrl'    => $primaryUrl,
            ];
        } elseif ($type === 'form') {
            $formKey = $rawData['formKey'] ?? $rawData['form_key'] ?? $rawData['formType'] ?? ('form_' . round(microtime(true) * 1000));
            $normalizedData = [
                'formKey'          => $formKey,
                'formType'         => $formKey,
                'title'            => $rawData['title'] ?? null,
                'description'      => $rawData['description'] ?? null,
                'fields'           => is_array($rawData['fields'] ?? null) ? $rawData['fields'] : [],
                'submitButtonText' => $rawData['submitButtonText'] ?? $rawData['submit_button_text'] ?? 'Submit',
                'successMessage'   => $rawData['successMessage'] ?? $rawData['success_message'] ?? null,
                'privacyNotice'    => $rawData['privacyNotice'] ?? $rawData['privacy_notice'] ?? null,
                'layoutWidth'      => ($rawData['layoutWidth'] ?? '') === 'compact' ? 'compact' : 'standard',
            ];
        }

        return [
            'id'         => (string) $id,
            'type'       => (string) $type,
            'is_visible' => (bool) $isVisible,
            'data'       => $normalizedData,
        ];
    }

    /**
     * Normalize an entire list of CMS sections.
     */
    public static function normalizeAllSections(?array $sections): array
    {
        if (empty($sections)) {
            return [];
        }
        $normalized = [];
        foreach (array_values($sections) as $idx => $sec) {
            if (is_array($sec)) {
                $normalized[] = self::normalizeSection($sec, $idx);
            }
        }
        return $normalized;
    }

    /**
     * Atomically promote the working draft into published sections snapshot.
     */
    public function publishDraft(?int $userId = null, ?array $newSections = null): bool
    {
        if ($newSections !== null) {
            $norm = self::normalizeAllSections($newSections);
            $this->draft_sections = $norm;
            $this->sections = $norm;
        } else {
            $draft = $this->draft_sections;
            if (!empty($draft) && is_array($draft)) {
                $this->sections = self::normalizeAllSections($draft);
            }
        }

        $this->status = self::STATUS_PUBLISHED;
        $this->published_at = now();
        if ($userId) {
            $this->updated_by = $userId;
        }

        return $this->save();
    }

    public function unpublish(?int $userId = null): bool
    {
        $this->status = self::STATUS_DRAFT;
        if ($userId) {
            $this->updated_by = $userId;
        }
        return $this->save();
    }

    public function archive(?int $userId = null): bool
    {
        $this->status = self::STATUS_ARCHIVED;
        if ($userId) {
            $this->updated_by = $userId;
        }
        return $this->save();
    }
}

