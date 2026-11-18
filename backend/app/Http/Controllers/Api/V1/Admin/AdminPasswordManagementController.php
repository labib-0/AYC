<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Models\User;
use App\Services\Auth\AdminPasswordManagementService;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * AdminPasswordManagementController — Super Admin & Customer Password Management Controller.
 *
 * Dedicated to administrative password management actions across Customers, Regular Admins, and Super Admins.
 */
class AdminPasswordManagementController extends ApiController
{
    public function __construct(
        private readonly AdminPasswordManagementService $passwordService,
        private readonly AdminAuthorizationService $authorization
    ) {}

    /**
     * POST /api/v1/admin/users/{id}/set-password
     * Direct administrative password change.
     * Requires Super Admin authority, or 'customer.edit' permission for customer accounts.
     */
    public function setPassword(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        $target = User::find($id);
        if (! $target) {
            return $this->notFound('User account not found');
        }

        $path = $request->path();
        if (str_contains($path, 'customers/') && ! $target->isCustomer()) {
            return response()->json([
                'success' => false,
                'message' => 'The selected account is an administrator, not a customer. Please use administrator password controls.',
            ], 422);
        }
        if (str_contains($path, 'administrators/') && ! $target->isAdmin()) {
            return response()->json([
                'success' => false,
                'message' => 'The selected account is a customer, not an administrator. Please use customer password controls.',
            ], 422);
        }

        if ($target->isCustomer()) {
            if (! $actor || (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'customer.edit'))) {
                return $this->forbidden('You do not have permission to manage customer passwords.');
            }
        } else {
            if (! $actor || ! $actor->isSuperAdmin()) {
                return $this->forbidden('You do not have permission to manage passwords. Only Super Administrators can perform this action.');
            }
        }

        $validated = $request->validate([
            'password'              => ['required', 'string', 'min:8'],
            'password_confirmation' => ['required', 'string', 'same:password'],
            'force_password_change' => ['nullable', 'boolean'],
            'reason'                => ['nullable', 'string', 'max:500'],
            'confirm_super_admin'   => ['nullable', 'boolean'],
        ]);

        $forceChange = $request->boolean('force_password_change', true);
        $reason = $validated['reason'] ?? null;
        $confirmSuperAdmin = $request->boolean('confirm_super_admin', false);

        $result = $this->passwordService->setPassword(
            $actor,
            $target,
            $validated['password'],
            $forceChange,
            $reason,
            $confirmSuperAdmin
        );

        $targetDescription = $target->isAdmin() ? "administrator '{$target->name}'" : "customer '{$target->name}'";

        return $this->success(
            $result,
            "Password for {$targetDescription} has been successfully updated"
        );
    }

    /**
     * POST /api/v1/admin/users/{id}/send-reset-link
     * Initiate a single-use expiring password reset link.
     * Requires Super Admin authority, or 'customer.edit' permission for customer accounts.
     */
    public function sendResetLink(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        $target = User::find($id);
        if (! $target) {
            return $this->notFound('User account not found');
        }

        $path = $request->path();
        if (str_contains($path, 'customers/') && ! $target->isCustomer()) {
            return response()->json([
                'success' => false,
                'message' => 'The selected account is an administrator, not a customer. Please use administrator password controls.',
            ], 422);
        }
        if (str_contains($path, 'administrators/') && ! $target->isAdmin()) {
            return response()->json([
                'success' => false,
                'message' => 'The selected account is a customer, not an administrator. Please use customer password controls.',
            ], 422);
        }

        if ($target->isCustomer()) {
            if (! $actor || (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'customer.edit'))) {
                return $this->forbidden('You do not have permission to manage customer passwords.');
            }
        } else {
            if (! $actor || ! $actor->isSuperAdmin()) {
                return $this->forbidden('You do not have permission to manage passwords. Only Super Administrators can perform this action.');
            }
        }

        $validated = $request->validate([
            'reason'              => ['nullable', 'string', 'max:500'],
            'confirm_super_admin' => ['nullable', 'boolean'],
        ]);

        $reason = $validated['reason'] ?? null;
        $confirmSuperAdmin = $request->boolean('confirm_super_admin', false);

        $result = $this->passwordService->sendResetLink(
            $actor,
            $target,
            $reason,
            $confirmSuperAdmin
        );

        return $this->success(
            $result,
            "A secure password reset link has been dispatched to {$target->email}"
        );
    }

    /**
     * POST /api/v1/admin/administrators/{id}/resend-invitation
     * Resend account onboarding invitation to an administrator.
     * Strictly requires Super Admin authority.
     */
    public function resendInvitation(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor || ! $actor->isSuperAdmin()) {
            return $this->forbidden('You do not have permission to resend administrator invitations. Only Super Administrators can perform this action.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)->find($id);
        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        $result = $this->passwordService->resendAdminInvitation($actor, $admin);

        return $this->success(
            $result,
            "Onboarding invitation email resent to {$admin->email}"
        );
    }
}

