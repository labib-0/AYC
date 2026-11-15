<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\SystemSetting;
use App\Services\Audit\ActivityLogger;
use App\Services\Rbac\AdminAuthorizationService;
use App\Services\Seo\GoogleVerificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class MarketingController extends Controller
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}

    /**
     * GET /api/v1/admin/marketing/overview
     * Returns genuine catalog SEO stats, indexing indicators, and marketing quick links.
     */
    public function overview(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.view')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to view marketing overview.',
            ], 403);
        }

        $totalProducts = Product::whereNull('deleted_at')->count();
        $productsWithSeo = Product::whereNull('deleted_at')
            ->where(function ($q) {
                $q->whereNotNull('seo_title')
                  ->orWhereNotNull('seo_description');
            })
            ->count();

        $totalCategories = Category::count();
        $categoriesWithSeo = Category::where(function ($q) {
            $q->whereNotNull('seo_title')
              ->orWhereNotNull('seo_description');
        })->count();

        $totalBrands = Brand::count();
        $trashedProducts = Product::onlyTrashed()->count();

        $canonicalDomain = SystemSetting::get('seo_canonical_domain', 'https://ayaanclothing.com');
        $robotsIndex = filter_var(SystemSetting::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN);

        return response()->json([
            'status' => 'success',
            'data' => [
                'catalog_seo' => [
                    'total_products' => $totalProducts,
                    'products_with_seo' => $productsWithSeo,
                    'product_seo_percentage' => $totalProducts > 0 ? round(($productsWithSeo / $totalProducts) * 100, 1) : 0,
                    'total_categories' => $totalCategories,
                    'categories_with_seo' => $categoriesWithSeo,
                    'category_seo_percentage' => $totalCategories > 0 ? round(($categoriesWithSeo / $totalCategories) * 100, 1) : 0,
                    'total_brands' => $totalBrands,
                    'trashed_products' => $trashedProducts,
                ],
                'indexing' => [
                    'canonical_domain' => $canonicalDomain,
                    'sitemap_url' => rtrim($canonicalDomain, '/') . '/sitemap.xml',
                    'robots_txt_url' => rtrim($canonicalDomain, '/') . '/robots.txt',
                    'robots_index' => $robotsIndex,
                    'google_verification_configured' => !empty(SystemSetting::get('google_search_console_verification')),
                    'google_tags_configured' => (!empty(SystemSetting::getGoogleTagHeadCode()) || !empty(SystemSetting::getGoogleTagBodyCode())),
                    'google_tag_head_configured' => !empty(SystemSetting::getGoogleTagHeadCode()),
                    'google_tag_body_configured' => !empty(SystemSetting::getGoogleTagBodyCode()),
                ],
                'global_seo' => [
                    'meta_title' => SystemSetting::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                    'meta_description' => SystemSetting::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel.'),
                    'og_image' => SystemSetting::get('seo_og_image', '/og-image.jpg'),
                ],
            ],
            'message' => 'Marketing overview retrieved successfully',
        ]);
    }

    /**
     * GET /api/v1/admin/marketing/seo
     * Retrieves global SEO and indexing configurations.
     */
    public function getSeoSettings(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.view')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to view SEO settings.',
            ], 403);
        }

        return response()->json([
            'status' => 'success',
            'data' => [
                'seo_meta_title' => SystemSetting::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                'seo_meta_description' => SystemSetting::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.'),
                'seo_og_title' => SystemSetting::get('seo_og_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                'seo_og_description' => SystemSetting::get('seo_og_description', 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production.'),
                'seo_og_image' => SystemSetting::get('seo_og_image', '/og-image.jpg'),
                'seo_canonical_domain' => SystemSetting::get('seo_canonical_domain', 'https://ayaanclothing.com'),
                'seo_robots_index' => filter_var(SystemSetting::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN),
                'google_search_console_verification' => SystemSetting::get('google_search_console_verification', ''),
                'google_tag_head_code' => SystemSetting::get('google_tag_head_code', ''),
                'google_tag_body_code' => SystemSetting::get('google_tag_body_code', ''),
            ],
            'message' => 'SEO settings retrieved successfully',
        ]);
    }

    /**
     * PUT /api/v1/admin/marketing/seo
     * Updates authoritative global SEO configurations.
     */
    public function updateSeoSettings(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to modify SEO settings.',
            ], 403);
        }

        $validated = $request->validate([
            'seo_meta_title' => ['required', 'string', 'max:255'],
            'seo_meta_description' => ['required', 'string', 'max:1000'],
            'seo_og_title' => ['nullable', 'string', 'max:255'],
            'seo_og_description' => ['nullable', 'string', 'max:1000'],
            'seo_og_image' => ['nullable', 'string', 'max:500'],
            'seo_canonical_domain' => ['required', 'string', 'url', 'max:255'],
            'seo_robots_index' => ['nullable', 'boolean'],
            'google_search_console_verification' => ['nullable', 'string', 'max:255'],
            'google_tag_head_code' => ['nullable', 'string', 'max:5000'],
            'google_tag_body_code' => ['nullable', 'string', 'max:5000'],
        ]);

        // Clean domain and ensure safe scheme
        $cleanCanonical = rtrim(trim($validated['seo_canonical_domain']), '/');
        $parsed = parse_url($cleanCanonical);
        if (!isset($parsed['scheme']) || !in_array(strtolower($parsed['scheme']), ['http', 'https'], true)) {
            return response()->json([
                'status' => 'error',
                'message' => 'The canonical domain must be an HTTP or HTTPS URL.',
                'errors' => ['seo_canonical_domain' => ['The canonical domain must use http or https scheme.']],
            ], 422);
        }

        SystemSetting::set('seo_meta_title', trim($validated['seo_meta_title']), 'string', 'seo');
        SystemSetting::set('seo_meta_description', trim($validated['seo_meta_description']), 'text', 'seo');
        SystemSetting::set('seo_og_title', trim($validated['seo_og_title'] ?? $validated['seo_meta_title']), 'string', 'seo');
        SystemSetting::set('seo_og_description', trim($validated['seo_og_description'] ?? $validated['seo_meta_description']), 'text', 'seo');
        SystemSetting::set('seo_og_image', trim($validated['seo_og_image'] ?? '/og-image.jpg'), 'string', 'seo');
        SystemSetting::set('seo_canonical_domain', $cleanCanonical, 'string', 'seo');
        SystemSetting::set('seo_robots_index', ($validated['seo_robots_index'] ?? true) ? 'true' : 'false', 'boolean', 'seo');

        if (array_key_exists('google_search_console_verification', $validated)) {
            SystemSetting::set('google_search_console_verification', trim($validated['google_search_console_verification'] ?? ''), 'string', 'seo');
        }
        if (array_key_exists('google_tag_head_code', $validated)) {
            SystemSetting::set('google_tag_head_code', trim($validated['google_tag_head_code'] ?? ''), 'text', 'seo');
        }
        if (array_key_exists('google_tag_body_code', $validated)) {
            SystemSetting::set('google_tag_body_code', trim($validated['google_tag_body_code'] ?? ''), 'text', 'seo');
        }

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.seo_updated', null, [
            'admin_id' => $user?->id,
            'canonical_domain' => $cleanCanonical,
            'meta_title' => $validated['seo_meta_title'],
        ]);

        return $this->getSeoSettings($request);
    }

    /**
     * GET /api/v1/admin/marketing/google-verification
     * Retrieves current Google Search Console verification token.
     */
    public function getGoogleVerification(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.view')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to view Google verification settings.',
            ], 403);
        }

        $token = SystemSetting::getGoogleSearchConsoleVerification();

        return response()->json([
            'status' => 'success',
            'data' => [
                'google_search_console_verification' => $token,
                'is_configured' => !empty($token),
            ],
            'message' => 'Google Search Console verification retrieved successfully.',
        ]);
    }

    /**
     * PUT/POST /api/v1/admin/marketing/google-verification
     * Updates or removes Google Search Console verification token.
     */
    public function updateGoogleVerification(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to modify Google verification settings.',
            ], 403);
        }

        $input = $request->input('google_search_console_verification');
        $parsed = GoogleVerificationService::parseAndValidate($input);

        if (!$parsed['valid']) {
            return response()->json([
                'status' => 'error',
                'message' => $parsed['error'],
                'errors' => ['google_search_console_verification' => [$parsed['error']]],
            ], 422);
        }

        SystemSetting::setGoogleSearchConsoleVerification($parsed['token']);

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.google_verification_updated', null, [
            'admin_id' => $user?->id,
            'has_token' => !empty($parsed['token']),
        ]);

        return response()->json([
            'status' => 'success',
            'data' => [
                'google_search_console_verification' => $parsed['token'],
                'is_configured' => !empty($parsed['token']),
            ],
            'message' => $parsed['token']
                ? 'Google Search Console verification code saved successfully.'
                : 'Google Search Console verification code removed.',
        ]);
    }

    /**
     * GET /api/v1/admin/marketing/google-tags
     * Retrieves configured Google tracking codes (head & body).
     */
    public function getGoogleTags(Request $request): JsonResponse
    {
        $user = $request->user();
        $canView = $user && (
            $user->isSuperAdmin() ||
            $this->authorization->can($user, 'marketing.view') ||
            $this->authorization->can($user, 'settings.view') ||
            $this->authorization->can($user, 'settings.edit')
        );

        if (!$canView) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to view tracking code settings.',
            ], 403);
        }

        $headCode = SystemSetting::getGoogleTagHeadCode();
        $bodyCode = SystemSetting::getGoogleTagBodyCode();

        return response()->json([
            'status' => 'success',
            'data' => [
                'head_code' => $headCode,
                'body_code' => $bodyCode,
                'google_tag_head_code' => $headCode,
                'google_tag_body_code' => $bodyCode,
                'is_head_configured' => !empty($headCode),
                'is_body_configured' => !empty($bodyCode),
            ],
            'message' => 'Google tracking tags retrieved successfully.',
        ]);
    }

    /**
     * PUT/POST /api/v1/admin/marketing/google-tags
     * Updates Google tracking codes (head & body). Strictly guarded by privileged policy (settings.edit).
     */
    public function updateGoogleTags(Request $request): JsonResponse
    {
        $user = $request->user();
        $canEdit = $user && (
            $user->isSuperAdmin() ||
            $this->authorization->can($user, 'settings.edit')
        );

        if (!$canEdit) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: only authorized administrators with settings management privileges may configure website tracking codes.',
            ], 403);
        }

        $validated = $request->validate([
            'head_code' => ['nullable', 'string', 'max:65536'],
            'body_code' => ['nullable', 'string', 'max:65536'],
        ], [
            'head_code.max' => 'Head Code must not exceed 64 KB.',
            'body_code.max' => 'Body Code must not exceed 64 KB.',
        ]);

        if (array_key_exists('head_code', $validated)) {
            SystemSetting::setGoogleTagHeadCode($validated['head_code']);
        }

        if (array_key_exists('body_code', $validated)) {
            SystemSetting::setGoogleTagBodyCode($validated['body_code']);
        }

        $headCode = SystemSetting::getGoogleTagHeadCode();
        $bodyCode = SystemSetting::getGoogleTagBodyCode();

        Cache::forget('site_settings_public');

        ActivityLogger::log('marketing.google_tags_updated', null, [
            'admin_id' => $user?->id,
            'head_configured' => !empty($headCode),
            'body_configured' => !empty($bodyCode),
        ]);

        return response()->json([
            'status' => 'success',
            'data' => [
                'head_code' => $headCode,
                'body_code' => $bodyCode,
                'google_tag_head_code' => $headCode,
                'google_tag_body_code' => $bodyCode,
                'is_head_configured' => !empty($headCode),
                'is_body_configured' => !empty($bodyCode),
            ],
            'message' => 'Google tracking tags updated successfully.',
        ]);
    }
}
