<?php

namespace App\Models;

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
}
