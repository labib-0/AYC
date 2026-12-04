<?php

namespace App\Http\Resources\Api\V1;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderItemResource extends JsonResource
{
    private static ?\WeakMap $orderCommissionsCache = null;

    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $unitPrice = (float) $this->unit_price;
        $lineTotal = (float) $this->line_total;

        $user = $request->user('sanctum') ?? $request->user();
        $isAdmin = $user && $user->isAdmin();

        $data = [
            'id' => (string) $this->id,
            'order_id' => (string) $this->order_id,
            'product_id' => $this->product_id ? (string) $this->product_id : null,
            'product_variant_id' => $this->product_variant_id ? (string) $this->product_variant_id : null,
            'product_name' => $this->product_name,
            'product_slug' => $this->product_slug,
            'sku' => $this->sku,
            'variant_title' => $this->variant_title,
            'size' => $this->size,
            'color' => $this->color,
            'product_image_url' => $this->product_image_url ?: '/placeholder.jpg',
            'unit_price' => $unitPrice,
            'unit_price_cents' => (int) round($unitPrice * 100),
            'quantity' => (int) $this->quantity,
            'unit_weight_kg' => $this->unit_weight_kg !== null ? (float) $this->unit_weight_kg : null,
            'line_weight_kg' => $this->line_weight_kg !== null ? (float) $this->line_weight_kg : null,
            'shipping_method' => $this->shipping_method,
            'shipping_country_code' => $this->shipping_country_code,
            'shipping_rate_per_piece_usd' => $this->shipping_rate_per_piece_usd !== null ? (float) $this->shipping_rate_per_piece_usd : null,
            'shipping_line_total_usd' => $this->shipping_line_total_usd !== null ? (float) $this->shipping_line_total_usd : null,
            'line_total' => $lineTotal,
            'line_total_cents' => (int) round($lineTotal * 100),
            'package_breakdown' => $this->package_breakdown,
            'fulfillment_status' => $this->fulfillment_status ?? ($this->order?->fulfillment_status === 'delivered' ? 'delivered' : ($this->order?->fulfillment_status === 'shipped' ? 'shipped' : 'unfulfilled')),
            'delivery_status' => ($this->fulfillment_status === 'delivered' || $this->order?->fulfillment_status === 'delivered') ? 'delivered' : (($this->fulfillment_status === 'shipped' || in_array($this->order?->fulfillment_status, ['shipped', 'partial', 'partially_shipped'])) ? 'shipped' : 'pending'),
            'delivered_at' => $this->delivered_at?->toISOString() ?? null,
            'is_preorder' => (bool) ($this->product?->is_preorder ?? false),
            'isPreorder' => (bool) ($this->product?->is_preorder ?? false),
            'is_sold_out' => (bool) ($this->product?->is_sold_out ?? false),
            'isSoldOut' => (bool) ($this->product?->is_sold_out ?? false),
            'estimated_delivery_date' => $this->product?->estimated_delivery_date?->format('Y-m-d'),
            'estimatedDeliveryDate' => $this->product?->estimated_delivery_date?->format('Y-m-d'),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ];

        if ($isAdmin) {
            $data['delivered_by_admin_id'] = $this->delivered_by_admin_id ? (string) $this->delivered_by_admin_id : null;
            $data['delivered_by_admin_name'] = $this->deliveredByAdmin?->name;
            $data['buying_price_at_sale'] = $this->buying_price_at_sale !== null ? (float) $this->buying_price_at_sale : null;
            $data['buying_price_at_sale_cents'] = $this->buying_price_at_sale !== null ? (int) round((float) $this->buying_price_at_sale * 100) : null;
            $data['gross_profit'] = $this->buying_price_at_sale !== null ? round(($unitPrice - (float) $this->buying_price_at_sale) * (int) $this->quantity, 2) : null;

            // Authoritative inventory visibility for Admin approval gate
            $availableStock = 0;
            if ($this->product_variant_id) {
                $variant = $this->relationLoaded('variant')
                    ? $this->variant
                    : \App\Models\ProductVariant::find($this->product_variant_id);
                $availableStock = (int) ($variant?->stock ?? 0);
            } elseif ($this->product_id) {
                $prod = $this->relationLoaded('product')
                    ? $this->product
                    : \App\Models\Product::find($this->product_id);
                $availableStock = $prod ? (int) ($prod->getTotalAvailableStock() ?: ($prod->stock ?? 0)) : 0;
            }
            $data['current_stock'] = $availableStock;
            $data['stock_available'] = $availableStock >= (int) $this->quantity;
            $data['stock_shortfall'] = max(0, (int) $this->quantity - $availableStock);

            // Per-Product Commission Resolution (Requirement 18)
            // Available strictly to Super Admins, Commission Owners, or Admins with coupon viewing permissions
            $order = $this->relationLoaded('order')
                ? $this->order
                : ($this->order_id ? \App\Models\Order::find($this->order_id) : null);
            $isSuperAdmin = $user->isSuperAdmin();
            $isCommissionOwner = $order && (int) $order->coupon_manager_user_id === (int) $user->id;
            $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
            $hasCommissionPermission = $authorization->can($user, 'coupon.sales.view') || $authorization->can($user, 'coupon.view');

            if ($isSuperAdmin || $isCommissionOwner || $hasCommissionPermission) {
                $allocations = [];
                if ($order) {
                    self::$orderCommissionsCache ??= new \WeakMap();
                    if (isset(self::$orderCommissionsCache[$order])) {
                        $allocations = self::$orderCommissionsCache[$order];
                    } else {
                        $commissionService = app(\App\Services\Coupon\CouponManagerCommissionService::class);
                        $allocations = $commissionService->calculateLineItemCommissionsForOrder($order);
                        self::$orderCommissionsCache[$order] = $allocations;
                    }
                }
                $itemAlloc = $allocations[(string) $this->id] ?? null;

                $data['commission_type'] = $itemAlloc['commission_type'] ?? null;
                $data['commission_rate'] = $itemAlloc['commission_rate'] ?? null;
                $data['commission_per_unit'] = $itemAlloc['commission_per_unit'] ?? null;
                $data['commission_amount'] = $itemAlloc['commission_amount'] ?? null;
                $data['commission_allocation_type'] = $itemAlloc['commission_allocation_type'] ?? null;
            }
        }

        return $data;
    }
}
