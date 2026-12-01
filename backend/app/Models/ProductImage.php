<?php

namespace App\Models;

use App\Support\MediaUrlNormalizer;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductImage extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'image_url',
        'alt_text',
        'sort_order',
        'is_primary',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'is_primary' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::saved(function (ProductImage $image) {
            if ($image->product_id) {
                Product::scheduleOfferSheetRegeneration((int) $image->product_id);
            }
        });

        static::deleted(function (ProductImage $image) {
            if ($image->product_id) {
                Product::scheduleOfferSheetRegeneration((int) $image->product_id);
            }
        });
    }

    public function getImageUrlAttribute(?string $value): ?string
    {
        return MediaUrlNormalizer::stripRetiredAdminStoragePrefix($value);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
