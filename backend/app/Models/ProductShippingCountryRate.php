<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductShippingCountryRate extends Model
{
    use HasFactory;

    protected $fillable = [
        'product_id',
        'country_code',
        'door_to_door_price_usd',
        'sea_cargo_price_usd',
        'fob_price_usd',
    ];

    protected $casts = [
        'door_to_door_price_usd' => 'decimal:8',
        'sea_cargo_price_usd' => 'decimal:8',
        'fob_price_usd' => 'decimal:8',
    ];

    public function setCountryCodeAttribute(?string $value): void
    {
        $this->attributes['country_code'] = $value !== null
            ? strtoupper(trim($value))
            : null;
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
