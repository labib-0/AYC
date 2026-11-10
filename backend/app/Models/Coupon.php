<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Coupon extends Model
{
    use HasFactory;

    public const TYPE_PERCENTAGE = 'percentage';
    public const TYPE_FLAT = 'flat';
    public const TYPE_FIXED = 'fixed';

    public const COMMISSION_TYPE_FLAT = 'flat';
    public const COMMISSION_TYPE_PER_PIECE = 'per_piece';
    public const COMMISSION_TYPE_PERCENTAGE = 'percentage';

    protected $fillable = [
        'code',
        'discount_type',
        'discount_value',
        'min_spend',
        'max_discount',
        'manager_commission_type',
        'manager_commission_value',
        'commission_owner_user_id',
        'usage_limit',
        'usage_count',
        'starts_at',
        'expires_at',
        'is_active',
    ];

    protected $casts = [
        'discount_value' => 'decimal:2',
        'min_spend' => 'decimal:2',
        'max_discount' => 'decimal:2',
        'manager_commission_value' => 'decimal:4',
        'commission_owner_user_id' => 'integer',
        'usage_limit' => 'integer',
        'usage_count' => 'integer',
        'starts_at' => 'datetime',
        'expires_at' => 'datetime',
        'is_active' => 'boolean',
    ];

    protected $appends = [
        'assigned_admin_user_id',
    ];

    public function getAssignedAdminUserIdAttribute(): ?int
    {
        return $this->commission_owner_user_id !== null ? (int) $this->commission_owner_user_id : null;
    }

    public function setAssignedAdminUserIdAttribute($value): void
    {
        $this->attributes['commission_owner_user_id'] = $value !== null ? (int) $value : null;
    }

    public function isOwnedBy(User|int $user): bool
    {
        $userId = $user instanceof User ? (int) $user->id : (int) $user;
        return $this->commission_owner_user_id !== null && (int) $this->commission_owner_user_id === $userId;
    }

    /**
     * Scope query to only coupons accessible by the given administrator.
     * Super Admin sees all coupons; normal admins strictly see only their own assigned coupons.
     */
    public function scopeAccessibleBy(Builder $query, User $user): Builder
    {
        if ($user->isSuperAdmin()) {
            return $query;
        }

        return $query->where('commission_owner_user_id', $user->id);
    }

    /**
     * Scope query to coupons owned by the specified administrator.
     */
    public function scopeOwnedBy(Builder $query, User|int $user): Builder
    {
        $userId = $user instanceof User ? (int) $user->id : (int) $user;
        return $query->where('commission_owner_user_id', $userId);
    }

    public function isValid(): bool
    {
        if (!$this->is_active) return false;
        if ($this->usage_limit && $this->usage_count >= $this->usage_limit) return false;
        if ($this->starts_at && now()->lt($this->starts_at)) return false;
        if ($this->expires_at && now()->gt($this->expires_at)) return false;
        return true;
    }

    /**
     * Admin bindings associated with this coupon.
     */
    public function adminBindings(): HasMany
    {
        return $this->hasMany(CouponAdminBinding::class, 'coupon_id');
    }

    /**
     * The single authoritative admin binding for this coupon.
     */
    public function adminBinding(): HasOne
    {
        return $this->hasOne(CouponAdminBinding::class, 'coupon_id');
    }

    /**
     * The designated assigned administrator for this coupon.
     */
    public function assignedAdmin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'commission_owner_user_id');
    }

    /**
     * The designated commission owner for this coupon (alias for assignedAdmin).
     */
    public function commissionOwner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'commission_owner_user_id');
    }

    /**
     * Immutable ownership transfer histories.
     */
    public function ownershipHistories(): HasMany
    {
        return $this->hasMany(CouponOwnershipHistory::class, 'coupon_id')->orderBy('created_at', 'desc');
    }

    /**
     * Administrators bound to this coupon.
     */
    public function admins(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'coupon_admin_bindings', 'coupon_id', 'admin_user_id')
            ->withPivot('created_by')
            ->withTimestamps();
    }

    /**
     * Orders placed using this coupon.
     */
    public function orders(): HasMany
    {
        return $this->hasMany(Order::class, 'coupon_id');
    }

    /**
     * Accessor ensuring backwards-compatible 2-decimal string formatting for standard rates (e.g. 10.00)
     * while preserving 4-decimal precision for fractional rates (e.g. 0.0010).
     */
    protected function managerCommissionValue(): Attribute
    {
        return Attribute::make(
            get: function ($value) {
                if ($value === null) {
                    return null;
                }
                $floatVal = (float) $value;
                $valStr = (string) $value;
                $parts = explode('.', $valStr);
                if (isset($parts[1]) && strlen(rtrim($parts[1], '0')) > 2) {
                    return number_format($floatVal, 4, '.', '');
                }
                return number_format($floatVal, 2, '.', '');
            }
        );
    }
}
