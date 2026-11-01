<?php

namespace App\Services\Coupon;

use App\Models\Coupon;
use App\Models\CouponAdminBinding;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

class CouponAdminBindingService
{
    /**
     * Resolve the list of coupon IDs bound to the given administrator.
     *
     * @param User $adminUser
     * @return int[]
     */
    public function getBoundCouponIds(User $adminUser): array
    {
        if (!$adminUser->isAdmin()) {
            return [];
        }

        return CouponAdminBinding::where('admin_user_id', $adminUser->id)
            ->pluck('coupon_id')
            ->map(fn ($id) => (int) $id)
            ->all();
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
     */
    public function listBindings(?string $search = null, ?int $adminId = null, ?int $couponId = null): Collection
    {
        $query = CouponAdminBinding::with([
            'coupon:id,code,discount_type,discount_value,min_spend,max_discount,is_active,expires_at,usage_count',
            'adminUser:id,name,email,role,status',
            'creator:id,name,email',
        ]);

        if ($adminId) {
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

        // 3. Prevent duplicate bindings
        $alreadyBound = CouponAdminBinding::where('coupon_id', $couponId)
            ->where('admin_user_id', $adminUserId)
            ->exists();

        if ($alreadyBound) {
            throw ValidationException::withMessages([
                'coupon_id' => "Administrator '{$admin->name}' is already bound to coupon '{$coupon->code}'.",
            ]);
        }

        // 4. Create the binding record
        $binding = CouponAdminBinding::create([
            'coupon_id'     => $couponId,
            'admin_user_id' => $adminUserId,
            'created_by'    => $actor?->id,
        ]);

        // 5. If requested, designate as authoritative commission owner
        if ($isCommissionOwner) {
            $coupon->commission_owner_user_id = $adminUserId;
            $coupon->save();
        }

        // 6. Invalidate coupon sales cache immediately
        \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($adminUserId);
        \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

        // 7. Record immutable audit log
        ActivityLogger::log('coupon.bound_to_admin', $binding, [
            'coupon_id'           => $coupon->id,
            'coupon_code'         => $coupon->code,
            'admin_user_id'       => $admin->id,
            'admin_name'          => $admin->name,
            'admin_email'         => $admin->email,
            'is_commission_owner' => $isCommissionOwner,
        ], $actor);

        return $binding->fresh(['coupon', 'adminUser', 'creator']);
    }

    /**
     * Designate or clear the authoritative commission owner for a coupon.
     * Enforces the invariant that any designated owner must be an active admin already bound to the coupon.
     *
     * @throws ValidationException
     */
    public function setCommissionOwner(int $couponId, ?int $adminUserId, ?User $actor = null): Coupon
    {
        $coupon = Coupon::findOrFail($couponId);

        if ($adminUserId === null) {
            $coupon->commission_owner_user_id = null;
            $coupon->save();

            \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

            ActivityLogger::log('coupon.commission_owner_cleared', $coupon, [
                'coupon_id' => $coupon->id,
                'coupon_code' => $coupon->code,
            ], $actor);

            return $coupon->fresh(['commissionOwner:id,name,email', 'admins:id,name,email']);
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

        $isBound = CouponAdminBinding::where('coupon_id', $couponId)
            ->where('admin_user_id', $adminUserId)
            ->exists();

        if (!$isBound) {
            throw ValidationException::withMessages([
                'admin_user_id' => "Administrator '{$admin->name}' must be bound to coupon '{$coupon->code}' before being designated as the commission owner.",
            ]);
        }

        $coupon->commission_owner_user_id = $adminUserId;
        $coupon->save();

        \App\Services\Cache\CouponSalesCacheService::invalidateForBinding($adminUserId);
        \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();

        ActivityLogger::log('coupon.commission_owner_updated', $coupon, [
            'coupon_id' => $coupon->id,
            'coupon_code' => $coupon->code,
            'commission_owner_user_id' => $adminUserId,
            'admin_name' => $admin->name,
        ], $actor);

        return $coupon->fresh(['commissionOwner:id,name,email', 'admins:id,name,email']);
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
