<?php

namespace App\Services\Coupon;

use App\Models\Coupon;
use App\Models\Order;
use App\Models\User;

class CouponManagerCommissionService
{
    /**
     * Authoritatively compute the total physical merchandise pieces across all order items.
     *
     * Invariants enforced:
     * - Sums the actual physical unit pieces for EVERY merchandise line item.
     * - Includes all products, categories, styles, SKUs, sizes, colors, and variants.
     * - Never counts distinct product categories, distinct product IDs, SKUs, or order lines as pieces.
     * - Never divides total pieces by MOQ (MOQ is an ordering gate, not commission multiplier).
     * - Where quantities are stored as cartons or pre-packs with a pieces-per-carton/package_quantity factor,
     *   calculates (cartons * pieces_per_carton) to derive actual physical units.
     * - Avoids double counting quantities when both parent line item and child package_breakdown exist.
     * - Strictly excludes shipping, taxes, freight, or non-merchandise lines.
     *
     * @param iterable $items Order items, cart lines, or line arrays
     * @return int Total physical merchandise pieces (>= 0)
     */
    public function calculateTotalMerchandisePieces(iterable $items): int
    {
        $totalPieces = 0;

        foreach ($items as $item) {
            // Normalize item to array format
            $itemArr = is_array($item) ? $item : (method_exists($item, 'toArray') ? $item->toArray() : (array) $item);

            // Exclude non-merchandise line items (e.g. shipping fees, tax charges, fee lines)
            $isNonMerchandise = (isset($itemArr['is_shipping']) && $itemArr['is_shipping'])
                || (isset($itemArr['is_tax']) && $itemArr['is_tax'])
                || (isset($itemArr['is_fee']) && $itemArr['is_fee'])
                || (isset($itemArr['type']) && in_array(strtolower((string)$itemArr['type']), ['shipping', 'tax', 'fee', 'charge'], true));
            if ($isNonMerchandise) {
                continue;
            }

            $rawQty = $itemArr['quantity'] ?? $itemArr['qty'] ?? 0;
            $rawQty = is_numeric($rawQty) ? (int) $rawQty : 0;

            // Check if unit is in cartons or pre-packs that require a multiplier
            $unit = strtolower(trim((string) ($itemArr['unit'] ?? $itemArr['pricing_mode'] ?? '')));
            $isCartonUnit = in_array($unit, ['carton', 'cartons', 'ctn', 'prepack', 'pack', 'package'], true)
                || (!empty($itemArr['is_carton']))
                || (!empty($itemArr['is_prepack']));

            $piecesPerCarton = (int) ($itemArr['pieces_per_carton'] ?? $itemArr['pieces_per_pack'] ?? $itemArr['package_quantity'] ?? 0);

            if ($isCartonUnit && $piecesPerCarton > 0 && $rawQty > 0) {
                // If quantity is in cartons/packs and pieces-per-carton is specified, derive physical pieces
                $linePieces = $rawQty * $piecesPerCarton;
            } elseif ($rawQty > 0) {
                // Standard AYC line item: quantity is already physical pieces
                $linePieces = $rawQty;
            } else {
                // Parent quantity is 0 or missing: inspect package_breakdown child records
                $linePieces = 0;
                $breakdown = $itemArr['package_breakdown'] ?? null;
                if (is_string($breakdown)) {
                    $breakdown = json_decode($breakdown, true);
                }
                if (is_array($breakdown) && !empty($breakdown)) {
                    foreach ($breakdown as $bd) {
                        $bdQty = (int) ($bd['quantity'] ?? $bd['qty'] ?? 0);
                        if ($bdQty > 0) {
                            $linePieces += $bdQty;
                        }
                    }
                }
            }

            // Note: If parent line item had quantity > 0, we DO NOT also add package_breakdown quantities,
            // because package_breakdown represents the variant assortment breakdown of that SAME parent quantity.
            // This strictly avoids double counting parent and child records.

            $totalPieces += max(0, $linePieces);
        }

        return max(0, $totalPieces);
    }

    /**
     * Authoritatively compute manager commission for an order.
     *
     * Supports:
     * - 'flat': Flat Commission per Order ($configured_amount once per qualifying order)
     * - 'per_piece': Per-Piece Commission ($configured_amount * total_eligible_physical_pieces)
     * - 'percentage': Legacy support for existing historical percentage-based coupons
     *
     * @param Coupon|null $coupon The coupon applied to the order (if any)
     * @param float $subtotal Merchandise subtotal (excludes shipping, freight, taxes, other charges)
     * @param float $customerCouponDiscount Customer savings attributable solely to the coupon
     * @param float $manualCustomerDiscount Additional manual customer discounts applied
     * @param mixed $totalQuantityOrItems Total physical pieces (int|float) OR collection/array of order items
     * @return array{
     *     commissionable_amount: ?float,
     *     commission_amount: ?float,
     *     commission_type: ?string,
     *     commission_value: ?float,
     *     piece_quantity: ?int,
     *     owner_user_id: ?int,
     *     owner_name: ?string,
     *     owner_email: ?string
     * }
     */
    public function calculate(
        ?Coupon $coupon,
        float $subtotal,
        float $customerCouponDiscount = 0.0,
        float $manualCustomerDiscount = 0.0,
        mixed $totalQuantity = 0,
        mixed $totalQuantityOrItems = null
    ): array {
        if (!$coupon) {
            return [
                'commissionable_amount' => null,
                'commission_amount' => null,
                'commission_type' => null,
                'commission_value' => null,
                'piece_quantity' => null,
                'owner_user_id' => null,
                'owner_name' => null,
                'owner_email' => null,
            ];
        }

        $commissionType = $coupon->manager_commission_type;
        $commissionValue = $coupon->manager_commission_value !== null ? (float) $coupon->manager_commission_value : null;

        // Coupons without commission configuration
        if (empty($commissionType) || $commissionValue === null || $commissionValue <= 0) {
            return [
                'commissionable_amount' => null,
                'commission_amount' => null,
                'commission_type' => null,
                'commission_value' => null,
                'piece_quantity' => null,
                'owner_user_id' => null,
                'owner_name' => null,
                'owner_email' => null,
            ];
        }

        $commissionType = strtolower(trim((string) $commissionType));
        $validTypes = [
            Coupon::COMMISSION_TYPE_FLAT,
            Coupon::COMMISSION_TYPE_PER_PIECE,
            Coupon::COMMISSION_TYPE_PERCENTAGE,
        ];
        if (!in_array($commissionType, $validTypes, true)) {
            return [
                'commissionable_amount' => null,
                'commission_amount' => null,
                'commission_type' => null,
                'commission_value' => null,
                'piece_quantity' => null,
                'owner_user_id' => null,
                'owner_name' => null,
                'owner_email' => null,
            ];
        }

        // Total customer discounts include both coupon discount and any manual customer discount
        $totalCustomerDiscounts = max(0.0, round($customerCouponDiscount + $manualCustomerDiscount, 2));

        // commissionable_amount = max(0, order_subtotal - total_customer_discounts)
        // Strictly excludes shipping, freight, taxes, and other charges
        $commissionableAmount = max(0.0, round($subtotal - $totalCustomerDiscounts, 2));

        // Resolve total physical merchandise pieces
        if ($totalQuantityOrItems !== null && $totalQuantityOrItems !== 0) {
            $totalQuantity = $totalQuantityOrItems;
        }
        if (is_array($totalQuantity) || $totalQuantity instanceof \Traversable) {
            $cleanQuantity = $this->calculateTotalMerchandisePieces($totalQuantity);
        } else {
            $cleanQuantity = max(0, (int) round($totalQuantity));
        }

        $pieceQuantity = null;

        if ($commissionType === Coupon::COMMISSION_TYPE_FLAT) {
            // Flat Commission per Order: configured_amount credited once per qualifying order.
            // Safeguard: cannot exceed commissionable net merchandise value.
            $commissionAmount = min($commissionValue, $commissionableAmount);
            $commissionAmount = max(0.0, round($commissionAmount, 2));
        } elseif ($commissionType === Coupon::COMMISSION_TYPE_PER_PIECE) {
            // Per-Piece Commission: configured_amount * total_actual_physical_pieces.
            // Applied globally across all eligible physical merchandise pieces in the order.
            $pieceQuantity = $cleanQuantity;
            $rawCommission = round($commissionValue * $cleanQuantity, 2);
            // Safeguard: cannot exceed commissionable net merchandise value.
            $commissionAmount = min($rawCommission, $commissionableAmount);
            $commissionAmount = max(0.0, round($commissionAmount, 2));
        } else {
            // Legacy percentage commission: preserved for historical calculation and reporting.
            $percentage = min(100.0, max(0.0, $commissionValue));
            $commissionAmount = round(($commissionableAmount * $percentage) / 100.0, 2);
        }

        $owner = $coupon->commissionOwner ?? ($coupon->commission_owner_user_id ? User::find($coupon->commission_owner_user_id) : null);

        return [
            'commissionable_amount' => $commissionableAmount,
            'commission_amount' => $commissionAmount,
            'commission_type' => $commissionType,
            'commission_value' => round($commissionValue, 4),
            'piece_quantity' => $pieceQuantity,
            'owner_user_id' => $owner ? (int) $owner->id : ($coupon->commission_owner_user_id ? (int) $coupon->commission_owner_user_id : null),
            'owner_name' => $owner?->name,
            'owner_email' => $owner?->email,
        ];
    }

    /**
     * Compute commission for an existing Order instance.
     */
    public function calculateForOrder(Order $order): array
    {
        if (!$order->coupon_id) {
            return $this->calculate(null, (float) $order->subtotal);
        }

        $coupon = $order->coupon ?? Coupon::find($order->coupon_id);
        $subtotal = (float) $order->subtotal;
        $couponDiscount = (float) ($order->coupon_discount_amount ?? 0.0);
        $manualDiscount = (float) ($order->manual_discount_amount ?? 0.0);

        // Ensure order items are loaded
        if (!$order->relationLoaded('items')) {
            $order->load('items');
        }

        return $this->calculate(
            coupon: $coupon,
            subtotal: $subtotal,
            customerCouponDiscount: $couponDiscount,
            manualCustomerDiscount: $manualDiscount,
            totalQuantityOrItems: $order->items
        );
    }

    /**
     * Determine whether an order constitutes a qualifying sale for earned commission.
     * Excludes cancelled, refunded, soft-deleted, or unconfirmed pending orders.
     */
    public function isQualifyingSale(Order $order): bool
    {
        return $order->isQualifyingSale();
    }
}
