<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id',
        'product_id',
        'product_variant_id',
        'product_name',
        'product_slug',
        'sku',
        'variant_title',
        'size',
        'color',
        'product_image_url',
        'unit_price',
        'buying_price_at_sale',
        'quantity',
        'unit_weight_kg',
        'line_weight_kg',
        'shipping_method',
        'shipping_country_code',
        'shipping_rate_per_piece_usd',
        'shipping_line_total_usd',
        'line_total',
        'package_breakdown',
        'fulfillment_status',
        'delivered_at',
        'delivered_by_admin_id',
    ];

    protected $casts = [
        'unit_price' => 'decimal:2',
        'buying_price_at_sale' => 'decimal:2',
        'quantity' => 'integer',
        'unit_weight_kg' => 'decimal:6',
        'line_weight_kg' => 'decimal:6',
        'shipping_rate_per_piece_usd' => 'decimal:8',
        'shipping_line_total_usd' => 'decimal:8',
        'line_total' => 'decimal:2',
        'package_breakdown' => 'array',
        'delivered_at' => 'datetime',
    ];

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function variant(): BelongsTo
    {
        return $this->belongsTo(ProductVariant::class, 'product_variant_id');
    }

    public function deliveredByAdmin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'delivered_by_admin_id');
    }

    public function isDelivered(): bool
    {
        return $this->fulfillment_status === 'delivered';
    }

    public function isShipped(): bool
    {
        return in_array($this->fulfillment_status, ['shipped', 'delivered'], true);
    }
}
