<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Coupon extends Model
{
    use HasFactory;

    public const TYPE_PERCENTAGE = 'percentage';
    public const TYPE_FLAT = 'flat';
    public const TYPE_FIXED = 'fixed';

    public const COMMISSION_TYPE_PERCENTAGE = 'percentage';
    public const COMMISSION_TYPE_FLAT = 'flat';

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
        'manager_commission_value' => 'decimal:2',
        'commission_owner_user_id' => 'integer',
        'usage_limit' => 'integer',
        'usage_count' => 'integer',
        'starts_at' => 'datetime',
        'expires_at' => 'datetime',
        'is_active' => 'boolean',
    ];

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
     * The designated commission owner for this coupon.
     */
    public function commissionOwner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'commission_owner_user_id');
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
}
