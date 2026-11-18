<?php

namespace App\Models;

use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuoteItemAttachment extends Model
{
    use HasFactory;

    protected $table = 'quote_item_attachments';

    protected $fillable = [
        'quote_id',
        'quote_item_id',
        'user_id',
        'storage_path',
        'url',
        'filename',
        'original_filename',
        'mime_type',
        'file_size',
        'display_order',
        'alt_text',
    ];

    protected $casts = [
        'file_size' => 'integer',
        'display_order' => 'integer',
    ];

    public function quote(): BelongsTo
    {
        return $this->belongsTo(Quote::class);
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(QuoteItem::class, 'quote_item_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Determine whether the given user owns this attachment.
     */
    public function isOwnedBy(?User $user): bool
    {
        if (!$user) {
            return false;
        }

        // Direct user ownership (e.g. staged pre-submission or uploaded by customer)
        if ($this->user_id && (int) $this->user_id === (int) $user->id) {
            return true;
        }

        // Parent RFQ user ID ownership
        if ($this->quote && $this->quote->user_id && (int) $this->quote->user_id === (int) $user->id) {
            return true;
        }

        // Parent RFQ email match fallback
        if ($this->quote && $this->quote->buyer_email && strtolower($this->quote->buyer_email) === strtolower($user->email)) {
            return true;
        }

        return false;
    }

    /**
     * Determine if a user is authorized to access (view or download) this attachment.
     */
    public function canBeAccessedBy(?User $user, AdminAuthorizationService $authorization): bool
    {
        if (!$user) {
            return false;
        }

        if ($user->isAdmin()) {
            return $authorization->can($user, 'rfq.view');
        }

        return $this->isOwnedBy($user);
    }
}
