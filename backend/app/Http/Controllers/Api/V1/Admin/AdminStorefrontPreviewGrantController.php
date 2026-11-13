<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Services\Security\AdminStorefrontPreviewGrantService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminStorefrontPreviewGrantController extends ApiController
{
    public function __construct(
        private readonly AdminStorefrontPreviewGrantService $grantService
    ) {}

    /**
     * POST /api/v1/admin/preview-grant
     *
     * Issues or refreshes a short-lived storefront preview grant for the authenticated active administrator.
     * Sets the HttpOnly, SameSite=Lax, Secure cookie `ayc_admin_preview`.
     * The raw grant token is NEVER included in the JSON response body.
     */
    public function issue(Request $request): JsonResponse
    {
        $user = $request->user();

        if (!$user || !method_exists($user, 'isActiveAdmin') || !$user->isActiveAdmin()) {
            return $this->error('Access denied. Administrator session is invalid or inactive.', Response::HTTP_FORBIDDEN);
        }

        if (!$user->isSuperAdmin()) {
            return $this->error('Access denied. Only Super Administrators can access the storefront view preview option.', Response::HTTP_FORBIDDEN);
        }

        try {
            $grant = $this->grantService->issueGrant($user, $request);
            $cookie = $this->grantService->makeCookie($grant['raw_grant']);

            $response = $this->success([
                'active' => true,
                'admin_name' => $user->name,
                'expires_at' => Carbon::createFromTimestamp($grant['expires_at'])->toIso8601String(),
                'max_expires_at' => Carbon::createFromTimestamp($grant['absolute_expiry'])->toIso8601String(),
            ], 'Storefront preview grant established successfully.');

            return $response->withCookie($cookie);
        } catch (\Throwable $e) {
            return $this->error('Failed to establish storefront preview grant: ' . $e->getMessage(), Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * DELETE /api/v1/admin/preview-grant
     *
     * Explicitly revokes all active preview grants for the administrator and purges the cookie.
     */
    public function revoke(Request $request): JsonResponse
    {
        $user = $request->user('sanctum') ?: $request->user();

        if ($user) {
            $this->grantService->revokeAllGrantsForUser((int) $user->id);
        }

        // Also revoke specific grant from cookie or header if present
        $cookieGrant = $request->cookie(AdminStorefrontPreviewGrantService::COOKIE_NAME)
            ?? $request->header('X-Admin-Preview-Grant');
        if ($cookieGrant && is_string($cookieGrant)) {
            $this->grantService->revokeGrant($cookieGrant);
        }

        $expiredCookie = $this->grantService->makeExpiredCookie();

        $response = $this->success([
            'active' => false,
        ], 'Storefront preview grant revoked successfully.');

        return $response->withCookie($expiredCookie);
    }

    /**
     * GET /api/v1/admin/preview-grant/status
     *
     * Checks the validity of the current preview grant without returning any secret tokens.
     */
    public function status(Request $request): JsonResponse
    {
        $cookieGrant = $request->cookie(AdminStorefrontPreviewGrantService::COOKIE_NAME);
        if (empty($cookieGrant) || !is_string($cookieGrant)) {
            return $this->success([
                'active' => false,
                'reason' => 'no_preview_cookie',
            ]);
        }

        $validation = $this->grantService->validateGrant($cookieGrant);

        return $this->success([
            'active' => (bool) $validation['valid'],
            'admin_name' => $validation['admin_name'] ?? null,
            'reason' => $validation['reason'] ?? null,
        ]);
    }
}
