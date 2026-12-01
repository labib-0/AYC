<?php

namespace App\Models;

use App\Support\MediaUrlNormalizer;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Brand extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'slug',
        'logo_url',
        'website',
        'sort_order',
        'is_active',
        'is_featured_on_landing',
        'landing_sort_order',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'is_active' => 'boolean',
        'is_featured_on_landing' => 'boolean',
        'landing_sort_order' => 'integer',
    ];

    protected static function booted(): void
    {
        static::saved(function (Brand $brand) {
            if ($brand->wasChanged(['name', 'logo_url'])) {
                $brandId = (int) $brand->id;
                \Illuminate\Support\Facades\DB::afterCommit(function () use ($brandId) {
                    Product::where('brand_id', $brandId)
                        ->whereNull('deleted_at')
                        ->orderBy('id')
                        ->chunkById(25, function ($products) {
                            foreach ($products as $p) {
                                Product::scheduleOfferSheetRegeneration((int) $p->id);
                            }
                        });
                });
            }
        });
    }

    public function getLogoUrlAttribute(?string $value): ?string
    {
        return MediaUrlNormalizer::stripRetiredAdminStoragePrefix($value);
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }
}
