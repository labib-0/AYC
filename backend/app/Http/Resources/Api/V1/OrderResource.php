<?php

namespace App\Http\Resources\Api\V1;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $subtotal = (float) $this->subtotal;
        $shippingCost = (float) $this->shipping_cost;
        $taxAmount = (float) $this->tax_amount;
        $otherCharges = (float) ($this->other_charges ?? 0.0);
        $discountAmount = (float) $this->discount_amount;
        $totalAmount = (float) $this->total_amount;

        $user = $request->user();
        $isAdmin = $user && $user->isAdmin();
        $isSuperAdmin = $user && $user->isSuperAdmin();
        $isCommissionOwner = $user && (int) $this->coupon_manager_user_id === (int) $user->id;
        $canViewCommission = $isAdmin && ($isSuperAdmin || $isCommissionOwner);

        $canViewCustomer = true;
        $canViewItems = true;
        $canViewReceipt = true;
        $canViewLabel = true;

        if ($isAdmin) {
            $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
            $canViewCustomer = $authorization->can($user, 'order.view_customer');
            $canViewItems = $authorization->can($user, 'order.view_items');
            $canViewReceipt = $authorization->can($user, 'payment.receipt.view');
            $canViewLabel = $authorization->can($user, 'shipment.label.view');
        }

        return [
            'id' => (string) $this->id,
            'order_number' => $this->order_number,
            'user_id' => $this->user_id ? (string) $this->user_id : null,
            'status' => $this->status ?: 'pending',
            'customer_status' => $this->customer_status,
            'delivery_summary' => $this->delivery_summary,
            'payment_status' => $this->payment_status ?: 'pending',
            'fulfillment_status' => $this->fulfillment_status ?: 'unfulfilled',
            'currency' => $this->currency ?: 'USD',
            'goods_value' => $subtotal,
            'subtotal' => $subtotal,
            'subtotal_cents' => (int) round($subtotal * 100),
            'shipping_cost' => $shippingCost,
            'shipping_cents' => (int) round($shippingCost * 100),
            'tax_amount' => $taxAmount,
            'tax_cents' => (int) round($taxAmount * 100),
            'other_charges' => $otherCharges,
            'other_charges_cents' => (int) round($otherCharges * 100),
            'discount_amount' => $discountAmount,
            'discount_cents' => (int) round($discountAmount * 100),
            'coupon_discount_amount' => $this->coupon_discount_amount !== null ? (float) $this->coupon_discount_amount : null,
            'is_coupon_discount_unknown' => $this->coupon_id !== null && $this->coupon_discount_amount === null,
            'can_view_commission' => $this->when($isAdmin, $canViewCommission),
            'is_commission_owner' => $this->when($isAdmin, $isCommissionOwner),
            'coupon_manager_user_id' => $this->when($canViewCommission, $this->coupon_manager_user_id ? (string) $this->coupon_manager_user_id : null),
            'coupon_manager_name' => $this->when($canViewCommission, $this->coupon_manager_name ?: ($this->couponManager?->name)),
            'coupon_manager_email' => $this->when($canViewCommission, $this->coupon_manager_email ?: ($this->couponManager?->email)),
            'coupon_manager_commission_type' => $this->when($canViewCommission, $this->coupon_manager_commission_type),
            'coupon_manager_commission_value' => $this->when($canViewCommission, $this->coupon_manager_commission_value !== null ? (float) $this->coupon_manager_commission_value : null),
            'coupon_manager_commission_piece_quantity' => $this->when($canViewCommission, $this->coupon_manager_commission_piece_quantity !== null ? (int) $this->coupon_manager_commission_piece_quantity : null),
            'coupon_commissionable_amount' => $this->when($canViewCommission, $this->coupon_commissionable_amount !== null ? (float) $this->coupon_commissionable_amount : null),
            'coupon_manager_commission_amount' => $this->when($canViewCommission, $this->coupon_manager_commission_amount !== null ? (float) $this->coupon_manager_commission_amount : null),
            'manual_discount_amount' => (float) ($this->manual_discount_amount ?? 0.00),
            'manual_discount_type' => $this->manual_discount_type,
            'manual_discount_value' => $this->manual_discount_value !== null ? (float) $this->manual_discount_value : null,
            'manual_discount_reason' => $this->when($isAdmin, $this->manual_discount_reason),
            'paid_amount' => (float) ($this->paid_amount ?? ($this->payment_status === 'paid' ? $totalAmount : 0.00)),
            'balance_due' => (float) ($this->balance_due ?? max(0.0, round($totalAmount - (float) ($this->paid_amount ?? ($this->payment_status === 'paid' ? $totalAmount : 0.00)), 2))),
            'coupon_id' => $this->coupon_id ? (string) $this->coupon_id : null,
            'coupon_code' => $this->coupon_code,
            'coupon' => $this->whenLoaded('coupon', function () {
                return $this->coupon ? [
                    'id' => (string) $this->coupon->id,
                    'code' => $this->coupon->code,
                    'discount_type' => $this->coupon->discount_type,
                    'discount_value' => (float) $this->coupon->discount_value,
                    'min_spend' => $this->coupon->min_spend ? (float) $this->coupon->min_spend : null,
                ] : null;
            }),
            'total_amount' => $totalAmount,
            'total_cents' => (int) round($totalAmount * 100),
            'email' => $canViewCustomer ? $this->email : null,
            'shipping_name' => $canViewCustomer ? $this->shipping_name : 'Customer Details Restricted',
            'shipping_phone' => $canViewCustomer ? $this->shipping_phone : null,
            'shipping_address1' => $canViewCustomer ? $this->shipping_address1 : 'Address Restricted',
            'shipping_address2' => $canViewCustomer ? $this->shipping_address2 : null,
            'shipping_city' => $canViewCustomer ? $this->shipping_city : null,
            'shipping_region' => $canViewCustomer ? $this->shipping_region : null,
            'shipping_postal_code' => $canViewCustomer ? $this->shipping_postal_code : null,
            'shipping_country_code' => $this->shipping_country_code,
            'shipping_country_name' => \App\Services\Documents\DocumentHelper::resolveCountryName($this->shipping_country_code),
            'shipping_method' => $this->shipping_method,
            'shipping_delivery_mode' => $this->shipping_delivery_mode,
            'shipping_pricing_model' => $this->shipping_pricing_model,
            'is_per_piece_shipping' => $this->shipping_pricing_model === \App\Services\Shipping\ProductShippingPricingService::PRICING_MODEL,
            'shipping_rate_per_kg_usd' => $this->shipping_rate_per_kg_usd !== null ? (float) $this->shipping_rate_per_kg_usd : null,
            'shipping_weight_kg' => $this->shipping_weight_kg !== null ? (float) $this->shipping_weight_kg : null,
            'shipping_included_in_payable' => (bool) ($this->shipping_included_in_payable ?? false),
            'carrier' => $this->carrier,
            'tracking_number' => $this->tracking_number,
            'shipment_id' => $this->shipment_id,
            'shipment_reference' => $this->shipment_reference,
            'shipment_label_url' => $canViewLabel ? $this->shipment_label_url : null,
            'carrier_status' => $this->carrier_status,
            'last_carrier_update' => $this->last_carrier_update?->toISOString(),
            'last_shipment_error' => $this->last_shipment_error,
            'shipping_quote_id' => $this->shipping_quote_id,
            'shipping_snapshot' => $this->shipping_snapshot,
            'direct_tracking_url' => $this->getDirectTrackingUrl(),
            'can_create_aramex_shipment' => $this->canCreateAramexShipment(),
            'billing_address' => $canViewCustomer ? $this->billing_address : null,
            'payment_method' => $this->payment_method ?: 'card',
            'payment_proof_url' => $canViewReceipt ? $this->resolveProtectedReceiptUrl($this->payment_proof_url) : null,
            'notes' => $this->notes,
            'payment_details' => $this->when($this->payment_details !== null, function () use ($request, $canViewReceipt) {
                $details = is_array($this->payment_details) ? $this->payment_details : json_decode($this->payment_details, true);
                if (!is_array($details)) {
                    return $this->payment_details;
                }
                if (!$request->user() || $request->user()->role !== 'admin') {
                    unset($details['confirmed_by_id']);
                }
                if (!$canViewReceipt) {
                    unset($details['receipt_url'], $details['receipt_path'], $details['receipt_original_name']);
                } elseif (!empty($details['receipt_url']) || !empty($details['receipt_path'])) {
                    $details['receipt_url'] = $this->resolveProtectedReceiptUrl(
                        isset($details['receipt_url']) ? (string) $details['receipt_url'] : null,
                        isset($details['receipt_path']) ? (string) $details['receipt_path'] : null
                    );
                }
                return $details;
            }),
            'payment_confirmed_at' => $this->payment_confirmed_at?->toISOString(),
            'payment_confirmed_by' => $this->when($request->user()?->role === 'admin', fn () => $this->payment_confirmed_by ? (string) $this->payment_confirmed_by : null),
            'order_source' => $this->order_source ?? 'storefront',
            'created_by_admin_id' => $this->when($isAdmin, fn () => $this->created_by_admin_id ? (string) $this->created_by_admin_id : null),
            'created_by_admin' => $this->when($isAdmin && $this->relationLoaded('createdByAdmin'), function () {
                return $this->createdByAdmin ? [
                    'id' => (string) $this->createdByAdmin->id,
                    'name' => $this->createdByAdmin->name,
                    'email' => $this->createdByAdmin->email,
                ] : null;
            }),
            'placed_at' => $this->placed_at?->toISOString() ?: $this->created_at?->toISOString(),
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
            'items' => $canViewItems ? $this->whenLoaded('items', function () {
                $this->items->each(fn ($item) => $item->setRelation('order', $this->resource));

                return OrderItemResource::collection($this->items);
            }) : [],
            'status_events' => $this->whenLoaded('statusEvents', function () {
                return $this->statusEvents->map(function ($event) {
                    return [
                        'id' => (string) $event->id,
                        'order_id' => (string) $event->order_id,
                        'user_id' => $event->user_id ? (string) $event->user_id : null,
                        'event_type' => $event->event_type,
                        'message' => $event->message,
                        'created_at' => $event->created_at?->toISOString(),
                    ];
                });
            }),
            'payments' => $this->whenLoaded('payments', function () use ($canViewReceipt) {
                return $this->payments->map(function ($payment) use ($canViewReceipt) {
                    return [
                        'id' => (string) $payment->id,
                        'order_id' => (string) $payment->order_id,
                        'customer_id' => $payment->customer_id ? (string) $payment->customer_id : null,
                        'transaction_id' => $payment->transaction_id,
                        'provider' => $payment->provider,
                        'payment_method' => $payment->payment_method ?: $payment->provider,
                        'amount' => (float) $payment->amount,
                        'currency' => $payment->currency ?: 'USD',
                        'status' => $payment->status,
                        'payer_name' => $payment->payer_name,
                        'bank_name' => $payment->bank_name,
                        'account_number' => $payment->account_number,
                        'payment_date' => $payment->payment_date?->format('Y-m-d') ?: null,
                        'notes' => $payment->notes,
                        'receipt_url' => $canViewReceipt ? $this->resolveProtectedReceiptUrl($payment->receipt_url, $payment->receipt_path) : null,
                        'receipt_original_name' => $canViewReceipt ? $payment->receipt_original_name : null,
                        'receipt_mime_type' => $canViewReceipt ? $payment->receipt_mime_type : null,
                        'submitted_at' => $payment->submitted_at?->toISOString(),
                        'confirmed_at' => $payment->confirmed_at?->toISOString(),
                        'created_at' => $payment->created_at?->toISOString(),
                    ];
                });
            }),
            'email_dispatches' => $this->whenLoaded('emailDispatches', function () {
                return $this->emailDispatches->map(function ($dispatch) {
                    return [
                        'id' => (string) $dispatch->id,
                        'order_id' => (string) $dispatch->order_id,
                        'notification_type' => $dispatch->notification_type,
                        'recipient_email' => $dispatch->recipient_email,
                        'recipient_name' => $dispatch->recipient_name,
                        'status' => $dispatch->status,
                        'attempts' => (int) $dispatch->attempts,
                        'attachments_count' => (int) $dispatch->attachments_count,
                        'attachments_summary' => $dispatch->attachments_summary,
                        'error_category' => $dispatch->error_category,
                        'error_message' => $dispatch->error_message,
                        'last_attempted_at' => $dispatch->last_attempted_at?->toISOString(),
                        'sent_at' => $dispatch->sent_at?->toISOString(),
                        'created_at' => $dispatch->created_at?->toISOString(),
                    ];
                });
            }),
            'refunds' => $this->relationLoaded('refunds') ? $this->refunds->map(function ($refund) use ($isAdmin) {
                return [
                    'id' => (string) $refund->id,
                    'order_id' => (string) $refund->order_id,
                    'amount' => (float) $refund->amount,
                    'currency' => $refund->currency ?: 'USD',
                    'refund_method' => $refund->refund_method,
                    'transaction_id' => $refund->transaction_id,
                    'refund_date' => $refund->refund_date?->format('Y-m-d') ?: ($refund->created_at?->format('Y-m-d')),
                    'reason' => $refund->reason,
                    'status' => $refund->status,
                    'has_proof' => !empty($refund->proof_path),
                    'proof_url' => ($isAdmin && !empty($refund->proof_path))
                        ? url("/api/v1/admin/orders/{$this->id}/refunds/{$refund->id}/proof")
                        : null,
                    'proof_filename' => $isAdmin ? $refund->proof_filename : null,
                    'customer_notes' => $refund->customer_notes,
                    'admin_notes' => $isAdmin ? $refund->admin_notes : null,
                    'admin_user_name' => $isAdmin ? ($refund->adminUser?->name) : null,
                    'created_at' => $refund->created_at?->toISOString(),
                ];
            }) : [],
            'total_refunded' => $this->relationLoaded('refunds')
                ? round((float) $this->refunds->whereIn('status', ['completed', 'manual_recorded'])->sum('amount'), 2)
                : (float) ($this->payment_details['refunded_amount'] ?? 0.0),
            'remaining_refundable' => round(max(0.0, (float) ($this->paid_amount ?? ($this->payment_status === 'paid' ? $totalAmount : 0.00)) - (
                $this->relationLoaded('refunds')
                    ? (float) $this->refunds->whereIn('status', ['completed', 'manual_recorded'])->sum('amount')
                    : (float) ($this->payment_details['refunded_amount'] ?? 0.0)
            )), 2),
        ];
    }

    /**
     * Resolve internal receipt storage paths or signed URLs to a fresh 24-hour signed delivery route.
     */
    private function resolveProtectedReceiptUrl(?string $url, ?string $path = null): ?string
    {
        $candidatePath = null;

        $normalizedExplicitPath = ltrim(trim((string) $path), '/');
        if ($normalizedExplicitPath !== '' && preg_match('#^(order-receipts(/originals)?|receipts)/[A-Za-z0-9._-]+$#', $normalizedExplicitPath) === 1) {
            $candidatePath = $normalizedExplicitPath;
        }

        if ($candidatePath === null && $url !== null && trim($url) !== '') {
            if (str_contains($url, '/payment-proof/file')) {
                $parsedQuery = [];
                parse_str((string) parse_url($url, PHP_URL_QUERY), $parsedQuery);
                $queryPath = ltrim(trim((string) ($parsedQuery['path'] ?? '')), '/');
                if (preg_match('#^(order-receipts(/originals)?|receipts)/[A-Za-z0-9._-]+$#', $queryPath) === 1) {
                    $candidatePath = $queryPath;
                }
            } elseif (str_contains($url, 'storage/order-receipts/originals/')) {
                $candidatePath = 'order-receipts/originals/' . basename((string) parse_url($url, PHP_URL_PATH));
            } elseif (str_contains($url, 'storage/order-receipts/')) {
                $candidatePath = 'order-receipts/' . basename((string) parse_url($url, PHP_URL_PATH));
            } elseif (str_contains($url, 'storage/receipts/')) {
                $candidatePath = 'receipts/' . basename((string) parse_url($url, PHP_URL_PATH));
            }
        }

        if ($candidatePath !== null && preg_match('#^(order-receipts(/originals)?|receipts)/[A-Za-z0-9._-]+$#', $candidatePath) === 1) {
            return \Illuminate\Support\Facades\URL::temporarySignedRoute(
                'orders.payment-proof.signed',
                now()->addHours(24),
                [
                    'id' => $this->id,
                    'path' => $candidatePath,
                ]
            );
        }

        return $url;
    }
}
