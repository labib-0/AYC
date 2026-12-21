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
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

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
                    'google_tags_configured' => (!empty(SystemSetting::getGoogleTagHeadCode()) || !empty(SystemSetting::getGoogleTagBodyCode()) || !empty(SystemSetting::getBodyEndScript())),
                    'google_tag_head_configured' => !empty(SystemSetting::getGoogleTagHeadCode()),
                    'google_tag_body_configured' => !empty(SystemSetting::getGoogleTagBodyCode()),
                    'google_tag_body_end_configured' => !empty(SystemSetting::getBodyEndScript()),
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

        $ogImage = SystemSetting::get('seo_og_image', '/og-image.jpg');
        $ogDimensions = SystemSetting::get('seo_og_image_dimensions', null);
        if (is_string($ogDimensions)) {
            $ogDimensions = json_decode($ogDimensions, true);
        }

        return response()->json([
            'status' => 'success',
            'data' => [
                'seo_meta_title' => SystemSetting::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                'seo_meta_description' => SystemSetting::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.'),
                'seo_og_title' => SystemSetting::get('seo_og_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                'seo_og_description' => SystemSetting::get('seo_og_description', 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production.'),
                'seo_og_image' => $ogImage,
                'seo_og_image_filename' => SystemSetting::get('seo_og_image_filename', 'og-image.jpg'),
                'seo_og_image_dimensions' => $ogDimensions,
                'seo_og_image_size' => SystemSetting::get('seo_og_image_size', null),
                'seo_og_image_is_default' => ($ogImage === '/og-image.jpg' || empty($ogImage)),
                'seo_canonical_domain' => SystemSetting::get('seo_canonical_domain', 'https://ayaanclothing.com'),
                'seo_robots_index' => filter_var(SystemSetting::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN),
                'google_search_console_verification' => SystemSetting::get('google_search_console_verification', ''),
                'google_tag_head_code' => SystemSetting::get('google_tag_head_code', ''),
                'google_tag_body_code' => SystemSetting::get('google_tag_body_code', ''),
                'google_tag_body_end_code' => SystemSetting::getBodyEndScript() ?? '',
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
            'google_tag_body_end_code' => ['nullable', 'string', 'max:65536'],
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
        if (array_key_exists('google_tag_body_end_code', $validated)) {
            SystemSetting::setBodyEndScript($validated['google_tag_body_end_code']);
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
        $bodyEndCode = SystemSetting::getBodyEndScript();

        return response()->json([
            'status' => 'success',
            'data' => [
                'head_code' => $headCode,
                'body_code' => $bodyCode,
                'body_end_code' => $bodyEndCode,
                'google_tag_head_code' => $headCode,
                'google_tag_body_code' => $bodyCode,
                'custom_body_end_script' => $bodyEndCode,
                'is_head_configured' => !empty($headCode),
                'is_body_configured' => !empty($bodyCode),
                'is_body_end_configured' => !empty($bodyEndCode),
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
            'body_end_code' => ['nullable', 'string', 'max:65536'],
        ], [
            'head_code.max' => 'Head Code must not exceed 64 KB.',
            'body_code.max' => 'Body Code must not exceed 64 KB.',
            'body_end_code.max' => 'Before </body> Script must not exceed 64 KB.',
        ]);

        if (array_key_exists('head_code', $validated)) {
            SystemSetting::setGoogleTagHeadCode($validated['head_code']);
        }

        if (array_key_exists('body_code', $validated)) {
            SystemSetting::setGoogleTagBodyCode($validated['body_code']);
        }

        if (array_key_exists('body_end_code', $validated)) {
            SystemSetting::setBodyEndScript($validated['body_end_code']);
        }

        $headCode = SystemSetting::getGoogleTagHeadCode();
        $bodyCode = SystemSetting::getGoogleTagBodyCode();
        $bodyEndCode = SystemSetting::getBodyEndScript();

        Cache::forget('site_settings_public');

        ActivityLogger::log('marketing.google_tags_updated', null, [
            'admin_id' => $user?->id,
            'head_configured' => !empty($headCode),
            'body_configured' => !empty($bodyCode),
            'body_end_configured' => !empty($bodyEndCode),
        ]);

        return response()->json([
            'status' => 'success',
            'data' => [
                'head_code' => $headCode,
                'body_code' => $bodyCode,
                'body_end_code' => $bodyEndCode,
                'google_tag_head_code' => $headCode,
                'google_tag_body_code' => $bodyCode,
                'custom_body_end_script' => $bodyEndCode,
                'is_head_configured' => !empty($headCode),
                'is_body_configured' => !empty($bodyCode),
                'is_body_end_configured' => !empty($bodyEndCode),
            ],
            'message' => 'Google tracking tags updated successfully.',
        ]);
    }

    /**
     * POST /api/v1/admin/marketing/seo/og-image
     * Uploads and stores the website-wide default Open Graph image.
     */
    public function uploadGlobalOgImage(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to upload Global SEO images.',
            ], 403);
        }

        $request->validate([
            'image' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'max:10240'],
        ], [
            'image.required' => 'Please select an image file to upload.',
            'image.image' => 'The uploaded file must be an image (JPEG, PNG, WebP).',
            'image.mimes' => 'Supported image formats are JPG, JPEG, PNG, and WebP.',
            'image.max' => 'The image file size must not exceed 10 MB.',
        ]);

        $file = $request->file('image');
        $imageInfo = @getimagesize($file->getRealPath());
        if (!$imageInfo) {
            return response()->json([
                'status' => 'error',
                'message' => 'The uploaded file is corrupted or not a valid image.',
                'errors' => ['image' => ['The file content could not be verified as a valid image.']],
            ], 422);
        }

        $width = $imageInfo[0] ?? null;
        $height = $imageInfo[1] ?? null;
        $mime = $imageInfo['mime'] ?? $file->getMimeType();
        $originalFilename = $file->getClientOriginalName();
        $filesize = $file->getSize();

        $extension = $file->getClientOriginalExtension() ?: 'jpg';
        $storedFilename = 'global-og-' . time() . '-' . Str::random(10) . '.' . strtolower($extension);
        $relativePath = 'seo/' . $storedFilename;

        Storage::disk('public')->putFileAs('seo', $file, $storedFilename);

        if (!Storage::disk('public')->exists($relativePath)) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to store the uploaded image.',
            ], 500);
        }

        $publicUrl = '/storage/' . $relativePath;
        $previousImage = SystemSetting::get('seo_og_image');
        SystemSetting::set('seo_og_image', $publicUrl, 'string', 'seo');
        SystemSetting::set('seo_og_image_filename', $originalFilename, 'string', 'seo');
        SystemSetting::set('seo_og_image_dimensions', ['width' => $width, 'height' => $height], 'json', 'seo');
        SystemSetting::set('seo_og_image_size', $filesize, 'integer', 'seo');

        // Delete previous global custom image if it exists and is managed
        $this->deleteManagedSeoFile($previousImage);

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.global_og_image_uploaded', null, [
            'admin_id' => $user?->id,
            'filename' => $originalFilename,
            'dimensions' => "{$width}x{$height}",
            'url' => $publicUrl,
        ]);

        return response()->json([
            'status' => 'success',
            'message' => 'Default Open Graph image uploaded successfully.',
            'data' => [
                'url' => $publicUrl,
                'filename' => $originalFilename,
                'width' => $width,
                'height' => $height,
                'size' => $filesize,
                'mime' => $mime,
                'is_default' => false,
            ],
        ]);
    }

    /**
     * DELETE /api/v1/admin/marketing/seo/og-image
     * Removes the custom uploaded Global OG image and restores the application default.
     */
    public function removeGlobalOgImage(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to remove Global SEO images.',
            ], 403);
        }

        $previousImage = SystemSetting::get('seo_og_image');
        SystemSetting::set('seo_og_image', '/og-image.jpg', 'string', 'seo');
        SystemSetting::set('seo_og_image_filename', 'og-image.jpg', 'string', 'seo');
        SystemSetting::set('seo_og_image_dimensions', ['width' => 1200, 'height' => 630], 'json', 'seo');
        SystemSetting::set('seo_og_image_size', null, 'integer', 'seo');

        $this->deleteManagedSeoFile($previousImage);

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.global_og_image_removed', null, [
            'admin_id' => $user?->id,
            'fallback' => '/og-image.jpg',
        ]);

        return response()->json([
            'status' => 'success',
            'message' => 'Default Open Graph image reset to application default (/og-image.jpg).',
            'data' => [
                'url' => '/og-image.jpg',
                'filename' => 'og-image.jpg',
                'width' => 1200,
                'height' => 630,
                'is_default' => true,
            ],
        ]);
    }

    /**
     * GET /api/v1/admin/marketing/homepage-seo
     * Retrieves dedicated Homepage SEO configuration and resolved metadata.
     */
    public function getHomepageSeoSettings(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.view')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to view Homepage SEO settings.',
            ], 403);
        }

        $resolved = SystemSetting::getResolvedHomepageSeo();
        $hpOgDimensions = SystemSetting::get('homepage_seo_og_image_dimensions');
        if (is_string($hpOgDimensions)) {
            $hpOgDimensions = json_decode($hpOgDimensions, true);
        }

        $globalOgDimensions = SystemSetting::get('seo_og_image_dimensions');
        if (is_string($globalOgDimensions)) {
            $globalOgDimensions = json_decode($globalOgDimensions, true);
        }

        $globalOgImage = SystemSetting::get('seo_og_image', '/og-image.jpg');

        return response()->json([
            'status' => 'success',
            'data' => [
                'homepage_seo_meta_title' => SystemSetting::get('homepage_seo_meta_title', ''),
                'homepage_seo_meta_description' => SystemSetting::get('homepage_seo_meta_description', ''),
                'homepage_seo_og_title' => SystemSetting::get('homepage_seo_og_title', ''),
                'homepage_seo_og_description' => SystemSetting::get('homepage_seo_og_description', ''),
                'homepage_seo_og_image' => SystemSetting::get('homepage_seo_og_image', null),
                'homepage_seo_og_image_filename' => SystemSetting::get('homepage_seo_og_image_filename', null),
                'homepage_seo_og_image_dimensions' => $hpOgDimensions,
                'homepage_seo_og_image_size' => SystemSetting::get('homepage_seo_og_image_size', null),
                'homepage_seo_canonical_url' => SystemSetting::get('homepage_seo_canonical_url', ''),
                'homepage_seo_robots_index' => SystemSetting::get('homepage_seo_robots_index') !== null
                    ? filter_var(SystemSetting::get('homepage_seo_robots_index'), FILTER_VALIDATE_BOOLEAN)
                    : true,
                
                // Effective resolved metadata
                'resolved' => $resolved,
                'global_defaults' => [
                    'meta_title' => SystemSetting::get('seo_meta_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                    'meta_description' => SystemSetting::get('seo_meta_description', 'Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.'),
                    'og_title' => SystemSetting::get('seo_og_title', 'Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh'),
                    'og_description' => SystemSetting::get('seo_og_description', 'Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production.'),
                    'og_image' => $globalOgImage,
                    'og_image_filename' => SystemSetting::get('seo_og_image_filename', 'og-image.jpg'),
                    'og_image_dimensions' => $globalOgDimensions,
                    'canonical_domain' => SystemSetting::get('seo_canonical_domain', 'https://ayaanclothing.com'),
                    'robots_index' => filter_var(SystemSetting::get('seo_robots_index', 'true'), FILTER_VALIDATE_BOOLEAN),
                ],
            ],
            'message' => 'Homepage SEO settings retrieved successfully.',
        ]);
    }

    /**
     * PUT /api/v1/admin/marketing/homepage-seo
     * Updates dedicated Homepage SEO configuration.
     */
    public function updateHomepageSeoSettings(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to modify Homepage SEO settings.',
            ], 403);
        }

        $validated = $request->validate([
            'homepage_seo_meta_title' => ['nullable', 'string', 'max:255'],
            'homepage_seo_meta_description' => ['nullable', 'string', 'max:1000'],
            'homepage_seo_og_title' => ['nullable', 'string', 'max:255'],
            'homepage_seo_og_description' => ['nullable', 'string', 'max:1000'],
            'homepage_seo_canonical_url' => ['nullable', 'string', 'max:255'],
            'homepage_seo_robots_index' => ['nullable', 'boolean'],
        ]);

        if (array_key_exists('homepage_seo_canonical_url', $validated) && !empty($validated['homepage_seo_canonical_url'])) {
            $canonical = rtrim(trim($validated['homepage_seo_canonical_url']), '/');
            $parsed = parse_url($canonical);
            if (!isset($parsed['scheme']) || !in_array(strtolower($parsed['scheme']), ['http', 'https'], true)) {
                return response()->json([
                    'status' => 'error',
                    'message' => 'The canonical URL must use http or https scheme.',
                    'errors' => ['homepage_seo_canonical_url' => ['The canonical URL must use http or https scheme.']],
                ], 422);
            }
            SystemSetting::set('homepage_seo_canonical_url', $canonical, 'string', 'seo');
        } else {
            SystemSetting::set('homepage_seo_canonical_url', null, 'string', 'seo');
        }

        SystemSetting::set('homepage_seo_meta_title', !empty(trim($validated['homepage_seo_meta_title'] ?? '')) ? trim($validated['homepage_seo_meta_title']) : null, 'string', 'seo');
        SystemSetting::set('homepage_seo_meta_description', !empty(trim($validated['homepage_seo_meta_description'] ?? '')) ? trim($validated['homepage_seo_meta_description']) : null, 'text', 'seo');
        SystemSetting::set('homepage_seo_og_title', !empty(trim($validated['homepage_seo_og_title'] ?? '')) ? trim($validated['homepage_seo_og_title']) : null, 'string', 'seo');
        SystemSetting::set('homepage_seo_og_description', !empty(trim($validated['homepage_seo_og_description'] ?? '')) ? trim($validated['homepage_seo_og_description']) : null, 'text', 'seo');
        SystemSetting::set('homepage_seo_robots_index', ($validated['homepage_seo_robots_index'] ?? true) ? 'true' : 'false', 'boolean', 'seo');

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.homepage_seo_updated', null, [
            'admin_id' => $user?->id,
            'meta_title' => $validated['homepage_seo_meta_title'] ?? null,
        ]);

        return $this->getHomepageSeoSettings($request);
    }

    /**
     * POST /api/v1/admin/marketing/homepage-seo/og-image
     * Uploads and stores a dedicated custom Open Graph image override for the homepage.
     */
    public function uploadHomepageOgImage(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to upload Homepage SEO images.',
            ], 403);
        }

        $request->validate([
            'image' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'max:10240'],
        ], [
            'image.required' => 'Please select an image file to upload.',
            'image.image' => 'The uploaded file must be an image (JPEG, PNG, WebP).',
            'image.mimes' => 'Supported image formats are JPG, JPEG, PNG, and WebP.',
            'image.max' => 'The image file size must not exceed 10 MB.',
        ]);

        $file = $request->file('image');
        $imageInfo = @getimagesize($file->getRealPath());
        if (!$imageInfo) {
            return response()->json([
                'status' => 'error',
                'message' => 'The uploaded file is corrupted or not a valid image.',
                'errors' => ['image' => ['The file content could not be verified as a valid image.']],
            ], 422);
        }

        $width = $imageInfo[0] ?? null;
        $height = $imageInfo[1] ?? null;
        $mime = $imageInfo['mime'] ?? $file->getMimeType();
        $originalFilename = $file->getClientOriginalName();
        $filesize = $file->getSize();

        $extension = $file->getClientOriginalExtension() ?: 'jpg';
        $storedFilename = 'homepage-og-' . time() . '-' . Str::random(10) . '.' . strtolower($extension);
        $relativePath = 'seo/' . $storedFilename;

        Storage::disk('public')->putFileAs('seo', $file, $storedFilename);

        if (!Storage::disk('public')->exists($relativePath)) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to store the uploaded image.',
            ], 500);
        }

        $publicUrl = '/storage/' . $relativePath;
        $previousImage = SystemSetting::get('homepage_seo_og_image');
        SystemSetting::set('homepage_seo_og_image', $publicUrl, 'string', 'seo');
        SystemSetting::set('homepage_seo_og_image_filename', $originalFilename, 'string', 'seo');
        SystemSetting::set('homepage_seo_og_image_dimensions', ['width' => $width, 'height' => $height], 'json', 'seo');
        SystemSetting::set('homepage_seo_og_image_size', $filesize, 'integer', 'seo');

        // Delete previous homepage custom override if it exists and is managed
        $this->deleteManagedSeoFile($previousImage);

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.homepage_og_image_uploaded', null, [
            'admin_id' => $user?->id,
            'filename' => $originalFilename,
            'dimensions' => "{$width}x{$height}",
            'url' => $publicUrl,
        ]);

        return response()->json([
            'status' => 'success',
            'message' => 'Homepage Open Graph image override uploaded successfully.',
            'data' => [
                'url' => $publicUrl,
                'filename' => $originalFilename,
                'width' => $width,
                'height' => $height,
                'size' => $filesize,
                'mime' => $mime,
                'is_overridden' => true,
            ],
        ]);
    }

    /**
     * DELETE /api/v1/admin/marketing/homepage-seo/og-image
     * Removes the custom homepage Open Graph image override and restores inheritance from Global SEO.
     */
    public function removeHomepageOgImage(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$this->authorization->can($user, 'marketing.manage')) {
            return response()->json([
                'status' => 'error',
                'message' => 'Forbidden: you do not have permission to remove Homepage SEO images.',
            ], 403);
        }

        $previousImage = SystemSetting::get('homepage_seo_og_image');
        SystemSetting::set('homepage_seo_og_image', null, 'string', 'seo');
        SystemSetting::set('homepage_seo_og_image_filename', null, 'string', 'seo');
        SystemSetting::set('homepage_seo_og_image_dimensions', null, 'json', 'seo');
        SystemSetting::set('homepage_seo_og_image_size', null, 'integer', 'seo');

        $this->deleteManagedSeoFile($previousImage);

        Cache::forget('site_settings_public');
        Cache::forget('homepage_config');

        ActivityLogger::log('marketing.homepage_og_image_override_removed', null, [
            'admin_id' => $user?->id,
            'restored_inheritance' => SystemSetting::get('seo_og_image', '/og-image.jpg'),
        ]);

        $resolved = SystemSetting::getResolvedHomepageSeo();

        return response()->json([
            'status' => 'success',
            'message' => 'Homepage custom override removed. Inheriting Global SEO Open Graph image.',
            'data' => [
                'url' => $resolved['og_image'],
                'is_overridden' => false,
                'inherited_og_image' => $resolved['inherited_og_image'],
            ],
        ]);
    }

    /**
     * Safely deletes an obsolete custom managed SEO image file.
     * Prevents ever deleting the default fallback asset or shared references.
     */
    private function deleteManagedSeoFile(?string $path): void
    {
        if (empty($path)) {
            return;
        }

        // NEVER delete the default asset
        if (str_contains($path, 'og-image.jpg') || $path === '/og-image.jpg') {
            return;
        }

        $relativePath = $path;
        if (str_starts_with($relativePath, '/storage/')) {
            $relativePath = substr($relativePath, strlen('/storage/'));
        } elseif (str_starts_with($relativePath, 'storage/')) {
            $relativePath = substr($relativePath, strlen('storage/'));
        }

        // Only delete files strictly inside seo/ on public disk
        if (str_starts_with($relativePath, 'seo/') && Storage::disk('public')->exists($relativePath)) {
            $globalImg = SystemSetting::get('seo_og_image');
            $hpImg = SystemSetting::get('homepage_seo_og_image');
            $matchesGlobal = !empty($globalImg) && str_ends_with($globalImg, $relativePath);
            $matchesHp = !empty($hpImg) && str_ends_with($hpImg, $relativePath);

            if (!$matchesGlobal && !$matchesHp) {
                Storage::disk('public')->delete($relativePath);
            }
        }
    }
}
