<?php

namespace App\Services\Documents;

use App\Models\Order;
use App\Models\Product;
use App\Models\Quotation;

class CommercialInvoiceService
{
    /**
     * Resolve verified payment accounting for an Order.
     * Prevents duplicate transactions and unconfirmed payments from being counted.
     *
     * @return array{
     *     amount_paid: float,
     *     balance_due: float,
     *     payment_status: string,
     *     is_paid: bool,
     *     payer_name: ?string,
     *     payer_bank_name: ?string,
     *     transaction_id: ?string,
     *     receipt_reference: ?string,
     *     payment_method: string,
     *     payment_date: ?string
     * }
     */
    public function resolvePaymentAccounting(Order $order, float $totalPayable, ?float $collectibleTotal = null, float $shippingFee = 0.0): array
    {
        $order->loadMissing(['payments', 'user']);

        $verifiedStatuses = ['confirmed', 'succeeded', 'paid', 'settled'];
        $verifiedPayments = $order->payments->filter(function ($p) use ($verifiedStatuses) {
            return in_array(strtolower((string) $p->status), $verifiedStatuses, true)
                && (float) $p->amount > 0;
        });

        // Deduplicate identical payments by transaction_id if non-empty, otherwise by payment ID
        $dedupedVerified = collect();
        $seenTxns = [];
        foreach ($verifiedPayments as $vp) {
            $txnKey = !empty(trim((string) $vp->transaction_id)) ? trim((string) $vp->transaction_id) : ('id_' . $vp->id);
            if (!isset($seenTxns[$txnKey])) {
                $seenTxns[$txnKey] = true;
                $dedupedVerified->push($vp);
            }
        }

        $verifiedSum = round((float) $dedupedVerified->sum('amount'), 2);
        $orderPaymentDetails = is_array($order->payment_details) ? $order->payment_details : (json_decode($order->payment_details, true) ?: []);
        $hasPaymentLedger = $order->payments && $order->payments->isNotEmpty();

        $collectibleTarget = $collectibleTotal ?? $totalPayable;
        $includeShippingInPayable = (bool) ($order->shipping_included_in_payable ?? false);
        // Door-to-Door checkout includes shipping in customer collectible total: NEVER fabricate a phantom settled shipping credit.
        $shippingSettled = $includeShippingInPayable
            ? 0.00
            : max(0.00, round(
                $shippingFee > 0.0
                    ? $shippingFee
                    : (($totalPayable > $collectibleTarget)
                        ? ($totalPayable - $collectibleTarget)
                        : (float) ($order->shipping_cost ?? 0.0)),
                2
            ));

        // Authoritative Actual Customer Amount Paid Resolution:
        // Priority 1: Verified transactions ledger (status IN confirmed, succeeded, paid, settled)
        // Priority 2: Admin-audited order payment_details snapshot confirmed by admin (ONLY when NO ledger records exist)
        // Priority 3: Explicit order.paid_amount column (ONLY when NO ledger records exist)
        // Priority 4: Status-only compatibility: ONLY when NO ledger payments exist, NO snapshot, and NO paid_amount,
        //             and order.payment_status is 'paid' (legacy offline order compatibility).
        // Strict Rule: If transaction records exist in the payments ledger, the ledger is authoritative and unverified
        // transactions or conflicting status strings CANNOT fabricate payment.
        if ($hasPaymentLedger) {
            $paidAmount = $verifiedSum > 0 ? $verifiedSum : 0.00;
        } elseif (!empty($orderPaymentDetails['payment_amount']) && (float) $orderPaymentDetails['payment_amount'] > 0 && in_array(strtolower((string) $order->payment_status), ['paid', 'confirmed', 'settled'], true)) {
            $paidAmount = (float) $orderPaymentDetails['payment_amount'];
        } elseif ((float) ($order->paid_amount ?? 0) > 0) {
            $paidAmount = (float) $order->paid_amount;
        } elseif (in_array(strtolower((string) $order->payment_status), ['paid'], true)) {
            $paidAmount = $collectibleTarget;
        } else {
            $paidAmount = 0.00;
        }

        $actualVerifiedPaid = round($paidAmount, 2);

        // Actual Customer Collectible Accounting (AYAAN Ledger Balance):
        // Governs: orders.total_amount, customer balance due, admin order payment status, customer checkout.
        // Rule: Shipping fee is strictly EXCLUDED from customer collectible balance due in all branches.
        $customerBalanceDue = max(0.00, round($collectibleTarget - $actualVerifiedPaid, 2));
        $isCustomerSettled = ($collectibleTarget > 0 && $actualVerifiedPaid >= ($collectibleTarget - 0.0001));

        // Commercial Invoice Document Settlement Accounting (Document-Level Presentation):
        // Rule: An admin-entered positive shipping fee is treated as confirmed and settled for the CI document.
        // commercial_invoice_amount_paid = min(commercial_invoice_total, actual_verified_paid_amount + confirmed_shipping_fee)
        // commercial_invoice_balance_due = max(0, commercial_invoice_total - commercial_invoice_amount_paid)
        $ciTotal = max(0.00, round($totalPayable, 2));
        $ciAmountPaid = min($ciTotal, round($actualVerifiedPaid + $shippingSettled, 2));
        $ciBalanceDue = max(0.00, round($ciTotal - $ciAmountPaid, 2));

        $isCiSettled = ($ciBalanceDue <= 0.0001) && ($collectibleTarget <= 0 || $actualVerifiedPaid >= ($collectibleTarget - 0.0001));

        if ($isCiSettled) {
            $ciPaymentStatus = 'PAID';
            $isPaid = true;
        } elseif ($actualVerifiedPaid > 0) {
            $ciPaymentStatus = 'PARTIAL';
            $isPaid = false;
        } else {
            $rawStatus = strtoupper(trim((string) ($order->payment_status ?: 'PAYMENT_PENDING')));
            if (in_array($rawStatus, ['PENDING', 'UNPAID', 'PAYMENT_PENDING', 'PAID'], true)) {
                $ciPaymentStatus = 'PAYMENT PENDING';
            } else {
                $ciPaymentStatus = str_replace('_', ' ', $rawStatus);
            }
            $isPaid = false;
        }

        // Resolve Buyer Payment Details:
        // Prioritize latest verified payment, then latest submitted payment, then order payment_details JSON
        $latestVerified = $dedupedVerified->sortByDesc('id')->first();
        $latestPayment = $latestVerified ?? $order->payments->sortByDesc('id')->first();

        $payerName = $latestPayment?->payer_name
            ?: ($orderPaymentDetails['payer_name'] ?? null);

        $payerBankName = $latestPayment?->bank_name
            ?: ($orderPaymentDetails['bank_name'] ?? ($orderPaymentDetails['payer_bank_name'] ?? null));

        $transactionId = $latestPayment?->transaction_id
            ?: ($orderPaymentDetails['transaction_id'] ?? ($order->payment_reference ?: null));

        $receiptRef = $latestPayment?->receipt_original_name
            ?: ($orderPaymentDetails['receipt_reference'] ?? ($orderPaymentDetails['receipt_original_name'] ?? null));

        $paymentDate = $latestPayment?->payment_date?->format('Y-m-d')
            ?? ($order->payment_confirmed_at?->format('Y-m-d')
            ?? ($isPaid ? date('Y-m-d', strtotime($order->updated_at)) : null));

        $paymentMethod = $latestPayment?->payment_method
            ?: ($order->payment_method
            ?: ($orderPaymentDetails['payment_method'] ?? 'Bank Wire Transfer (T/T Advance)'));

        return [
            // Commercial Invoice Document Settlement Figures (Authoritative for CI Document & Presentation)
            'amount_paid' => $ciAmountPaid,
            'paid_amount' => $ciAmountPaid,
            'balance_due' => $ciBalanceDue,
            'payment_status' => $ciPaymentStatus,
            'is_paid' => $isPaid,
            'commercial_invoice_amount_paid' => $ciAmountPaid,
            'commercial_invoice_balance_due' => $ciBalanceDue,
            'commercial_invoice_total' => $ciTotal,
            'commercial_invoice_shipping_settled_amount' => $shippingSettled,
            'commercial_invoice_payment_status' => $ciPaymentStatus,

            // Actual Customer Payment Ledger Figures (Strictly Unaltered for AYAAN & Orders)
            'customer_verified_paid_amount' => $actualVerifiedPaid,
            'customer_collectible_total' => $collectibleTarget,
            'customer_balance_due' => $customerBalanceDue,

            // Buyer & Reference Metadata
            'payer_name' => $payerName,
            'payer_bank_name' => $payerBankName,
            'transaction_id' => $transactionId,
            'receipt_reference' => $receiptRef,
            'payment_method' => $paymentMethod,
            'payment_date' => $paymentDate,
        ];
    }

    /**
     * Calculate authoritative shipment totals across all ordered products.
     * Aggregates carton volume and gross weight from applicable ProductShippingPackageProfile records.
     *
     * @param Order $order
     * @return array{
     *     total_cbm: ?float,
     *     total_gross_weight: ?float,
     *     carton_count: int,
     *     total_cbm_formatted: string,
     *     total_gross_weight_formatted: string,
     *     has_missing_profile: bool,
     *     missing_product_ids: array<int|string>
     * }
     */
    public function calculateShipmentTotals(Order $order): array
    {
        $order->loadMissing(['items.product.shippingPackageProfiles']);

        $totalCbm = 0.0;
        $totalGrossWeight = 0.0;
        $totalCartons = 0;
        $hasMissingProfile = false;
        $missingProductIds = [];
        $fallbackWeightKg = 0.0;
        $hasFallbackWeight = false;

        $snapshot = $order->shipping_snapshot ?? [];

        foreach ($order->items as $item) {
            $product = $item->product ?? ($item->product_id ? Product::with('shippingPackageProfiles')->find($item->product_id) : null);
            $qty = (int) ($item->quantity ?? 1);

            if ($item->line_weight_kg !== null && (float) $item->line_weight_kg > 0) {
                $fallbackWeightKg += (float) $item->line_weight_kg;
                $hasFallbackWeight = true;
            } elseif ($product) {
                $unitW = app(\App\Services\Shipping\WeightBasedShippingService::class)->resolveProductUnitWeight($product, $qty);
                if ($unitW['is_available'] && $unitW['unit_weight_exact'] !== null) {
                    $fallbackWeightKg += (float) $unitW['unit_weight_exact'] * $qty;
                    $hasFallbackWeight = true;
                }
            }

            if (!$product) {
                $hasMissingProfile = true;
                $missingProductIds[] = $item->product_id ?: $item->id;
                continue;
            }

            // Find applicable package profile for the ordered quantity
            $profile = $product->findShippingPackageProfileForQuantity($qty);

            // If no direct tier match, try the first active profile
            if (!$profile && $product->shippingPackageProfiles) {
                $profile = $product->shippingPackageProfiles->where('is_active', true)->first()
                    ?? $product->shippingPackageProfiles->first();
            }

            if (!$profile) {
                $hasMissingProfile = true;
                $missingProductIds[] = $product->id;
                continue;
            }

            // Determine carton volume
            $cartonCbm = \App\Services\Shipping\PackageCalculatorService::calculateCartonCbm(
                (float) $profile->carton_length,
                (float) $profile->carton_width,
                (float) $profile->carton_height,
                $profile->dimension_unit ?: 'cm'
            );

            // Determine number of cartons for this line item based on profile package quantity
            $pkgQty = (int) ($profile->package_quantity ?: 1);
            $profileCartonCount = max(1, (int) ($profile->carton_count ?: 1));

            if ($qty <= $pkgQty) {
                $lineCartons = $profileCartonCount;
            } else {
                // Scale cartons proportionally when quantity exceeds package quantity
                $packages = (int) ceil($qty / $pkgQty);
                $lineCartons = $packages * $profileCartonCount;
            }

            $totalCartons += $lineCartons;

            // Line CBM = line cartons * carton volume
            $lineCbm = $lineCartons * $cartonCbm;
            $totalCbm += $lineCbm;

            // Line Gross Weight: gross_weight on profile is defined per-carton (converted to KG)
            $weightUnit = $profile->weight_unit ?: 'kg';
            $perCartonGw = \App\Services\Shipping\PackageCalculatorService::convertWeightToKg((float) $profile->gross_weight, $weightUnit, 6);
            $lineGw = $lineCartons * $perCartonGw;
            $totalGrossWeight += $lineGw;
        }

        // Prefer authoritative order-level weight snapshot if items lack package profiles
        if ($totalGrossWeight <= 0.0) {
            if ($order->shipping_weight_kg !== null && (float) $order->shipping_weight_kg > 0) {
                $totalGrossWeight = (float) $order->shipping_weight_kg;
            } elseif ($hasFallbackWeight && $fallbackWeightKg > 0.0) {
                $totalGrossWeight = $fallbackWeightKg;
            }
        }

        // If no products were resolved from items, check shipping snapshot fallback
        if ($totalCartons === 0 && (!empty($snapshot['cbm']) || !empty($snapshot['total_cbm']) || !empty($snapshot['gross_weight']))) {
            $totalCbm = (float) ($snapshot['cbm'] ?? $snapshot['total_cbm'] ?? 0);
            $totalGrossWeight = $totalGrossWeight > 0.0 ? $totalGrossWeight : (float) ($snapshot['gross_weight'] ?? 0);
            $totalCartons = (int) ($snapshot['carton_count'] ?? 0);
            $hasMissingProfile = false;
        }

        // If completely missing package profile data and no valid figures
        if ($hasMissingProfile && $totalCbm <= 0.0 && $totalGrossWeight <= 0.0) {
            return [
                'total_cbm' => null,
                'total_gross_weight' => null,
                'carton_count' => 0,
                'total_cbm_formatted' => 'Pending Package Profile',
                'total_gross_weight_formatted' => 'Pending Package Profile',
                'has_missing_profile' => true,
                'missing_product_ids' => array_unique($missingProductIds),
            ];
        }

        $formattedCbm = $totalCbm > 0.0 ? number_format(round($totalCbm, 4), 4) . ' m³' : 'Pending Package Profile';
        $roundedGw = $totalGrossWeight > 0.0 ? round($totalGrossWeight, 2) : null;
        $formattedGw = $roundedGw !== null
            ? ((floor($roundedGw) == $roundedGw)
                ? number_format($roundedGw, 0) . ' kg'
                : rtrim(rtrim(number_format($roundedGw, 2, '.', ''), '0'), '.') . ' kg')
            : 'Pending Package Profile';

        return [
            'total_cbm' => $totalCbm > 0.0 ? round($totalCbm, 4) : null,
            'total_gross_weight' => $roundedGw,
            'carton_count' => $totalCartons,
            'total_cbm_formatted' => $formattedCbm,
            'total_gross_weight_formatted' => $formattedGw,
            'has_missing_profile' => $hasMissingProfile,
            'missing_product_ids' => array_unique($missingProductIds),
        ];
    }

    /**
     * Build Commercial Invoice representation from an Order
     */
    public function generateForOrder(Order $order): array
    {
        $year = date('Y', strtotime($order->created_at ?: now()));
        $docSuffix = ltrim(substr($order->order_number, -6), '-');
        $invNumber = "INV-{$year}-{$docSuffix}";
        $plNumber = "PL-{$year}-{$docSuffix}";
        $snapshot = $order->shipping_snapshot ?? [];
        $docDefaults = DocumentHelper::getDocumentDefaults();

        $allGalleryImages = [];

        $items = $order->items->map(function ($item, $idx) use ($order, &$allGalleryImages) {
            $product = $item->product_id ? Product::with(['images', 'brand', 'shippingPackageProfiles'])->find($item->product_id) : null;
            $gallery = DocumentHelper::getProductGallery($product, $item->product_image_url);

            foreach ($gallery as $g) {
                if (!in_array($g, $allGalleryImages)) {
                    $allGalleryImages[] = $g;
                }
            }

            // Resolve standard package information
            $stdPackage = null;
            $qty = (int) $item->quantity;
            $pkg = $item->package_breakdown ?? null;
            if (!empty($pkg) && is_array($pkg)) {
                $breakdownParts = [];
                foreach ($pkg as $k => $v) {
                    $breakdownParts[] = is_numeric($k) ? (is_array($v) ? json_encode($v) : (string)$v) : "{$k}: {$v}";
                }
                $stdPackage = "Standard Package: " . implode(', ', $breakdownParts);
            } elseif ($product) {
                $profile = $product->shippingPackageProfiles?->where('is_active', true)->first()
                    ?? $product->shippingPackageProfiles?->first();
                if ($profile && (int) $profile->package_quantity > 0) {
                    $pkgQty = (int) $profile->package_quantity;
                    $prefix = ($pkgQty !== $qty) ? "Standard Package (MOQ basis): " : "Standard Package: ";
                    if ((int) $profile->carton_count > 0) {
                        $ctnCount = (int) $profile->carton_count;
                        $stdPackage = $prefix . number_format($pkgQty) . " pcs ({$ctnCount} " . ($ctnCount > 1 ? 'cartons' : 'carton') . ")";
                    } else {
                        $stdPackage = $prefix . number_format($pkgQty) . " pcs";
                    }
                } elseif ($product->moq > 0) {
                    $moqVal = (int) $product->moq;
                    $prefix = ($moqVal !== $qty) ? "Standard Package (MOQ basis): " : "Standard Package: ";
                    $stdPackage = $prefix . number_format($moqVal) . " pcs";
                }
            }

            return [
                'id' => (string) $item->id,
                'item_no' => $idx + 1,
                'product_id' => (string) $item->product_id,
                'product_name' => $item->product_name,
                'description' => $item->product_name . ($item->size ? " (Size: {$item->size})" : ""),
                'standard_package' => $stdPackage,
                'sku' => $item->sku ?: "AYN-SKU-" . str_pad($item->id, 3, '0', STR_PAD_LEFT),
                'hs_code' => '6105.10.00',
                'marks_and_numbers' => "AYN/{$order->order_number}/ITEM-" . ($idx + 1),
                'product_image_url' => $gallery[0] ?? $item->product_image_url,
                'product_images' => $gallery,
                'quantity' => (int) $item->quantity,
                'unit_price' => (float) $item->unit_price,
                'line_total' => (float) $item->line_total,
                'size' => $item->size,
                'color' => $item->color,
                'package_breakdown' => $item->package_breakdown,
                'details' => $item->variant_title,
            ];
        })->toArray();

        // Calculate authoritative shipment totals across all products
        $shipmentTotals = $this->calculateShipmentTotals($order);

        $cartonCount = $shipmentTotals['carton_count'] > 0 ? $shipmentTotals['carton_count'] : (int) ($snapshot['carton_count'] ?? 0);
        $grossWeight = $shipmentTotals['total_gross_weight'] !== null ? $shipmentTotals['total_gross_weight'] : ($order->shipping_weight_kg !== null ? (float) $order->shipping_weight_kg : (isset($snapshot['gross_weight']) ? (float) $snapshot['gross_weight'] : null));
        $netWeight = isset($snapshot['net_weight']) ? (float) $snapshot['net_weight'] : null;
        $cbm = $shipmentTotals['total_cbm'] !== null ? $shipmentTotals['total_cbm'] : (isset($snapshot['cbm']) ? (float) $snapshot['cbm'] : (isset($snapshot['total_cbm']) ? (float) $snapshot['total_cbm'] : null));

        // Financial Calculation: B2B Export CI strictly reconciles with the order snapshot:
        // CI Total Payable = Net Merchandise Value + Tax Amount + Admin-Confirmed Shipping Fee
        $currency = $order->currency ?: ($docDefaults['currency'] ?? 'USD');
        $snapshot = DocumentHelper::ensureCommercialIdentitySnapshot($order, $currency);
        $subtotal = (float) $order->subtotal;
        $discount = (float) $order->discount_amount;
        $netMerchandise = max(0.0, round($subtotal - $discount, 2));
        $shipping = (float) ($order->shipping_cost ?? 0.0);
        $currPrefix = ($currency === 'EUR') ? '€' : (($currency === 'GBP') ? '£' : '$');

        $taxRate = isset($snapshot['tax']['rate_percent'])
            ? (float) $snapshot['tax']['rate_percent']
            : (isset($order->tax_rate) && $order->tax_rate !== null ? (float) $order->tax_rate : null);
        $taxAmount = (float) ($order->tax_amount ?? ($taxRate !== null ? round($netMerchandise * ($taxRate / 100.0), 2) : 0.0));
        if ($taxAmount > 0.0001 && ($taxRate === null || $taxRate <= 0.0001)) {
            $taxLabel = 'Tax';
        } elseif ($taxRate !== null) {
            $taxLabel = sprintf('Tax (%.2f%%)', $taxRate);
        } else {
            $taxLabel = 'Tax';
        }

        $collectibleTotal = max(0.0, round($netMerchandise + $taxAmount, 2));
        if ((bool) ($order->shipping_included_in_payable ?? false)) {
            $collectibleTotal = max(0.0, round($netMerchandise + $taxAmount + $shipping, 2));
        }
        $totalPayable = max(0.0, round($netMerchandise + $taxAmount + $shipping, 2));

        $accounting = $this->resolvePaymentAccounting($order, $totalPayable, $collectibleTotal, $shipping);

        $currency = $order->currency ?: ($docDefaults['currency'] ?? 'USD');

        return [
            'id' => "doc_COMMERCIAL_INVOICE_{$order->id}",
            'docNumber' => $invNumber,
            'docType' => 'COMMERCIAL_INVOICE',
            'title' => 'COMMERCIAL INVOICE',
            'date' => date('Y-m-d', strtotime($order->created_at ?: now())),
            'validUntil' => date('Y-m-d', strtotime('+30 days', strtotime($order->created_at ?: now()))),
            'orderNumber' => $order->order_number,
            'order_id' => (string) $order->id,
            'related_packing_list' => $plNumber,
            'is_payment_verified' => $accounting['is_paid'],
            'is_gated' => !$accounting['is_paid'],
            'payment_status' => $accounting['payment_status'],
            'customer_collectible_total' => $collectibleTotal,
            'companyName' => $order->user?->company_name ?? $order->shipping_name,
            'buyerName' => $order->shipping_name,
            'buyerEmail' => $order->email,
            'buyerPhone' => $order->shipping_phone,
            'buyerAddress' => $order->shipping_address1 . ($order->shipping_address2 ? ', ' . $order->shipping_address2 : ''),
            'buyerCountry' => DocumentHelper::resolveCountryName($order->shipping_country_code),
            'exporter' => DocumentHelper::resolveExporter($snapshot),
            'buyer' => [
                'name' => $order->shipping_name,
                'company_name' => $order->user?->company_name ?? $order->shipping_name,
                'email' => $order->email,
                'phone' => $order->shipping_phone,
                'address' => $order->shipping_address1 . ($order->shipping_address2 ? ', ' . $order->shipping_address2 : ''),
                'city' => $order->shipping_city,
                'country' => DocumentHelper::resolveCountryName($order->shipping_country_code),
            ],
            'items' => $items,
            'product_gallery' => $allGalleryImages,
            'shipment_summary' => $shipmentTotals,
            'financials' => [
                'currency' => $currency,
                'subtotal' => $subtotal,
                'goods_value' => $subtotal,
                'shipping_charge' => $shipping,
                'shipping_fee' => $shipping,
                'shipping_fee_formatted' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($order->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
                'shipping_display' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($order->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
                'shipping_delivery_mode' => $order->shipping_delivery_mode,
                'shipping_rate_per_kg_usd' => $order->shipping_rate_per_kg_usd !== null ? (float) $order->shipping_rate_per_kg_usd : null,
                'shipping_weight_kg' => $order->shipping_weight_kg !== null ? (float) $order->shipping_weight_kg : $grossWeight,
                'shipping_included_in_payable' => (bool) ($order->shipping_included_in_payable ?? false),
                'is_shipping_excluded' => $shipping <= 0,
                'tax_rate' => $taxRate,
                'tax_label' => $taxLabel,
                'tax_amount' => $taxAmount,
                'tax' => $taxAmount,
                'net_merchandise_value' => $netMerchandise,
                'merchandise_total' => $netMerchandise,
                'discount_amount' => $discount,
                'coupon_code' => $order->coupon_code,
                'coupon_discount_amount' => (float) ($order->coupon_discount_amount ?? max(0, $discount - (float) ($order->manual_discount_amount ?? 0))),
                'manual_discount_amount' => (float) ($order->manual_discount_amount ?? 0),
                'customer_collectible_total' => $collectibleTotal,
                'customer_verified_paid_amount' => $accounting['customer_verified_paid_amount'],
                'customer_balance_due' => $accounting['customer_balance_due'],
                'commercial_invoice_shipping_settled_amount' => $accounting['commercial_invoice_shipping_settled_amount'],
                'commercial_invoice_amount_paid' => $accounting['commercial_invoice_amount_paid'],
                'commercial_invoice_balance_due' => $accounting['commercial_invoice_balance_due'],
                'commercial_invoice_total' => $accounting['commercial_invoice_total'],
                'commercial_invoice_payment_status' => $accounting['commercial_invoice_payment_status'],
                'paid_amount' => $accounting['commercial_invoice_amount_paid'],
                'amount_paid' => $accounting['commercial_invoice_amount_paid'],
                'balance_due' => $accounting['commercial_invoice_balance_due'],
                'payment_status' => $accounting['commercial_invoice_payment_status'],
                'grand_total' => $totalPayable,
                'total_payable' => $totalPayable,
                'amount_in_words' => DocumentHelper::numberToWords($totalPayable, $currency),
            ],
            'estimated_shipping_data' => [
                'carrier' => $order->carrier ?: ($snapshot['carrier'] ?? 'AYAAN CLOTHING Export Desk'),
                'shipping_method' => $order->shipping_method ?: ($snapshot['shipping_method'] ?? 'Discuss Directly'),
                'carton_count' => $cartonCount,
                'gross_weight' => $grossWeight,
                'net_weight' => $netWeight,
                'total_cbm' => $cbm,
                'total_cbm_formatted' => $shipmentTotals['total_cbm_formatted'],
                'total_gross_weight_formatted' => $shipmentTotals['total_gross_weight_formatted'],
                'country_of_origin' => $docDefaults['country_of_origin'] ?? 'Bangladesh',
                'destination_port' => ($order->shipping_city ?: 'Destination') . ' Airport / Hub',
            ],
            'logistics' => (function () use ($order, $snapshot, $docDefaults) {
                $isSea = ($snapshot['mode'] ?? '') === 'sea'
                    || ($snapshot['provider'] ?? '') === 'akij'
                    || stripos($order->carrier ?: '', 'Akij') !== false
                    || stripos($order->shipping_method ?: '', 'Sea') !== false;
                $mode = $order->shipping_delivery_mode ?: ($snapshot['delivery_mode'] ?? 'discuss_directly');
                $carrier = $isSea ? 'Akij Logistics' : ($order->carrier ?: match ($mode) {
                    'door_to_door' => 'AYAAN CLOTHING Door-to-Door Air Freight',
                    'fob' => 'Buyer Designated Freight Forwarder (FOB)',
                    'aramex' => 'Aramex',
                    default => 'AYAAN CLOTHING Export Desk',
                });
                return [
                    'country_of_origin' => $docDefaults['country_of_origin'] ?? 'Bangladesh',
                    'place_of_receipt' => $isSea ? ($docDefaults['sea_port_of_loading'] ?? 'Chattogram Sea Port / Dhaka Hub, Bangladesh') : ($docDefaults['place_of_receipt'] ?? 'Uttara Office / Dhaka Hub, Bangladesh'),
                    'port_of_loading' => $isSea
                        ? ($docDefaults['sea_port_of_loading'] ?? 'Chattogram Sea Port (CGP), Bangladesh')
                        : ($docDefaults['air_port_of_loading'] ?? 'Hazrat Shahjalal International Airport (DAC), Dhaka'),
                    'port_of_discharge' => ($order->shipping_city ?: 'Destination City') . ($isSea ? ' Sea Port' : ' Airport / Port'),
                    'carrier' => $carrier,
                    'provider' => $isSea ? 'akij' : ($snapshot['provider'] ?? ($mode === 'door_to_door' ? 'ayaan_weight_shipping' : 'aramex')),
                    'awb_number' => $order->tracking_number,
                    'carrier_status' => $order->carrier_status ?: 'Pending Dispatch',
                ];
            })(),
            'shipping_snapshot' => array_merge($snapshot, [
                'provider' => (($snapshot['mode'] ?? '') === 'sea' || ($snapshot['provider'] ?? '') === 'akij' || stripos($order->carrier ?: '', 'Akij') !== false)
                    ? 'akij'
                    : ($snapshot['provider'] ?? 'aramex'),
                'delivery_mode' => $order->shipping_delivery_mode ?: ($snapshot['delivery_mode'] ?? null),
                'rate_per_kg_usd' => $order->shipping_rate_per_kg_usd !== null ? (float) $order->shipping_rate_per_kg_usd : null,
                'shipping_weight_kg' => $order->shipping_weight_kg !== null ? (float) $order->shipping_weight_kg : $grossWeight,
                'carton_count' => $cartonCount,
                'gross_weight' => $grossWeight,
                'net_weight' => $netWeight,
                'cbm' => $cbm,
            ]),
            'subtotal' => $subtotal,
            'shipping' => $shipping,
            'shipping_fee' => $shipping,
            'shipping_delivery_mode' => $order->shipping_delivery_mode,
            'shipping_rate_per_kg_usd' => $order->shipping_rate_per_kg_usd !== null ? (float) $order->shipping_rate_per_kg_usd : null,
            'shipping_weight_kg' => $order->shipping_weight_kg !== null ? (float) $order->shipping_weight_kg : $grossWeight,
            'shipping_included_in_payable' => (bool) ($order->shipping_included_in_payable ?? false),
            'shipping_fee_formatted' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($order->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
            'shipping_display' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($order->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
            'is_shipping_excluded' => $shipping <= 0,
            'tax' => $taxAmount,
            'tax_amount' => $taxAmount,
            'tax_rate' => $taxRate,
            'tax_label' => $taxLabel,
            'net_merchandise_value' => $netMerchandise,
            'merchandise_total' => $netMerchandise,
            'discount' => $discount,
            'coupon_discount' => (float) ($order->coupon_discount_amount ?? 0),
            'manual_discount' => (float) ($order->manual_discount_amount ?? 0),
            'grandTotal' => $totalPayable,
            'total_payable' => $totalPayable,
            'amount_paid' => $accounting['amount_paid'],
            'paid_amount' => $accounting['amount_paid'],
            'balance_due' => $accounting['balance_due'],
            'currency' => $currency,
            'paymentTerms' => match ($order->payment_method) {
                'net_30' => 'Commercial Credit Net 30',
                'card' => 'Prepaid Credit Card (Full in Advance)',
                'cash' => 'Cash on Counter',
                'pos' => 'POS Terminal / Counter Sale',
                default => ($docDefaults['payment_terms'] ?? 'Bank Wire Transfer (T/T Advance)'),
            },
            'shippingTerms' => $docDefaults['shipping_terms'] ?? 'Express Air Freight (DAP / DDP)',
            'incoterm' => $docDefaults['incoterm'] ?? 'DAP',
            'bankDetails' => DocumentHelper::resolveBankDetails($snapshot, $currency),
            'bank_details' => DocumentHelper::resolveBankDetails($snapshot, $currency),
            'buyer_payment' => [
                'payer_name' => $accounting['payer_name'],
                'payer_bank_name' => $accounting['payer_bank_name'],
                'transaction_id' => $accounting['transaction_id'],
            ],
            'payment' => [
                'payment_status' => $accounting['payment_status'],
                'payment_method' => $accounting['payment_method'],
                'currency' => $currency,
                'total_amount' => $totalPayable,
                'paid_amount' => $accounting['amount_paid'],
                'balance_due' => $accounting['balance_due'],
            ],
            'payment_details' => [
                'payment_status' => $accounting['payment_status'],
                'payment_method' => $accounting['payment_method'],
                'currency' => $currency,
                'payment_amount' => $totalPayable,
                'paid_amount' => $accounting['amount_paid'],
                'amount_paid' => $accounting['amount_paid'],
                'balance_due' => $accounting['balance_due'],
                'payer_name' => $accounting['payer_name'],
                'bank_name' => $accounting['payer_bank_name'],
                'payer_bank_name' => $accounting['payer_bank_name'],
                'transaction_id' => $accounting['transaction_id'],
                'payment_date' => $accounting['payment_date'],
                'receipt_reference' => $accounting['receipt_reference'],
            ],
            'document_defaults' => $docDefaults,
            'notes' => $docDefaults['ci_notes'] ?? ($order->notes ?? null),
            'amount_in_words' => DocumentHelper::numberToWords($totalPayable, $currency),
            'signatory_name' => $docDefaults['signatory_name'] ?? 'Authorized Representative',
            'signatory_title' => $docDefaults['signatory_title'] ?? 'Managing Director / Commercial Head',
            'signatory_division' => $docDefaults['signatory_division'] ?? 'Ayaan Clothing Export Division',
        ];
    }

    /**
     * Build Commercial Invoice representation from a Quotation
     */
    public function generateForQuotation(Quotation $quotation): array
    {
        $year = date('Y', strtotime($quotation->created_at ?: now()));
        $docSuffix = ltrim(substr($quotation->quotation_number, -6), '-');
        $invNumber = "INV-{$year}-{$docSuffix}";
        $plNumber = "PL-{$year}-{$docSuffix}";
        $docDefaults = DocumentHelper::getDocumentDefaults();

        $allGalleryImages = [];
        $items = $quotation->items->map(function ($item, $idx) use ($quotation, &$allGalleryImages) {
            $product = $item->product_id ? Product::with(['images', 'brand', 'shippingPackageProfiles'])->find($item->product_id) : null;
            $gallery = DocumentHelper::getProductGallery($product, $item->product_image_url);

            foreach ($gallery as $g) {
                if (!in_array($g, $allGalleryImages)) {
                    $allGalleryImages[] = $g;
                }
            }

            // Resolve standard package information
            $stdPackage = null;
            $qty = (int) $item->quantity;
            $pkg = $item->package_breakdown ?? null;
            if (!empty($pkg) && is_array($pkg)) {
                $breakdownParts = [];
                foreach ($pkg as $k => $v) {
                    $breakdownParts[] = is_numeric($k) ? (is_array($v) ? json_encode($v) : (string)$v) : "{$k}: {$v}";
                }
                $stdPackage = "Standard Package: " . implode(', ', $breakdownParts);
            } elseif ($product) {
                $profile = $product->shippingPackageProfiles?->where('is_active', true)->first()
                    ?? $product->shippingPackageProfiles?->first();
                if ($profile && (int) $profile->package_quantity > 0) {
                    $pkgQty = (int) $profile->package_quantity;
                    $prefix = ($pkgQty !== $qty) ? "Standard Package (MOQ basis): " : "Standard Package: ";
                    if ((int) $profile->carton_count > 0) {
                        $ctnCount = (int) $profile->carton_count;
                        $stdPackage = $prefix . number_format($pkgQty) . " pcs ({$ctnCount} " . ($ctnCount > 1 ? 'cartons' : 'carton') . ")";
                    } else {
                        $stdPackage = $prefix . number_format($pkgQty) . " pcs";
                    }
                } elseif ($product->moq > 0) {
                    $moqVal = (int) $product->moq;
                    $prefix = ($moqVal !== $qty) ? "Standard Package (MOQ basis): " : "Standard Package: ";
                    $stdPackage = $prefix . number_format($moqVal) . " pcs";
                }
            }

            return [
                'id' => (string) $item->id,
                'item_no' => $idx + 1,
                'product_id' => (string) $item->product_id,
                'product_name' => $item->product_name,
                'description' => $item->product_name . ($item->selected_size ? " (Size: {$item->selected_size})" : ""),
                'standard_package' => $stdPackage,
                'sku' => $item->sku ?: "AYN-SKU-" . str_pad($item->id, 3, '0', STR_PAD_LEFT),
                'hs_code' => '6105.10.00',
                'marks_and_numbers' => "AYN/{$quotation->quotation_number}/ITEM-" . ($idx + 1),
                'product_image_url' => $gallery[0] ?? ($item->product_image_url ?: '/placeholder.jpg'),
                'product_images' => $gallery,
                'quantity' => (int) $item->quantity,
                'unit_price' => (float) $item->unit_price,
                'line_total' => (float) $item->line_total,
                'size' => $item->selected_size,
                'color' => $item->selected_color,
                'package_breakdown' => $item->package_breakdown,
                'details' => $item->variant_title,
            ];
        })->toArray();

        $cartonCount = max(1, (int) ceil($quotation->items->sum('quantity') / 50));
        $grossWeight = round($quotation->items->sum('quantity') * 0.4, 2);
        $netWeight = round($quotation->items->sum('quantity') * 0.36, 2);
        $cbm = round($quotation->items->sum('quantity') * 0.0014, 4);

        $formattedCbm = number_format($cbm, 4) . ' m³';
        $formattedGw = number_format($grossWeight, 1) . ' kg';

        $shipmentTotals = [
            'total_cbm' => $cbm,
            'total_gross_weight' => $grossWeight,
            'carton_count' => $cartonCount,
            'total_cbm_formatted' => $formattedCbm,
            'total_gross_weight_formatted' => $formattedGw,
            'has_missing_profile' => false,
            'missing_product_ids' => [],
        ];

        $snapshot = DocumentHelper::ensureCommercialIdentitySnapshotForQuotation($quotation, 'USD');
        $subtotal = (float) $quotation->subtotal;
        $shipping = (float) $quotation->shipping_fee;
        $discount = (float) $quotation->discount_total;
        $netMerchandise = max(0.0, round($subtotal - $discount, 2));

        $taxRate = isset($snapshot['tax']['rate_percent'])
            ? (float) $snapshot['tax']['rate_percent']
            : (isset($quotation->tax_rate) && $quotation->tax_rate !== null ? (float) $quotation->tax_rate : null);
        $taxAmount = (float) ($quotation->tax_amount ?? ($taxRate !== null ? round($netMerchandise * ($taxRate / 100.0), 2) : 0.0));
        if ($taxAmount > 0.0001 && ($taxRate === null || $taxRate <= 0.0001)) {
            $taxLabel = 'Tax';
        } elseif ($taxRate !== null) {
            $taxLabel = sprintf('Tax (%.2f%%)', $taxRate);
        } else {
            $taxLabel = 'Tax';
        }

        $includeShippingInCollectible = (bool) ($quotation->convertedOrder?->shipping_included_in_payable ?? false);
        $collectibleTotal = max(0.0, round($netMerchandise + $taxAmount, 2));
        if ($includeShippingInCollectible) {
            $collectibleTotal = max(0.0, round($netMerchandise + $taxAmount + $shipping, 2));
        }
        $totalPayable = max(0.0, round($netMerchandise + $taxAmount + $shipping, 2));

        if ($quotation->convertedOrder) {
            $accounting = $this->resolvePaymentAccounting($quotation->convertedOrder, $totalPayable, $collectibleTotal, $shipping);
        } else {
            $isPaid = in_array(strtoupper((string) $quotation->status), ['PAID', 'CONFIRMED'], true)
                || (string) $quotation->payment_status === 'paid';
            $paidAmount = $isPaid ? $totalPayable : 0.00;
            $balanceDue = max(0.00, round($totalPayable - $paidAmount, 2));
            $accounting = [
                'amount_paid' => $paidAmount,
                'balance_due' => $balanceDue,
                'payment_status' => $isPaid ? 'PAID' : 'PAYMENT PENDING',
                'is_paid' => $isPaid,
                'payer_name' => $quotation->buyer_name,
                'payer_bank_name' => null,
                'transaction_id' => null,
                'receipt_reference' => null,
                'payment_method' => $quotation->payment_terms ?: 'Bank Wire Transfer (T/T Advance)',
                'payment_date' => $isPaid ? date('Y-m-d') : null,
            ];
        }

        $currency = $quotation->currency ?: ($docDefaults['currency'] ?? 'USD');
        $currPrefix = ($currency === 'EUR') ? '€' : (($currency === 'GBP') ? '£' : '$');

        return [
            'id' => "doc_COMMERCIAL_INVOICE_QT_{$quotation->id}",
            'docNumber' => $invNumber,
            'docType' => 'COMMERCIAL_INVOICE',
            'title' => 'COMMERCIAL INVOICE',
            'date' => date('Y-m-d', strtotime($quotation->created_at ?: now())),
            'validUntil' => $quotation->valid_until ? $quotation->valid_until->format('Y-m-d') : date('Y-m-d', strtotime('+30 days')),
            'quotationNumber' => $quotation->quotation_number,
            'quotation_id' => (string) $quotation->id,
            'related_packing_list' => $plNumber,
            'is_payment_verified' => $accounting['is_paid'],
            'is_gated' => !$accounting['is_paid'],
            'payment_status' => $accounting['payment_status'],
            'companyName' => $quotation->company_name,
            'buyerName' => $quotation->buyer_name,
            'buyerEmail' => $quotation->buyer_email,
            'buyerPhone' => $quotation->buyer_phone,
            'buyerAddress' => "{$quotation->destination_city}, {$quotation->destination_country}",
            'buyerCountry' => $quotation->destination_country,
            'exporter' => DocumentHelper::resolveExporter($snapshot),
            'buyer' => [
                'name' => $quotation->buyer_name,
                'company_name' => $quotation->company_name,
                'email' => $quotation->buyer_email,
                'phone' => $quotation->buyer_phone,
                'address' => "{$quotation->destination_city}, {$quotation->destination_country}",
                'city' => $quotation->destination_city,
                'country' => $quotation->destination_country,
            ],
            'items' => $items,
            'shipment_summary' => $shipmentTotals,
            'financials' => [
                'currency' => $currency,
                'subtotal' => $subtotal,
                'goods_value' => $subtotal,
                'shipping_charge' => $shipping,
                'shipping_fee' => $shipping,
                'shipping_fee_formatted' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($quotation->convertedOrder?->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
                'shipping_display' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($quotation->convertedOrder?->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
                'shipping_delivery_mode' => $quotation->convertedOrder?->shipping_delivery_mode,
                'shipping_rate_per_kg_usd' => $quotation->convertedOrder?->shipping_rate_per_kg_usd !== null ? (float) $quotation->convertedOrder->shipping_rate_per_kg_usd : null,
                'shipping_weight_kg' => $quotation->convertedOrder?->shipping_weight_kg !== null ? (float) $quotation->convertedOrder->shipping_weight_kg : $grossWeight,
                'shipping_included_in_payable' => (bool) ($quotation->convertedOrder?->shipping_included_in_payable ?? false),
                'is_shipping_excluded' => $shipping <= 0,
                'tax_rate' => $taxRate,
                'tax_label' => $taxLabel,
                'tax_amount' => $taxAmount,
                'tax' => $taxAmount,
                'net_merchandise_value' => $netMerchandise,
                'merchandise_total' => $netMerchandise,
                'discount_amount' => $discount,
                'paid_amount' => $accounting['amount_paid'],
                'balance_due' => $accounting['balance_due'],
                'grand_total' => $totalPayable,
                'total_payable' => $totalPayable,
                'amount_in_words' => DocumentHelper::numberToWords($totalPayable, $currency),
            ],
            'estimated_shipping_data' => [
                'carrier' => 'Aramex Priority Air Express',
                'shipping_method' => $quotation->shipping_terms ?: ($docDefaults['shipping_terms'] ?? 'FOB Dhaka (Export)'),
                'carton_count' => $cartonCount,
                'gross_weight' => $grossWeight,
                'net_weight' => $netWeight,
                'total_cbm' => $cbm,
                'total_cbm_formatted' => $shipmentTotals['total_cbm_formatted'],
                'total_gross_weight_formatted' => $shipmentTotals['total_gross_weight_formatted'],
                'country_of_origin' => $docDefaults['country_of_origin'] ?? 'Bangladesh',
                'destination_port' => ($quotation->destination_city ?: 'Destination') . ' Airport / Hub',
            ],
            'subtotal' => $subtotal,
            'shipping' => $shipping,
            'shipping_fee' => $shipping,
            'shipping_delivery_mode' => $quotation->convertedOrder?->shipping_delivery_mode,
            'shipping_rate_per_kg_usd' => $quotation->convertedOrder?->shipping_rate_per_kg_usd !== null ? (float) $quotation->convertedOrder->shipping_rate_per_kg_usd : null,
            'shipping_weight_kg' => $quotation->convertedOrder?->shipping_weight_kg !== null ? (float) $quotation->convertedOrder->shipping_weight_kg : $grossWeight,
            'shipping_included_in_payable' => (bool) ($quotation->convertedOrder?->shipping_included_in_payable ?? false),
            'shipping_fee_formatted' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($quotation->convertedOrder?->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
            'shipping_display' => $shipping > 0 ? sprintf('%s%.2f', $currPrefix, $shipping) : ($quotation->convertedOrder?->shipping_delivery_mode === 'fob' ? sprintf('%s0.00 (FOB)', $currPrefix) : 'Excluded'),
            'is_shipping_excluded' => $shipping <= 0,
            'tax' => $taxAmount,
            'tax_amount' => $taxAmount,
            'tax_rate' => $taxRate,
            'tax_label' => $taxLabel,
            'net_merchandise_value' => $netMerchandise,
            'merchandise_total' => $netMerchandise,
            'discount' => $discount,
            'grandTotal' => $totalPayable,
            'total_payable' => $totalPayable,
            'amount_paid' => $accounting['amount_paid'],
            'paid_amount' => $accounting['amount_paid'],
            'balance_due' => $accounting['balance_due'],
            'currency' => $currency,
            'paymentTerms' => $quotation->payment_terms ?: ($docDefaults['payment_terms'] ?? 'Paid in Full (T/T Confirmed)'),
            'shippingTerms' => $quotation->shipping_terms ?: ($docDefaults['shipping_terms'] ?? 'FOB Dhaka (Export)'),
            'incoterm' => $quotation->incoterm ?: ($docDefaults['incoterm'] ?? 'FOB'),
            'bankDetails' => DocumentHelper::resolveBankDetails($snapshot, $currency),
            'bank_details' => DocumentHelper::resolveBankDetails($snapshot, $currency),
            'buyer_payment' => [
                'payer_name' => $accounting['payer_name'],
                'payer_bank_name' => $accounting['payer_bank_name'],
                'transaction_id' => $accounting['transaction_id'],
            ],
            'payment' => [
                'payment_status' => $accounting['payment_status'],
                'payment_method' => $accounting['payment_method'],
                'currency' => $currency,
                'total_amount' => $totalPayable,
                'paid_amount' => $accounting['amount_paid'],
                'balance_due' => $accounting['balance_due'],
            ],
            'payment_details' => [
                'payment_status' => $accounting['payment_status'],
                'payment_method' => $accounting['payment_method'],
                'currency' => $currency,
                'payment_amount' => $totalPayable,
                'paid_amount' => $accounting['amount_paid'],
                'amount_paid' => $accounting['amount_paid'],
                'balance_due' => $accounting['balance_due'],
                'payer_name' => $accounting['payer_name'],
                'bank_name' => $accounting['payer_bank_name'],
                'payer_bank_name' => $accounting['payer_bank_name'],
                'transaction_id' => $accounting['transaction_id'],
                'payment_date' => $accounting['payment_date'],
                'receipt_reference' => $accounting['receipt_reference'],
            ],
            'document_defaults' => $docDefaults,
            'notes' => $docDefaults['ci_notes'] ?? ($quotation->admin_notes ?? ($quotation->notes ?? null)),
            'amount_in_words' => DocumentHelper::numberToWords($totalPayable, $currency),
            'signatory_name' => $docDefaults['signatory_name'] ?? 'Authorized Representative',
            'signatory_title' => $docDefaults['signatory_title'] ?? 'Managing Director / Commercial Head',
            'signatory_division' => $docDefaults['signatory_division'] ?? 'Ayaan Clothing Export Division',
        ];
    }

    /**
     * Generate PDF object for asynchronous job pipeline
     */
    public function generate(Quotation $quotation): DocumentPdfService
    {
        $payload = $this->generateForQuotation($quotation);
        $pdfService = app(DocumentPdfService::class);
        return $pdfService->render($payload);
    }
}
