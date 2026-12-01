<?php

namespace App\Models;

use App\Support\MediaUrlNormalizer;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class HomepageBanner extends Model
{
    use HasFactory;

    protected $table = 'homepage_banners';

    protected $fillable = [
        'image_path',
        'image_url',
        'headline',
        'subtitle',
        'cta_text',
        'destination_type',
        'destination_value',
        'is_active',
        'sort_order',
        'created_by',
        'updated_by',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'sort_order' => 'integer',
    ];

    public function getImageUrlAttribute(?string $value): ?string
    {
        return MediaUrlNormalizer::stripRetiredAdminStoragePrefix($value);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
