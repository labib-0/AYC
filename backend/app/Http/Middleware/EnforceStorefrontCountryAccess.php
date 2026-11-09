<?php

namespace App\Http\Middleware;

use App\Services\Security\AdminStorefrontPreviewGrantService;
use App\Services\Security\StorefrontCountryAccessService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnforceStorefrontCountryAccess
{
    public function __construct(
        private readonly StorefrontCountryAccessService $accessService
    ) {}

    /**
     * Handle an incoming request.
     *
     * Enforces the Bangladesh customer storefront restriction on public catalog APIs.
     *
     * Rules:
     * 1. If restriction is OFF -> allow access.
     * 2. If authenticated user is an active administrator via Sanctum -> allow access (admin safety).
     * 3. If request carries a valid admin preview grant cookie AND is an approved read-only storefront endpoint -> allow access with private cache headers.
     * 4. Evaluate client IP via StorefrontCountryAccessService:
     *    - Bangladesh (BD) -> deny access (HTTP 403 Forbidden).
     *    - Other countries -> allow access.
     *    - Unresolvable IP / GeoIP lookup failure -> fail-open (allow access).
     *
     * @param  \Closure(\Illuminate\Http\Request): (\Symfony\Component\HttpFoundation\Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        // 1. If restriction is disabled globally, immediately pass through
        if (!$this->accessService->isBlockEnabled()) {
            return $next($request);
        }

        // 2. Preserve administrative access: authenticated active admins via Sanctum are never restricted
        $user = $request->user('sanctum') ?? $request->user();
        if ($user && method_exists($user, 'isActiveAdmin') && $user->isActiveAdmin()) {
            return $next($request);
        }

        // 3. Evaluate Admin Preview Grant for Approved Read-Only Storefront Routes
        if ($this->isApprovedReadOnlyStorefrontRoute($request)) {
            $previewToken = $request->cookie(AdminStorefrontPreviewGrantService::COOKIE_NAME)
                ?? $request->header('X-Admin-Preview-Grant');

            if (!empty($previewToken) && is_string($previewToken)) {
                $grantService = app(AdminStorefrontPreviewGrantService::class);
                $validation = $grantService->validateGrant($previewToken);
                if ($validation['valid']) {
                    $response = $next($request);
                    $response->headers->set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
                    $response->headers->set('Vary', 'Cookie, Accept-Encoding');
                    return $response;
                }
            }
        }

        // 4. Resolve client IP from trusted request
        $rawClientIp = $request->ip();
        if (in_array($rawClientIp, ['127.0.0.1', '::1'], true) && $request->hasHeader('X-Real-IP')) {
            $clientIp = (string) $request->header('X-Real-IP');
        } elseif (in_array($rawClientIp, ['127.0.0.1', '::1'], true) && $request->hasHeader('X-Forwarded-For')) {
            $clientIp = trim(explode(',', (string) $request->header('X-Forwarded-For'))[0]);
        } else {
            $clientIp = $rawClientIp;
        }

        // 5. Evaluate access policy
        $decision = $this->accessService->checkAccess($clientIp);

        if ($decision['blocked']) {
            return response()->json([
                'success' => false,
                'message' => 'Storefront access is restricted in Bangladesh.',
                'error_code' => 'GEO_BLOCKED_BANGLADESH',
            ], Response::HTTP_FORBIDDEN, [
                'Cache-Control' => 'no-store, no-cache, must-revalidate',
            ]);
        }

        return $next($request);
    }

    /**
     * Determines whether the incoming request is an approved read-only storefront endpoint
     * eligible for admin preview grant authorization under Bangladesh regional blocking.
     *
     * Strict Principle:
     * - Only GET or HEAD methods are eligible.
     * - Must return only public catalog, marketing, or configuration data.
     * - Must NEVER match customer mutations, cart, checkout, orders, quotes, RFQ,
     *   customer profiles, or admin mutations.
     */
    public function isApprovedReadOnlyStorefrontRoute(Request $request): bool
    {
        if (!$request->isMethod('GET') && !$request->isMethod('HEAD')) {
            return false;
        }

        $path = trim($request->path(), '/');

        // Normalize leading api/ or api/v1/
        $normalized = preg_replace('#^api(/v1)?/#i', '', $path);

        $allowedPatterns = [
            // Storefront homepage & landing
            '^homepage$',
            // Products catalog (list, featured, stats, details, offer sheets, shipping specs)
            '^products(/featured|/statistics|/check-uniqueness)?$',
            '^products/slug/[^/]+$',
            '^products/[^/]+(/shipping-specs|/offer-sheet|/offer-sheet/pdf)?$',
            // Categories
            '^categories(/landing)?$',
            '^categories/[^/]+$',
            // Brands
            '^brands(/landing)?$',
            '^brands/[^/]+$',
            // Search autocomplete & history (read-only)
            '^search/suggestions$',
            '^search/history$',
            // Public settings, legal & FAQs
            '^settings/public$',
            '^legal/[^/]+$',
            '^faqs$',
            // Public CMS pages
            '^pages(/footer|/published)?$',
            '^pages/[^/]+$',
            // Public Geolocation detection
            '^(geo)?location/detect$',
            // Public shipping configuration settings
            '^shipping/settings$',
        ];

        foreach ($allowedPatterns as $pattern) {
            if (preg_match('#' . $pattern . '#i', (string) $normalized)) {
                return true;
            }
        }

        return false;
    }
}

