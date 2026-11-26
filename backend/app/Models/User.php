<?php

namespace App\Models;

use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'google_id',
        'email_verified_at',
        'password',
        'role',
        'status',
        'access_level',
        'permissions',
        'is_super_admin',
        'phone',
        'company_name',
        'tax_id',
        'b2b_approval_status',
        'b2b_payment_terms',
        'avatar_url',
        'is_demo',
        'password_change_required',
        'invitation_status',
        'invitation_sent_at',
        'invitation_error',
    ];



    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_demo' => 'boolean',
            'is_super_admin' => 'boolean',
            'password_change_required' => 'boolean',
            'invitation_sent_at' => 'datetime',
            'permissions' => 'array',
        ];
    }

    public const ROLE_CUSTOMER = 'customer';
    public const ROLE_ADMIN = 'admin';

    public const ROLES = [
        self::ROLE_CUSTOMER,
        self::ROLE_ADMIN,
    ];

    public function isAdmin(): bool
    {
        return $this->role === self::ROLE_ADMIN;
    }

    /**
     * Super Admin has unrestricted administrative authority.
     * Authoritative at the database level — no frontend flag or email check.
     */
    public function isSuperAdmin(): bool
    {
        return $this->isAdmin() && (bool) $this->is_super_admin;
    }

    /**
     * Whether the user is an active (not disabled) administrator.
     */
    public function isActiveAdmin(): bool
    {
        return $this->isAdmin() && ($this->status ?? 'active') === 'active';
    }

    /**
     * Whether the user is required to change their temporary password upon next login.
     */
    public function requiresPasswordChange(): bool
    {
        return (bool) $this->password_change_required;
    }

    /**
     * Whether the user's administrative onboarding invitation is currently pending.
     */
    public function isInvitationPending(): bool
    {
        return $this->invitation_status === 'pending' || $this->status === 'pending_activation';
    }

    /**
     * Whether the user's administrative onboarding invitation has been completed.
     */
    public function isInvitationCompleted(): bool
    {
        return $this->invitation_status === 'completed';
    }

    public function isCustomer(): bool
    {
        return $this->role === self::ROLE_CUSTOMER;
    }

    /**
     * Consistently normalize an email identity (trimmed + lowercased).
     */
    public static function normalizeEmail(?string $email): ?string
    {
        if ($email === null) {
            return null;
        }

        return strtolower(trim($email));
    }

    /**
     * Check whether an email is a non-routable archival tombstone released during customer reset.
     */
    public static function isArchivedTombstoneEmail(?string $email): bool
    {
        $normalized = self::normalizeEmail($email);

        return $normalized !== null && str_ends_with($normalized, '@archived.invalid');
    }

    /**
     * Normalize email automatically whenever assigned on the model.
     */
    protected function email(): Attribute
    {
        return Attribute::make(
            set: fn (?string $value) => self::normalizeEmail($value),
        );
    }

    /**
     * Query scope for active, normalized case-insensitive email lookup.
     */
    public function scopeWhereNormalizedEmail(Builder $query, ?string $email): Builder
    {
        $normalized = self::normalizeEmail($email);
        if ($normalized === null || $normalized === '') {
            return $query->whereRaw('1 = 0');
        }

        return $query->whereNotNull('email')
            ->whereRaw('LOWER(email) = ?', [$normalized]);
    }

    /**
     * Check if customer holds a synthetic placeholder email (e.g., from quick in-person POS counter registration).
     */
    public function isSyntheticEmail(): bool
    {
        return str_ends_with(strtolower($this->email ?? ''), '@ayaan.local');
    }

    /**
     * Route notifications for mail. Suppresses all outbound email notifications to synthetic addresses.
     */
    public function routeNotificationForMail($notification = null): ?string
    {
        if ($this->isSyntheticEmail()) {
            return null;
        }
        return $this->email;
    }

    public function isApprovedB2b(): bool
    {
        return $this->isCustomer() && $this->b2b_approval_status === 'approved';
    }

    public function hasPaymentTerms(string $term = 'net_30'): bool
    {
        if (!$this->isApprovedB2b()) {
            return false;
        }

        if (empty($this->b2b_payment_terms) || $this->b2b_payment_terms === 'none') {
            return false;
        }

        return $this->b2b_payment_terms === $term || $this->b2b_payment_terms === 'net_60' || $term === 'terms';
    }


    // ── RBAC Relationships ────────────────────────────────────────────────

    /**
     * RBAC roles assigned to this admin (via admin_roles pivot).
     * Only meaningful for users with role = admin.
     */
    public function rbacRoles(): BelongsToMany
    {
        return $this->belongsToMany(Role::class, 'admin_roles', 'user_id', 'role_id')
            ->withPivot('assigned_by', 'assigned_at')
            ->withTimestamps();
    }

    /**
     * Direct individual permissions granted to this admin (via admin_permissions pivot).
     * Only meaningful for users with role = admin.
     */
    public function directPermissions(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class, 'admin_permissions', 'user_id', 'permission_id')
            ->withPivot('assigned_by', 'assigned_at')
            ->withTimestamps();
    }

    /**
     * Coupon bindings associated with this administrator.
     */
    public function couponBindings(): HasMany
    {
        return $this->hasMany(CouponAdminBinding::class, 'admin_user_id');
    }

    /**
     * Coupons bound to this administrator.
     */
    public function boundCoupons(): BelongsToMany
    {
        return $this->belongsToMany(Coupon::class, 'coupon_admin_bindings', 'admin_user_id', 'coupon_id')
            ->withPivot('created_by')
            ->withTimestamps();
    }

    // ── Core Relationships ────────────────────────────────────────────────

    public function addresses(): HasMany
    {
        return $this->hasMany(Address::class);
    }

    public function defaultAddress(): HasOne
    {
        return $this->hasOne(Address::class)->where('is_default', true);
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    public function carts(): HasMany
    {
        return $this->hasMany(Cart::class);
    }

    public function activeCart(): HasOne
    {
        return $this->hasOne(Cart::class)->where('status', 'active')->latestOfMany();
    }

    public function wishlist(): HasOne
    {
        return $this->hasOne(Wishlist::class);
    }

    public function quotes(): HasMany
    {
        return $this->hasMany(Quote::class);
    }

    /**
     * Coupons for which this administrator is the authoritative commission owner.
     */
    public function ownedCoupons(): HasMany
    {
        return $this->hasMany(\App\Models\Coupon::class, 'commission_owner_user_id');
    }

    /**
     * Associated email verification challenge tokens.
     */
    public function emailVerificationTokens(): HasMany
    {
        return $this->hasMany(EmailVerificationToken::class);
    }

    /**
     * Check if user is either verified or exempt as an existing legacy customer.
     * Prevents locking out historical accounts when verification is activated.
     */
    public function isVerifiedOrLegacyExempt(): bool
    {
        if ($this->hasVerifiedEmail()) {
            return true;
        }

        // When verification is disabled, all accounts are permitted
        if (! config('auth.verification.enabled', false)) {
            return true;
        }

        // Legacy accounts registered before verification cutoff are grandfathered in
        $enforceFrom = config('auth.verification.enforce_from');
        if ($enforceFrom && $this->created_at) {
            $cutoff = \Carbon\Carbon::parse($enforceFrom);
            if ($this->created_at->lt($cutoff)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Send the email verification notification using our branded template.
     */
    public function sendEmailVerificationNotification(): void
    {
        if (config('auth.verification.enabled', false)) {
            app(\App\Services\Auth\EmailVerificationService::class)->sendVerificationNotification($this);
            return;
        }

        $this->notify(new \App\Notifications\CustomerVerifyEmailNotification());
    }
}

