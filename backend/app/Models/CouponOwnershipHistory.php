<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CouponOwnershipHistory extends Model
{
    use HasFactory;

    protected $table = 'coupon_ownership_histories';

    protected $fillable = [
        'coupon_id',
        'previous_owner_user_id',
        'new_owner_user_id',
        'changed_by_user_id',
        'reason',
    ];

    protected $casts = [
        'coupon_id'              => 'integer',
        'previous_owner_user_id' => 'integer',
        'new_owner_user_id'      => 'integer',
        'changed_by_user_id'     => 'integer',
    ];

    public function coupon(): BelongsTo
    {
        return $this->belongsTo(Coupon::class, 'coupon_id');
    }

    public function previousOwner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'previous_owner_user_id');
    }

    public function newOwner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'new_owner_user_id');
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by_user_id');
    }
}

