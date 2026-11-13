<?php

namespace App\Http\Resources\Api\V1;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderItemResource extends JsonResource
{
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
                $variant = $this->variant ?? \App\Models\ProductVariant::find($this->product_variant_id);
                $availableStock = (int) ($variant?->stock ?? 0);
            } elseif ($this->product_id) {
                $prod = $this->product ?? \App\Models\Product::find($this->product_id);
                $availableStock = $prod ? (int) ($prod->getTotalAvailableStock() ?: ($prod->stock ?? 0)) : 0;
            }
            $data['current_stock'] = $availableStock;
            $data['stock_available'] = $availableStock >= (int) $this->quantity;
            $data['stock_shortfall'] = max(0, (int) $this->quantity - $availableStock);

            // Per-Product Commission Resolution (Requirement 18)
            // Available strictly to Super Admins, Commission Owners, or Admins with coupon viewing permissions
            $order = $this->order ?? ($this->order_id ? \App\Models\Order::find($this->order_id) : null);
            $isSuperAdmin = $user->isSuperAdmin();
            $isCommissionOwner = $order && (int) $order->coupon_manager_user_id === (int) $user->id;
            $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
            $hasCommissionPermission = $authorization->can($user, 'coupon.sales.view') || $authorization->can($user, 'coupon.view');

            if ($isSuperAdmin || $isCommissionOwner || $hasCommissionPermission) {
                $commType = $order?->coupon_manager_commission_type;
                $commVal = $order?->coupon_manager_commission_value !== null ? (float) $order->coupon_manager_commission_value : null;
                $orderCommAmount = $order?->coupon_manager_commission_amount !== null ? (float) $order->coupon_manager_commission_amount : null;

                if ($commType && $commVal !== null && $orderCommAmount !== null && $orderCommAmount > 0) {
                    $itemQty = (int) $this->quantity;
                    $itemCommission = 0.00;
                    $itemCommissionPerUnit = 0.00;
                    $itemCommissionRate = null;

                    if ($commType === 'per_piece') {
                        $itemCommission = round($commVal * $itemQty, 2);
                        $itemCommissionPerUnit = $commVal;
                        $itemCommissionRate = '$' . number_format($commVal, 2) . ' / pc';
                    } elseif ($commType === 'percentage') {
                        $itemCommission = round($lineTotal * ($commVal / 100.0), 2);
                        $itemCommissionPerUnit = $itemQty > 0 ? round($itemCommission / $itemQty, 2) : 0.00;
                        $itemCommissionRate = number_format($commVal, 2) . '%';
                    } elseif ($commType === 'flat') {
                        $orderSubtotal = (float) ($order->subtotal ?: 0);
                        $share = $orderSubtotal > 0 ? ($lineTotal / $orderSubtotal) : 0;
                        $itemCommission = round($orderCommAmount * $share, 2);
                        $itemCommissionPerUnit = $itemQty > 0 ? round($itemCommission / $itemQty, 2) : 0.00;
                        $itemCommissionRate = 'Proportional Flat';
                    }

                    $data['commission_type'] = $commType;
                    $data['commission_rate'] = $itemCommissionRate;
                    $data['commission_per_unit'] = $itemCommissionPerUnit;
                    $data['commission_amount'] = $itemCommission;
                } else {
                    $data['commission_type'] = null;
                    $data['commission_rate'] = null;
                    $data['commission_per_unit'] = null;
                    $data['commission_amount'] = null;
                }
            }
        }

        return $data;
    }
}
