<?php

namespace App\Services\Coupon;

use App\Models\Coupon;
use App\Models\CouponAdminBinding;
use App\Models\CouponOwnershipHistory;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CouponAdminBindingService
{
    /**
     * Resolve the list of coupon IDs bound to the given administrator.
     * Merges both canonical ownership (commission_owner_user_id) and binding records.
     *
     * @param User $adminUser
     * @return int[]
     */
    public function getBoundCouponIds(User $adminUser): array
    {
        if (!$adminUser->isAdmin()) {
            return [];
        }

        $ownerCouponIds = Coupon::where('commission_owner_user_id', $adminUser->id)
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $bindingCouponIds = CouponAdminBinding::where('admin_user_id', $adminUser->id)
            ->pluck('coupon_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        return array_values(array_unique(array_merge($ownerCouponIds, $bindingCouponIds)));
    }

    /**
     * Retrieve all Coupon entities bound to the given administrator.
     * Queries fresh from database to avoid stale Eloquent relation cache.
     */
    public function getBoundCoupons(User $adminUser): Collection
    {
        if (!$adminUser->isAdmin()) {
            return new Collection();
        }

        $couponIds = $this->getBoundCouponIds($adminUser);
        if (empty($couponIds)) {
            return new Collection();
        }

        return Coupon::whereIn('id', $couponIds)->orderBy('code')->get();
    }

    /**
     * List all coupon-to-admin bindings with search and filtering.
     * Enforces strict scoping: non-superadmin viewers only see their own bindings.
     */
    public function listBindings(?string $search = null, ?int $adminId = null, ?int $couponId = null, ?User $viewer = null): Collection
    {
        $query = CouponAdminBinding::with([
            'coupon:id,code,discount_type,discount_value,min_spend,max_discount,is_active,expires_at,usage_count,commission_owner_user_id',
            'adminUser:id,name,email,role,status',
            'creator:id,name,email',
        ]);

        if ($viewer !== null && !$viewer->isSuperAdmin()) {
            $query->where('admin_user_id', $viewer->id);
        } elseif ($adminId) {
            $query->where('admin_user_id', $adminId);
        }

        if ($couponId) {
            $query->where('coupon_id', $couponId);
        }

        if (!empty($search)) {
            $term = trim($search);
            $query->where(function ($q) use ($term) {
                $q->whereHas('coupon', function ($cq) use ($term) {
                    $cq->where('code', 'ilike', "%{$term}%");
                })->orWhereHas('adminUser', function ($uq) use ($term) {
                    $uq->where('name', 'ilike', "%{$term}%")
                       ->orWhere('email', 'ilike', "%{$term}%");
                });
            });
        }

        return $query->orderBy('created_at', 'desc')->get();
    }

    /**
     * Bind a coupon to an administrator with full eligibility and integrity checks.
     * Enforces the 1:1 single-owner model and records ownership audit history.
     *
     * @throws ValidationException
     */
    public function bind(int $couponId, int $adminUserId, ?User $actor = null, bool $isCommissionOwner = false): CouponAdminBinding
    {
        // 1. Verify administrator existence and eligibility
        $admin = User::find($adminUserId);
        if (!$admin) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'The selected user does not exist.',
            ]);
        }

        if (!$admin->isAdmin()) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'The selected user is not an administrator. Customers cannot be bound to coupons.',
            ]);
        }

        if (!$admin->isActiveAdmin()) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'The administrator account is inactive or suspended.',
            ]);
        }

        // 2. Verify coupon existence
        $coupon = Coupon::find($couponId);
        if (!$coupon) {
            throw ValidationException::withMessages([
                'coupon_id' => 'The selected coupon does not exist.',
            ]);
        }

        // 3. Check for existing binding on this coupon (enforcing single-owner model)
        $existingBinding = CouponAdminBinding::where('coupon_id', $couponId)->first();

        if ($existingBinding) {
            if ((int) $existingBinding->admin_user_id === $adminUserId) {
                throw ValidationException::withMessages([
                    'coupon_id' => "Administrator '{$admin->name}' is already bound to coupon '{$coupon->code}'.",
                ]);
            }

            // Transfer binding to the new administrator (requires Super Admin)
            if ($actor && !$actor->isSuperAdmin()) {
                throw ValidationException::withMessages([
                    'admin_user_id' => 'Only Super Administrators can transfer coupon ownership to another administrator.',
                ]);
            }

            return DB::transaction(function () use ($existingBinding, $coupon, $admin, $adminUserId, $actor, $isCommissionOwner) {
                $previousOwnerId = (int) $existingBinding->admin_user_id;

                $existingBinding->update([
                    'admin_user_id' => $adminUserId,
                    'created_by'    => $actor?->id,
                ]);

                if ($isCommissionOwner || (int) $coupon->commission_owner_user_id === $previousOwnerId) {
                    $coupon->commission_owner_user_id = $adminUserId;
                    $coupon->save();
                }

                CouponOwnershipHistory::create([
                    'coupon_id'              => $coupon->id,
                    'previous_owner_user_id' => $previousOwnerId,
                    'new_owner_user_id'      => $adminUserId,
                    'changed_by_user_id'     => $actor?->id,
                    'reason'                 => 'Administrator reassigned via binding update',
                ]);

                \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($previousOwnerId);
                \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($adminUserId);
                \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

                ActivityLogger::log('coupon.bound_to_admin', $existingBinding, [
                    'coupon_id'           => $coupon->id,
                    'coupon_code'         => $coupon->code,
                    'previous_admin_id'   => $previousOwnerId,
                    'admin_user_id'       => $admin->id,
                    'admin_name'          => $admin->name,
                    'admin_email'         => $admin->email,
                    'is_commission_owner' => $isCommissionOwner,
                ], $actor);

                return $existingBinding->fresh(['coupon', 'adminUser', 'creator']);
            });
        }

        // 4. Create the initial binding record
        return DB::transaction(function () use ($coupon, $admin, $adminUserId, $actor, $isCommissionOwner) {
            $binding = CouponAdminBinding::create([
                'coupon_id'     => $coupon->id,
                'admin_user_id' => $adminUserId,
                'created_by'    => $actor?->id,
            ]);

            // If designated or no owner set, set as authoritative commission owner
            if ($isCommissionOwner) {
                $coupon->commission_owner_user_id = $adminUserId;
                $coupon->save();

                CouponOwnershipHistory::create([
                    'coupon_id'              => $coupon->id,
                    'previous_owner_user_id' => null,
                    'new_owner_user_id'      => $adminUserId,
                    'changed_by_user_id'     => $actor?->id,
                    'reason'                 => 'Initial administrator assignment',
                ]);
            }

            // Invalidate coupon sales cache immediately
            \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($adminUserId);
            \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

            // Record immutable audit log
            ActivityLogger::log('coupon.bound_to_admin', $binding, [
                'coupon_id'           => $coupon->id,
                'coupon_code'         => $coupon->code,
                'admin_user_id'       => $admin->id,
                'admin_name'          => $admin->name,
                'admin_email'         => $admin->email,
                'is_commission_owner' => $isCommissionOwner,
            ], $actor);

            return $binding->fresh(['coupon', 'adminUser', 'creator']);
        });
    }

    /**
     * Designate the authoritative commission owner for a coupon.
     * Enforces mandatory assignment: null unassignment is strictly forbidden.
     *
     * @throws ValidationException
     */
    public function setCommissionOwner(int $couponId, ?int $adminUserId, ?User $actor = null): Coupon
    {
        $coupon = Coupon::findOrFail($couponId);

        if ($adminUserId === null) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'Every coupon must have an assigned administrator. Unassigning is not permitted.',
            ]);
        }

        if ($actor && !$actor->isSuperAdmin()) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'Only Super Administrators can reassign coupon ownership.',
            ]);
        }

        $admin = User::find($adminUserId);
        if (!$admin) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'The selected user does not exist.',
            ]);
        }

        if (!$admin->isAdmin() || !$admin->isActiveAdmin()) {
            throw ValidationException::withMessages([
                'admin_user_id' => 'The designated commission owner must be an active administrator.',
            ]);
        }

        return DB::transaction(function () use ($coupon, $couponId, $admin, $adminUserId, $actor) {
            $previousOwnerId = $coupon->commission_owner_user_id ? (int) $coupon->commission_owner_user_id : null;

            $coupon->commission_owner_user_id = $adminUserId;
            $coupon->save();

            // Sync the single binding in coupon_admin_bindings
            CouponAdminBinding::updateOrCreate(
                ['coupon_id' => $couponId],
                [
                    'admin_user_id' => $adminUserId,
                    'created_by'    => $actor?->id,
                ]
            );

            // Record ownership transition history if owner changed
            if ($previousOwnerId !== $adminUserId) {
                CouponOwnershipHistory::create([
                    'coupon_id'              => $coupon->id,
                    'previous_owner_user_id' => $previousOwnerId,
                    'new_owner_user_id'      => $adminUserId,
                    'changed_by_user_id'     => $actor?->id,
                    'reason'                 => 'Commission owner reassignment',
                ]);
            }

            if ($previousOwnerId) {
                \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($previousOwnerId);
            }
            \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($adminUserId);
            \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

            ActivityLogger::log('coupon.commission_owner_updated', $coupon, [
                'coupon_id'                => $coupon->id,
                'coupon_code'              => $coupon->code,
                'previous_owner_user_id'   => $previousOwnerId,
                'commission_owner_user_id' => $adminUserId,
                'admin_name'               => $admin->name,
            ], $actor);

            return $coupon->fresh(['commissionOwner:id,name,email', 'admins:id,name,email']);
        });
    }

    /**
     * Unbind a coupon from an administrator.
     * Safe deletion: only removes the binding, never deletes the coupon, user, or orders.
     */
    public function unbind(int $bindingId, ?User $actor = null): bool
    {
        $binding = CouponAdminBinding::with(['coupon', 'adminUser'])->findOrFail($bindingId);
        $adminUserId = (int) $binding->admin_user_id;

        // Prevent unbinding if this admin is the designated commission owner
        if ($binding->coupon && (int) $binding->coupon->commission_owner_user_id === $adminUserId) {
            throw ValidationException::withMessages([
                'admin_user_id' => "Cannot unbind administrator '{$binding->adminUser?->name}' because they are the designated commission owner for coupon '{$binding->coupon->code}'. Please reassign or clear the commission owner before removing this binding.",
            ]);
        }

        // Record audit log before removal
        ActivityLogger::log('coupon.unbound_from_admin', $binding, [
            'coupon_id'     => $binding->coupon_id,
            'coupon_code'   => $binding->coupon?->code,
            'admin_user_id' => $binding->admin_user_id,
            'admin_name'    => $binding->adminUser?->name,
            'admin_email'   => $binding->adminUser?->email,
        ], $actor);

        $binding->delete();

        // Invalidate coupon sales cache immediately
        \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($adminUserId);
        \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

        return true;
    }
}
