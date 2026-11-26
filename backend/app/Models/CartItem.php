<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CartItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'cart_id',
        'product_id',
        'product_variant_id',
        'size',
        'quantity',
        'pricing_mode',
        'package_breakdown',
        'shipping_method',
        'shipping_country_code',
        'applied_shipping_rate_usd',
    ];

    protected $casts = [
        'quantity' => 'integer',
        'package_breakdown' => 'array',
        'applied_shipping_rate_usd' => 'decimal:8',
    ];

    public function cart(): BelongsTo
    {
        return $this->belongsTo(Cart::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function variant(): BelongsTo
    {
        return $this->belongsTo(ProductVariant::class, 'product_variant_id');
    }
}
