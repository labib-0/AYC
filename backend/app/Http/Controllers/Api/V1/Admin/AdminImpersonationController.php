<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Services\Auth\AdminImpersonationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * AdminImpersonationController — Super Admin Impersonation API.
 *
 * Dedicated strictly to Super Admin impersonation lifecycle:
 * start, query status, and exit impersonation.
 */
class AdminImpersonationController extends ApiController
{
    public function __construct(
        private readonly AdminImpersonationService $impersonationService
    ) {}

    /**
     * POST /api/v1/admin/administrators/{id}/impersonate
     * Establish an impersonation session targeting the specified administrator.
     * Strictly requires Super Admin authority.
     */
    public function impersonate(Request $request, int|string $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor || ! $actor->isSuperAdmin()) {
            return $this->forbidden('Forbidden: Only Super Administrators can impersonate other administrators.');
        }

        $result = $this->impersonationService->startImpersonation($actor, $id);

        return $this->success(
            $result,
            "Successfully switched into administrator '{$result['target_user']->name}' context"
        );
    }

    /**
     * POST /api/v1/admin/impersonation/exit
     * Terminate the active impersonation session and restore Super Admin context.
     * Strictly requires Super Admin authority.
     */
    public function exit(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor || ! $actor->isSuperAdmin()) {
            return $this->forbidden('Forbidden: Only Super Administrators can exit impersonation sessions.');
        }

        $result = $this->impersonationService->stopImpersonation($actor, 'manual_exit');

        return $this->success(
            $result,
            $result['message']
        );
    }

    /**
     * GET /api/v1/admin/impersonation/status
     * Retrieve active impersonation session metadata.
     * Strictly requires Super Admin authority.
     */
    public function status(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor || ! $actor->isSuperAdmin()) {
            return $this->forbidden('Forbidden: Only Super Administrators can inspect impersonation status.');
        }

        $session = $this->impersonationService->getActiveImpersonation($actor);

        return $this->success([
            'active'  => (bool) $session,
            'session' => $session,
        ], 'Impersonation status retrieved');
    }
}
