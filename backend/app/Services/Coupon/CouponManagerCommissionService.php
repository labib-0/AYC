<?php

namespace App\Services\Coupon;

use App\Models\Coupon;
use App\Models\Order;
use App\Models\User;

class CouponManagerCommissionService
{
    /**
     * Authoritatively compute the physical merchandise pieces for a single line item or array.
     *
     * Invariants enforced:
     * - Physical unit pieces for the specific merchandise line item.
     * - Where quantities are stored as cartons or pre-packs with a pieces-per-carton/package_quantity factor,
     *   calculates (cartons * pieces_per_carton) to derive actual physical units.
     * - Avoids double counting quantities when both parent line item and child package_breakdown exist.
     * - Strictly excludes shipping, taxes, freight, or non-merchandise lines.
     *
     * @param mixed $item Order item, cart line, or line array
     * @return int Physical merchandise pieces (>= 0)
     */
    public function calculateItemPhysicalPieces(mixed $item): int
    {
        $itemArr = is_array($item) ? $item : (method_exists($item, 'toArray') ? $item->toArray() : (array) $item);

        $isNonMerchandise = (isset($itemArr['is_shipping']) && $itemArr['is_shipping'])
            || (isset($itemArr['is_tax']) && $itemArr['is_tax'])
            || (isset($itemArr['is_fee']) && $itemArr['is_fee'])
            || (isset($itemArr['type']) && in_array(strtolower((string)$itemArr['type']), ['shipping', 'tax', 'fee', 'charge'], true));
        if ($isNonMerchandise) {
            return 0;
        }

        $rawQty = $itemArr['quantity'] ?? $itemArr['qty'] ?? 0;
        $rawQty = is_numeric($rawQty) ? (int) $rawQty : 0;

        $unit = strtolower(trim((string) ($itemArr['unit'] ?? $itemArr['pricing_mode'] ?? '')));
        $isCartonUnit = in_array($unit, ['carton', 'cartons', 'ctn', 'prepack', 'pack', 'package'], true)
            || (!empty($itemArr['is_carton']))
            || (!empty($itemArr['is_prepack']));

        $piecesPerCarton = (int) ($itemArr['pieces_per_carton'] ?? $itemArr['pieces_per_pack'] ?? $itemArr['package_quantity'] ?? 0);

        if ($isCartonUnit && $piecesPerCarton > 0 && $rawQty > 0) {
            $linePieces = $rawQty * $piecesPerCarton;
        } elseif ($rawQty > 0) {
            $linePieces = $rawQty;
        } else {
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

        return max(0, $linePieces);
    }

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
            $totalPieces += $this->calculateItemPhysicalPieces($item);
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
     * Compute authoritative per-line-item commission allocations for an Order.
     *
     * Invariants enforced:
     * - Percentage commission is calculated on net merchandise value (after proportional customer discounts).
     * - Per-piece commission calculates physical merchandise pieces across cartons, pre-packs, and package breakdowns.
     * - Flat commission distributes the order flat commission proportionally across merchandise lines as 'allocated_flat'.
     * - Exact cent parity: SUM(all line-item commission allocations) === order-level commission amount.
     *
     * @param Order $order
     * @return array<string, array{
     *     commission_type: ?string,
     *     commission_rate: ?string,
     *     commission_per_unit: ?float,
     *     commission_amount: ?float,
     *     commission_allocation_type: ?string
     * }> Keyed by string item ID
     */
    public function calculateLineItemCommissionsForOrder(Order $order): array
    {
        // Return cached allocations if already computed on this Order instance
        if (isset($order->_lineItemCommissionsCache) && is_array($order->_lineItemCommissionsCache)) {
            return $order->_lineItemCommissionsCache;
        }

        if (!$order->relationLoaded('items')) {
            $order->load('items');
        }

        $items = $order->items;
        if (!$items || $items->isEmpty()) {
            return [];
        }

        // Resolve order-level commission attributes
        $commType = $order->coupon_manager_commission_type;
        $commVal = $order->coupon_manager_commission_value !== null ? (float) $order->coupon_manager_commission_value : null;
        $orderCommAmount = $order->coupon_manager_commission_amount !== null ? (float) $order->coupon_manager_commission_amount : null;

        if (empty($commType) || $commVal === null || $orderCommAmount === null) {
            $orderComm = $this->calculateForOrder($order);
            $commType = $orderComm['commission_type'];
            $commVal = $orderComm['commission_value'];
            $orderCommAmount = $orderComm['commission_amount'];
        }

        // If no commission configuration exists or commission amount is zero, return null for all lines
        if (empty($commType) || $commVal === null || $orderCommAmount === null || $orderCommAmount <= 0.0) {
            $emptyResults = [];
            foreach ($items as $item) {
                $emptyResults[(string) $item->id] = [
                    'commission_type' => null,
                    'commission_rate' => null,
                    'commission_per_unit' => null,
                    'commission_amount' => null,
                    'commission_allocation_type' => null,
                ];
            }
            $order->_lineItemCommissionsCache = $emptyResults;
            return $emptyResults;
        }

        $commType = strtolower(trim((string) $commType));
        $orderSubtotal = max(0.0, (float) $order->subtotal);
        $couponDiscount = (float) ($order->coupon_discount_amount ?? 0.0);
        $manualDiscount = (float) ($order->manual_discount_amount ?? 0.0);
        $totalOrderDiscounts = max(0.0, round($couponDiscount + $manualDiscount, 2));
        $orderNmv = max(0.0, round($orderSubtotal - $totalOrderDiscounts, 2));

        $totalOrderPieces = $this->calculateTotalMerchandisePieces($items);

        $lineData = [];
        foreach ($items as $idx => $item) {
            $itemId = (string) $item->id;
            $lineGross = max(0.0, (float) ($item->line_total ?? 0.0));

            // Proportional customer discount allocation across merchandise lines
            $discountShare = ($orderSubtotal > 0.0)
                ? round($totalOrderDiscounts * ($lineGross / $orderSubtotal), 2)
                : 0.0;
            $lineNetMerchandise = max(0.0, round($lineGross - $discountShare, 2));

            $itemPhysicalPieces = $this->calculateItemPhysicalPieces($item);

            $lineData[$itemId] = [
                'id' => $itemId,
                'idx' => $idx,
                'gross' => $lineGross,
                'net' => $lineNetMerchandise,
                'pieces' => $itemPhysicalPieces,
                'commission_amount' => 0.00,
                'commission_per_unit' => 0.00,
                'commission_rate' => null,
                'commission_type' => $commType,
                'commission_allocation_type' => 'calculated',
            ];
        }

        if ($commType === Coupon::COMMISSION_TYPE_PER_PIECE) {
            $rawTotalCommission = round($commVal * $totalOrderPieces, 2);
            $isCapped = ($rawTotalCommission > 0 && $rawTotalCommission > $orderCommAmount);
            $scaleFactor = $isCapped ? ($orderCommAmount / $rawTotalCommission) : 1.0;

            foreach ($lineData as &$line) {
                $pieces = $line['pieces'];
                $lineComm = $isCapped
                    ? round($commVal * $pieces * $scaleFactor, 2)
                    : round($commVal * $pieces, 2);

                $line['commission_amount'] = max(0.0, $lineComm);
                $line['commission_per_unit'] = ($pieces > 0)
                    ? round($line['commission_amount'] / $pieces, 2)
                    : round($commVal, 2);
                $line['commission_rate'] = '$' . number_format($commVal, 2) . ' / pc';
                $line['commission_allocation_type'] = 'calculated';
            }
            unset($line);

        } elseif ($commType === Coupon::COMMISSION_TYPE_PERCENTAGE) {
            $rate = min(100.0, max(0.0, $commVal));
            foreach ($lineData as &$line) {
                $lineComm = round($line['net'] * ($rate / 100.0), 2);
                $line['commission_amount'] = max(0.0, $lineComm);
                $line['commission_per_unit'] = ($line['pieces'] > 0)
                    ? round($line['commission_amount'] / $line['pieces'], 2)
                    : 0.00;
                $line['commission_rate'] = number_format($commVal, 2) . '%';
                $line['commission_allocation_type'] = 'calculated';
            }
            unset($line);

        } elseif ($commType === Coupon::COMMISSION_TYPE_FLAT) {
            $itemCount = count($lineData);
            foreach ($lineData as &$line) {
                if ($orderNmv > 0.0) {
                    $share = $line['net'] / $orderNmv;
                } elseif ($orderSubtotal > 0.0) {
                    $share = $line['gross'] / $orderSubtotal;
                } elseif ($totalOrderPieces > 0) {
                    $share = $line['pieces'] / $totalOrderPieces;
                } else {
                    $share = $itemCount > 0 ? (1.0 / $itemCount) : 0.0;
                }

                $lineComm = round($orderCommAmount * $share, 2);
                $line['commission_amount'] = max(0.0, $lineComm);
                $line['commission_per_unit'] = ($line['pieces'] > 0)
                    ? round($line['commission_amount'] / $line['pieces'], 2)
                    : 0.00;
                $line['commission_rate'] = 'Allocated Flat Commission';
                $line['commission_allocation_type'] = 'allocated_flat';
            }
            unset($line);
        }

        // Crucial Invariant: Exact cent residual reconciliation
        // Assign residual rounding penny discrepancy to the highest-value merchandise line item
        $sumLineCommissions = 0.0;
        foreach ($lineData as $line) {
            $sumLineCommissions += $line['commission_amount'];
        }
        $sumLineCommissions = round($sumLineCommissions, 2);
        $delta = round($orderCommAmount - $sumLineCommissions, 2);

        if (abs($delta) >= 0.01 && !empty($lineData)) {
            $sortedKeys = array_keys($lineData);
            usort($sortedKeys, function ($a, $b) use ($lineData) {
                $itemA = $lineData[$a];
                $itemB = $lineData[$b];
                if ($itemB['net'] <=> $itemA['net']) {
                    return $itemB['net'] <=> $itemA['net'];
                }
                if ($itemB['gross'] <=> $itemA['gross']) {
                    return $itemB['gross'] <=> $itemA['gross'];
                }
                if ($itemB['pieces'] <=> $itemA['pieces']) {
                    return $itemB['pieces'] <=> $itemA['pieces'];
                }
                return strcmp((string)$a, (string)$b);
            });

            $targetKey = $sortedKeys[0];
            $lineData[$targetKey]['commission_amount'] = max(0.0, round($lineData[$targetKey]['commission_amount'] + $delta, 2));
            if ($lineData[$targetKey]['pieces'] > 0) {
                $lineData[$targetKey]['commission_per_unit'] = round($lineData[$targetKey]['commission_amount'] / $lineData[$targetKey]['pieces'], 2);
            }
        }

        $results = [];
        foreach ($lineData as $itemId => $data) {
            $results[$itemId] = [
                'commission_type' => $data['commission_type'],
                'commission_rate' => $data['commission_rate'],
                'commission_per_unit' => $data['commission_per_unit'],
                'commission_amount' => $data['commission_amount'],
                'commission_allocation_type' => $data['commission_allocation_type'],
            ];
        }

        $order->_lineItemCommissionsCache = $results;

        return $results;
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
