<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductVariant extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'sku',
        'title',
        'size',
        'color',
        'option_summary',
        'image_url',
        'price',
        'compare_at_price',
        'stock',
        'is_default',
        'is_active',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'compare_at_price' => 'decimal:2',
        'stock' => 'integer',
        'is_default' => 'boolean',
        'is_active' => 'boolean',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function inventories(): HasMany
    {
        return $this->hasMany(Inventory::class);
    }

    /**
     * Authoritative single-pool stock for this variant (inventories first, column fallback only if uninitialized).
     */
    public function getAvailableStock(): int
    {
        $inventories = $this->relationLoaded('inventories')
            ? $this->inventories
            : tap($this->inventories()->get(), fn ($rows) => $this->setRelation('inventories', $rows));

        if ($inventories->isNotEmpty()) {
            return max(0, (int) $inventories->sum('quantity'));
        }

        return max(0, (int) ($this->stock ?? 0));
    }
}
