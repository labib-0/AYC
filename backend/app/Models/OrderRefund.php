<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderRefund extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id',
        'payment_id',
        'admin_user_id',
        'amount',
        'currency',
        'refund_method',
        'transaction_id',
        'refund_date',
        'reason',
        'status',
        'proof_path',
        'proof_filename',
        'proof_mime_type',
        'proof_size',
        'admin_notes',
        'customer_notes',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'refund_date' => 'date',
        'proof_size' => 'integer',
        'created_at' => 'datetime',
        'updated_at' => 'datetime',
    ];

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function payment(): BelongsTo
    {
        return $this->belongsTo(Payment::class);
    }

    public function adminUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'admin_user_id');
    }

    /**
     * Determine if this refund represents an actual financial balance deduction.
     */
    public function isEffective(): bool
    {
        return in_array($this->status, ['completed', 'manual_recorded'], true);
    }
}
