<?php

namespace App\Http\Resources\Api\V1;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CartItemResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $user = $request->user('sanctum') ?? $request->user();
        $isB2b = $user && ($user->isCustomer() || $user->isAdmin());
        $product = $this->product;
        $variant = $this->variant;

        $unitPrice = $product 
            ? $product->getUnitPriceForQuantity((int) $this->quantity, $this->pricing_mode ?? null)
            : ($variant && $variant->price !== null ? (float) $variant->price : 0.0);

        $lineTotal = round($unitPrice * $this->quantity, 2);


        $imagesList = $product && $product->images && $product->images->isNotEmpty()
            ? $product->images->pluck('image_url')->filter()->values()->all()
            : ['/placeholder.jpg'];

        return [
            'id' => (string) $this->id,
            'cart_id' => (string) $this->cart_id,
            'product_id' => (string) $this->product_id,
            'product_variant_id' => $this->product_variant_id ? (string) $this->product_variant_id : null,
            'size' => $this->size,
            'color' => $variant ? $variant->color : ($product ? $product->color_name : null),
            'quantity' => (int) $this->quantity,
            'pricing_mode' => $this->pricing_mode,
            'unit_price' => $unitPrice,
            'line_total' => $lineTotal,
            'product' => $product ? [
                'id' => (string) $product->id,
                'name' => $product->name,
                'slug' => $product->slug,
                'sku' => $product->sku,
                'brand' => $product->brand ? $product->brand->name : 'Ayaan',
                'price' => $product ? $product->getEffectiveCustomerPrice() : null,
                'has_valid_price' => $product ? ($product->getEffectiveCustomerPrice() !== null && $product->getEffectiveCustomerPrice() > 0) : false,
                'oldPrice' => null,
                'wholesale_price' => $product->wholesale_price !== null ? (float) $product->wholesale_price : null,
                'wholesalePrice' => $product->wholesale_price !== null ? (float) $product->wholesale_price : null,
                'standard_price' => $product->wholesale_price !== null ? (float) $product->wholesale_price : null,
                'standardPrice' => $product->wholesale_price !== null ? (float) $product->wholesale_price : null,
                'bulkPricingEnabled' => (bool) ($product->bulk_pricing_enabled ?? false),
                'bulk_pricing_enabled' => (bool) ($product->bulk_pricing_enabled ?? false),
                'bulkThreshold' => $product->bulk_pricing_enabled && $product->bulk_threshold !== null ? (int) $product->bulk_threshold : null,
                'bulk_threshold' => $product->bulk_pricing_enabled && $product->bulk_threshold !== null ? (int) $product->bulk_threshold : null,
                'bulkPrice' => $product->bulk_pricing_enabled && $product->bulk_price !== null ? (float) $product->bulk_price : null,
                'bulk_price' => $product->bulk_pricing_enabled && $product->bulk_price !== null ? (float) $product->bulk_price : null,
                'fullStockPrice' => (float) $product->getResolvedFullStockPrice(),
                'full_stock_price' => $product->full_stock_price !== null ? (float) $product->full_stock_price : null,
                'configuredFullStockPrice' => $product->full_stock_price !== null ? (float) $product->full_stock_price : null,
                'isFullStockEligible' => (bool) $product->isFullStockEligible(),
                'is_full_stock_eligible' => (bool) $product->isFullStockEligible(),
                'fullStockQuantity' => (int) $product->getEligibleFullStockQuantity(),
                'full_stock_quantity' => (int) $product->getEligibleFullStockQuantity(),
                'fullStockTotal' => (float) $product->getEligibleFullStockTotal(),
                'full_stock_total' => (float) $product->getEligibleFullStockTotal(),
                'completePackageStock' => $product->getCompletePackageStock(),
                'complete_package_stock' => $product->getCompletePackageStock(),
                'pricingTiers' => $product->pricingTiers ? $product->pricingTiers->map(fn($t) => [
                    'minQuantity' => (int) $t->min_quantity,
                    'maxQuantity' => $t->max_quantity !== null ? (int) $t->max_quantity : null,
                    'unitPrice' => (float) $t->unit_price,
                ])->values()->all() : [],
                'pricing_tiers' => $product->pricingTiers ? $product->pricingTiers->map(fn($t) => [
                    'min_quantity' => (int) $t->min_quantity,
                    'max_quantity' => $t->max_quantity !== null ? (int) $t->max_quantity : null,
                    'unit_price' => (float) $t->unit_price,
                ])->values()->all() : [],
                'images' => $imagesList,
                'color' => $product->color_name,
                'moq' => (int) ($product->moq ?? 1),
                'availableStock' => (int) ($variant ? $variant->stock : ($product->variants->isNotEmpty() ? $product->variants->sum('stock') : $product->getTotalAvailableStock())),
                'isPreorder' => (bool) $product->is_preorder,
                'is_preorder' => (bool) $product->is_preorder,
                'isSoldOut' => (bool) $product->is_sold_out,
                'is_sold_out' => (bool) $product->is_sold_out,
                'estimatedDeliveryDate' => $product->estimated_delivery_date?->format('Y-m-d'),
                'estimated_delivery_date' => $product->estimated_delivery_date?->format('Y-m-d'),
            ] : null,
            'variant' => $variant ? [
                'id' => (string) $variant->id,
                'title' => $variant->title,
                'size' => $variant->size,
                'color' => $variant->color,
                'price' => $variant->price !== null ? (float) $variant->price : null,
                'stock' => (int) $variant->stock,
            ] : null,
            'package_breakdown' => $this->package_breakdown,
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];
    }
}
