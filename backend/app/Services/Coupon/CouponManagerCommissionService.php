<?php

namespace App\Services\Coupon;

use App\Models\Coupon;
use App\Models\Order;
use App\Models\User;

class CouponManagerCommissionService
{
    /**
     * Authoritatively compute manager commission for an order.
     *
     * @param Coupon|null $coupon The coupon applied to the order (if any)
     * @param float $subtotal Merchandise subtotal (excludes shipping, freight, taxes, other charges)
     * @param float $customerCouponDiscount Customer savings attributable solely to the coupon
     * @param float $manualCustomerDiscount Additional manual customer discounts applied
     * @return array{
     *     commissionable_amount: ?float,
     *     commission_amount: ?float,
     *     commission_type: ?string,
     *     commission_value: ?float,
     *     owner_user_id: ?int,
     *     owner_name: ?string,
     *     owner_email: ?string
     * }
     */
    public function calculate(
        ?Coupon $coupon,
        float $subtotal,
        float $customerCouponDiscount = 0.0,
        float $manualCustomerDiscount = 0.0
    ): array {
        if (!$coupon) {
            return [
                'commissionable_amount' => null,
                'commission_amount' => null,
                'commission_type' => null,
                'commission_value' => null,
                'owner_user_id' => null,
                'owner_name' => null,
                'owner_email' => null,
            ];
        }

        $commissionType = $coupon->manager_commission_type;
        $commissionValue = $coupon->manager_commission_value !== null ? (float) $coupon->manager_commission_value : null;

        // Legacy coupons without commission configuration
        if (empty($commissionType) || $commissionValue === null || $commissionValue <= 0) {
            return [
                'commissionable_amount' => null,
                'commission_amount' => null,
                'commission_type' => null,
                'commission_value' => null,
                'owner_user_id' => null,
                'owner_name' => null,
                'owner_email' => null,
            ];
        }

        $commissionType = strtolower(trim((string) $commissionType));
        if (!in_array($commissionType, [Coupon::COMMISSION_TYPE_PERCENTAGE, Coupon::COMMISSION_TYPE_FLAT], true)) {
            return [
                'commissionable_amount' => null,
                'commission_amount' => null,
                'commission_type' => null,
                'commission_value' => null,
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

        if ($commissionType === Coupon::COMMISSION_TYPE_PERCENTAGE) {
            $percentage = min(100.0, max(0.0, $commissionValue));
            $commissionAmount = round(($commissionableAmount * $percentage) / 100.0, 2);
        } else {
            // Flat commission: cannot exceed commissionable merchandise value
            $commissionAmount = min($commissionValue, $commissionableAmount);
            $commissionAmount = max(0.0, round($commissionAmount, 2));
        }

        $owner = $coupon->commissionOwner ?? ($coupon->commission_owner_user_id ? User::find($coupon->commission_owner_user_id) : null);

        return [
            'commissionable_amount' => $commissionableAmount,
            'commission_amount' => $commissionAmount,
            'commission_type' => $commissionType,
            'commission_value' => round($commissionValue, 2),
            'owner_user_id' => $owner ? (int) $owner->id : ($coupon->commission_owner_user_id ? (int) $coupon->commission_owner_user_id : null),
            'owner_name' => $owner?->name,
            'owner_email' => $owner?->email,
        ];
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
