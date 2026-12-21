<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\LegalPage;
use App\Models\SystemSetting;
use App\Services\Settings\WhatsAppNormalizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class PublicSettingsController extends Controller
{
    /**
     * Get public-safe customer storefront settings.
     * Contains only non-sensitive branding, contact, and legal metadata.
     */
    public function getPublicSettings(): JsonResponse
    {
        $settings = Cache::remember('site_settings_public', 3600, function () {
            $siteTitle = SystemSetting::get('site_title', config('app.name', 'AYAAN CLOTHING'));
            $siteLogo = SystemSetting::get('site_logo', null);

            $whatsappDisplay = SystemSetting::get('whatsapp_display', env('NEXT_PUBLIC_WHATSAPP_DISPLAY', WhatsAppNormalizationService::CANONICAL_DISPLAY));
            $whatsappNumber = SystemSetting::get('whatsapp_number', SystemSetting::get('whatsapp_business_number'));
            if (empty($whatsappNumber)) {
                $whatsappNumber = WhatsAppNormalizationService::deriveMachineNumber($whatsappDisplay);
            }

            // Self-heal known stale numbers to canonical
            $cleanDisplay = preg_replace('/\D+/', '', $whatsappDisplay ?? '') ?? '';
            $cleanNumber = preg_replace('/\D+/', '', $whatsappNumber ?? '') ?? '';
            if (in_array($cleanDisplay, WhatsAppNormalizationService::STALE_NUMBERS, true) || in_array($cleanNumber, WhatsAppNormalizationService::STALE_NUMBERS, true)) {
                $whatsappDisplay = WhatsAppNormalizationService::CANONICAL_DISPLAY;
                $whatsappNumber = WhatsAppNormalizationService::CANONICAL_NUMBER;
                SystemSetting::set('whatsapp_display', $whatsappDisplay, 'string', 'contact');
                SystemSetting::set('whatsapp_number', $whatsappNumber, 'string', 'contact');
                SystemSetting::set('whatsapp_business_number', $whatsappNumber, 'string', 'contact');
            }

            $whatsappUrl = WhatsAppNormalizationService::buildWhatsAppUrl($whatsappNumber);

            $storedSocialLinks = SystemSetting::get('social_links', null);
            if (is_array($storedSocialLinks)) {
                $socialLinks = array_values(array_filter($storedSocialLinks, function ($item) {
                    if (empty($item['is_active'])) {
                        return false;
                    }
                    $url = trim($item['url'] ?? '');
                    if ($url === '') {
                        return false;
                    }
                    $provider = strtolower(trim($item['provider'] ?? ''));
                    if (in_array($provider, ['linkedin', 'tiktok', 'instagram', 'facebook', 'youtube', 'x', 'twitter'])) {
                        $parsed = parse_url($url);
                        $path = trim($parsed['path'] ?? '', '/');
                        $query = $parsed['query'] ?? '';
                        if ($path === '' && $query === '') {
                            return false;
                        }
                    }
                    return true;
                }));
                usort($socialLinks, function ($a, $b) {
                    return ($a['sort_order'] ?? 0) <=> ($b['sort_order'] ?? 0);
                });
            } else {
                // Default fallback: verified official Facebook profile
                $socialLinks = [
                    [
                        'id' => 'link_facebook',
                        'provider' => 'facebook',
                        'name' => 'Facebook',
                        'url' => 'https://www.facebook.com/profile.php?id=61579913706663',
                        'icon' => 'facebook',
                        'is_active' => true,
                        'sort_order' => 1,
                    ],
                ];
            }

            $legalPages = LegalPage::where('is_active', true)
                ->select(['type', 'title', 'updated_at'])
                ->get()
                ->map(function ($page) {
                    $slug = $page->type === 'privacy_policy' ? '/privacy-policy' : '/terms-and-conditions';
                    return [
                        'type' => $page->type,
                        'title' => $page->title,
                        'url' => $slug,
                        'updated_at' => $page->updated_at?->toIso8601String(),
                    ];
                })
                ->values()
                ->all();

            $rawFaqs = SystemSetting::get('homepage_faqs', []);
            $activeFaqs = [];
            if (is_array($rawFaqs)) {
                foreach ($rawFaqs as $faq) {
                    if (!empty($faq['is_active'])) {
                        $activeFaqs[] = [
                            'id' => $faq['id'] ?? null,
                            'question' => $faq['question'] ?? '',
                            'answer' => $faq['answer'] ?? '',
                            'sort_order' => $faq['sort_order'] ?? 0,
                            'is_active' => true,
                        ];
                    }
                }
                usort($activeFaqs, fn($a, $b) => ($a['sort_order'] ?? 0) <=> ($b['sort_order'] ?? 0));
            }

            $globalCanonical = SystemSetting::get('seo_canonical_domain', 'https://ayaanclothing.com');
            $globalTitle = SystemSetting::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh');
            $globalDesc = SystemSetting::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.');
            $globalOgTitle = SystemSetting::get('seo_og_title', $globalTitle);
            $globalOgDesc = SystemSetting::get('seo_og_description', 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production.');
            $globalOgImage = SystemSetting::get('seo_og_image', '/og-image.jpg');
            $globalRobotsIndex = filter_var(SystemSetting::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN);

            $resolvedHomepage = SystemSetting::getResolvedHomepageSeo();
            $shippingRatePerKgUsd = SystemSetting::getShippingRatePerKgUsd();
            $weightShippingEnabled = SystemSetting::isWeightShippingEnabled();
            $aramexEnabled = SystemSetting::isAramexEnabled();
            $packagingDefaults = SystemSetting::getPackagingDefaults();

            $whatsappFloatingEnabled = SystemSetting::isWhatsAppFloatingButtonEnabled();

            return [
                'site_title' => $siteTitle,
                'shipping_rate_per_kg_usd' => $shippingRatePerKgUsd,
                'weight_shipping_enabled' => $weightShippingEnabled,
                'aramex_enabled' => $aramexEnabled,
                'packaging_defaults' => $packagingDefaults,
                'default_carton_length_cm' => $packagingDefaults['default_carton_length_cm'],
                'default_carton_width_cm' => $packagingDefaults['default_carton_width_cm'],
                'default_carton_height_cm' => $packagingDefaults['default_carton_height_cm'],
                'default_carton_dimension_unit' => $packagingDefaults['default_carton_dimension_unit'],
                'company_name' => SystemSetting::get('company_name', $siteTitle),
                'footer_description' => SystemSetting::get('footer_description', 'Ready-made Garments Manufacturer & Exporter. Serving international retail chains and corporate apparel importers with export-grade ready-made garments.'),
                'public_email' => SystemSetting::get('business_email', 'export@ayaanclothing.com'),
                'public_phone' => SystemSetting::get('business_phone', '+880 1620-853502'),
                'public_address' => SystemSetting::get('office_address_formatted', 'House #33, Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh'),
                'site_logo' => $siteLogo,
                'faqs' => $activeFaqs,
                'whatsapp' => [
                    'display' => $whatsappDisplay,
                    'number' => $whatsappNumber,
                    'url' => $whatsappUrl,
                    'floating_button_enabled' => $whatsappFloatingEnabled,
                ],
                'whatsapp_display' => $whatsappDisplay,
                'whatsapp_canonical' => $whatsappNumber,
                'whatsapp_url' => $whatsappUrl,
                'whatsapp_floating_button_enabled' => $whatsappFloatingEnabled,
                'social_links' => $socialLinks,
                'legal_pages' => $legalPages,
                'google_search_console_verification' => SystemSetting::getGoogleSearchConsoleVerification(),
                'google_tag_head_code' => SystemSetting::getGoogleTagHeadCode(),
                'google_tag_body_code' => SystemSetting::getGoogleTagBodyCode(),
                'body_end_script' => SystemSetting::getBodyEndScript(),
                'seo' => [
                    'meta_title' => $globalTitle,
                    'meta_description' => $globalDesc,
                    'og_title' => $globalOgTitle,
                    'og_description' => $globalOgDesc,
                    'og_image' => $globalOgImage,
                    'canonical_domain' => $globalCanonical,
                    'robots_index' => $globalRobotsIndex,
                ],
                'homepage_seo' => [
                    'meta_title' => SystemSetting::get('homepage_seo_meta_title'),
                    'meta_description' => SystemSetting::get('homepage_seo_meta_description'),
                    'og_title' => SystemSetting::get('homepage_seo_og_title'),
                    'og_description' => SystemSetting::get('homepage_seo_og_description'),
                    'og_image' => SystemSetting::get('homepage_seo_og_image'),
                    'canonical_url' => SystemSetting::get('homepage_seo_canonical_url'),
                    'robots_index' => SystemSetting::get('homepage_seo_robots_index') !== null
                        ? filter_var(SystemSetting::get('homepage_seo_robots_index'), FILTER_VALIDATE_BOOLEAN)
                        : true,
                    'resolved' => $resolvedHomepage,
                ],
            ];
        });

        return response()->json([
            'status' => 'success',
            'data' => $settings,
        ]);
    }

    /**
     * Get public FAQs for storefront.
     */
    public function getFaqs(): JsonResponse
    {
        $rawFaqs = SystemSetting::get('homepage_faqs', []);
        $activeFaqs = [];
        if (is_array($rawFaqs)) {
            foreach ($rawFaqs as $faq) {
                if (!empty($faq['is_active'])) {
                    $activeFaqs[] = [
                        'id' => $faq['id'] ?? null,
                        'question' => $faq['question'] ?? '',
                        'answer' => $faq['answer'] ?? '',
                        'sort_order' => $faq['sort_order'] ?? 0,
                        'is_active' => true,
                    ];
                }
            }
            usort($activeFaqs, fn($a, $b) => ($a['sort_order'] ?? 0) <=> ($b['sort_order'] ?? 0));
        }

        return response()->json([
            'status' => 'success',
            'data' => $activeFaqs,
        ]);
    }

    /**
     * Get public legal page content by type (e.g. privacy_policy, terms_conditions).
     */
    public function getLegalPage(string $type): JsonResponse
    {
        $normalizedType = str_replace('-', '_', strtolower(trim($type)));

        $cacheKey = "legal_page_{$normalizedType}";
        $page = Cache::remember($cacheKey, 3600, function () use ($normalizedType) {
            return LegalPage::where('type', $normalizedType)
                ->where('is_active', true)
                ->first();
        });

        if (!$page) {
            return response()->json([
                'status' => 'error',
                'message' => 'Legal page not found.',
            ], 404);
        }

        return response()->json([
            'status' => 'success',
            'data' => [
                'id' => $page->id,
                'type' => $page->type,
                'title' => $page->title,
                'content' => $page->content,
                'updated_at' => $page->updated_at?->toIso8601String(),
            ],
        ]);
    }

    /**
     * Get resolved Homepage SEO metadata for storefront.
     */
    public function getHomepageSeo(): JsonResponse
    {
        $resolved = SystemSetting::getResolvedHomepageSeo();

        return response()->json([
            'status' => 'success',
            'data' => $resolved,
        ]);
    }

    /**
     * Get global SEO metadata for storefront.
     */
    public function getGlobalSeo(): JsonResponse
    {
        $globalTitle = SystemSetting::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh');
        $globalDesc = SystemSetting::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.');
        $globalOgTitle = SystemSetting::get('seo_og_title', $globalTitle);
        $globalOgDesc = SystemSetting::get('seo_og_description', 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production.');
        $globalOgImage = SystemSetting::get('seo_og_image', '/og-image.jpg');
        $globalCanonical = SystemSetting::get('seo_canonical_domain', 'https://ayaanclothing.com');
        $globalRobotsIndex = filter_var(SystemSetting::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN);

        return response()->json([
            'status' => 'success',
            'data' => [
                'meta_title' => $globalTitle,
                'meta_description' => $globalDesc,
                'og_title' => $globalOgTitle,
                'og_description' => $globalOgDesc,
                'og_image' => $globalOgImage,
                'canonical_domain' => $globalCanonical,
                'robots_index' => $globalRobotsIndex,
            ],
        ]);
    }
}
