<?php

namespace App\Http\Resources\Api\V1\Admin;

use Illuminate\Http\Resources\Json\JsonResource;

class DashboardResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     */
    public function toArray($request): array
    {
        return [
            'total_products' => (int) ($this['total_products'] ?? 0),
            'active_products' => (int) ($this['active_products'] ?? 0),
            'published_products' => (int) ($this['published_products'] ?? $this['active_products'] ?? 0),
            'draft_products' => (int) ($this['draft_products'] ?? 0),
            'total_customers' => (int) ($this['total_customers'] ?? 0),
            'total_orders' => (int) ($this['total_orders'] ?? 0),
            'pending_orders' => (int) ($this['pending_orders'] ?? 0),
            'processing_orders' => (int) ($this['processing_orders'] ?? 0),
            'delivered_orders' => (int) ($this['delivered_orders'] ?? 0),
            'cancelled_orders' => (int) ($this['cancelled_orders'] ?? 0),
            'cancelled_online_orders' => (int) ($this['cancelled_online_orders'] ?? 0),
            'cancelled_pos_orders' => (int) ($this['cancelled_pos_orders'] ?? 0),
            'revenue' => isset($this['revenue']) && $this['revenue'] !== null ? (float) $this['revenue'] : null,
            'low_stock_items' => (int) ($this['low_stock_items'] ?? 0),
            'low_stock_products' => (int) ($this['low_stock_products'] ?? $this['low_stock_items'] ?? 0),
            'shipping_fee_pending_products' => (int) ($this['shipping_fee_pending_products'] ?? 0),
            'shipping_fee_pending' => (int) ($this['shipping_fee_pending_products'] ?? 0),
            'sales' => isset($this['sales']) && $this['sales'] !== null ? (float) $this['sales'] : null,
            'gross_profit' => isset($this['gross_profit']) && $this['gross_profit'] !== null ? (float) $this['gross_profit'] : null,
            'units_sold' => isset($this['units_sold']) && $this['units_sold'] !== null ? (int) $this['units_sold'] : null,
            'profit_margin' => isset($this['profit_margin']) && $this['profit_margin'] !== null ? (float) $this['profit_margin'] : null,
            'total_cogs' => isset($this['total_cogs']) && $this['total_cogs'] !== null ? (float) $this['total_cogs'] : null,
            'chart' => $this['chart'] ?? null,
            'sales_profit' => $this['sales_profit'] ?? null,
            'recent_orders' => $this['recent_orders'] ?? [],
            'recent_rfqs' => $this['recent_rfqs'] ?? [],
        ];
    }
}
?>
