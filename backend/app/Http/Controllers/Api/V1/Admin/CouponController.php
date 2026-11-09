<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Models\Coupon;
use App\Services\Audit\ActivityLogger;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CouponController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}

    /**
     * GET /api/v1/admin/coupons
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'coupon.view')) {
            return $this->forbidden("Forbidden: you do not have the 'coupon.view' permission.");
        }

        $query = Coupon::query();

        // Scope to user's assigned coupons unless Super Admin
        if ($user) {
            $query->accessibleBy($user);
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where('code', 'ilike', "%{$search}%");
        }

        if ($request->filled('status')) {
            if ($request->input('status') === 'active') {
                $query->where('is_active', true);
            } elseif ($request->input('status') === 'inactive') {
                $query->where('is_active', false);
            }
        }

        $coupons = $query->with([
            'commissionOwner:id,name,email',
            'admins:id,name,email',
            'ownershipHistories.previousOwner:id,name',
            'ownershipHistories.newOwner:id,name',
        ])
            ->orderBy('created_at', 'desc')
            ->get();

        return $this->success($coupons, 'Coupons retrieved');
    }

    /**
     * POST /api/v1/admin/coupons
     */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'coupon.create')) {
            return $this->forbidden("Forbidden: you do not have the 'coupon.create' permission.");
        }

        if ($request->has('code') && is_string($request->input('code'))) {
            $request->merge(['code' => strtoupper(trim($request->input('code')))]);
        }

        // Accept either commission_owner_user_id or assigned_admin_user_id
        if ($request->has('assigned_admin_user_id') && !$request->has('commission_owner_user_id')) {
            $request->merge(['commission_owner_user_id' => $request->input('assigned_admin_user_id')]);
        }

        $validated = $request->validate([
            'code' => ['required', 'string', 'max:50', Rule::unique('coupons', 'code')],
            'discount_type' => ['required', 'string', 'in:percentage,flat,fixed,fixed_amount'],
            'discount_value' => ['required', 'numeric', 'gt:0'],
            'min_spend' => ['nullable', 'numeric', 'min:0'],
            'max_discount' => ['nullable', 'numeric', 'min:0'],
            'manager_commission_type' => ['required', 'string', 'in:flat,per_piece'],
            'manager_commission_value' => ['required', 'numeric', 'gt:0'],
            'commission_owner_user_id' => ['required', 'integer', 'exists:users,id'],
            'usage_limit' => ['nullable', 'integer', 'min:1'],
            'starts_at' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'is_active' => ['nullable', 'boolean'],
        ], [
            'manager_commission_type.in' => 'The manager commission type must be either flat or per_piece. Percentage-based manager commission is no longer permitted.',
            'commission_owner_user_id.required' => 'An assigned coupon administrator is required.',
        ]);

        $validated['code'] = strtoupper(trim($validated['code']));

        // Canonical discount types: percentage or flat
        if (in_array($validated['discount_type'], ['fixed', 'fixed_amount', 'flat'], true)) {
            $validated['discount_type'] = 'flat';
            $validated['max_discount'] = null; // Cap only applies to percentage
        }

        $owner = \App\Models\User::find($validated['commission_owner_user_id']);
        if (!$owner || !$owner->isAdmin() || !$owner->isActiveAdmin()) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'commission_owner_user_id' => 'The assigned coupon administrator must be an active administrator.',
            ]);
        }

        // Non-super-admins can only assign coupons to themselves
        if ($user && !$user->isSuperAdmin() && (int) $owner->id !== (int) $user->id) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'commission_owner_user_id' => 'You can only assign coupons to yourself. Only Super Administrators can assign coupons to other administrators.',
            ]);
        }

        // Atomic transaction: Create coupon + 1:1 binding + initial ownership history
        $coupon = \Illuminate\Support\Facades\DB::transaction(function () use ($validated, $owner, $user) {
            $coupon = Coupon::create($validated);

            \App\Models\CouponAdminBinding::create([
                'coupon_id'     => $coupon->id,
                'admin_user_id' => $owner->id,
                'created_by'    => $user?->id,
            ]);

            \App\Models\CouponOwnershipHistory::create([
                'coupon_id'              => $coupon->id,
                'previous_owner_user_id' => null,
                'new_owner_user_id'      => $owner->id,
                'changed_by_user_id'     => $user?->id,
                'reason'                 => 'Initial coupon administrator assignment',
            ]);

            return $coupon;
        });

        $coupon->load([
            'commissionOwner:id,name,email',
            'admins:id,name,email',
            'ownershipHistories.previousOwner:id,name',
            'ownershipHistories.newOwner:id,name',
        ]);

        \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($owner->id);
        \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

        ActivityLogger::log('coupon.created', $coupon, [
            'code' => $coupon->code,
            'discount_type' => $coupon->discount_type,
            'discount_value' => $coupon->discount_value,
            'manager_commission_type' => $coupon->manager_commission_type,
            'manager_commission_value' => $coupon->manager_commission_value,
            'commission_owner_user_id' => $coupon->commission_owner_user_id,
        ], $user);

        return $this->success($coupon, 'Coupon created successfully', 201);
    }

    /**
     * GET /api/v1/admin/coupons/{id}
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'coupon.view')) {
            return $this->forbidden("Forbidden: you do not have the 'coupon.view' permission.");
        }

        $query = Coupon::query();
        if ($user) {
            $query->accessibleBy($user);
        }

        $coupon = $query->with([
            'commissionOwner:id,name,email',
            'admins:id,name,email',
            'ownershipHistories.previousOwner:id,name',
            'ownershipHistories.newOwner:id,name',
            'ownershipHistories.changedBy:id,name',
        ])->findOrFail($id);

        return $this->success($coupon, 'Coupon retrieved');
    }

    /**
     * PUT /api/v1/admin/coupons/{id}
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'coupon.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'coupon.edit' permission.");
        }

        $query = Coupon::query();
        if ($user) {
            $query->accessibleBy($user);
        }

        $coupon = $query->findOrFail($id);

        if ($request->has('code') && is_string($request->input('code'))) {
            $request->merge(['code' => strtoupper(trim($request->input('code')))]);
        }

        // Accept either commission_owner_user_id or assigned_admin_user_id
        if ($request->has('assigned_admin_user_id') && !$request->has('commission_owner_user_id')) {
            $request->merge(['commission_owner_user_id' => $request->input('assigned_admin_user_id')]);
        }

        // Require explicit conversion from legacy percentage commission before saving
        if ($coupon->manager_commission_type === Coupon::COMMISSION_TYPE_PERCENTAGE) {
            $newType = $request->input('manager_commission_type');
            if (!$newType || !in_array($newType, [Coupon::COMMISSION_TYPE_FLAT, Coupon::COMMISSION_TYPE_PER_PIECE], true)) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'manager_commission_type' => 'This coupon has a legacy percentage-based commission. You must explicitly convert it to either "flat" or "per_piece" before saving.',
                ]);
            }

            // Reject conversion if the new commission amount is missing, empty, zero, or negative
            if (!$request->has('manager_commission_value') || $request->input('manager_commission_value') === null || trim((string) $request->input('manager_commission_value')) === '') {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'manager_commission_value' => 'An explicitly entered positive commission amount is required when converting a legacy percentage coupon.',
                ]);
            }

            $newValue = $request->input('manager_commission_value');
            if (!is_numeric($newValue) || (float) $newValue <= 0) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'manager_commission_value' => 'The commission amount must be a positive number greater than zero when converting a legacy percentage coupon.',
                ]);
            }
        }

        $validated = $request->validate([
            'code' => ['sometimes', 'string', 'max:50', Rule::unique('coupons', 'code')->ignore($coupon->id)],
            'discount_type' => ['sometimes', 'string', 'in:percentage,flat,fixed,fixed_amount'],
            'discount_value' => ['sometimes', 'numeric', 'gt:0'],
            'min_spend' => ['nullable', 'numeric', 'min:0'],
            'max_discount' => ['nullable', 'numeric', 'min:0'],
            'manager_commission_type' => ['sometimes', 'nullable', 'string', 'in:flat,per_piece'],
            'manager_commission_value' => ['sometimes', 'nullable', 'numeric', 'gt:0'],
            'commission_owner_user_id' => ['sometimes', 'required', 'integer', 'exists:users,id'],
            'usage_limit' => ['nullable', 'integer', 'min:1'],
            'starts_at' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date'],
            'is_active' => ['sometimes', 'boolean'],
        ], [
            'manager_commission_type.in' => 'The manager commission type must be either flat or per_piece. Percentage-based manager commission is no longer permitted.',
            'commission_owner_user_id.required' => 'An assigned coupon administrator is required. Unassigning is not permitted.',
        ]);

        if (isset($validated['code'])) {
            $validated['code'] = strtoupper(trim($validated['code']));
        }

        // Canonical discount types: percentage or flat
        if (isset($validated['discount_type']) && in_array($validated['discount_type'], ['fixed', 'fixed_amount', 'flat'], true)) {
            $validated['discount_type'] = 'flat';
            $validated['max_discount'] = null; // Cap only applies to percentage
        }

        if (array_key_exists('is_active', $validated) && $validated['is_active'] !== $coupon->is_active) {
            if ($validated['is_active'] && !$this->authorization->can($user, 'coupon.activate')) {
                return $this->forbidden("Forbidden: you do not have the 'coupon.activate' permission to activate coupons.");
            }
            if (!$validated['is_active'] && !$this->authorization->can($user, 'coupon.deactivate')) {
                return $this->forbidden("Forbidden: you do not have the 'coupon.deactivate' permission to deactivate coupons.");
            }
        }

        // Check if ownership is being changed
        $previousOwnerId = $coupon->commission_owner_user_id ? (int) $coupon->commission_owner_user_id : null;
        $ownerChanged = false;

        if (array_key_exists('commission_owner_user_id', $validated)) {
            $newOwnerId = (int) $validated['commission_owner_user_id'];
            if ($previousOwnerId !== $newOwnerId) {
                // Reassigning owner requires Super Admin
                if ($user && !$user->isSuperAdmin()) {
                    return $this->forbidden("Forbidden: only Super Administrators can reassign coupon ownership.");
                }

                $newOwner = \App\Models\User::find($newOwnerId);
                if (!$newOwner || !$newOwner->isAdmin() || !$newOwner->isActiveAdmin()) {
                    throw \Illuminate\Validation\ValidationException::withMessages([
                        'commission_owner_user_id' => 'The assigned administrator must be an active administrator.',
                    ]);
                }

                $ownerChanged = true;
            }
        }

        \Illuminate\Support\Facades\DB::transaction(function () use ($coupon, $validated, $ownerChanged, $previousOwnerId, $user) {
            $coupon->update($validated);

            if ($ownerChanged) {
                $newOwnerId = (int) $validated['commission_owner_user_id'];

                // Enforce single 1:1 binding
                \App\Models\CouponAdminBinding::updateOrCreate(
                    ['coupon_id' => $coupon->id],
                    [
                        'admin_user_id' => $newOwnerId,
                        'created_by'    => $user?->id,
                    ]
                );

                \App\Models\CouponOwnershipHistory::create([
                    'coupon_id'              => $coupon->id,
                    'previous_owner_user_id' => $previousOwnerId,
                    'new_owner_user_id'      => $newOwnerId,
                    'changed_by_user_id'     => $user?->id,
                    'reason'                 => 'Administrator reassigned by Super Admin',
                ]);

                if ($previousOwnerId) {
                    \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($previousOwnerId);
                }
                \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($newOwnerId);
            }
        });

        $coupon->load([
            'commissionOwner:id,name,email',
            'admins:id,name,email',
            'ownershipHistories.previousOwner:id,name',
            'ownershipHistories.newOwner:id,name',
            'ownershipHistories.changedBy:id,name',
        ]);

        \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

        ActivityLogger::log('coupon.updated', $coupon, [
            'code' => $coupon->code,
            'updated_fields' => array_keys($validated),
            'owner_changed' => $ownerChanged,
        ], $user);

        return $this->success($coupon, 'Coupon updated successfully');
    }

    /**
     * DELETE /api/v1/admin/coupons/{id}
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'coupon.delete')) {
            return $this->forbidden("Forbidden: you do not have the 'coupon.delete' permission.");
        }

        $query = Coupon::query();
        if ($user) {
            $query->accessibleBy($user);
        }

        $coupon = $query->findOrFail($id);

        ActivityLogger::log('coupon.deleted', $coupon, [
            'code' => $coupon->code,
        ], $user);

        $coupon->delete();

        \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

        return $this->success(null, 'Coupon deleted successfully');
    }
}
