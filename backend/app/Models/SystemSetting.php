<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SystemSetting extends Model
{
    protected $fillable = [
        'key',
        'value',
        'type',
        'group',
    ];

    /**
     * Get a setting by key with a default fallback.
     */
    public static function get(string $key, mixed $default = null): mixed
    {
        $setting = static::where('key', $key)->first();
        if (!$setting || $setting->value === null) {
            return $default;
        }

        return match ($setting->type) {
            'boolean' => filter_var($setting->value, FILTER_VALIDATE_BOOLEAN),
            'integer' => (int) $setting->value,
            'float' => (float) $setting->value,
            'json' => json_decode($setting->value, true),
            default => $setting->value,
        };
    }

    /**
     * Set a setting by key.
     */
    public static function set(string $key, mixed $value, string $type = 'string', string $group = 'general'): static
    {
        $serialized = match (true) {
            $value === null => null,
            $type === 'boolean' => filter_var($value, FILTER_VALIDATE_BOOLEAN) ? '1' : '0',
            $type === 'json' => json_encode($value),
            default => (string) $value,
        };

        return static::updateOrCreate(
            ['key' => $key],
            [
                'value' => $serialized,
                'type' => $type,
                'group' => $group,
            ]
        );
    }

    public const DEFAULT_SHIPPING_RATE_PER_KG_USD = 12.00;

    /**
     * Check whether Aramex shipping is currently enabled.
     * Default: false (DISABLED BY DEFAULT)
     */
    public static function isAramexEnabled(): bool
    {
        return (bool) static::get('aramex_enabled', false);
    }

    /**
     * Get the authoritative global weight-based shipping rate (USD per kilogram).
     * Defaults to 12.00 USD/kg when unset or invalid.
     */
    public static function getShippingRatePerKgUsd(): float
    {
        $raw = static::get('shipping_rate_per_kg_usd', self::DEFAULT_SHIPPING_RATE_PER_KG_USD);
        if (! is_numeric($raw)) {
            return self::DEFAULT_SHIPPING_RATE_PER_KG_USD;
        }

        $rate = (float) $raw;
        if (! is_finite($rate) || $rate < 0) {
            return self::DEFAULT_SHIPPING_RATE_PER_KG_USD;
        }

        return round($rate, 2);
    }

    /**
     * Check whether weight-based Door-to-Door shipping calculation is enabled.
     * Default: true
     */
    public static function isWeightShippingEnabled(): bool
    {
        return (bool) static::get('weight_shipping_enabled', true);
    }

    /**
     * Check whether Hot Sale section is currently visible on the homepage.
     * Default: true
     */
    public static function isHotSaleVisible(): bool
    {
        return (bool) static::get('hot_sale_visible', true);
    }

    /**
     * Check whether Bangladesh customer storefront restriction is currently enabled.
     * Default: false (DISABLED BY DEFAULT - Storefront accessible in Bangladesh)
     */
    public static function isBangladeshStorefrontBlockEnabled(): bool
    {
        return (bool) static::get('bangladesh_storefront_block_enabled', false);
    }

    /**
     * Set the Bangladesh customer storefront restriction setting.
     */
    public static function setBangladeshStorefrontBlockEnabled(bool $enabled): static
    {
        return static::set('bangladesh_storefront_block_enabled', $enabled, 'boolean', 'security');
    }

    /**
     * Get the Google Search Console verification token for public storefront meta tag.
     */
    public static function getGoogleSearchConsoleVerification(): ?string
    {
        $value = static::get('google_search_console_verification');
        return !empty($value) ? (string) $value : null;
    }

    /**
     * Set or clear the Google Search Console verification token.
     */
    public static function setGoogleSearchConsoleVerification(?string $token): static
    {
        return static::set('google_search_console_verification', $token, 'string', 'seo');
    }

    /**
     * Get the Google tracking snippet intended for the public storefront <head> section.
     */
    public static function getGoogleTagHeadCode(): ?string
    {
        $value = static::get('google_tag_head_code');
        return !empty($value) ? (string) $value : null;
    }

    /**
     * Get the Google tracking snippet intended immediately after the public storefront <body> opening tag.
     */
    public static function getGoogleTagBodyCode(): ?string
    {
        $value = static::get('google_tag_body_code');
        return !empty($value) ? (string) $value : null;
    }

    /**
     * Persistently save or clear the Google tracking codes (head & body).
     */
    public static function setGoogleTags(?string $headCode, ?string $bodyCode): void
    {
        static::set('google_tag_head_code', !empty(trim((string)$headCode)) ? trim((string)$headCode) : null, 'string', 'seo');
        static::set('google_tag_body_code', !empty(trim((string)$bodyCode)) ? trim((string)$bodyCode) : null, 'string', 'seo');
    }

    /**
     * Persistently save or clear the Google tracking Head Code.
     */
    public static function setGoogleTagHeadCode(?string $headCode): void
    {
        static::set('google_tag_head_code', !empty(trim((string)$headCode)) ? trim((string)$headCode) : null, 'string', 'seo');
    }

    /**
     * Persistently save or clear the Google tracking Body Code.
     */
    public static function setGoogleTagBodyCode(?string $bodyCode): void
    {
        static::set('google_tag_body_code', !empty(trim((string)$bodyCode)) ? trim((string)$bodyCode) : null, 'string', 'seo');
    }

    /**
     * Get resolved Homepage SEO metadata following exact precedence rules:
     * Meta Title: Homepage-specific title -> Global default Meta Title -> fallback
     * Meta Description: Homepage-specific description -> Global default Meta Description -> fallback
     * OG Title: Homepage OG Title -> Homepage Meta Title -> Global OG Title -> Global Meta Title
     * OG Description: Homepage OG Description -> Homepage Meta Description -> Global OG Description -> Global Meta Description
     * OG Image: Homepage-specific override -> Uploaded Global SEO OG image -> Default /og-image.jpg
     * Canonical: Homepage canonical -> Global canonical domain -> fallback
     * Robots Index: Global indexing restriction is authoritative; if global is true, use homepage setting
     */
    public static function getResolvedHomepageSeo(): array
    {
        $globalCanonical = static::get('seo_canonical_domain', 'https://ayaanclothing.com');
        $cleanCanonical = rtrim((string)$globalCanonical, '/');

        $globalTitle = static::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh');
        $globalDesc = static::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.');
        $globalOgTitle = static::get('seo_og_title', $globalTitle);
        $globalOgDesc = static::get('seo_og_description', 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production.');
        $globalOgImage = static::get('seo_og_image', '/og-image.jpg');
        $globalRobotsIndex = filter_var(static::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN);

        $hpTitle = static::get('homepage_seo_meta_title');
        $hpDesc = static::get('homepage_seo_meta_description');
        $hpOgTitle = static::get('homepage_seo_og_title');
        $hpOgDesc = static::get('homepage_seo_og_description');
        $hpOgImage = static::get('homepage_seo_og_image');
        $hpCanonical = static::get('homepage_seo_canonical_url');
        $hpRobotsIndex = static::get('homepage_seo_robots_index');

        $resolvedTitle = !empty(trim((string)$hpTitle)) ? trim((string)$hpTitle) : (string)$globalTitle;
        $resolvedDesc = !empty(trim((string)$hpDesc)) ? trim((string)$hpDesc) : (string)$globalDesc;

        $resolvedOgTitle = !empty(trim((string)$hpOgTitle))
            ? trim((string)$hpOgTitle)
            : (!empty(trim((string)$hpTitle))
                ? trim((string)$hpTitle)
                : (!empty(trim((string)$globalOgTitle)) ? trim((string)$globalOgTitle) : (string)$globalTitle));

        $resolvedOgDesc = !empty(trim((string)$hpOgDesc))
            ? trim((string)$hpOgDesc)
            : (!empty(trim((string)$hpDesc))
                ? trim((string)$hpDesc)
                : (!empty(trim((string)$globalOgDesc)) ? trim((string)$globalOgDesc) : (string)$globalDesc));

        $isOgOverridden = !empty(trim((string)$hpOgImage));
        $resolvedOgImage = $isOgOverridden
            ? trim((string)$hpOgImage)
            : (!empty(trim((string)$globalOgImage)) ? trim((string)$globalOgImage) : '/og-image.jpg');

        $resolvedCanonical = !empty(trim((string)$hpCanonical)) ? trim((string)$hpCanonical) : $cleanCanonical;

        $effectiveRobotsIndex = $globalRobotsIndex && ($hpRobotsIndex === null || filter_var($hpRobotsIndex, FILTER_VALIDATE_BOOLEAN));

        return [
            'title' => $resolvedTitle,
            'description' => $resolvedDesc,
            'og_title' => $resolvedOgTitle,
            'og_description' => $resolvedOgDesc,
            'og_image' => $resolvedOgImage,
            'canonical_url' => $resolvedCanonical,
            'robots_index' => $effectiveRobotsIndex,
            'is_og_image_overridden' => $isOgOverridden,
            'inherited_og_image' => !empty(trim((string)$globalOgImage)) ? trim((string)$globalOgImage) : '/og-image.jpg',
            'global_robots_index' => $globalRobotsIndex,
        ];
    }
}
