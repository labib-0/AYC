<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * AdminUserController — Dedicated Administrator Management Controller.
 *
 * Manages administrator accounts (users.role = 'admin') and their RBAC roles.
 *
 * Security Rules:
 *   - users.role is ALWAYS 'admin'. Customers cannot be converted here.
 *   - Super Admin authority is strictly verified at the database level.
 *   - Ordinary admins cannot modify, deactivate, or delete the Super Admin.
 *   - Nobody can delete or deactivate their own account.
 *   - Nobody can delete or deactivate the last Super Admin.
 *   - All mutations are logged in ActivityLogger with sensitive fields redacted.
 */
class AdminUserController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization,
    ) {}

    /**
     * GET /api/v1/admin/administrators
     * List system administrator accounts.
     * Requires: admin.view permission or Super Admin.
     */
    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.view')) {
            return $this->forbidden('You do not have permission to view administrators.');
        }

        $query = User::where('role', User::ROLE_ADMIN)
            ->with([
                'rbacRoles:id,name,slug,is_system,is_active',
                'directPermissions:id,name,slug,module,action',
                'ownedCoupons:id,code,discount_type,discount_value,is_active,commission_owner_user_id',
            ]);

        // Search by name, email, or phone
        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                  ->orWhere('email', 'ilike', "%{$search}%")
                  ->orWhere('phone', 'ilike', "%{$search}%");
            });
        }

        // Filter by status (active / inactive)
        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        // Filter by role slug
        if ($request->filled('role') && $request->input('role') !== 'all') {
            $roleSlug = $request->input('role');
            $query->whereHas('rbacRoles', fn ($q) => $q->where('roles.slug', $roleSlug));
        }

        $admins = $query->orderBy('is_super_admin', 'desc')
            ->orderBy('created_at', 'desc')
            ->get();

        $data = $admins->map(fn (User $admin) => $this->formatAdmin($admin));

        return $this->success($data, 'Administrators retrieved successfully');
    }

    /**
     * POST /api/v1/admin/administrators
     * Create a new administrator account with initial RBAC roles.
     * Requires: admin.create permission or Super Admin.
     */
    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.create')) {
            return $this->forbidden('You do not have permission to create administrators.');
        }

        $normalizedEmail = User::normalizeEmail((string) $request->input('email', '')) ?? '';
        $request->merge(['email' => $normalizedEmail]);

        if (! empty($normalizedEmail) && User::whereNormalizedEmail($normalizedEmail)->exists()) {
            throw ValidationException::withMessages([
                'email' => ['An active account with this email address already exists.'],
            ]);
        }

        $validated = $request->validate([
            'name'                      => ['required', 'string', 'max:255'],
            'email'                     => ['required', 'email', 'max:255', Rule::unique('users', 'email')->whereNull('deleted_at')],
            'password'                  => ['nullable', 'string', 'min:8'],
            'phone'                     => ['nullable', 'string', 'max:50'],
            'status'                    => ['nullable', 'string', 'in:active,inactive,pending_activation'],
            'access_level'              => ['nullable', 'string', 'max:50'],
            'send_invitation'           => ['nullable', 'boolean'],
            'role_slugs'                => ['nullable', 'array'],
            'role_slugs.*'              => ['string', Rule::exists('roles', 'slug')],
            'direct_permission_slugs'   => ['nullable', 'array'],
            'direct_permission_slugs.*' => ['string', Rule::exists('permissions', 'slug')],
            'coupon_ids'                => ['nullable', 'array'],
            'coupon_ids.*'              => ['integer', Rule::exists('coupons', 'id')],
        ]);

        if (! empty($validated['coupon_ids']) && ! $actor->isSuperAdmin()) {
            return $this->forbidden('Only Super Administrators can assign coupons to administrators.');
        }

        // Role assignment authorization and delegation check upfront
        $rolesToAssign = collect();
        if (! empty($validated['role_slugs'])) {
            if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.assign_role')) {
                return $this->forbidden('You do not have permission to assign roles.');
            }

            $rolesToAssign = Role::whereIn('slug', $validated['role_slugs'])->with('permissions')->get();

            // Delegation security: an administrator cannot assign roles with permissions exceeding their own
            if (! $actor->isSuperAdmin()) {
                $actorPermissions = $this->authorization->getPermissionSlugs($actor);
                foreach ($rolesToAssign as $role) {
                    $rolePermissions = $role->permissions->pluck('slug')->all();
                    $unauthorized = array_diff($rolePermissions, $actorPermissions);
                    if (! empty($unauthorized)) {
                        return $this->forbidden("Cannot assign role '{$role->name}': it contains permissions exceeding your administrative authority (" . implode(', ', array_slice($unauthorized, 0, 3)) . ").");
                    }
                }
            }
        }

        // Direct permission assignment authorization and delegation check upfront
        $permsToAssign = collect();
        if (! empty($validated['direct_permission_slugs'])) {
            if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.assign_role')) {
                return $this->forbidden('You do not have permission to grant direct permissions.');
            }

            $permsToAssign = Permission::whereIn('slug', $validated['direct_permission_slugs'])->get();

            if (! $actor->isSuperAdmin()) {
                $actorPermissions = $this->authorization->getPermissionSlugs($actor);
                $unauthorized = array_diff($permsToAssign->pluck('slug')->all(), $actorPermissions);
                if (! empty($unauthorized)) {
                    return $this->forbidden("Cannot grant direct permission(s) exceeding your administrative authority (" . implode(', ', array_slice($unauthorized, 0, 3)) . ").");
                }
            }
        }

        $sendInvitation = $request->boolean('send_invitation', true);
        $hasPassword = ! empty($validated['password']);
        $initialPassword = $hasPassword ? $validated['password'] : \Illuminate\Support\Str::random(40);
        $initialStatus = $validated['status'] ?? ($hasPassword ? 'active' : 'pending_activation');
        $passwordChangeRequired = true; // Newly created admin must set/change to a private password

        $admin = DB::transaction(function () use ($validated, $actor, $rolesToAssign, $permsToAssign, $initialPassword, $initialStatus, $passwordChangeRequired, $sendInvitation) {
            // Create user record strictly as admin
            $newAdmin = User::create([
                'name'                     => trim($validated['name']),
                'email'                    => strtolower(trim($validated['email'])),
                'password'                 => Hash::make($initialPassword),
                'role'                     => User::ROLE_ADMIN,
                'status'                   => $initialStatus,
                'invitation_status'        => $sendInvitation ? 'pending' : null,
                'password_change_required' => $passwordChangeRequired,
                'access_level'             => $validated['access_level'] ?? 'admin',
                'is_super_admin'           => false, // New admins are never Super Admin via API
                'phone'                    => $validated['phone'] ?? null,
                'company_name'             => 'Ayaan Sourcing Ltd.',
                'b2b_approval_status'      => 'approved',
                'is_demo'                  => false,
            ]);

            $assignedRoleNames = [];
            if ($rolesToAssign->isNotEmpty()) {
                $syncData = [];
                foreach ($rolesToAssign as $role) {
                    $syncData[$role->id] = [
                        'assigned_by' => $actor->id,
                        'assigned_at' => now(),
                    ];
                    $assignedRoleNames[] = $role->name;
                }
                $newAdmin->rbacRoles()->sync($syncData);
                $this->authorization->invalidateUser($newAdmin);
            }

            if ($permsToAssign->isNotEmpty()) {
                $permSyncData = [];
                foreach ($permsToAssign as $perm) {
                    $permSyncData[$perm->id] = [
                        'assigned_by' => $actor->id,
                        'assigned_at' => now(),
                    ];
                }
                $newAdmin->directPermissions()->sync($permSyncData);
                $this->authorization->invalidateUser($newAdmin);
            }

            if ($actor->isSuperAdmin() && ! empty($validated['coupon_ids'])) {
                $bindingService = app(\App\Services\Coupon\CouponAdminBindingService::class);
                foreach ($validated['coupon_ids'] as $couponId) {
                    $bindingService->setCommissionOwner((int) $couponId, $newAdmin->id, $actor);
                }
            }

            ActivityLogger::log('admin.created', $newAdmin, [
                'admin' => [
                    'id'                => $newAdmin->id,
                    'name'              => $newAdmin->name,
                    'email'             => $newAdmin->email,
                    'roles'             => $assignedRoleNames,
                    'invitation_status' => $newAdmin->invitation_status,
                    'created_by'        => $actor->id,
                ],
            ]);

            return $newAdmin;
        });

        // Dispatch onboarding account access instructions strictly after transaction commits
        if ($sendInvitation) {
            app(\App\Services\Auth\AdminPasswordManagementService::class)
                ->dispatchAdminOnboardingInvitation($admin, $actor);
        }

        return $this->success(
            $this->formatAdmin($admin->load(['rbacRoles', 'directPermissions', 'ownedCoupons']), detailed: true),
            'Administrator account created successfully',
            201
        );
    }

    /**
     * GET /api/v1/admin/administrators/{id}
     * Retrieve single administrator details.
     * Requires: admin.view permission or Super Admin.
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.view')) {
            return $this->forbidden('You do not have permission to view administrator details.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)
            ->with([
                'rbacRoles:id,name,slug,description,is_system,is_active',
                'directPermissions:id,name,slug,module,action',
                'ownedCoupons:id,code,discount_type,discount_value,is_active,commission_owner_user_id',
            ])
            ->find($id);

        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        return $this->success(
            $this->formatAdmin($admin, detailed: true),
            'Administrator details retrieved'
        );
    }

    /**
     * PUT /api/v1/admin/administrators/{id}
     * Update administrator profile, status, and role assignments.
     * Requires: admin.edit permission or Super Admin.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.edit')) {
            return $this->forbidden('You do not have permission to edit administrators.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)->find($id);
        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        // Super Admin protection: ordinary admins CANNOT modify Super Admin accounts
        if ($admin->isSuperAdmin() && ! $actor->isSuperAdmin()) {
            return $this->forbidden('Only the Super Admin can modify Super Admin accounts.');
        }

        if ($request->has('email')) {
            $normalizedEmail = User::normalizeEmail((string) $request->input('email', '')) ?? '';
            $request->merge(['email' => $normalizedEmail]);

            if (! empty($normalizedEmail) && User::whereNormalizedEmail($normalizedEmail)->where('id', '!=', $id)->exists()) {
                throw ValidationException::withMessages([
                    'email' => ['An active account with this email address already exists.'],
                ]);
            }
        }

        $validated = $request->validate([
            'name'                      => ['sometimes', 'string', 'max:255'],
            'email'                     => ['sometimes', 'email', 'max:255', Rule::unique('users', 'email')->ignore($id)->whereNull('deleted_at')],
            'password'                  => ['nullable', 'string', 'min:8', 'same:password_confirmation'],
            'password_confirmation'     => ['nullable', 'string'],
            'phone'                     => ['nullable', 'string', 'max:50'],
            'status'                    => ['sometimes', 'string', 'in:active,inactive,pending_activation'],
            'access_level'              => ['nullable', 'string', 'max:50'],
            'role_slugs'                => ['nullable', 'array'],
            'role_slugs.*'              => ['string', Rule::exists('roles', 'slug')],
            'direct_permission_slugs'   => ['nullable', 'array'],
            'direct_permission_slugs.*' => ['string', Rule::exists('permissions', 'slug')],
            'coupon_ids'                => ['nullable', 'array'],
            'coupon_ids.*'              => ['integer', Rule::exists('coupons', 'id')],
        ]);

        // Prevent ordinary admins from modifying Super Admin passwords or accounts
        if ($admin->is_super_admin && ! $actor->is_super_admin) {
            return $this->forbidden('Only Super Administrators can modify credentials or settings for a Super Administrator.');
        }

        // Prevent ordinary admins from assigning or reassigning coupons
        if (array_key_exists('coupon_ids', $validated) && ! $actor->isSuperAdmin()) {
            return $this->forbidden('Only Super Administrators can assign or reassign coupons.');
        }

        // Prevent ordinary admins from elevating access_level to super_admin
        if (isset($validated['access_level']) && $validated['access_level'] === 'super_admin' && ! $actor->isSuperAdmin()) {
            return $this->forbidden('Only Super Admin can assign super_admin access level.');
        }

        // Prevent modifying own role assignments if not Super Admin
        if (array_key_exists('role_slugs', $validated)) {
            if ($actor->id === $admin->id && ! $actor->isSuperAdmin()) {
                return $this->forbidden('Administrators cannot modify their own role assignments.');
            }
        }

        // Prevent deactivating own account
        if ($actor->id === $admin->id && isset($validated['status']) && $validated['status'] === 'inactive') {
            return $this->error('You cannot deactivate your own administrative account.', 422);
        }

        // Prevent deactivating the last active Super Admin
        if ($admin->isSuperAdmin() && isset($validated['status']) && $validated['status'] === 'inactive') {
            $otherActiveSuperAdmins = User::where('role', User::ROLE_ADMIN)
                ->where('is_super_admin', true)
                ->where('status', 'active')
                ->where('id', '!=', $admin->id)
                ->count();
            if ($otherActiveSuperAdmins === 0) {
                return $this->error('Cannot deactivate the only active Super Admin account.', 422);
            }
        }

        // Validate delegation on roles before executing transaction
        $rolesToSync = null;
        if (array_key_exists('role_slugs', $validated)) {
            if ($admin->isSuperAdmin()) {
                if (! $actor->isSuperAdmin()) {
                    return $this->forbidden('Cannot alter roles for Super Admin.');
                }
            } else {
                if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.assign_role')) {
                    return $this->forbidden('You do not have permission to assign roles.');
                }

                $rolesToSync = Role::whereIn('slug', $validated['role_slugs'] ?? [])->with('permissions')->get();

                // Delegation security: an administrator cannot assign roles with permissions exceeding their own
                if (! $actor->isSuperAdmin()) {
                    $actorPermissions = $this->authorization->getPermissionSlugs($actor);
                    foreach ($rolesToSync as $role) {
                        $rolePermissions = $role->permissions->pluck('slug')->all();
                        $unauthorized = array_diff($rolePermissions, $actorPermissions);
                        if (! empty($unauthorized)) {
                            return $this->forbidden("Cannot assign role '{$role->name}': it contains permissions exceeding your administrative authority (" . implode(', ', array_slice($unauthorized, 0, 3)) . ").");
                        }
                    }
                }
            }
        }

        // Validate delegation on direct permissions before executing transaction
        $permsToSync = null;
        if (array_key_exists('direct_permission_slugs', $validated)) {
            if ($admin->isSuperAdmin()) {
                if (! $actor->isSuperAdmin()) {
                    return $this->forbidden('Cannot alter direct permissions for Super Admin.');
                }
            } else {
                if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.assign_role')) {
                    return $this->forbidden('You do not have permission to assign direct permissions.');
                }

                $permsToSync = Permission::whereIn('slug', $validated['direct_permission_slugs'] ?? [])->get();

                if (! $actor->isSuperAdmin()) {
                    $actorPermissions = $this->authorization->getPermissionSlugs($actor);
                    $unauthorized = array_diff($permsToSync->pluck('slug')->all(), $actorPermissions);
                    if (! empty($unauthorized)) {
                        return $this->forbidden("Cannot grant direct permission(s) exceeding your administrative authority (" . implode(', ', array_slice($unauthorized, 0, 3)) . ").");
                    }
                }
            }
        }

        DB::transaction(function () use ($admin, $validated, $actor, $rolesToSync, $permsToSync) {
            $before = $admin->only('name', 'email', 'phone', 'status', 'access_level');

            if (isset($validated['name'])) $admin->name = trim($validated['name']);
            if (isset($validated['email'])) $admin->email = strtolower(trim($validated['email']));
            if (array_key_exists('phone', $validated)) $admin->phone = $validated['phone'];
            if (isset($validated['status'])) {
                $admin->status = $validated['status'];
                if ($validated['status'] === 'inactive') {
                    $admin->tokens()->delete();
                }
            }
            if (isset($validated['access_level'])) $admin->access_level = $validated['access_level'];

            if (! empty($validated['password'])) {
                $admin->password = Hash::make($validated['password']);
                $admin->remember_token = \Illuminate\Support\Str::random(60);

                // Revoke sessions/tokens, preserving current token if actor is editing self
                $preserveTokenId = ($admin->id === $actor->id) ? $actor->currentAccessToken()?->id : null;
                if ($preserveTokenId) {
                    $admin->tokens()->where('id', '!=', $preserveTokenId)->delete();
                } else {
                    $admin->tokens()->delete();
                }

                ActivityLogger::log('admin.password_changed', $admin, [
                    'admin_id'    => $admin->id,
                    'admin_email' => $admin->email,
                    'changed_by'  => $actor->name,
                    'actor_id'    => $actor->id,
                ], $actor);
            }

            $admin->save();
            $after = $admin->fresh()->only('name', 'email', 'phone', 'status', 'access_level');

            // Update role assignments if provided
            if ($rolesToSync !== null) {
                $syncData = [];
                foreach ($rolesToSync as $role) {
                    $syncData[$role->id] = [
                        'assigned_by' => $actor->id,
                        'assigned_at' => now(),
                    ];
                }
                $admin->rbacRoles()->sync($syncData);
                $this->authorization->invalidateUser($admin);

                ActivityLogger::log('admin.roles_synced', $admin, [
                    'admin_id' => $admin->id,
                    'roles'    => $rolesToSync->pluck('slug')->all(),
                    'actor_id' => $actor->id,
                ]);
            }

            // Update direct permissions if provided
            if ($permsToSync !== null) {
                $permSyncData = [];
                foreach ($permsToSync as $perm) {
                    $permSyncData[$perm->id] = [
                        'assigned_by' => $actor->id,
                        'assigned_at' => now(),
                    ];
                }
                $admin->directPermissions()->sync($permSyncData);
                $this->authorization->invalidateUser($admin);

                ActivityLogger::log('admin.direct_permissions_synced', $admin, [
                    'admin_id'    => $admin->id,
                    'permissions' => $permsToSync->pluck('slug')->all(),
                    'actor_id'    => $actor->id,
                ]);
            }

            // Update coupon assignments if provided by Super Admin
            if ($actor->isSuperAdmin() && array_key_exists('coupon_ids', $validated)) {
                $bindingService = app(\App\Services\Coupon\CouponAdminBindingService::class);
                $desiredCouponIds = array_map('intval', $validated['coupon_ids'] ?? []);

                $currentOwnedIds = \App\Models\Coupon::where('commission_owner_user_id', $admin->id)
                    ->pluck('id')
                    ->map(fn ($cid) => (int) $cid)
                    ->all();

                $toAssign = array_diff($desiredCouponIds, $currentOwnedIds);
                foreach ($toAssign as $cId) {
                    $bindingService->setCommissionOwner($cId, $admin->id, $actor);
                }

                $toRemove = array_diff($currentOwnedIds, $desiredCouponIds);
                foreach ($toRemove as $cId) {
                    // Reassign to actor (Super Admin) to preserve single-owner invariant
                    $bindingService->setCommissionOwner($cId, $actor->id, $actor);
                }
            }

            $this->authorization->invalidateUser($admin);

            ActivityLogger::log('admin.updated', $admin, [
                'before'   => $before,
                'after'    => $after,
                'actor_id' => $actor->id,
            ]);
        });

        return $this->success(
            $this->formatAdmin($admin->fresh()->load(['rbacRoles', 'directPermissions', 'ownedCoupons']), detailed: true),
            'Administrator account updated successfully'
        );
    }

    /**
     * PATCH /api/v1/admin/administrators/{id}/status
     * Toggle or set administrator status (active/inactive).
     * Requires: admin.activate / admin.deactivate permission or Super Admin.
     */
    public function toggleStatus(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        $admin = User::where('role', User::ROLE_ADMIN)->find($id);

        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        // Cannot toggle self
        if ($actor->id === $admin->id) {
            return $this->error('You cannot change your own account status.', 422);
        }

        // Ordinary admins cannot alter Super Admin status
        if ($admin->isSuperAdmin() && ! $actor->isSuperAdmin()) {
            return $this->forbidden('Only Super Admin can change Super Admin account status.');
        }

        $newStatus = $request->input('status');
        if (! in_array($newStatus, ['active', 'inactive'])) {
            $newStatus = ($admin->status === 'active') ? 'inactive' : 'active';
        }

        // Permission check based on intended direction
        $requiredPerm = ($newStatus === 'active') ? 'admin.activate' : 'admin.deactivate';
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, $requiredPerm)) {
            return $this->forbidden("You do not have permission to {$newStatus} administrator accounts.");
        }

        // Cannot deactivate the only active Super Admin
        if ($admin->isSuperAdmin() && $newStatus === 'inactive') {
            $otherActiveSuperAdmins = User::where('role', User::ROLE_ADMIN)
                ->where('is_super_admin', true)
                ->where('status', 'active')
                ->where('id', '!=', $admin->id)
                ->count();
            if ($otherActiveSuperAdmins === 0) {
                return $this->error('Cannot deactivate the only active Super Admin account.', 422);
            }
        }

        DB::transaction(function () use ($admin, $newStatus, $actor) {
            $previousStatus = $admin->status;
            $admin->status = $newStatus;
            $admin->save();

            // Revoke active tokens when deactivated to immediately terminate active sessions
            if ($newStatus === 'inactive') {
                $admin->tokens()->delete();
            }

            // Invalidate cached permissions for this user immediately
            $this->authorization->invalidateUser($admin);

            $action = ($newStatus === 'active') ? 'admin.activated' : 'admin.deactivated';
            ActivityLogger::log($action, $admin, [
                'previous_status' => $previousStatus,
                'new_status'      => $newStatus,
                'actor_id'        => $actor->id,
            ]);
        });

        return $this->success([
            'id'     => $admin->id,
            'status' => $admin->status,
        ], "Administrator account {$newStatus} successfully");
    }

    /**
     * POST /api/v1/admin/administrators/{id}/reset-password
     * Reset administrator password.
     * Strictly requires Super Admin authority.
     */
    public function resetPassword(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor || ! $actor->isSuperAdmin()) {
            return $this->forbidden('You do not have permission to reset administrator passwords. Only Super Administrators can perform this action.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)->find($id);
        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        $validated = $request->validate([
            'password'              => ['required', 'string', 'min:8'],
            'password_confirmation' => ['nullable', 'string', 'same:password'],
            'force_password_change' => ['nullable', 'boolean'],
            'reason'                => ['nullable', 'string', 'max:500'],
            'confirm_super_admin'   => ['nullable', 'boolean'],
        ]);

        $forceChange = $request->boolean('force_password_change', true);
        $reason = $validated['reason'] ?? null;
        $confirmSuperAdmin = $request->boolean('confirm_super_admin', false);

        $result = app(\App\Services\Auth\AdminPasswordManagementService::class)->setPassword(
            $actor,
            $admin,
            $validated['password'],
            $forceChange,
            $reason,
            $confirmSuperAdmin
        );

        return $this->success($result, "Password for administrator '{$admin->name}' has been reset successfully");
    }

    /**
     * GET /api/v1/admin/administrators/{id}/permissions
     * Inspect effective permissions with provenance breakdown (direct vs dependency).
     * Requires: admin.view permission or Super Admin.
     */
    public function permissions(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.view')) {
            return $this->forbidden('You do not have permission to inspect administrator permissions.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)->with(['rbacRoles', 'directPermissions'])->find($id);
        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        $sourceMap = $this->authorization->getPermissionSourceMap($admin);

        // Group by module for clean display
        $grouped = [];
        foreach ($sourceMap as $item) {
            $module = $item['module'];
            $grouped[$module][] = $item;
        }

        ksort($grouped);

        return $this->success([
            'admin'                => [
                'id'             => $admin->id,
                'name'           => $admin->name,
                'email'          => $admin->email,
                'is_super_admin' => (bool) $admin->is_super_admin,
                'status'         => $admin->status,
            ],
            'assigned_roles'       => $admin->rbacRoles->map(fn (Role $r) => [
                'id'        => $r->id,
                'name'      => $r->name,
                'slug'      => $r->slug,
                'is_system' => (bool) $r->is_system,
            ])->values(),
            'direct_permissions'   => $admin->directPermissions->map(fn (Permission $p) => [
                'id'     => $p->id,
                'name'   => $p->name,
                'slug'   => $p->slug,
                'module' => $p->module,
            ])->values(),
            'total_effective'      => count($sourceMap),
            'permissions_by_module'=> $grouped,
            'permissions_flat'     => array_values($sourceMap),
        ], 'Administrator effective permissions retrieved');
    }

    /**
     * PUT /api/v1/admin/administrators/{id}/permissions
     * Explicitly update direct permission assignments for an administrator.
     * Requires: admin.edit or admin.assign_role permission, or Super Admin.
     */
    public function updatePermissions(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.edit') && ! $this->authorization->can($actor, 'admin.assign_role')) {
            return $this->forbidden('You do not have permission to assign direct permissions.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)->find($id);
        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        if ($admin->isSuperAdmin() && ! $actor->isSuperAdmin()) {
            return $this->forbidden('Cannot alter direct permissions for Super Admin.');
        }

        $validated = $request->validate([
            'direct_permission_slugs'   => ['nullable', 'array'],
            'direct_permission_slugs.*' => ['string', Rule::exists('permissions', 'slug')],
        ]);

        $permsToSync = Permission::whereIn('slug', $validated['direct_permission_slugs'] ?? [])->get();

        // Delegation security: an administrator cannot assign permissions exceeding their own
        if (! $actor->isSuperAdmin()) {
            $actorPermissions = $this->authorization->getPermissionSlugs($actor);
            $unauthorized = array_diff($permsToSync->pluck('slug')->all(), $actorPermissions);
            if (! empty($unauthorized)) {
                return $this->forbidden("Cannot assign permission(s) exceeding your administrative authority (" . implode(', ', array_slice($unauthorized, 0, 3)) . ").");
            }
        }

        DB::transaction(function () use ($admin, $permsToSync, $actor) {
            $syncData = [];
            foreach ($permsToSync as $perm) {
                $syncData[$perm->id] = [
                    'assigned_by' => $actor->id,
                    'assigned_at' => now(),
                ];
            }
            $admin->directPermissions()->sync($syncData);
            $this->authorization->invalidateUser($admin);

            ActivityLogger::log('admin.direct_permissions_synced', $admin, [
                'admin_id'    => $admin->id,
                'permissions' => $permsToSync->pluck('slug')->all(),
                'actor_id'    => $actor->id,
            ]);
        });

        return $this->success(
            $this->formatAdmin($admin->fresh()->load(['rbacRoles', 'directPermissions', 'ownedCoupons']), detailed: true),
            'Direct administrator permissions updated successfully'
        );
    }

    /**
     * DELETE /api/v1/admin/administrators/{id}
     * Safely delete administrator account. Soft-deletes user and revokes tokens.
     * Requires: admin.delete permission or Super Admin.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $actor = $request->user();
        if (! $actor->isSuperAdmin() && ! $this->authorization->can($actor, 'admin.delete')) {
            return $this->forbidden('You do not have permission to delete administrators.');
        }

        $admin = User::where('role', User::ROLE_ADMIN)->find($id);
        if (! $admin) {
            return $this->notFound('Administrator account not found');
        }

        // Cannot delete self
        if ($actor->id === $admin->id) {
            return $this->error('You cannot delete your own administrative account.', 422);
        }

        // Super administrator accounts are strictly protected and undeletable
        if ($admin->isSuperAdmin()) {
            return $this->forbidden('Super Administrator accounts are protected and cannot be deleted.');
        }

        // Ordinary admins cannot delete administrator accounts
        if (! $actor->isSuperAdmin()) {
            return $this->forbidden('Only Super Admin can delete administrator accounts.');
        }

        // Cannot delete if this is the only remaining admin in the system
        $totalAdmins = User::where('role', User::ROLE_ADMIN)->count();
        if ($totalAdmins <= 1) {
            return $this->error('Cannot delete the only remaining administrator account in the system.', 422);
        }

        DB::transaction(function () use ($admin, $actor) {
            $deletedAdminInfo = [
                'id'    => $admin->id,
                'name'  => $admin->name,
                'email' => $admin->email,
            ];

            // Detach roles and direct permissions
            $admin->rbacRoles()->detach();
            $admin->directPermissions()->detach();

            // Invalidate permissions cache and revoke tokens
            $this->authorization->invalidateUser($admin);
            $admin->tokens()->delete();

            // Clear active coupon ownership and bindings for the deleted admin
            \App\Models\Coupon::where('commission_owner_user_id', $admin->id)->update(['commission_owner_user_id' => null]);
            \App\Models\CouponAdminBinding::where('admin_user_id', $admin->id)->delete();
            \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($admin->id);

            // Reassign any inventory adjustments made by this admin to the actor to preserve audit history
            \App\Models\AdminInventoryAdjustment::where('admin_user_id', $admin->id)
                ->update(['admin_user_id' => $actor->id]);

            // Clear any pending password reset / invitation tokens, Sanctum tokens, and active sessions
            app(\App\Services\Auth\CustomerAccountResetService::class)->revokeAllAuthArtifacts($admin, $admin->email);

            // Log activity before force deletion
            ActivityLogger::log('admin.deleted', null, [
                'deleted_admin' => $deletedAdminInfo,
                'deleted_by'    => $actor->id,
            ]);

            // True permanent hard delete: removes user record completely and frees email for immediate reuse
            $admin->forceDelete();
        });

        return $this->success(null, 'Administrator account removed successfully');
    }

    // ──────────────────────────────────────────────────────────────────────────
    // Helpers
    // ──────────────────────────────────────────────────────────────────────────

    private function formatAdmin(User $admin, bool $detailed = false): array
    {
        $roles = $admin->rbacRoles ? $admin->rbacRoles->map(fn (Role $r) => [
            'id'        => $r->id,
            'name'      => $r->name,
            'slug'      => $r->slug,
            'is_system' => (bool) $r->is_system,
            'is_active' => (bool) $r->is_active,
        ])->values() : collect();

        $directPerms = ($admin->relationLoaded('directPermissions') ? $admin->directPermissions : $admin->directPermissions()->get())
            ->map(fn ($p) => [
                'id'     => (int) $p->id,
                'name'   => $p->name,
                'slug'   => $p->slug,
                'module' => $p->module,
            ])->values();

        $effectivePerms = $this->authorization->getPermissionSlugs($admin);

        $assignedCoupons = ($admin->relationLoaded('ownedCoupons') ? $admin->ownedCoupons : $admin->ownedCoupons()->get())
            ->map(fn ($c) => [
                'id'             => (int) $c->id,
                'code'           => $c->code,
                'discount_type'  => $c->discount_type,
                'discount_value' => (float) $c->discount_value,
                'is_active'      => (bool) $c->is_active,
            ])->values();

        $data = [
            'id'                          => $admin->id,
            'name'                        => $admin->name,
            'email'                       => $admin->email,
            'role'                        => $admin->role,
            'status'                      => $admin->status ?? 'active',
            'access_level'                => $admin->access_level ?? ($admin->is_super_admin ? 'super_admin' : 'admin'),
            'is_super_admin'              => (bool) $admin->is_super_admin,
            'phone'                       => $admin->phone,
            'company_name'                => $admin->company_name,
            'avatar_url'                  => $admin->avatar_url,
            'is_demo'                     => (bool) $admin->is_demo,
            'roles'                       => $roles,
            'role_count'                  => $roles->count(),
            'direct_permissions'          => $directPerms,
            'direct_permissions_count'    => $directPerms->count(),
            'effective_permissions_count' => count($effectivePerms),
            'assigned_coupons'            => $assignedCoupons,
            'assigned_coupons_count'      => $assignedCoupons->count(),
            'invitation_status'           => $admin->invitation_status,
            'invitation_sent_at'          => $admin->invitation_sent_at?->toISOString(),
            'password_change_required'    => (bool) $admin->password_change_required,
            'created_at'                  => $admin->created_at?->toISOString(),
            'updated_at'                  => $admin->updated_at?->toISOString(),
        ];

        if ($detailed) {
            $data['effective_permissions'] = $effectivePerms;
        }

        return $data;
    }
}
