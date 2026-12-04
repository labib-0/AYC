<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Http\Resources\Api\V1\OrderResource;
use App\Models\AdminInventoryAdjustment;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderEmailDispatch;
use App\Models\OrderItem;
use App\Models\OrderRefund;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\ProductVariant;
use App\Models\User;
use App\Services\Audit\ActivityLogger;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

class OrderController extends ApiController
{
    public function __construct(
        private readonly \App\Services\Rbac\AdminAuthorizationService $authorization
    ) {}

    /**
     * GET /api/v1/admin/orders
     * List all orders across the system with server-side filters and pagination.
     */
    public function index(Request $request): JsonResponse
    {
        $query = Order::with(['user', 'items.product.variants', 'items.variant', 'items.deliveredByAdmin', 'payments', 'statusEvents', 'refunds']);

        // Search by order number, customer name, email, or shipping name
        if ($request->filled('search')) {
            $search = $request->input('search');
            $likeOp = DB::connection()->getDriverName() === 'pgsql' ? 'ilike' : 'like';
            $query->where(function ($q) use ($search, $likeOp) {
                $q->where('order_number', $likeOp, "%{$search}%")
                  ->orWhere('email', $likeOp, "%{$search}%")
                  ->orWhere('shipping_name', $likeOp, "%{$search}%")
                  ->orWhereHas('user', function ($uq) use ($search, $likeOp) {
                      $uq->where('name', $likeOp, "%{$search}%")
                         ->orWhere('email', $likeOp, "%{$search}%")
                         ->orWhere('company_name', $likeOp, "%{$search}%");
                  });
            });
        }

        // Filter by order status
        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        // Filter by payment status
        if ($request->filled('payment_status') && $request->input('payment_status') !== 'all') {
            $query->where('payment_status', $request->input('payment_status'));
        }

        // Filter by fulfillment status
        if ($request->filled('fulfillment_status') && $request->input('fulfillment_status') !== 'all') {
            $query->where('fulfillment_status', $request->input('fulfillment_status'));
        }

        // Filter by payment method
        if ($request->filled('payment_method') && $request->input('payment_method') !== 'all') {
            $query->where('payment_method', $request->input('payment_method'));
        }

        // Filter by order source (online storefront vs POS counter)
        if ($request->filled('order_source') && $request->input('order_source') !== 'all') {
            $orderSource = strtolower(trim((string) $request->input('order_source')));
            if ($orderSource === 'pos') {
                $query->where('order_source', 'pos');
            } elseif (in_array($orderSource, ['storefront', 'online', 'web'], true)) {
                $query->where(function ($q) {
                    $q->whereNull('order_source')
                      ->orWhere('order_source', 'storefront')
                      ->orWhere('order_source', 'online');
                });
            } else {
                $query->where('order_source', $orderSource);
            }
        }

        // Filter by canonical customer lifecycle status
        if ($request->filled('customer_status') && $request->input('customer_status') !== 'all') {
            $cStatus = strtoupper($request->input('customer_status'));
            match ($cStatus) {
                'DELIVERED' => $query->where(function ($q) {
                    $q->where('status', 'delivered')
                      ->orWhere('fulfillment_status', 'delivered');
                }),
                'ON_SHIPMENT' => $query->where(function ($q) {
                    $q->where(function ($sub) {
                        $sub->whereIn('fulfillment_status', ['shipped', 'fulfilled', 'partially_shipped'])
                            ->orWhereIn('status', ['shipped', 'completed', 'partially_shipped', 'on_shipment'])
                            ->orWhere(function ($q2) {
                                $q2->whereNotNull('tracking_number')->where('tracking_number', '!=', '')
                                   ->whereNotNull('carrier_status')->where('carrier_status', '!=', '');
                            });
                    })->where('status', '!=', 'delivered')
                      ->where('fulfillment_status', '!=', 'delivered');
                }),
                'ORDER_CONFIRMED' => $query->where(function ($q) {
                    $q->where(function ($q2) {
                        $q2->where('payment_status', 'paid')
                           ->orWhereNotNull('payment_confirmed_at')
                           ->orWhereIn('status', ['confirmed', 'in_production', 'ready_to_ship', 'order_confirmed']);
                    })->whereNotIn('fulfillment_status', ['shipped', 'delivered', 'fulfilled', 'partially_shipped'])
                      ->whereNotIn('status', ['shipped', 'delivered', 'completed', 'partially_shipped', 'on_shipment', 'cancelled']);
                }),
                'WAITING_FOR_APPROVAL' => $query->where(function ($q) {
                    $q->where(function ($q2) {
                        $q2->where('payment_status', 'payment_submitted')
                           ->orWhere(function ($q3) {
                               $q3->whereNotNull('payment_proof_url')
                                  ->where('payment_proof_url', '!=', '')
                                  ->whereNotIn('payment_status', ['paid', 'failed']);
                           })
                           ->orWhereHas('payments', function ($qp) {
                               $qp->where('status', 'submitted');
                           });
                    })->whereNotIn('payment_status', ['paid'])
                      ->whereNull('payment_confirmed_at')
                      ->where('status', '!=', 'cancelled');
                }),
                'ORDER_PLACED' => $query->whereIn('status', ['order_placed', 'placed']),
                'PAYMENT_PENDING' => $query->where(function ($q) {
                    $q->whereNotIn('status', ['order_placed', 'placed', 'cancelled'])
                      ->whereNotIn('payment_status', ['paid', 'payment_submitted'])
                      ->whereNull('payment_confirmed_at')
                      ->where(function ($q2) {
                          $q2->whereNull('payment_proof_url')->orWhere('payment_proof_url', '');
                      });
                }),
                'CANCELLED' => $query->where('status', 'cancelled'),
                default => null,
            };
        }

        // Date range filtering & validation (supports preset: today, yesterday, last_7_days, last_30_days, this_month, last_month, custom, and date_from / date_to)
        $dateFrom = $request->input('date_from', $request->input('start_date'));
        $dateTo = $request->input('date_to', $request->input('end_date'));
        $datePreset = $request->input('date_preset');

        $validator = Validator::make([
            'date_preset' => $datePreset,
            'date_from' => $dateFrom,
            'date_to' => $dateTo,
        ], [
            'date_preset' => ['nullable', 'string', 'in:all,today,yesterday,last_7_days,7days,last_30_days,30days,this_month,last_month,custom'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
        ]);

        if ($validator->fails()) {
            return $this->error('Invalid date filter parameters.', 422, $validator->errors());
        }

        $tz = config('business.timezone', 'Asia/Dhaka');
        $now = Carbon::now($tz);
        $startDate = null;
        $endDate = null;

        if ($datePreset && !in_array(strtolower($datePreset), ['all', 'custom'], true)) {
            match (strtolower($datePreset)) {
                'today' => [
                    $startDate = $now->copy()->startOfDay(),
                    $endDate = $now->copy()->endOfDay(),
                ],
                'yesterday' => [
                    $startDate = $now->copy()->subDay()->startOfDay(),
                    $endDate = $now->copy()->subDay()->endOfDay(),
                ],
                'last_7_days', '7days' => [
                    $startDate = $now->copy()->subDays(6)->startOfDay(),
                    $endDate = $now->copy()->endOfDay(),
                ],
                'last_30_days', '30days' => [
                    $startDate = $now->copy()->subDays(29)->startOfDay(),
                    $endDate = $now->copy()->endOfDay(),
                ],
                'this_month' => [
                    $startDate = $now->copy()->startOfMonth(),
                    $endDate = $now->copy()->endOfMonth(),
                ],
                'last_month' => [
                    $startDate = $now->copy()->subMonthNoOverflow()->startOfMonth(),
                    $endDate = $now->copy()->subMonthNoOverflow()->endOfMonth(),
                ],
                default => null,
            };
        } elseif ($dateFrom || $dateTo) {
            if ($dateFrom) {
                $startDate = Carbon::parse($dateFrom, $tz)->startOfDay();
            }
            if ($dateTo) {
                $endDate = Carbon::parse($dateTo, $tz)->endOfDay();
            }
        }

        if ($startDate && $endDate) {
            $query->whereBetween('created_at', [
                $startDate->copy()->setTimezone('UTC'),
                $endDate->copy()->setTimezone('UTC'),
            ]);
        } elseif ($startDate) {
            $query->where('created_at', '>=', $startDate->copy()->setTimezone('UTC'));
        } elseif ($endDate) {
            $query->where('created_at', '<=', $endDate->copy()->setTimezone('UTC'));
        }

        // Sorting
        $sort = $request->input('sort', 'created_at');
        $direction = $request->input('direction', 'desc');
        if (in_array($sort, ['created_at', 'total_amount', 'status', 'order_number'])) {
            $query->orderBy($sort, $direction === 'asc' ? 'asc' : 'desc');
        } else {
            $query->orderBy('created_at', 'desc');
        }

        $perPage = min((int) $request->input('per_page', 20), 100);
        $orders = $query->paginate($perPage);

        return $this->success($orders, 'Admin orders retrieved successfully');
    }

    /**
     * GET /api/v1/admin/orders/{id}
     * Retrieve full order details.
     */
    public function show(int|string $id): JsonResponse
    {
        $query = Order::with(['user', 'items.product.variants', 'items.variant', 'items.deliveredByAdmin', 'payments', 'statusEvents.user', 'emailDispatches', 'refunds.adminUser']);

        if (is_numeric($id)) {
            $order = $query->where('id', (int) $id)->first();
        } else {
            $order = $query->where('order_number', $id)->first();
        }

        if (!$order) {
            return $this->notFound('Order not found');
        }

        // Section 11 & 12: Enforce coupon sales data scoping
        $admin = request()->user();
        if ($admin && !$admin->isSuperAdmin()) {
            $isCouponSalesAdmin = $admin->rbacRoles()->where('slug', 'coupon_sales')->exists()
                && !$admin->rbacRoles()->whereIn('slug', ['order_manager', 'order_viewer'])->exists();

            if ($isCouponSalesAdmin) {
                $bindingService = app(\App\Services\Coupon\CouponAdminBindingService::class);
                $boundIds = $bindingService->getBoundCouponIds($admin);
                if (!$order->coupon_id || !in_array((int) $order->coupon_id, $boundIds, true)) {
                    return $this->forbidden("Forbidden: You do not have permission to view orders outside your assigned coupon scope.");
                }
            }
        }

        return $this->success(new OrderResource($order), 'Order details retrieved');
    }

    /**
     * PATCH /api/v1/admin/orders/{id}/status
     * Transition order status safely.
     */
    public function updateStatus(Request $request, int|string $id): JsonResponse
    {
        $order = Order::with('items')->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $validated = $request->validate([
            'status' => ['required', 'string', 'in:pending,processing,confirmed,shipped,delivered,cancelled,refunded,returned'],
            'note' => ['nullable', 'string', 'max:500'],
            'reason' => ['nullable', 'string', 'max:500'],
            'confirm_physical_receipt' => ['nullable', 'boolean'],
            'shipping_fee' => ['nullable', 'numeric', 'min:0'],
            'shipping_cost' => ['nullable', 'numeric', 'min:0'],
            'receipt' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
        ]);

        if ($request->filled('shipping_fee') && !preg_match('/^\d+(\.\d{1,2})?$/', (string) $request->input('shipping_fee'))) {
            return $this->error("Shipping fee must have at most 2 decimal places.", 422);
        }
        if ($request->filled('shipping_cost') && !preg_match('/^\d+(\.\d{1,2})?$/', (string) $request->input('shipping_cost'))) {
            return $this->error("Shipping cost must have at most 2 decimal places.", 422);
        }

        $newStatus = $validated['status'];
        $oldStatus = $order->status;
        $admin = $request->user();
        $cancellationReason = trim((string) ($request->input('reason') ?? $validated['note'] ?? ''));
        $note = $validated['note'] ?? ($cancellationReason ?: "Status updated from {$oldStatus} to {$newStatus} by admin.");

        // Validate state transitions
        // Note: Direct transition from pending/confirmed/processing directly to delivered is strictly forbidden.
        // Orders must be dispatched on shipment (Stage 05) before delivery can be confirmed.
        $validTransitions = [
            'pending' => ['confirmed', 'processing', 'shipped', 'cancelled', 'refunded'],
            'processing' => ['confirmed', 'shipped', 'cancelled', 'refunded'],
            'confirmed' => ['processing', 'shipped', 'cancelled', 'refunded'],
            'shipped' => ['delivered', 'refunded'],
            'delivered' => ['returned', 'refunded', 'cancelled'],
            'cancelled' => ['pending'], // Reopen eligible cancelled orders
            'returned' => ['refunded'],
            'refunded' => [],
        ];

        if ($oldStatus === $newStatus) {
            return $this->success(new OrderResource($order->load(['items', 'payments', 'statusEvents', 'refunds'])), 'Order status unchanged');
        }

        // Shipped order cancellation safeguard (Phase 4.4 Case C):
        // Orders that have physically left the warehouse and are in transit cannot be cancelled
        // via general cancellation, because goods are in transit with a carrier.
        if ($oldStatus === 'shipped' && $newStatus === 'cancelled') {
            return $this->error("Cannot cancel an order that has already been shipped. Shipped goods are currently in transit and cannot be automatically returned to inventory. Please wait for delivery and use the return workflow upon physical receipt.", 422);
        }

        // Delivered order return validation
        if ($newStatus === 'returned') {
            if ($oldStatus !== 'delivered' && $order->fulfillment_status !== 'delivered' && $order->customer_status !== Order::CUSTOMER_STATUS_DELIVERED) {
                return $this->error("Only delivered orders can be marked as Returned. Current status is '{$oldStatus}'.", 422);
            }

            if ($cancellationReason === '') {
                return $this->error("A non-empty return reason is required to mark a delivered order as Returned.", 422);
            }

            $confirmPhysicalReceipt = filter_var($request->input('confirm_physical_receipt'), FILTER_VALIDATE_BOOLEAN);
            if (!$confirmPhysicalReceipt) {
                return $this->error("Delivered orders require explicit confirmation that returned goods have been physically received (confirm_physical_receipt: true).", 422);
            }
        }

        // Reopening cancelled order validation
        if ($oldStatus === 'cancelled' && $newStatus === 'pending') {
            $hasCompletedRefund = $order->payment_status === 'refunded'
                || $order->refunds()->whereIn('status', ['completed', 'manual_recorded'])->exists();
            if ($hasCompletedRefund) {
                return $this->error("Cannot reopen order #{$order->order_number}: A financial refund has already been completed for this order.", 422);
            }

            $isDeliveredOrReturned = $order->fulfillment_status === 'returned'
                || !empty($order->payment_details['delivered_return_confirmed'])
                || $order->status === 'returned';
            if ($isDeliveredOrReturned) {
                return $this->error("Cannot reopen order #{$order->order_number}: Delivered or returned orders cannot be reopened to pending.", 422);
            }
        }

        // Strict Super Admin and Physical Receipt Gate for Delivered Order Cancellation (legacy compatibility)
        if ($oldStatus === 'delivered' && $newStatus === 'cancelled') {
            if (!$admin->isSuperAdmin()) {
                return $this->forbidden("Forbidden: Only Super Administrators have authority to cancel delivered orders.");
            }

            if ($cancellationReason === '') {
                return $this->error("A non-empty cancellation reason is required to cancel a delivered order.", 422);
            }

            $confirmPhysicalReceipt = filter_var($request->input('confirm_physical_receipt'), FILTER_VALIDATE_BOOLEAN);
            if (!$confirmPhysicalReceipt) {
                return $this->error("Delivered orders require explicit confirmation that returned goods have been physically received (confirm_physical_receipt: true).", 422);
            }
        }

        // Enforce state transition permissions
        if ($newStatus === 'confirmed' && !$this->authorization->can($admin, 'order.confirm')) {
            return $this->forbidden("Forbidden: you do not have the 'order.confirm' permission to confirm orders.");
        }
        if ($newStatus === 'cancelled' && !$this->authorization->can($admin, 'order.cancel')) {
            return $this->forbidden("Forbidden: you do not have the 'order.cancel' permission to cancel orders.");
        }
        if ($newStatus === 'processing' && !$this->authorization->can($admin, 'order.mark_processing')) {
            return $this->forbidden("Forbidden: you do not have the 'order.mark_processing' permission.");
        }
        if ($newStatus === 'shipped' && !$this->authorization->can($admin, 'order.mark_shipped')) {
            return $this->forbidden("Forbidden: you do not have the 'order.mark_shipped' permission.");
        }
        if ($newStatus === 'delivered' && !$this->authorization->can($admin, 'order.mark_delivered')) {
            return $this->forbidden("Forbidden: you do not have the 'order.mark_delivered' permission.");
        }

        // Section 2: Payment Approval Confirmation Gate
        // Cannot confirm or advance to processing/shipped if payment is not approved (unless commercial credit terms)
        if (in_array($newStatus, ['processing', 'confirmed', 'shipped'], true) && strtolower((string) $order->payment_status) !== 'paid' && !in_array(strtolower((string) $order->payment_method), ['net_30', 'net_60', 'terms'], true)) {
            return $this->error("Cannot transition order to '{$newStatus}' before payment approval. Payment must be approved first.", 422);
        }

        // Section 2: Cannot skip confirmation directly to shipped/delivered from unconfirmed placement
        if (in_array($newStatus, ['shipped', 'delivered'], true) && in_array(strtolower((string) $oldStatus), ['pending', 'placed', 'order_placed'], true)) {
            return $this->error("Cannot transition directly from '{$oldStatus}' to '{$newStatus}'. Order must be confirmed first.", 422);
        }

        // Section 3: Delivery Confirmation Prerequisite Gate
        // An order can ONLY transition to 'delivered' if it has already been dispatched on shipment (Stage 05).
        // Transition directly from pending, placed, processing, or confirmed without prior shipment is strictly blocked.
        $isOnShipment = strtolower((string) $oldStatus) === 'shipped'
            || in_array(strtolower((string) $order->fulfillment_status), ['shipped', 'partial', 'partially_shipped'], true)
            || $order->customer_status === Order::CUSTOMER_STATUS_ON_SHIPMENT;

        if ($newStatus === 'delivered' && !$isOnShipment && $order->customer_status !== Order::CUSTOMER_STATUS_DELIVERED) {
            return $this->error("Cannot transition order directly from '{$oldStatus}' to 'delivered'. Order must be dispatched on shipment (Stage 05) before delivery can be confirmed.", 422);
        }

        // Issue A: Partial-Shipment Delivery Safety:
        // Whole-order delivery is strictly blocked if any product line remains unshipped,
        // or if the order has zero items, or is cancelled/refunded.
        if ($newStatus === 'delivered' && !$order->isPos()) {
            if (in_array(strtolower((string) $oldStatus), ['cancelled', 'refunded'], true)) {
                return $this->error("Cannot update delivery status on a cancelled or refunded order.", 422);
            }

            $totalItems = $order->items()->count();
            if ($totalItems === 0) {
                return $this->error("Cannot mark order as delivered because the order has no items.", 422);
            }

            $unshippedCount = $order->items()
                ->whereNotIn('fulfillment_status', ['shipped', 'delivered'])
                ->count();

            if ($unshippedCount > 0) {
                return $this->error("Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually.", 422);
            }
        } elseif ($newStatus === 'delivered' && $order->isPos()) {
            if (in_array(strtolower((string) $oldStatus), ['cancelled', 'refunded', 'returned'], true)) {
                return $this->error("Cannot update delivery status on an order with status '{$oldStatus}'.", 422);
            }
        }

        if ($newStatus === 'delivered' && ($isOnShipment || $order->isPos())) {
            // Permitted: order has reached Stage 05 (On Shipment) OR is an in-store POS sale
        } elseif (isset($validTransitions[$oldStatus]) && !in_array($newStatus, $validTransitions[$oldStatus])) {
            return $this->error("Invalid status transition from '{$oldStatus}' to '{$newStatus}'.", 422);
        }

        // Guard against reopening cancelled orders with partially restored inventory or outstanding shipped goods
        if ($oldStatus === 'cancelled' && $newStatus === 'pending') {
            $details = is_array($order->payment_details)
                ? $order->payment_details
                : (json_decode($order->payment_details, true) ?: []);

            $hasOutstandingShippedGoods = $order->items()
                ->whereIn('fulfillment_status', ['shipped', 'delivered'])
                ->where(function ($q) use ($details) {
                    $restoredIds = $details['restored_item_ids'] ?? [];
                    if (!empty($restoredIds)) {
                        $q->whereNotIn('id', $restoredIds);
                    }
                })
                ->exists();

            if (!empty($details['inventory_partially_restored']) || ($hasOutstandingShippedGoods && empty($details['inventory_restored']))) {
                return $this->error(
                    "Cannot reopen order #{$order->order_number}: This order has partially reconciled inventory with outstanding shipped goods. Please complete physical-return or inventory-reconciliation handling before reopening.",
                    422
                );
            }

            $isDeliveredOrReturned = $order->fulfillment_status === 'returned'
                || !empty($details['delivered_return_confirmed'])
                || !empty($details['physical_return_confirmed']);
            if ($isDeliveredOrReturned) {
                return $this->error("Cannot reopen order #{$order->order_number}: Delivered or returned orders cannot be reopened to pending.", 422);
            }
        }

        // Optional Admin Receipt Attachment during order confirmation / status update
        $adminReceiptPath = null;

        try {
            DB::transaction(function () use ($order, $oldStatus, $newStatus, $admin, $note, $cancellationReason, $request, $id, &$adminReceiptPath) {
                $lockedOrder = Order::where('id', $order->id)->lockForUpdate()->firstOrFail();
                if ($lockedOrder->status !== $oldStatus) {
                    throw new \DomainException("Order status was concurrently modified by another process (current status: {$lockedOrder->status}).");
                }

                // Strict invariant re-verification inside the row lock
                if ($newStatus === 'delivered' && !$lockedOrder->isPos()) {
                    $unshippedCount = $lockedOrder->items()
                        ->whereNotIn('fulfillment_status', ['shipped', 'delivered'])
                        ->count();
                    if ($unshippedCount > 0) {
                        throw new \DomainException("Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually.");
                    }
                }

                $adminReceiptUrl  = null;
                $adminReceiptName = null;
                if ($request->hasFile('receipt')) {
                    $adminFile        = $request->file('receipt');
            $receiptService   = app(\App\Services\ReceiptImageService::class);
            $orderIdentifier  = is_numeric($id) ? "order_{$id}" : (string) $id;
            $receiptData      = $receiptService->convertAndStore($adminFile, $orderIdentifier, $lockedOrder->id);
            $adminReceiptPath = $receiptData['path'];
                    $adminReceiptUrl  = $receiptData['url'];
                    $adminReceiptName = $receiptData['original_name'];
                }

                $updateData = ['status' => $newStatus];

                if ($request->has('shipping_fee') || $request->has('shipping_cost')) {
                    $feeVal = $request->input('shipping_fee') ?? $request->input('shipping_cost');
                    if ($feeVal !== null && $feeVal !== '') {
                        $fee = max(0.0, round((float) $feeVal, 2));
                        $totals = $lockedOrder->calculateAuthoritativeTotal($fee);
                        $updateData['shipping_cost'] = $totals['shipping_cost'];
                        $updateData['total_amount'] = $totals['total_amount'];

                        $currentPaid = (float) ($lockedOrder->paid_amount ?? 0.0);
                        $balanceDue = max(0.0, round($totals['total_amount'] - $currentPaid, 2));
                        $updateData['balance_due'] = $balanceDue;

                        if ($balanceDue <= 0.0001 && $totals['total_amount'] > 0 && $currentPaid > 0) {
                            $updateData['payment_status'] = 'paid';
                        } elseif ($currentPaid > 0 && $balanceDue > 0.0001) {
                            $updateData['payment_status'] = 'partial';
                        }

                        $details = is_array($lockedOrder->payment_details) ? $lockedOrder->payment_details : (json_decode($lockedOrder->payment_details, true) ?: []);
                        $details['shipping_fee'] = $totals['shipping_cost'];
                        $details['shipping_cost'] = $totals['shipping_cost'];
                        $details['total_amount'] = $totals['total_amount'];
                        $details['customer_collectible_total'] = $totals['customer_collectible_total'];
                        $details['commercial_invoice_total'] = $totals['commercial_invoice_total'];
                        $details['balance_due'] = $balanceDue;
                        if (isset($updateData['payment_status'])) {
                            $details['payment_status'] = strtoupper($updateData['payment_status']);
                        }
                        $updateData['payment_details'] = $details;
                    }
                }

                if ($adminReceiptUrl) {
                    $updateData['payment_proof_url'] = $adminReceiptUrl;
                    $details = is_array($lockedOrder->payment_details) ? $lockedOrder->payment_details : (json_decode($lockedOrder->payment_details, true) ?: []);
                    $details['receipt_url'] = $adminReceiptUrl;
                    $details['receipt_original_name'] = $adminReceiptName;
                    $updateData['payment_details'] = $details;

                    $latestPayment = $lockedOrder->payments()->where('status', 'submitted')->latest()->first()
                        ?? $lockedOrder->payments()->latest()->first();
                    if ($latestPayment) {
                        $latestPayment->update([
                            'receipt_url' => $adminReceiptUrl,
                            'receipt_original_name' => $adminReceiptName,
                        ]);
                    }
                }

                // If moving to returned from delivered, restore stock upon confirmed physical receipt
                if ($newStatus === 'returned') {
                    $updateData['fulfillment_status'] = 'returned';
                    $details = is_array($lockedOrder->payment_details)
                        ? $lockedOrder->payment_details
                        : (json_decode($lockedOrder->payment_details, true) ?: []);
                    $details['delivered_return_confirmed'] = true;
                    $details['returned_at'] = now()->toIso8601String();
                    $details['returned_by'] = $admin->id;
                    $details['returned_by_name'] = $admin->name;
                    $details['return_reason'] = $cancellationReason;
                    $updateData['payment_details'] = $details;
                    $lockedOrder->restoreInventory($admin->id, "Post-delivery return: Order #{$lockedOrder->order_number} returned ({$cancellationReason})", true);
                } elseif ($oldStatus === 'cancelled' && $newStatus === 'pending') {
                    // Reopening cancelled order: verify eligibility and re-reserve inventory
                    $details = is_array($lockedOrder->payment_details)
                        ? $lockedOrder->payment_details
                        : (json_decode($lockedOrder->payment_details, true) ?: []);

                    $hasOutstandingShippedGoods = $lockedOrder->items()
                        ->whereIn('fulfillment_status', ['shipped', 'delivered'])
                        ->where(function ($q) use ($details) {
                            $restoredIds = $details['restored_item_ids'] ?? [];
                            if (!empty($restoredIds)) {
                                $q->whereNotIn('id', $restoredIds);
                            }
                        })
                        ->exists();

                    if (!empty($details['inventory_partially_restored']) || ($hasOutstandingShippedGoods && empty($details['inventory_restored']))) {
                        throw new \DomainException("Cannot reopen order #{$lockedOrder->order_number}: This order has partially reconciled inventory with outstanding shipped goods. Please complete physical-return or inventory-reconciliation handling before reopening.");
                    }

                    $isDeliveredOrReturned = $lockedOrder->fulfillment_status === 'returned'
                        || !empty($details['delivered_return_confirmed'])
                        || !empty($details['physical_return_confirmed']);
                    if ($isDeliveredOrReturned) {
                        throw new \DomainException("Cannot reopen order #{$lockedOrder->order_number}: Delivered or returned orders cannot be reopened to pending.");
                    }

                    $needsStockReservation = !empty($details['inventory_restored']) || empty($details['inventory_decremented']);
                    if ($needsStockReservation) {
                        $lockedOrder->decrementInventory($admin->id, "Order #{$lockedOrder->order_number} reopened from cancelled by Admin {$admin->name}");
                        $details = is_array($lockedOrder->payment_details)
                            ? $lockedOrder->payment_details
                            : (json_decode($lockedOrder->payment_details, true) ?: []);
                    }
                    $details['reopened_at'] = now()->toIso8601String();
                    $details['reopened_by'] = $admin->id;
                    $details['reopened_by_name'] = $admin->name;
                    $details['reopen_reason'] = $note;
                    $updateData['payment_details'] = $details;
                    if ($lockedOrder->fulfillment_status === 'cancelled') {
                        $updateData['fulfillment_status'] = 'unfulfilled';
                    }
                } elseif ($newStatus === 'cancelled' && $oldStatus !== 'cancelled') {
                    // If moving to cancelled from an active status, restore stock ONLY if it was previously decremented
                    if ($oldStatus === 'delivered') {
                        $updateData['fulfillment_status'] = 'returned';
                        $lockedOrder->restoreInventory($admin->id, "Post-delivery return: Order #{$lockedOrder->order_number} cancelled by Super Admin ({$cancellationReason})", true);
                    } elseif ($oldStatus === 'shipped') {
                        // Invariant: Shipped orders represent goods in transit with carrier.
                        // Do not restock warehouse inventory for goods in transit without certified return.
                    } else {
                        $lockedOrder->restoreInventory($admin->id, "Order #{$lockedOrder->order_number} cancelled by admin, stock restored");
                    }
                }

                // Synchronize child item fulfillment states
                if ($newStatus === 'shipped') {
                    $updateData['fulfillment_status'] = 'shipped';
                    $lockedOrder->items()->where('fulfillment_status', 'unfulfilled')->update([
                        'fulfillment_status' => 'shipped',
                    ]);
                } elseif ($newStatus === 'delivered') {
                    if ($lockedOrder->isPos()) {
                        $updateData['fulfillment_status'] = 'handed_over';
                        $details = is_array($lockedOrder->payment_details) ? $lockedOrder->payment_details : (json_decode($lockedOrder->payment_details, true) ?: []);
                        $details['handed_over_at'] = now()->toIso8601String();
                        $details['handed_over_by'] = $admin->id;
                        $details['handed_over_by_name'] = $admin->name;
                        if (!empty($note)) {
                            $details['handed_over_note'] = $note;
                        }
                        $updateData['payment_details'] = $details;
                        $lockedOrder->items()->update([
                            'fulfillment_status' => 'delivered',
                            'delivered_at' => now(),
                            'delivered_by_admin_id' => $admin->id,
                        ]);
                    } else {
                        $updateData['fulfillment_status'] = 'delivered';
                        // Mark only eligible shipped items as delivered (preserving already delivered items)
                        $lockedOrder->items()->where('fulfillment_status', 'shipped')->update([
                            'fulfillment_status' => 'delivered',
                            'delivered_at' => now(),
                            'delivered_by_admin_id' => $admin->id,
                        ]);
                    }
                }

                $lockedOrder->update($updateData);

                if ($newStatus === 'returned') {
                    OrderStatusEvent::create([
                        'order_id' => $lockedOrder->id,
                        'user_id' => $admin->id,
                        'event_type' => 'delivered_order_returned',
                        'message' => "Delivered order marked as Returned by Admin {$admin->name}. Physical return confirmed. Reason: {$cancellationReason}",
                    ]);
                } elseif ($oldStatus === 'cancelled' && $newStatus === 'pending') {
                    OrderStatusEvent::create([
                        'order_id' => $lockedOrder->id,
                        'user_id' => $admin->id,
                        'event_type' => 'order_reopened',
                        'message' => "Order reopened from Cancelled to Pending by Admin {$admin->name}. Reason: {$note}",
                    ]);
                } elseif ($oldStatus === 'delivered' && $newStatus === 'cancelled') {
                    OrderStatusEvent::create([
                        'order_id' => $lockedOrder->id,
                        'user_id' => $admin->id,
                        'event_type' => 'delivered_order_cancelled_and_returned',
                        'message' => "Delivered order cancelled and returned by Super Admin. Physical return confirmed. Reason: {$cancellationReason}",
                    ]);
                } elseif ($newStatus === 'delivered' && $lockedOrder->isPos()) {
                    OrderStatusEvent::create([
                        'order_id' => $lockedOrder->id,
                        'user_id' => $admin->id,
                        'event_type' => 'pos_handed_over',
                        'message' => "Order #{$lockedOrder->order_number} handed over to customer in-store by Admin {$admin->name}." . (!empty($note) ? " Note: {$note}" : ""),
                    ]);
                } else {
                    OrderStatusEvent::create([
                        'order_id' => $lockedOrder->id,
                        'user_id' => $admin->id,
                        'event_type' => "status_changed_to_{$newStatus}",
                        'message' => $note,
                    ]);
                }

                ActivityLogger::log('order.status_changed', $lockedOrder, [
                    'order_number' => $lockedOrder->order_number,
                    'old_status' => $oldStatus,
                    'new_status' => $newStatus,
                    'note' => $note,
                ], $admin);
            });
        } catch (\DomainException $e) {
            if ($adminReceiptPath) {
                try {
                    \Illuminate\Support\Facades\Storage::disk('local')->delete($adminReceiptPath);
                    \Illuminate\Support\Facades\Storage::disk('public')->delete($adminReceiptPath);
                    if (!empty($receiptData['original_path']) && $receiptData['original_path'] !== $adminReceiptPath) {
                        \Illuminate\Support\Facades\Storage::disk('local')->delete($receiptData['original_path']);
                    }
                } catch (\Throwable $delEx) {
                    \Illuminate\Support\Facades\Log::warning("Failed to clean up receipt after aborted status update: " . $delEx->getMessage());
                }
            }
            return $this->error($e->getMessage(), 422);
        } catch (\Throwable $e) {
            if ($adminReceiptPath) {
                try {
                    \Illuminate\Support\Facades\Storage::disk('local')->delete($adminReceiptPath);
                    \Illuminate\Support\Facades\Storage::disk('public')->delete($adminReceiptPath);
                    if (!empty($receiptData['original_path']) && $receiptData['original_path'] !== $adminReceiptPath) {
                        \Illuminate\Support\Facades\Storage::disk('local')->delete($receiptData['original_path']);
                    }
                } catch (\Throwable $delEx) {
                    \Illuminate\Support\Facades\Log::warning("Failed to clean up receipt after aborted status update: " . $delEx->getMessage());
                }
            }
            throw $e;
        }

        // Invalidate Coupon Sales cache when order status changes qualifying eligibility
        // (e.g. cancelled/refunded orders leave the qualifying sales scope)
        if ($order->coupon_id && in_array($newStatus, ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded', 'returned'], true)) {
            try {
                \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();
                if ($order->coupon_manager_user_id) {
                    \App\Services\Cache\CouponSalesCacheService::invalidateAdmin((int) $order->coupon_manager_user_id);
                }
            } catch (\Throwable $cacheEx) {
                \Illuminate\Support\Facades\Log::warning('CouponSalesCacheService::invalidateGlobal failed after order status change: ' . $cacheEx->getMessage());
            }
        }

        // Dispatch canonical lifecycle notification
        if ($newStatus === 'delivered') {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_DELIVERED);
        } elseif ($newStatus === 'shipped') {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_ON_SHIPMENT);
        } elseif ($newStatus === 'confirmed') {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_ORDER_CONFIRMED);

            // Transactional Email: Queue order confirmed notification (safely post-commit)
            try {
                app(\App\Services\Mail\OrderEmailService::class)->queueOrderConfirmed($order);
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::error("Failed to queue order confirmed email for Order #{$order->order_number}: " . $e->getMessage());
            }
        } elseif ($newStatus === 'returned') {
            $msg = "Your delivered order #{$order->order_number} has been returned. Reason: {$cancellationReason}";
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_RETURNED, $msg);
        } elseif ($newStatus === 'pending' && $oldStatus === 'cancelled') {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_PAYMENT_PENDING, "Your order #{$order->order_number} has been reopened and is now Pending.");
        } elseif ($newStatus === 'cancelled') {
            $msg = $oldStatus === 'delivered'
                ? "Your delivered order has been returned and cancelled. Reason: {$cancellationReason}"
                : $note;
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_CANCELLED, $msg);
        }

        return $this->success(new OrderResource($order->fresh(['items', 'payments', 'statusEvents', 'refunds'])), 'Order status updated successfully');
    }

    /**
     * POST /api/v1/admin/orders/{id}/handover
     * Dedicated POS in-store physical handover fulfillment action.
     * Marks POS order as delivered without requiring export carrier dispatch.
     * Does NOT duplicate inventory decrement (stock decremented at POS checkout).
     */
    public function handover(Request $request, int|string $id): JsonResponse
    {
        $order = Order::with('items')->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $admin = $this->resolveAdminUser($request);
        if (!$admin) {
            return $this->unauthorized("Unauthorized admin context.");
        }

        if (!$admin->isSuperAdmin() && !$this->authorization->can($admin, 'order.update_status') && !$this->authorization->can($admin, 'order.mark_delivered')) {
            return $this->forbidden("Forbidden: You do not have permission to hand over orders.");
        }

        if (!$order->isPos()) {
            return $this->error("The handover action is only available for Point of Sale (POS) orders.", 422);
        }

        if (in_array(strtolower((string) $order->status), ['cancelled', 'refunded', 'returned'], true)) {
            return $this->error("Cannot hand over an order with status '{$order->status}'.", 422);
        }

        if ($order->fulfillment_status === 'handed_over' || $order->status === 'delivered') {
            return $this->error("Order #{$order->order_number} has already been handed over to the customer.", 422);
        }

        $validated = $request->validate([
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $note = trim((string) ($validated['note'] ?? ''));

        try {
            DB::transaction(function () use ($order, $admin, $note) {
                $lockedOrder = Order::where('id', $order->id)->lockForUpdate()->firstOrFail();

                if ($lockedOrder->fulfillment_status === 'handed_over' || $lockedOrder->status === 'delivered') {
                    throw new \DomainException("Order #{$lockedOrder->order_number} has already been handed over to the customer.");
                }

                $details = is_array($lockedOrder->payment_details)
                    ? $lockedOrder->payment_details
                    : (json_decode($lockedOrder->payment_details, true) ?: []);

                $details['handed_over_at'] = now()->toIso8601String();
                $details['handed_over_by'] = $admin->id;
                $details['handed_over_by_name'] = $admin->name;
                if (!empty($note)) {
                    $details['handed_over_note'] = $note;
                }

                $lockedOrder->update([
                    'status' => 'delivered',
                    'fulfillment_status' => 'handed_over',
                    'payment_details' => $details,
                ]);

                $lockedOrder->items()->update([
                    'fulfillment_status' => 'delivered',
                    'delivered_at' => now(),
                    'delivered_by_admin_id' => $admin->id,
                ]);

                $eventMsg = "Order #{$lockedOrder->order_number} handed over to customer in-store by Admin {$admin->name}." . (!empty($note) ? " Note: {$note}" : "");
                OrderStatusEvent::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $admin->id,
                    'event_type' => 'pos_handed_over',
                    'message' => $eventMsg,
                ]);

                ActivityLogger::log('order.pos_handed_over', $lockedOrder, [
                    'order_number' => $lockedOrder->order_number,
                    'admin_id' => $admin->id,
                    'admin_name' => $admin->name,
                    'note' => $note,
                ], $admin);
            });
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        return $this->success(
            new OrderResource($order->fresh(['items', 'payments', 'statusEvents', 'refunds'])),
            "Order #{$order->order_number} has been successfully handed over to customer."
        );
    }

    /**
     * PATCH /api/v1/admin/orders/{id}/fulfillment
     * Update fulfillment status.
     */
    public function updateFulfillment(Request $request, int|string $id): JsonResponse
    {
        $order = Order::where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $validated = $request->validate([
            'fulfillment_status' => ['required', 'string', 'in:unfulfilled,partial,fulfilled,shipped,delivered'],
            'tracking_number' => ['nullable', 'string', 'max:100'],
            'carrier' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $admin = $request->user();

        // Section 2 & 3: Cannot fulfill, ship, or deliver order before payment approval or before confirmation
        if (in_array($validated['fulfillment_status'], ['shipped', 'fulfilled', 'delivered'], true)) {
            if (strtolower((string) $order->payment_status) !== 'paid' && !in_array(strtolower((string) $order->payment_method), ['net_30', 'net_60', 'terms'], true)) {
                return $this->error("Cannot fulfill, ship, or deliver order before payment approval. Payment must be approved first.", 422);
            }
            if (!in_array($order->customer_status, [Order::CUSTOMER_STATUS_ORDER_CONFIRMED, Order::CUSTOMER_STATUS_ON_SHIPMENT, Order::CUSTOMER_STATUS_DELIVERED], true)) {
                return $this->error("Cannot fulfill or ship order before it is confirmed.", 422);
            }
        }

        // Section 3: Delivery Confirmation Prerequisite Gate & Permission Check
        if ($validated['fulfillment_status'] === 'delivered') {
            if (!$admin->isSuperAdmin() && !$this->authorization->can($admin, 'order.mark_delivered')) {
                return $this->forbidden("Forbidden: you do not have the 'order.mark_delivered' permission to mark orders delivered.");
            }

            if (in_array(strtolower((string) $order->status), ['cancelled', 'refunded'], true)) {
                return $this->error("Cannot update delivery status on a cancelled or refunded order.", 422);
            }

            $isPos = $order->isPos();
            $isOnShipment = strtolower((string) $order->status) === 'shipped'
                || in_array(strtolower((string) $order->fulfillment_status), ['shipped', 'partial', 'partially_shipped'], true)
                || $order->customer_status === Order::CUSTOMER_STATUS_ON_SHIPMENT;

            if (!$isPos && !$isOnShipment && $order->customer_status !== Order::CUSTOMER_STATUS_DELIVERED) {
                return $this->error("Cannot transition fulfillment directly to 'delivered'. Order must be dispatched on shipment (Stage 05) before delivery can be confirmed.", 422);
            }

            if (!$isPos) {
                $totalItems = $order->items()->count();
                if ($totalItems === 0) {
                    return $this->error("Cannot mark order fulfillment as delivered because the order has no items.", 422);
                }

                $unshippedCount = $order->items()
                    ->whereNotIn('fulfillment_status', ['shipped', 'delivered'])
                    ->count();

                if ($unshippedCount > 0) {
                    return $this->error("Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually.", 422);
                }
            }
        }

        if ($order->fulfillment_status === $validated['fulfillment_status'] && ($validated['fulfillment_status'] !== 'delivered' || $order->status === 'delivered')) {
            return $this->success(new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])), 'Fulfillment status unchanged');
        }

        try {
            DB::transaction(function () use ($order, $validated, $admin) {
                $lockedOrder = Order::where('id', $order->id)->lockForUpdate()->firstOrFail();

                if ($validated['fulfillment_status'] === 'delivered') {
                    if (!$lockedOrder->isPos()) {
                        $unshippedCount = $lockedOrder->items()
                            ->whereNotIn('fulfillment_status', ['shipped', 'delivered'])
                            ->count();
                        if ($unshippedCount > 0) {
                            throw new \DomainException("Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually.");
                        }
                    }
                }

                $targetFulfillment = $validated['fulfillment_status'];
                if ($lockedOrder->isPos() && $targetFulfillment === 'delivered') {
                    $targetFulfillment = 'handed_over';
                }

                $updateData = [
                    'fulfillment_status' => $targetFulfillment,
                ];
                if ($validated['fulfillment_status'] === 'delivered' || $targetFulfillment === 'handed_over') {
                    $updateData['status'] = 'delivered';
                    if ($lockedOrder->isPos()) {
                        $details = is_array($lockedOrder->payment_details) ? $lockedOrder->payment_details : (json_decode($lockedOrder->payment_details, true) ?: []);
                        $details['handed_over_at'] = now()->toIso8601String();
                        $details['handed_over_by'] = $admin->id;
                        $details['handed_over_by_name'] = $admin->name;
                        if (!empty($validated['note'])) {
                            $details['handed_over_note'] = $validated['note'];
                        }
                        $updateData['payment_details'] = $details;
                    }
                }
                if (!empty($validated['tracking_number'])) {
                    $updateData['tracking_number'] = $validated['tracking_number'];
                }
                if (!empty($validated['carrier'])) {
                    $updateData['carrier'] = $validated['carrier'];
                }

                $lockedOrder->update($updateData);

                // Synchronize child order item fulfillment statuses
                if (in_array($validated['fulfillment_status'], ['shipped', 'fulfilled'], true)) {
                    $lockedOrder->items()->where('fulfillment_status', 'unfulfilled')->update([
                        'fulfillment_status' => 'shipped',
                    ]);
                } elseif ($validated['fulfillment_status'] === 'delivered' || $targetFulfillment === 'handed_over') {
                    if ($lockedOrder->isPos()) {
                        $lockedOrder->items()->update([
                            'fulfillment_status' => 'delivered',
                            'delivered_at' => now(),
                            'delivered_by_admin_id' => $admin->id,
                        ]);
                    } else {
                        // Mark only eligible shipped items as delivered
                        $lockedOrder->items()->where('fulfillment_status', 'shipped')->update([
                            'fulfillment_status' => 'delivered',
                            'delivered_at' => now(),
                            'delivered_by_admin_id' => $admin->id,
                        ]);
                    }
                }

                $msg = "Fulfillment status updated to {$validated['fulfillment_status']}.";
                if (!empty($validated['tracking_number'])) {
                    $msg .= " Tracking: {$validated['tracking_number']} ({$validated['carrier']}).";
                }

                OrderStatusEvent::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $admin->id,
                    'event_type' => $validated['fulfillment_status'] === 'delivered' ? 'fulfillment_delivered' : 'fulfillment_updated',
                    'message' => $msg,
                ]);
            });
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        // Dispatch canonical lifecycle notification
        if ($validated['fulfillment_status'] === 'delivered') {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_DELIVERED);
        } elseif (in_array($validated['fulfillment_status'], ['shipped', 'fulfilled'], true)) {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_ON_SHIPMENT);
        }

        return $this->success(new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])), 'Fulfillment updated successfully');
    }

    /**
     * PATCH /api/v1/admin/orders/{id}/items/{itemId}/delivery
     * Mark an individual shipped line item as Delivered (Requirement B).
     * Automatically updates parent order fulfillment state upon full delivery.
     */
    public function deliverItem(Request $request, int|string $id, int|string $itemId): JsonResponse
    {
        $admin = $request->user();
        if (!$admin) {
            return $this->unauthorized();
        }
        if (!$admin->isAdmin()) {
            return $this->forbidden("Forbidden: Customer accounts cannot perform admin delivery operations.");
        }

        if (!$admin->isSuperAdmin() && !$this->authorization->can($admin, 'order.update_status') && !$this->authorization->can($admin, 'order.update_fulfillment') && !$this->authorization->can($admin, 'order.mark_delivered')) {
            return $this->forbidden("Forbidden: you do not have permission to update item delivery status.");
        }

        $note = $request->input('note', null);
        $alreadyDelivered = false;
        $allDeliveredNow = false;
        $order = null;
        $item = null;

        try {
            DB::transaction(function () use ($id, $itemId, $admin, $note, &$order, &$item, &$alreadyDelivered, &$allDeliveredNow) {
                // Pessimistic row locking inside active transaction
                $order = Order::where(function ($q) use ($id) {
                    if (is_numeric($id)) {
                        $q->where('id', (int) $id);
                    } else {
                        $q->where('order_number', $id);
                    }
                })->lockForUpdate()->firstOrFail();

                // Target item locked inside active transaction
                $item = OrderItem::where('id', (int) $itemId)
                    ->where('order_id', $order->id)
                    ->lockForUpdate()
                    ->first();

                if (!$item) {
                    throw new \Illuminate\Database\Eloquent\ModelNotFoundException("Order item #{$itemId} not found on Order #{$order->order_number}.");
                }

                // Cannot modify cancelled or refunded orders
                if (in_array(strtolower((string) $order->status), ['cancelled', 'refunded'], true)) {
                    throw new \DomainException("Cannot update delivery status on a cancelled or refunded order.");
                }

                // Parent order must have reached shipped / on_shipment state
                $parentEligible = in_array(strtolower((string) $order->status), ['shipped', 'delivered'], true)
                    || in_array(strtolower((string) $order->fulfillment_status), ['shipped', 'partial', 'partially_shipped', 'delivered'], true)
                    || in_array($order->customer_status, [Order::CUSTOMER_STATUS_ON_SHIPMENT, Order::CUSTOMER_STATUS_DELIVERED], true);

                if (!$parentEligible) {
                    throw new \DomainException("Cannot mark item as delivered before order has been placed on shipment.");
                }

                // Idempotency: if already delivered, safe return without creating duplicate events
                if ($item->fulfillment_status === 'delivered') {
                    $alreadyDelivered = true;
                    return;
                }

                // Section 7 Invariant: Only shipped line items can be marked Delivered
                if ($item->fulfillment_status !== 'shipped') {
                    throw new \DomainException("Cannot mark item as delivered because it has not been marked as shipped (current item fulfillment: '{$item->fulfillment_status}').");
                }

                $item->update([
                    'fulfillment_status' => 'delivered',
                    'delivered_at' => now(),
                    'delivered_by_admin_id' => $admin->id,
                ]);

                $defaultNote = "Line item '{$item->product_name}' confirmed delivered by admin.";
                $message = $note ?: $defaultNote;

                OrderStatusEvent::create([
                    'order_id' => $order->id,
                    'user_id' => $admin->id,
                    'event_type' => 'item_delivered',
                    'message' => $message,
                ]);

                // Parent status aggregation:
                // Check if all items belonging to this order are now delivered (prevent vacuous truth if 0 items)
                $totalItems = $order->items()->count();
                $remainingUndelivered = $order->items()->where('fulfillment_status', '!=', 'delivered')->count();

                if ($totalItems > 0 && $remainingUndelivered === 0) {
                    // All items delivered -> parent order transitions to delivered
                    $order->update([
                        'status' => 'delivered',
                        'fulfillment_status' => 'delivered',
                    ]);

                    OrderStatusEvent::create([
                        'order_id' => $order->id,
                        'user_id' => $admin->id,
                        'event_type' => 'fulfillment_delivered',
                        'message' => "All line items delivered. Order #{$order->order_number} marked as Delivered.",
                    ]);

                    $allDeliveredNow = true;
                } else {
                    // Some items delivered, some remaining -> parent fulfillment is partial, status remains shipped
                    if ($order->fulfillment_status !== 'partial') {
                        $order->update([
                            'fulfillment_status' => 'partial',
                        ]);
                    }
                }

                ActivityLogger::log('order.item_delivered', $order, [
                    'order_number' => $order->order_number,
                    'item_id' => $item->id,
                    'product_name' => $item->product_name,
                    'note' => $message,
                ], $admin);
            });
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return $this->error($e->getMessage(), 404);
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        if ($alreadyDelivered) {
            return $this->success(
                new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])),
                "Item '{$item->product_name}' was already marked as delivered."
            );
        }

        if ($allDeliveredNow) {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_DELIVERED);
        }

        return $this->success(
            new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])),
            "Item '{$item->product_name}' marked as Delivered successfully."
        );
    }

    /**
     * POST /api/v1/admin/orders/{id}/payment-proof/review
     * Review submitted offline payment proof (approve / reject).
     */
    public function reviewPaymentProof(Request $request, int|string $id): JsonResponse
    {
        $order = Order::with('payments')->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $validated = $request->validate([
            'action'          => ['required', 'string', 'in:approve,reject,verify'],
            'note'            => ['nullable', 'string', 'max:1000'],
            'payment_details' => ['nullable', 'string', 'max:2000'],
            'payment_method'  => ['nullable', 'string', 'max:50'],
            'transaction_id'  => ['nullable', 'string', 'max:100'],
            'payer_name'      => ['nullable', 'string', 'max:255'],
            'bank_name'       => ['nullable', 'string', 'max:255'],
            'account_number'  => ['nullable', 'string', 'max:100'],
            'payment_amount'  => ['nullable', 'numeric', 'min:0'],
            'shipping_fee'    => ['nullable', 'numeric', 'min:0'],
            'shipping_cost'   => ['nullable', 'numeric', 'min:0'],
            'payment_date'    => ['nullable', 'date'],
            'receipt'         => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
        ]);

        if ($request->filled('shipping_fee') && !preg_match('/^\d+(\.\d{1,2})?$/', (string) $request->input('shipping_fee'))) {
            return $this->error("Shipping fee must have at most 2 decimal places.", 422);
        }
        if ($request->filled('shipping_cost') && !preg_match('/^\d+(\.\d{1,2})?$/', (string) $request->input('shipping_cost'))) {
            return $this->error("Shipping cost must have at most 2 decimal places.", 422);
        }

        $admin = $request->user();
        $action = $validated['action'];
        $isApprove = in_array($action, ['approve', 'verify'], true);

        // Enforce payment review permissions
        if ($isApprove && !$this->authorization->can($admin, 'payment.receipt.verify')) {
            return $this->forbidden("Forbidden: you do not have the 'payment.receipt.verify' permission to verify payments.");
        }
        if ($action === 'reject' && !$this->authorization->can($admin, 'payment.receipt.reject')) {
            return $this->forbidden("Forbidden: you do not have the 'payment.receipt.reject' permission to reject payments.");
        }

        $note = $validated['note'] ?? ($isApprove ? 'Payment verified and approved by accounts team.' : 'Payment proof rejected.');
        $alreadyProcessed = false;

        // ─── Admin receipt file tracking ───
        $adminReceiptPath = null;

        try {
            DB::transaction(function () use ($id, $action, $isApprove, $admin, $note, $request, &$adminReceiptPath, &$order, &$alreadyProcessed) {
                // Pessimistic lock on the order row to prevent concurrent race conditions
                $order = Order::with('payments')->where(function ($q) use ($id) {
                    if (is_numeric($id)) {
                        $q->where('id', (int) $id);
                    } else {
                        $q->where('order_number', $id);
                    }
                })->lockForUpdate()->firstOrFail();

                if ($isApprove) {
                    // Check if order was already cancelled or refunded
                    if (in_array(strtolower((string) $order->status), ['cancelled', 'refunded'], true)) {
                        throw new \RuntimeException("Order #{$order->order_number} is {$order->status} and cannot be approved.");
                    }

                    // Idempotency: if payment was already approved and inventory decremented, safe no-op
                    $details = is_array($order->payment_details) ? $order->payment_details : (json_decode($order->payment_details, true) ?: []);
                    $pendingPayment = $order->payments()->where('status', 'submitted')->latest()->first();

                    $alreadyApproved = !empty($details['inventory_decremented'])
                        || ($details['proof_status'] ?? null) === 'approved'
                        || (strtolower((string) $order->payment_status) === 'paid' && !empty($order->payment_confirmed_at));

                    if (!$pendingPayment && $alreadyApproved) {
                        $alreadyProcessed = true;
                        return;
                    }

                    // Authoritative atomic inventory decrement upon Admin payment approval.
                    // If inventory was already decremented, do not decrement again.
                    if (empty($details['inventory_decremented'])) {
                        $order->decrementInventory($admin->id, "Payment approved for order #{$order->order_number}");
                    }

                    // Store new admin receipt if provided (only when approval genuinely proceeds)
                    $adminReceiptUrl  = null;
                    $adminReceiptName = null;
                    $receiptData      = null;
                    if ($request->hasFile('receipt')) {
                        $adminFile        = $request->file('receipt');
                        $receiptService   = app(\App\Services\ReceiptImageService::class);
                        $orderIdentifier  = is_numeric($id) ? "order_{$id}" : (string) $id;
                        $receiptData      = $receiptService->convertAndStore($adminFile, $orderIdentifier, $order->id);
                        $adminReceiptPath = $receiptData['path'];
                        $adminReceiptUrl  = $receiptData['url'];
                        $adminReceiptName = $receiptData['original_name'];
                    }

                    $latestPayment = $pendingPayment
                        ?? ($order->payments()->latest()->first());

                    $paymentMethod = $request->input('payment_method')
                        ?: ($latestPayment?->payment_method ?: ($order->payment_method ?: 'Bank Transfer'));

                    $transactionId = $request->input('transaction_id')
                        ?: ($latestPayment?->transaction_id ?: ('TXN_' . strtoupper(\Illuminate\Support\Str::random(10))));

                    $payerName = $request->input('payer_name')
                        ?: ($latestPayment?->payer_name ?: ($order->shipping_name ?: ($order->user?->name ?: 'Customer')));

                    $bankName = $request->input('bank_name')
                        ?: ($latestPayment?->bank_name ?: config('business.banking.bank_name', 'Pubali Bank Limited'));

                    $accountNumber = $request->input('account_number')
                        ?: ($latestPayment?->account_number ?: config('business.banking.account_number'));

                    // Check for admin-confirmed shipping fee
                    $confirmedShippingFee = null;
                    if ($request->has('shipping_fee') && $request->input('shipping_fee') !== null && $request->input('shipping_fee') !== '') {
                        $confirmedShippingFee = max(0.0, round((float) $request->input('shipping_fee'), 2));
                    } elseif ($request->has('shipping_cost') && $request->input('shipping_cost') !== null && $request->input('shipping_cost') !== '') {
                        $confirmedShippingFee = max(0.0, round((float) $request->input('shipping_cost'), 2));
                    }

                    // Authoritative financial calculation reconciling net merchandise, tax, and admin-confirmed shipping fee
                    $totals = $order->calculateAuthoritativeTotal($confirmedShippingFee);
                    $newTotalAmount = $totals['customer_collectible_total'];
                    $currentShippingCost = $totals['shipping_cost'];

                    $existingPaid = (float) $order->payments()
                        ->where('status', 'succeeded')
                        ->when($latestPayment, fn($q) => $q->where('id', '!=', $latestPayment->id))
                        ->sum('amount');

                    $paymentAmount = $request->filled('payment_amount')
                        ? (float) $request->input('payment_amount')
                        : (float) ($latestPayment?->amount ?: ($existingPaid > 0 ? max(0.0, $newTotalAmount - $existingPaid) : $newTotalAmount));

                    $paidAmount = round($existingPaid + $paymentAmount, 2);
                    $balanceDue = max(0.0, round($newTotalAmount - $paidAmount, 2));

                    // Payment status integrity: do not fabricate paid status if shortfall remains
                    if ($balanceDue <= 0.0001 && $newTotalAmount > 0 && $paidAmount > 0) {
                        $resolvedPaymentStatus = 'paid';
                    } elseif ($paidAmount > 0 && $balanceDue > 0.0001) {
                        $resolvedPaymentStatus = 'partial';
                    } else {
                        $resolvedPaymentStatus = 'pending';
                    }

                    $paymentDate = $request->input('payment_date')
                        ?: ($latestPayment?->payment_date?->format('Y-m-d') ?: now()->toDateString());

                    // Resolve the receipt URL: prefer admin-uploaded receipt, fall back to customer's.
                    $resolvedReceiptUrl  = $adminReceiptUrl ?? $latestPayment?->receipt_url ?? $order->payment_proof_url;
                    $resolvedReceiptName = $adminReceiptName ?? $latestPayment?->receipt_original_name ?? ($adminReceiptUrl ? basename($adminReceiptUrl) : null);

                    $confirmedSnapshot = array_merge(is_array($order->payment_details) ? $order->payment_details : [], [
                        'proof_status' => 'approved',
                        'payment_status' => strtoupper($resolvedPaymentStatus),
                        'payment_method' => $paymentMethod,
                        'transaction_id' => $transactionId,
                        'payer_name' => $payerName,
                        'bank_name' => $bankName,
                        'account_number' => $accountNumber,
                        'payment_amount' => $paymentAmount,
                        'paid_amount' => $paidAmount,
                        'balance_due' => $balanceDue,
                        'shipping_fee' => $currentShippingCost,
                        'shipping_cost' => $currentShippingCost,
                        'customer_collectible_total' => $totals['customer_collectible_total'],
                        'commercial_invoice_total' => $totals['commercial_invoice_total'],
                        'total_amount' => $newTotalAmount,
                        'currency' => $order->currency ?? 'USD',
                        'payment_date' => $paymentDate,
                        'notes' => $note,
                        'receipt_url' => $resolvedReceiptUrl,
                        'receipt_original_name' => $resolvedReceiptName,
                        'confirmed_at' => now()->toIso8601String(),
                        'confirmed_by_id' => $admin->id,
                        'confirmed_by_name' => $admin->name,
                        'inventory_decremented' => true,
                        'inventory_decremented_at' => $details['inventory_decremented_at'] ?? now()->toIso8601String(),
                    ]);

                    $orderUpdateData = [
                        'payment_status' => $resolvedPaymentStatus,
                        'status' => in_array($order->status, ['pending', 'order_placed'], true) ? 'processing' : $order->status,
                        'payment_method' => $paymentMethod,
                        'shipping_cost' => $currentShippingCost,
                        'total_amount' => $newTotalAmount,
                        'paid_amount' => $paidAmount,
                        'balance_due' => $balanceDue,
                        'payment_details' => $confirmedSnapshot,
                        'payment_confirmed_at' => now(),
                        'payment_confirmed_by' => $admin->id,
                    ];
                    if ($adminReceiptUrl) {
                        $orderUpdateData['payment_proof_url'] = $adminReceiptUrl;
                    }
                    $order->update($orderUpdateData);

                    if ($latestPayment) {
                        $paymentUpdateData = [
                            'status' => 'succeeded',
                            'payment_method' => $paymentMethod,
                            'transaction_id' => $transactionId,
                            'payer_name' => $payerName,
                            'bank_name' => $bankName,
                            'account_number' => $accountNumber,
                            'amount' => $paymentAmount,
                            'payment_date' => $paymentDate,
                            'admin_notes' => $note,
                            'confirmed_at' => now(),
                            'confirmed_by' => $admin->id,
                        ];
                        if ($resolvedReceiptUrl) {
                            $paymentUpdateData['receipt_url'] = $resolvedReceiptUrl;
                            $paymentUpdateData['receipt_original_name'] = $resolvedReceiptName;
                            if (isset($receiptData['mime_type'])) {
                                $paymentUpdateData['receipt_mime_type'] = $receiptData['mime_type'];
                            }
                        }
                        $latestPayment->update($paymentUpdateData);
                    } else {
                        $createData = [
                            'order_id' => $order->id,
                            'customer_id' => $order->user_id,
                            'transaction_id' => $transactionId,
                            'provider' => $paymentMethod,
                            'payment_method' => $paymentMethod,
                            'amount' => $paymentAmount,
                            'currency' => $order->currency ?? 'USD',
                            'status' => 'succeeded',
                            'payer_name' => $payerName,
                            'bank_name' => $bankName,
                            'account_number' => $accountNumber,
                            'payment_date' => $paymentDate,
                            'admin_notes' => $note,
                            'confirmed_at' => now(),
                            'confirmed_by' => $admin->id,
                        ];
                        if ($resolvedReceiptUrl) {
                            $createData['receipt_url'] = $resolvedReceiptUrl;
                            $createData['receipt_original_name'] = $resolvedReceiptName;
                            if (isset($receiptData['mime_type'])) {
                                $createData['receipt_mime_type'] = $receiptData['mime_type'];
                            }
                        }
                        Payment::create($createData);
                    }

                    OrderStatusEvent::create([
                        'order_id' => $order->id,
                        'user_id' => $admin->id,
                        'event_type' => 'payment_proof_approved',
                        'message' => "Payment verified: {$transactionId} (\${$paymentAmount} USD) confirmed by {$admin->name}. {$note}",
                    ]);

                    ActivityLogger::log('order.payment_verified', $order, [
                        'transaction_id' => $transactionId,
                        'amount' => $paymentAmount,
                        'payer' => $payerName,
                        'bank' => $bankName,
                        'note' => $note,
                    ], $admin);
                } else {
                    if (strtolower((string) $order->payment_status) === 'paid') {
                        throw new \RuntimeException("Cannot reject payment: Order #{$order->order_number} is already marked as PAID.");
                    }

                    $latestPayment = $order->payments()->where('status', 'submitted')->latest()->first()
                        ?? $order->payments()->latest()->first();

                    $details = is_array($order->payment_details) ? $order->payment_details : (json_decode($order->payment_details, true) ?: []);
                    $details['proof_status'] = 'rejected';
                    $details['rejection_reason'] = $note;

                    $existingVerifiedCount = $order->payments()
                        ->whereIn('status', ['confirmed', 'succeeded', 'paid', 'settled'])
                        ->when($latestPayment, fn($q) => $q->where('id', '!=', $latestPayment->id))
                        ->count();

                    $resolvedPaymentStatus = $existingVerifiedCount > 0 ? 'partial' : 'failed';

                    $order->update([
                        'payment_status' => $resolvedPaymentStatus,
                        'payment_details' => $details,
                    ]);

                    if ($latestPayment) {
                        $latestPayment->update([
                            'status' => 'failed',
                            'admin_notes' => $note,
                        ]);
                    }

                    OrderStatusEvent::create([
                        'order_id' => $order->id,
                        'user_id' => $admin->id,
                        'event_type' => 'payment_proof_rejected',
                        'message' => "Payment rejected: {$note}",
                    ]);

                    ActivityLogger::log('order.payment_rejected', $order, [
                        'reason' => $note,
                    ], $admin);
                }
            });
        } catch (\RuntimeException $e) {
            if ($adminReceiptPath) {
                try {
                    \Illuminate\Support\Facades\Storage::disk('local')->delete($adminReceiptPath);
                    \Illuminate\Support\Facades\Storage::disk('public')->delete($adminReceiptPath);
                    if (!empty($receiptData['original_path']) && $receiptData['original_path'] !== $adminReceiptPath) {
                        \Illuminate\Support\Facades\Storage::disk('local')->delete($receiptData['original_path']);
                    }
                } catch (\Throwable $delEx) {
                    \Illuminate\Support\Facades\Log::warning("Failed to clean up uploaded receipt after aborted payment approval: " . $delEx->getMessage());
                }
            }
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
                'error_code' => 'INSUFFICIENT_INVENTORY',
            ], 422);
        } catch (\Throwable $e) {
            if ($adminReceiptPath) {
                try {
                    \Illuminate\Support\Facades\Storage::disk('local')->delete($adminReceiptPath);
                    \Illuminate\Support\Facades\Storage::disk('public')->delete($adminReceiptPath);
                    if (!empty($receiptData['original_path']) && $receiptData['original_path'] !== $adminReceiptPath) {
                        \Illuminate\Support\Facades\Storage::disk('local')->delete($receiptData['original_path']);
                    }
                } catch (\Throwable $delEx) {
                    \Illuminate\Support\Facades\Log::warning("Failed to clean up uploaded receipt after aborted payment approval: " . $delEx->getMessage());
                }
            }
            throw $e;
        }

        if ($alreadyProcessed) {
            return $this->success(
                new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])),
                "This payment proof has already been reviewed and approved."
            );
        }

        // Invalidate Coupon Sales cache when payment approval changes qualifying status
        if ($order->coupon_id && $isApprove) {
            try {
                \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();
                if ($order->coupon_manager_user_id) {
                    \App\Services\Cache\CouponSalesCacheService::invalidateAdmin((int) $order->coupon_manager_user_id);
                }
            } catch (\Throwable $cacheEx) {
                \Illuminate\Support\Facades\Log::warning('CouponSalesCacheService::invalidateGlobal failed after payment approval: ' . $cacheEx->getMessage());
            }
        }

        // Requirement 8: Dispatch canonical lifecycle notification
        if ($isApprove) {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_ORDER_CONFIRMED);

            // Transactional Email: Queue order confirmed notification (safely post-commit)
            try {
                app(\App\Services\Mail\OrderEmailService::class)->queueOrderConfirmed($order);
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::error("Failed to queue order confirmed email for Order #{$order->order_number}: " . $e->getMessage());
            }
        } else {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_PAYMENT_PENDING, "Payment review notice: {$note}. Please resubmit your payment proof.");

            // Transactional Email: Queue payment proof rejected notification (safely post-commit)
            try {
                app(\App\Services\Mail\OrderEmailService::class)->queuePaymentProofRejected($order, $note);
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::error("Failed to queue payment proof rejected email for Order #{$order->order_number}: " . $e->getMessage());
            }
        }

        return $this->success(new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])), "Payment proof {$action}d successfully");
    }

    /**
     * POST /api/v1/admin/orders/{id}/shipment/aramex
     * Create official Aramex shipment using immutable order snapshot.
     */
    public function createAramexShipment(Request $request, int|string $id, \App\Services\Shipping\AramexShippingService $aramexService): JsonResponse
    {
        $order = Order::with(['items', 'user', 'payments', 'statusEvents'])->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        // Check if order already has an active AWB / shipment
        if (!empty($order->tracking_number)) {
            return $this->success([
                'order' => new OrderResource($order),
                'tracking_number' => $order->tracking_number,
                'is_duplicate_prevented' => true,
                'message' => "Order #{$order->order_number} already has an active shipment (AWB: {$order->tracking_number}). Duplicate creation prevented.",
            ], 'Shipment already exists');
        }

        if (!$order->canCreateAramexShipment()) {
            return $this->error("Order #{$order->order_number} is not ready for shipment creation. Ensure payment is confirmed or commercial terms are approved.", 422);
        }

        try {
            $result = $aramexService->createShipment($order);

            // Requirement 8: Dispatch ON_SHIPMENT lifecycle notification
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_ON_SHIPMENT);

            return $this->success([
                'order' => new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])),
                'tracking_number' => $result['tracking_number'],
                'shipment_id' => $result['shipment_id'],
                'label_url' => $result['label_url'] ?? null,
                'carrier' => 'Aramex',
                'carrier_status' => 'Shipment Created',
            ], 'Aramex shipment created successfully');
        } catch (\Throwable $e) {
            return $this->error("Failed to create Aramex shipment: {$e->getMessage()}", 422);
        }
    }

    /**
     * POST /api/v1/admin/orders/{id}/tracking/refresh
     * Refresh live carrier tracking status from Aramex.
     */
    public function refreshTracking(Request $request, int|string $id, \App\Services\Shipping\AramexShippingService $aramexService): JsonResponse
    {
        $order = Order::with(['items', 'user', 'payments', 'statusEvents'])->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        if (empty($order->tracking_number)) {
            return $this->error("Order #{$order->order_number} has not been shipped yet and has no tracking number.", 422);
        }

        try {
            $trackingData = $aramexService->trackShipment($order->tracking_number, $order);
            return $this->success([
                'order' => new OrderResource($order->fresh(['items', 'payments', 'statusEvents'])),
                'tracking' => $trackingData,
            ], 'Carrier tracking updated successfully');
        } catch (\Throwable $e) {
            return $this->error("Failed to refresh carrier tracking: {$e->getMessage()}", 422);
        }
    }

    /**
     * PATCH /api/v1/admin/orders/{id}/shipping-quote
     * Update authoritative freight quote (e.g. Akij Sea freight quote confirmation)
     */
    public function updateShippingQuote(
        Request $request,
        int|string $id,
        \App\Services\Shipping\AkijSeaShippingService $akijService
    ): JsonResponse {
        $order = Order::with(['items', 'user', 'payments', 'statusEvents'])->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0'],
            'quote_reference' => ['nullable', 'string', 'max:100'],
            'carrier' => ['nullable', 'string', 'max:100'],
            'valid_until' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $updatedOrder = $akijService->updateOrderFreightQuote($order, $validated);

        return $this->success([
            'order' => new OrderResource($updatedOrder->load(['items', 'payments', 'statusEvents'])),
            'shipping_snapshot' => $updatedOrder->shipping_snapshot,
            'message' => "Freight quote updated to \${$validated['amount']} USD successfully.",
        ], 'Shipping quote updated successfully');
    }

    /**
     * PATCH /api/v1/admin/orders/{id}/carrier
     * Assign or confirm internal fulfillment carrier (e.g. Aramex, UPS, or export forwarder)
     * and optional tracking number for operational fulfillment without altering order pricing totals.
     */
    public function updateCarrier(Request $request, int|string $id): JsonResponse
    {
        $order = Order::where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $validated = $request->validate([
            'carrier' => ['required', 'string', 'max:100'],
            'tracking_number' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $admin = $request->user();
        $carrierName = trim($validated['carrier']);
        $previousCarrier = $order->carrier;

        DB::transaction(function () use ($order, $carrierName, $validated, $admin, $previousCarrier) {
            $locked = Order::where('id', $order->id)->lockForUpdate()->firstOrFail();
            $snapshot = is_array($locked->shipping_snapshot)
                ? $locked->shipping_snapshot
                : (json_decode((string) $locked->shipping_snapshot, true) ?: []);

            $snapshot['carrier'] = $carrierName;
            $snapshot['carrier_assigned_at'] = now()->toIso8601String();
            $snapshot['carrier_assigned_by'] = $admin?->id;
            if (!empty($validated['notes'])) {
                $snapshot['carrier_notes'] = trim($validated['notes']);
            }

            $updates = [
                'carrier' => $carrierName,
                'shipping_snapshot' => $snapshot,
            ];
            if (array_key_exists('tracking_number', $validated) && $validated['tracking_number'] !== null) {
                $trimmedTracking = trim($validated['tracking_number']);
                $updates['tracking_number'] = $trimmedTracking !== '' ? $trimmedTracking : null;
            }

            $locked->update($updates);

            \App\Models\OrderStatusEvent::create([
                'order_id' => $locked->id,
                'user_id' => $admin?->id,
                'event_type' => 'carrier_assigned',
                'message' => "Internal fulfillment carrier assigned: {$carrierName}"
                    . (!empty($updates['tracking_number']) ? " (Tracking: {$updates['tracking_number']})" : '')
                    . (!empty($validated['notes']) ? " — " . trim($validated['notes']) : ''),
            ]);

            ActivityLogger::log('order.carrier_updated', $locked, [
                'previous_carrier' => $previousCarrier,
                'new_carrier' => $carrierName,
                'tracking_number' => $updates['tracking_number'] ?? $locked->tracking_number,
            ]);
        });

        $freshOrder = $order->fresh(['items', 'user', 'payments', 'statusEvents']);

        return $this->success([
            'order' => new OrderResource($freshOrder),
            'carrier' => $freshOrder->carrier,
            'tracking_number' => $freshOrder->tracking_number,
        ], "Fulfillment carrier updated to {$carrierName}.");
    }

    /**
     * POST /api/v1/admin/orders/{id}/emails/{dispatchId}/retry
     * Admin retry for a failed or stuck email notification.
     */
    public function retryEmailDispatch(Request $request, int|string $id, int|string $dispatchId): JsonResponse
    {
        $admin = $request->user();
        $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
        if (!$authorization->can($admin, 'order.update_status')) {
            return $this->forbidden("Forbidden: you do not have permission to retry order notifications.");
        }

        $order = Order::where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $dispatch = OrderEmailDispatch::where('order_id', $order->id)
            ->where('id', (int) $dispatchId)
            ->firstOrFail();

        $emailService = app(\App\Services\Mail\OrderEmailService::class);
        $retried = $emailService->retryDispatch($dispatch);

        if (!$retried) {
            return response()->json([
                'success' => false,
                'message' => 'Email dispatch has already been sent or cannot be retried.',
            ], 422);
        }

        return $this->success($dispatch->fresh(), 'Email notification queued for retry');
    }

    /**
     * Resolve authenticated administrator from request context or bearer token.
     */
    private function resolveAdminUser(Request $request, bool $allowQueryToken = false): ?User
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if ($user instanceof User && $user->isAdmin()) {
            return $user;
        }

        $rawToken = $request->bearerToken() ?: ($allowQueryToken ? $request->query('token') : null);
        if (!empty($rawToken) && is_string($rawToken)) {
            $accessToken = PersonalAccessToken::findToken($rawToken);
            if ($accessToken && (!$accessToken->expires_at || $accessToken->expires_at->isFuture())) {
                $tokenable = $accessToken->tokenable;
                if ($tokenable instanceof User && $tokenable->isAdmin()) {
                    return $tokenable;
                }
            }
        }

        return null;
    }

    /**
     * POST /api/v1/admin/orders/{id}/return
     * Administrative action to mark an eligible delivered order as Returned,
     * or certify physical return for a cancelled order with partially restored inventory.
     */
    public function markReturned(Request $request, int|string $id): JsonResponse
    {
        $admin = $this->resolveAdminUser($request);
        if (!$admin) {
            return $this->unauthorized("Unauthenticated: Administrative token required.");
        }

        if (!$this->authorization->can($admin, 'order.update_status') && !$admin->isSuperAdmin()) {
            return $this->forbidden("Forbidden: You do not have permission to mark orders as returned.");
        }

        $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'confirm_physical_receipt' => ['required', 'boolean'],
        ]);

        $confirmPhysicalReceipt = filter_var($request->input('confirm_physical_receipt'), FILTER_VALIDATE_BOOLEAN);
        if (!$confirmPhysicalReceipt) {
            return $this->error("Physical return certification requires explicit confirmation that returned goods have been physically received (confirm_physical_receipt: true).", 422);
        }

        $reason = trim((string) $request->input('reason'));
        $disposition = strtolower(trim((string) ($request->input('inventory_disposition') ?? 'restock_sellable')));
        if (!in_array($disposition, ['restock_sellable', 'quarantine_damaged', 'inspection_pending'], true)) {
            $disposition = 'restock_sellable';
        }

        $order = Order::with('items')->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $details = is_array($order->payment_details)
            ? $order->payment_details
            : (json_decode($order->payment_details, true) ?: []);

        $isDelivered = $order->status === 'delivered'
            || $order->fulfillment_status === 'delivered'
            || $order->customer_status === Order::CUSTOMER_STATUS_DELIVERED;

        $hasUnreconciledShippedGoods = $order->status === 'cancelled'
            && $order->items()
                ->whereIn('fulfillment_status', ['shipped', 'delivered'])
                ->where(function ($q) use ($details) {
                    $restoredIds = $details['restored_item_ids'] ?? [];
                    if (!empty($restoredIds)) {
                        $q->whereNotIn('id', $restoredIds);
                    }
                })
                ->exists();

        $isCancelledWithPartialRestoration = $order->status === 'cancelled'
            && (!empty($details['inventory_partially_restored']) || $hasUnreconciledShippedGoods || !empty($details['physical_return_confirmed']));

        if (!$isDelivered && !$isCancelledWithPartialRestoration) {
            return $this->error("Only delivered orders or cancelled orders with partially restored inventory and outstanding shipped goods are eligible for return certification. Current status is '{$order->status}'.", 422);
        }

        // Idempotency check for cancelled orders: if physical return was already certified, safely return success without mutating state
        if ($isCancelledWithPartialRestoration && !empty($details['physical_return_confirmed'])) {
            return $this->success(
                new OrderResource($order->fresh(['items', 'payments', 'statusEvents', 'refunds'])),
                "Physical return has already been certified for Order #{$order->order_number} (idempotent no-op)."
            );
        }

        // Delivered orders: check if already returned
        if ($isDelivered && ($order->status === 'returned' || $order->fulfillment_status === 'returned')) {
            return $this->error("Order #{$order->order_number} has already been marked as Returned.", 422);
        }

        DB::transaction(function () use ($order, $admin, $reason, $disposition, $isCancelledWithPartialRestoration) {
            $lockedOrder = Order::with('items')->where('id', $order->id)->lockForUpdate()->firstOrFail();

            $details = is_array($lockedOrder->payment_details)
                ? $lockedOrder->payment_details
                : (json_decode($lockedOrder->payment_details, true) ?: []);

            if ($isCancelledWithPartialRestoration) {
                if (!empty($details['physical_return_confirmed'])) {
                    return; // Idempotent inside transaction
                }

                // Restore or quarantine remaining unreconciled items
                $restorationResult = $lockedOrder->restoreInventory(
                    $admin->id,
                    "Physical return certified: Order #{$lockedOrder->order_number} returned by Admin {$admin->name}. Reason: {$reason}",
                    true,
                    $disposition
                );
                if (!$restorationResult) {
                    throw new \DomainException("Physical return certification failed: Unable to reconcile order items.");
                }
                $details = is_array($lockedOrder->fresh()->payment_details)
                    ? $lockedOrder->fresh()->payment_details
                    : (json_decode($lockedOrder->fresh()->payment_details, true) ?: []);

                $details['physical_return_confirmed'] = true;
                $details['physical_return_at'] = now()->toIso8601String();
                $details['physical_return_by'] = $admin->id;
                $details['physical_return_by_name'] = $admin->name;
                $details['physical_return_reason'] = $reason;
                $details['inventory_disposition'] = $disposition;

                // Mark child shipped items as returned
                $lockedOrder->items()->whereIn('fulfillment_status', ['shipped', 'delivered'])->update([
                    'fulfillment_status' => 'returned',
                ]);

                // Order status remains 'cancelled', fulfillment status updated to 'returned'
                $lockedOrder->update([
                    'fulfillment_status' => 'returned',
                    'payment_details' => $details,
                ]);

                $dispositionMsg = match ($disposition) {
                    'restock_sellable' => 'Inventory disposition: Restocked to sellable physical inventory.',
                    'quarantine_damaged' => 'Inventory disposition: Damaged/Defective — Quarantined (not added to sellable stock).',
                    'inspection_pending' => 'Inventory disposition: Hold in quarantine pending technical inspection (not added to sellable stock).',
                    default => 'Inventory disposition: Recorded.',
                };

                OrderStatusEvent::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $admin->id,
                    'event_type' => 'physical_return_certified',
                    'message' => "Physical return of shipped goods certified for cancelled order #{$lockedOrder->order_number} by Admin {$admin->name}. Physical receipt confirmed. {$dispositionMsg} Reason: {$reason}",
                ]);

                ActivityLogger::log('order.physical_return_certified', $lockedOrder, [
                    'order_number' => $lockedOrder->order_number,
                    'reason' => $reason,
                    'certified_by' => $admin->id,
                    'inventory_disposition' => $disposition,
                ], $admin);
            } else {
                // Delivered order return
                if ($lockedOrder->status === 'returned') {
                    throw new \DomainException("Order #{$lockedOrder->order_number} has already been marked as Returned.");
                }

                // Restore or quarantine inventory with verified disposition
                $restorationResult = $lockedOrder->restoreInventory(
                    $admin->id,
                    "Post-delivery return: Order #{$lockedOrder->order_number} returned by Admin {$admin->name}. Reason: {$reason}",
                    true,
                    $disposition
                );
                if (!$restorationResult) {
                    throw new \DomainException("Return certification failed: Unable to reconcile order items.");
                }

                $details = is_array($lockedOrder->fresh()->payment_details)
                    ? $lockedOrder->fresh()->payment_details
                    : (json_decode($lockedOrder->fresh()->payment_details, true) ?: []);

                $details['delivered_return_confirmed'] = true;
                $details['returned_at'] = now()->toIso8601String();
                $details['returned_by'] = $admin->id;
                $details['returned_by_name'] = $admin->name;
                $details['return_reason'] = $reason;
                $details['inventory_disposition'] = $disposition;

                $lockedOrder->update([
                    'status' => 'returned',
                    'fulfillment_status' => 'returned',
                    'payment_details' => $details,
                ]);

                $dispositionMsg = match ($disposition) {
                    'restock_sellable' => 'Inventory disposition: Restocked to sellable physical inventory.',
                    'quarantine_damaged' => 'Inventory disposition: Damaged/Defective — Quarantined (not added to sellable stock).',
                    'inspection_pending' => 'Inventory disposition: Hold in quarantine pending technical inspection (not added to sellable stock).',
                    default => 'Inventory disposition: Recorded.',
                };

                OrderStatusEvent::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $admin->id,
                    'event_type' => 'delivered_order_returned',
                    'message' => "Delivered order marked as Returned by Admin {$admin->name}. Physical return confirmed. {$dispositionMsg} Reason: {$reason}",
                ]);

                ActivityLogger::log('order.returned', $lockedOrder, [
                    'order_number' => $lockedOrder->order_number,
                    'reason' => $reason,
                    'returned_by' => $admin->id,
                    'inventory_disposition' => $disposition,
                ], $admin);
            }
        });

        $successMsg = $isCancelledWithPartialRestoration
            ? "Physical return certified successfully for cancelled order."
            : "Order marked as Returned successfully.";

        // Notify customer
        $order->notifyCustomerOfLifecycleTransition(
            Order::CUSTOMER_STATUS_RETURNED,
            "Your order #{$order->order_number} return has been processed. Reason: {$reason}"
        );

        return $this->success(
            new OrderResource($order->fresh(['items', 'payments', 'statusEvents', 'refunds'])),
            $successMsg
        );
    }

    /**
     * POST /api/v1/admin/orders/{id}/physical-return
     * Dedicated endpoint alias for physical-return certification.
     */
    public function certifyPhysicalReturn(Request $request, int|string $id): JsonResponse
    {
        return $this->markReturned($request, $id);
    }

    /**
     * POST /api/v1/admin/orders/{id}/reopen
     * Reopen an eligible cancelled order back to Pending with stock re-reservation.
     */
    public function reopenOrder(Request $request, int|string $id): JsonResponse
    {
        $admin = $this->resolveAdminUser($request);
        if (!$admin) {
            return $this->unauthorized("Unauthenticated: Administrative token required.");
        }

        if (!$this->authorization->can($admin, 'order.update_status') && !$admin->isSuperAdmin()) {
            return $this->forbidden("Forbidden: You do not have permission to reopen orders.");
        }

        $order = Order::with(['items', 'payments', 'refunds'])->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $reason = trim((string) ($request->input('reason') ?? 'Order reopened from cancelled to pending by administrator.'));

        // Eligibility check 1: Must be cancelled
        if ($order->status !== 'cancelled') {
            return $this->error("Only cancelled orders can be reopened. Current status is '{$order->status}'.", 422);
        }

        // Eligibility check 2: Cannot reopen if refund completed
        $hasCompletedRefund = $order->payment_status === 'refunded'
            || $order->refunds()->whereIn('status', ['completed', 'manual_recorded'])->exists();
        if ($hasCompletedRefund) {
            return $this->error("Cannot reopen order #{$order->order_number}: A financial refund has already been completed for this order.", 422);
        }

        // Eligibility check 3: Cannot reopen if previously delivered or returned
        $details = is_array($order->payment_details)
            ? $order->payment_details
            : (json_decode($order->payment_details, true) ?: []);

        $isDeliveredOrReturned = $order->fulfillment_status === 'returned'
            || !empty($details['delivered_return_confirmed'])
            || !empty($details['physical_return_confirmed'])
            || $order->status === 'returned';
        if ($isDeliveredOrReturned) {
            return $this->error("Cannot reopen order #{$order->order_number}: Delivered or returned orders cannot be reopened to pending.", 422);
        }

        // Eligibility check 4: Cannot reopen if partially restored with outstanding shipped goods
        $hasOutstandingShippedGoods = $order->items()
            ->whereIn('fulfillment_status', ['shipped', 'delivered'])
            ->where(function ($q) use ($details) {
                $restoredIds = $details['restored_item_ids'] ?? [];
                if (!empty($restoredIds)) {
                    $q->whereNotIn('id', $restoredIds);
                }
            })
            ->exists();

        if (!empty($details['inventory_partially_restored']) || ($hasOutstandingShippedGoods && empty($details['inventory_restored']))) {
            return $this->error(
                "Cannot reopen order #{$order->order_number}: This order has partially reconciled inventory with outstanding shipped goods. Please complete physical-return or inventory-reconciliation handling before reopening.",
                422
            );
        }

        try {
            DB::transaction(function () use ($order, $admin, $reason) {
                $lockedOrder = Order::with('items')->where('id', $order->id)->lockForUpdate()->firstOrFail();

                if ($lockedOrder->status !== 'cancelled') {
                    throw new \DomainException("Order #{$lockedOrder->order_number} is no longer in cancelled status.");
                }

                $lockedDetails = is_array($lockedOrder->payment_details)
                    ? $lockedOrder->payment_details
                    : (json_decode($lockedOrder->payment_details, true) ?: []);

                $lockedHasOutstanding = $lockedOrder->items()
                    ->whereIn('fulfillment_status', ['shipped', 'delivered'])
                    ->where(function ($q) use ($lockedDetails) {
                        $restoredIds = $lockedDetails['restored_item_ids'] ?? [];
                        if (!empty($restoredIds)) {
                            $q->whereNotIn('id', $restoredIds);
                        }
                    })
                    ->exists();

                if (!empty($lockedDetails['inventory_partially_restored']) || ($lockedHasOutstanding && empty($lockedDetails['inventory_restored']))) {
                    throw new \DomainException("Cannot reopen order #{$lockedOrder->order_number}: This order has partially reconciled inventory with outstanding shipped goods. Please complete physical-return or inventory-reconciliation handling before reopening.");
                }

                $lockedIsDeliveredOrReturned = $lockedOrder->fulfillment_status === 'returned'
                    || !empty($lockedDetails['delivered_return_confirmed'])
                    || !empty($lockedDetails['physical_return_confirmed'])
                    || $lockedOrder->status === 'returned';
                if ($lockedIsDeliveredOrReturned) {
                    throw new \DomainException("Cannot reopen order #{$lockedOrder->order_number}: Delivered or returned orders cannot be reopened to pending.");
                }

                // Re-reserve inventory if stock was previously restored upon cancellation
                $needsStockReservation = !empty($lockedDetails['inventory_restored']) || empty($lockedDetails['inventory_decremented']);

                if ($needsStockReservation) {
                    $lockedOrder->decrementInventory(
                        $admin->id,
                        "Order #{$lockedOrder->order_number} reopened by Admin {$admin->name}, stock re-reserved"
                    );
                    $lockedDetails = is_array($lockedOrder->payment_details)
                        ? $lockedOrder->payment_details
                        : (json_decode($lockedOrder->payment_details, true) ?: []);
                }

                $lockedDetails['reopened_at'] = now()->toIso8601String();
                $lockedDetails['reopened_by'] = $admin->id;
                $lockedDetails['reopened_by_name'] = $admin->name;
                $lockedDetails['reopen_reason'] = $reason;

                $updateData = [
                    'status' => 'pending',
                    'payment_details' => $lockedDetails,
                ];

                if ($lockedOrder->fulfillment_status === 'cancelled') {
                    $updateData['fulfillment_status'] = 'unfulfilled';
                }

                $lockedOrder->update($updateData);

                OrderStatusEvent::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $admin->id,
                    'event_type' => 'order_reopened',
                    'message' => "Order reopened from Cancelled to Pending by Admin {$admin->name}. Reason: {$reason}",
                ]);

                ActivityLogger::log('order.reopened', $lockedOrder, [
                    'order_number' => $lockedOrder->order_number,
                    'reason' => $reason,
                    'reopened_by' => $admin->id,
                ], $admin);
            });
        } catch (\RuntimeException $e) {
            return $this->error("Cannot reopen order due to inventory constraint: " . $e->getMessage(), 422);
        } catch (\DomainException $e) {
            return $this->error($e->getMessage(), 422);
        }

        // Notify customer
        $order->notifyCustomerOfLifecycleTransition(
            Order::CUSTOMER_STATUS_PAYMENT_PENDING,
            "Your order #{$order->order_number} has been reopened and is now Pending."
        );

        return $this->success(
            new OrderResource($order->fresh(['items', 'payments', 'statusEvents', 'refunds'])),
            "Order reopened to Pending successfully."
        );
    }

    /**
     * POST /api/v1/admin/orders/{id}/refund
     * Process or record a partial or full refund for an order.
     */
    public function processRefund(Request $request, int|string $id): JsonResponse
    {
        $admin = $this->resolveAdminUser($request);
        if (!$admin) {
            return $this->unauthorized("Unauthenticated: Administrative token required.");
        }

        if (!$this->authorization->can($admin, 'order.update_status') && !$this->authorization->can($admin, 'payment.receipt.verify')) {
            return $this->forbidden("Forbidden: You do not have permission to process refunds.");
        }

        $order = Order::with(['payments', 'refunds'])->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->firstOrFail();

        $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'refund_method' => ['required', 'string', 'max:50'],
            'transaction_id' => ['nullable', 'string', 'max:100'],
            'refund_date' => ['nullable', 'date'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
            'status' => ['required', 'string', 'in:completed,manual_recorded,pending,failed,rejected'],
            'proof' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
            'admin_notes' => ['nullable', 'string', 'max:1000'],
            'customer_notes' => ['nullable', 'string', 'max:1000'],
            'restock_inventory' => ['nullable', 'boolean'],
        ]);

        $requestedAmount = round((float) $request->input('amount'), 2);
        if ($requestedAmount <= 0.0) {
            return $this->error("Refund amount must be greater than zero.", 422);
        }

        // Validate proof file if uploaded (0-byte / corrupt check)
        $proofFile = $request->file('proof');
        $storedProofPath = null;
        $storedFilename = null;
        $storedMime = null;
        $storedSize = null;

        if ($proofFile) {
            $realPath = $proofFile->getRealPath();
            $fileSize = $proofFile->getSize();
            if ($fileSize <= 0) {
                return $this->error("The uploaded refund proof file is empty (0 bytes).", 422);
            }

            $clientMime = $proofFile->getMimeType() ?: $proofFile->getClientMimeType();
            $extension = strtolower($proofFile->getClientOriginalExtension());

            if (in_array($extension, ['jpg', 'jpeg', 'png', 'webp'])) {
                $imageInfo = @getimagesize($realPath);
                if ($imageInfo === false || empty($imageInfo[0]) || empty($imageInfo[1])) {
                    return $this->error("The refund proof image file appears corrupt or is not a valid image.", 422);
                }
            } elseif ($extension === 'pdf') {
                $header = @file_get_contents($realPath, false, null, 0, 5);
                if ($header !== '%PDF-') {
                    return $this->error("The uploaded file does not contain a valid PDF header.", 422);
                }
            }

            // Save to private local disk
            $storedFilename = $proofFile->getClientOriginalName();
            $storedMime = $clientMime;
            $storedSize = $fileSize;
            $subDir = 'refund-proofs/' . $order->id;
            $storedProofPath = Storage::disk('local')->putFile($subDir, $proofFile);
        }

        try {
            return DB::transaction(function () use (
                $order, $requestedAmount, $request, $admin,
                $storedProofPath, $storedFilename, $storedMime, $storedSize
            ) {
                $lockedOrder = Order::with(['payments', 'refunds'])->where('id', $order->id)->lockForUpdate()->firstOrFail();

                // Compute verified paid amount
                $verifiedPaymentsSum = (float) $lockedOrder->payments()
                    ->whereIn('status', ['succeeded', 'confirmed', 'paid'])
                    ->sum('amount');
                $orderPaidAmount = (float) ($lockedOrder->paid_amount ?? 0.0);
                if ($lockedOrder->payment_status === 'paid' && $orderPaidAmount <= 0.0) {
                    $orderPaidAmount = (float) $lockedOrder->total_amount;
                }
                $effectivePaid = max($verifiedPaymentsSum, $orderPaidAmount);

                if ($effectivePaid <= 0.0) {
                    throw new \DomainException("Cannot refund order #{$lockedOrder->order_number}: No verified payments exist for this order.");
                }

                // Compute previously effective refunded amount
                $alreadyRefunded = (float) $lockedOrder->refunds()
                    ->whereIn('status', ['completed', 'manual_recorded'])
                    ->sum('amount');

                $remainingRefundable = round(max(0.0, $effectivePaid - $alreadyRefunded), 2);

                if ($request->input('status') !== 'failed' && $requestedAmount > ($remainingRefundable + 0.001)) {
                    throw new \DomainException(
                        "Refund amount (\${$requestedAmount}) exceeds the remaining refundable balance (\${$remainingRefundable}). Total paid: \${$effectivePaid}, Already refunded: \${$alreadyRefunded}."
                    );
                }

                $latestPayment = $lockedOrder->payments()->latest()->first();

                $refundRecord = OrderRefund::create([
                    'order_id' => $lockedOrder->id,
                    'payment_id' => $latestPayment?->id,
                    'admin_user_id' => $admin->id,
                    'amount' => $requestedAmount,
                    'currency' => $lockedOrder->currency ?: 'USD',
                    'refund_method' => $request->input('refund_method'),
                    'transaction_id' => $request->input('transaction_id'),
                    'refund_date' => $request->input('refund_date') ?: now()->toDateString(),
                    'reason' => $request->input('reason'),
                    'status' => $request->input('status'),
                    'proof_path' => $storedProofPath,
                    'proof_filename' => $storedFilename,
                    'proof_mime_type' => $storedMime,
                    'proof_size' => $storedSize,
                    'admin_notes' => $request->input('admin_notes'),
                    'customer_notes' => $request->input('customer_notes'),
                ]);

                // Update order financial / payment status if effective
                if ($refundRecord->isEffective()) {
                    $newTotalRefunded = round($alreadyRefunded + $requestedAmount, 2);
                    $details = is_array($lockedOrder->payment_details)
                        ? $lockedOrder->payment_details
                        : (json_decode($lockedOrder->payment_details, true) ?: []);
                    $details['refunded_amount'] = $newTotalRefunded;
                    $details['last_refund_date'] = now()->toIso8601String();
                    $details['last_refund_id'] = $refundRecord->id;

                    if ($newTotalRefunded >= ($effectivePaid - 0.001)) {
                        $lockedOrder->payment_status = 'refunded';
                        $lockedOrder->status = 'refunded';
                    } else {
                        $lockedOrder->payment_status = 'partially_refunded';
                    }
                    $lockedOrder->payment_details = $details;
                    $lockedOrder->save();

                    // Optional stock restoration upon verified refund
                    if ($request->boolean('restock_inventory')) {
                        $lockedOrder->restoreInventory(
                            $admin->id,
                            "Refund #{$refundRecord->id} processed: stock restored by Admin {$admin->name}. Reason: {$refundRecord->reason}"
                        );
                    }
                }

                // Audit Event
                $statusLabel = strtoupper($refundRecord->status);
                OrderStatusEvent::create([
                    'order_id' => $lockedOrder->id,
                    'user_id' => $admin->id,
                    'event_type' => 'order_refund_recorded',
                    'message' => "Refund of \${$requestedAmount} [{$statusLabel}] recorded by Admin {$admin->name}. Method: {$refundRecord->refund_method}. Reason: {$refundRecord->reason}",
                ]);

                ActivityLogger::log('order.refund_recorded', $lockedOrder, [
                    'order_number' => $lockedOrder->order_number,
                    'refund_id' => $refundRecord->id,
                    'amount' => $requestedAmount,
                    'status' => $refundRecord->status,
                    'method' => $refundRecord->refund_method,
                ], $admin);

                // Notify customer if completed / recorded
                if ($refundRecord->isEffective()) {
                    $customerMsg = $request->input('customer_notes')
                        ?: "A refund of \${$requestedAmount} has been processed for your order #{$lockedOrder->order_number}.";
                    $lockedOrder->notifyCustomerOfLifecycleTransition(
                        $lockedOrder->customer_status,
                        $customerMsg
                    );
                }

                return $this->success(
                    new OrderResource($lockedOrder->fresh(['items', 'payments', 'statusEvents', 'refunds'])),
                    "Refund of \${$requestedAmount} recorded successfully."
                );
            });
        } catch (\DomainException $e) {
            if ($storedProofPath) {
                try {
                    Storage::disk('local')->delete($storedProofPath);
                } catch (\Throwable $t) {}
            }
            return $this->error($e->getMessage(), 422);
        } catch (\Throwable $e) {
            if ($storedProofPath) {
                try {
                    Storage::disk('local')->delete($storedProofPath);
                } catch (\Throwable $t) {}
            }
            throw $e;
        }
    }

    /**
     * GET /api/v1/admin/orders/{id}/refunds/{refundId}/proof
     * Securely deliver refund proof file with anti-caching & nosniff headers.
     */
    public function downloadRefundProof(Request $request, int|string $id, int|string $refundId): Response|JsonResponse
    {
        $admin = $this->resolveAdminUser($request, true);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated: Valid administrative token required to access refund documentation.',
            ], 401);
        }

        if (!$this->authorization->can($admin, 'order.view') && !$this->authorization->can($admin, 'payment.receipt.view')) {
            return response()->json([
                'success' => false,
                'message' => "Forbidden: You do not have permission to view refund documentation.",
            ], 403);
        }

        $order = Order::where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->first();

        if (!$order) {
            return response()->json(['success' => false, 'message' => 'Order not found.'], 404);
        }

        $refund = OrderRefund::where('order_id', $order->id)->where('id', (int) $refundId)->first();
        if (!$refund || empty($refund->proof_path)) {
            return response()->json(['success' => false, 'message' => 'Refund proof not found.'], 404);
        }

        $disk = Storage::disk('local');
        if (!$disk->exists($refund->proof_path)) {
            return response()->json(['success' => false, 'message' => 'Refund proof file not found on disk.'], 404);
        }

        $fullPath = $disk->path($refund->proof_path);
        $mime = $refund->proof_mime_type ?: (@mime_content_type($fullPath) ?: 'application/octet-stream');
        $filename = $refund->proof_filename ?: basename($refund->proof_path);
        $safeFilename = str_replace(['"', "\r", "\n"], '', basename($filename));

        $isDownload = $request->boolean('download') || $request->query('download') === '1';
        $disposition = $isDownload ? 'attachment' : 'inline';

        $headers = [
            'Content-Type' => $mime,
            'Content-Disposition' => "{$disposition}; filename=\"{$safeFilename}\"",
            'X-Content-Type-Options' => 'nosniff',
        ];

        $response = response()->file($fullPath, $headers);
        $response->setPrivate();
        $response->headers->set('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
        $response->headers->set('Pragma', 'no-cache');
        $response->headers->set('Expires', '0');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
