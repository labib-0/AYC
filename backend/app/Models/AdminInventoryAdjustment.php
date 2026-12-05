<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdminInventoryAdjustment extends Model
{
    use HasFactory;

    protected $fillable = [
        'inventory_id',
        'admin_user_id',
        'previous_quantity',
        'adjustment_amount',
        'resulting_quantity',
        'reason',
        'product_snapshot',
    ];

    protected $casts = [
        'previous_quantity' => 'integer',
        'adjustment_amount' => 'integer',
        'resulting_quantity' => 'integer',
        'product_snapshot' => 'array',
    ];

    protected static function booted(): void
    {
        static::creating(function (AdminInventoryAdjustment $adjustment) {
            $adjustment->captureProductSnapshot();
        });
    }

    public function captureProductSnapshot(): void
    {
        if ($this->product_snapshot !== null || !$this->inventory_id) {
            return;
        }
        $inventory = Inventory::with(['variant'])->find($this->inventory_id);
        $variant = $inventory?->variant;
        $product = Product::withTrashed()->find($inventory?->product_id ?? $variant?->product_id);
        $this->product_snapshot = [
                'inventory_id' => $this->inventory_id,
                'product_id' => $product?->id,
                'manual_product_id' => $product?->product_id,
                'sku' => $product?->sku ? preg_replace('/-del-\d+-\d+$/', '', $product->sku) : null,
                'name' => $product?->name,
                'product_variant_id' => $variant?->id,
                'variant_sku' => $variant?->sku ? preg_replace('/-del-\d+-\d+$/', '', $variant->sku) : null,
                'variant_title' => $variant?->title,
                'variant_size' => $variant?->size,
                'variant_color' => $variant?->color,
        ];
    }

    public function inventory(): BelongsTo
    {
        return $this->belongsTo(Inventory::class);
    }

    public function adminUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'admin_user_id');
    }
}
