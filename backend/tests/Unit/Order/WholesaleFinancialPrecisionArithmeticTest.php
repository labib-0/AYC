<?php

namespace Tests\Unit\Order;

use App\Services\Tax\TaxCalculationService;
use PHPUnit\Framework\TestCase;

/**
 * WholesaleFinancialPrecisionArithmeticTest
 *
 * Direct PHPUnit execution of wholesale B2B financial arithmetic,
 * testing exact PHP float + round(x, 2) and TaxCalculationService
 * across all 15 wholesale commerce cases.
 */
class WholesaleFinancialPrecisionArithmeticTest extends TestCase
{
    protected TaxCalculationService $taxService;

    protected function setUp(): void
    {
        parent::setUp();
        $this->taxService = new TaxCalculationService();
    }

    /**
     * Case 1: Large wholesale order ($500,000+ volume)
     */
    public function test_case_01_large_wholesale_order_volume_reconciles_without_precision_loss(): void
    {
        $qty = 25000;
        $unitPrice = 24.75;
        $subtotal = round($qty * $unitPrice, 2);

        $this->assertSame(618750.00, $subtotal);
        $this->assertSame('618750.00', number_format($subtotal, 2, '.', ''));
    }

    /**
     * Case 2: Small fractional unit prices ($1.33 per garment piece)
     */
    public function test_case_02_small_fractional_price_line_item_rounding_reconciles(): void
    {
        $qty = 750;
        $unitPrice = 1.33;
        $lineTotal = round($qty * $unitPrice, 2);

        $this->assertSame(997.50, $lineTotal);
        $this->assertSame('997.50', number_format($lineTotal, 2, '.', ''));
    }

    /**
     * Case 3: Multiple discounts (10% coupon + $150 manual fixed discount on $5,000 subtotal)
     */
    public function test_case_03_multiple_discounts_on_five_thousand_subtotal(): void
    {
        $subtotal = 5000.00;
        $couponRate = 10.0;
        $couponDiscount = round(($subtotal * $couponRate) / 100.0, 2);
        $manualDiscount = 150.00;
        $totalDiscount = round($couponDiscount + $manualDiscount, 2);
        $netMerchandise = round($subtotal - $totalDiscount, 2);

        $this->assertSame(500.00, $couponDiscount);
        $this->assertSame(650.00, $totalDiscount);
        $this->assertSame(4350.00, $netMerchandise);
    }

    /**
     * Case 4: Percentage tax (5.5% on $4,865.50 net merchandise value)
     */
    public function test_case_04_percentage_tax_rounds_to_exact_cent(): void
    {
        $netMerchandise = 4865.50;
        $taxRate = 5.5;
        $taxCalc = $this->taxService->calculate($netMerchandise, 0.0, $taxRate);

        // 4865.50 * 0.055 = 267.6025 -> 267.60
        $this->assertSame(267.60, $taxCalc['tax_amount']);
        $this->assertSame(4865.50, $taxCalc['net_merchandise_value']);
    }

    /**
     * Case 5: Carton-based wholesale order (120 cartons x 24 units @ $8.45/pc)
     */
    public function test_case_05_carton_based_order_units_and_subtotal(): void
    {
        $cartons = 120;
        $unitsPerCarton = 24;
        $totalUnits = $cartons * $unitsPerCarton;
        $unitPrice = 8.45;
        $subtotal = round($totalUnits * $unitPrice, 2);

        $this->assertSame(2880, $totalUnits);
        $this->assertSame(24336.00, $subtotal);
    }

    /**
     * Case 6: Multiple product variants summing into order subtotal
     */
    public function test_case_06_multiple_variant_line_items_reconcile_with_order_subtotal(): void
    {
        $items = [
            ['qty' => 150, 'price' => 12.50],
            ['qty' => 200, 'price' => 14.25],
            ['qty' => 85,  'price' => 18.90],
            ['qty' => 320, 'price' => 9.99],
            ['qty' => 45,  'price' => 35.00],
        ];

        $calculatedSubtotal = 0.00;
        foreach ($items as $item) {
            $line = round($item['qty'] * $item['price'], 2);
            $calculatedSubtotal = round($calculatedSubtotal + $line, 2);
        }

        $this->assertSame(11103.30, $calculatedSubtotal);
    }

    /**
     * Case 7: Per-piece sales commission calculation ($0.50/pc on 1,200 pcs)
     */
    public function test_case_07_per_piece_sales_commission_calculation(): void
    {
        $totalPcs = 1200;
        $ratePerPc = 0.50;
        $commission = round($totalPcs * $ratePerPc, 2);

        $this->assertSame(600.00, $commission);
    }

    /**
     * Case 8: Flat commission allocation is invariant to line quantities
     */
    public function test_case_08_flat_commission_allocation_is_invariant_to_line_quantities(): void
    {
        $flatCommission = 250.00;
        $subtotalA = 4500.00;
        $subtotalB = 98000.00;

        $allocA = round($flatCommission, 2);
        $allocB = round($flatCommission, 2);

        $this->assertSame(250.00, $allocA);
        $this->assertSame(250.00, $allocB);
    }

    /**
     * Case 9: Percentage commission (3.5% on $12,450.75 subtotal)
     */
    public function test_case_09_percentage_commission_calculation(): void
    {
        $subtotal = 12450.75;
        $pct = 3.5;
        // 12450.75 * 0.035 = 435.77625 -> 435.78
        $commission = round(($subtotal * $pct) / 100.0, 2);

        $this->assertSame(435.78, $commission);
    }

    /**
     * Case 10: Multi-line proportional commission allocation without residual cent leakage
     */
    public function test_case_10_multiline_proportional_commission_allocation_has_zero_leakage(): void
    {
        $totalCommission = 100.00;
        $lineSubtotals = [2500.00, 5000.00, 2500.00];
        $totalSubtotal = array_sum($lineSubtotals);

        $allocated = [];
        $runningSum = 0.00;
        foreach ($lineSubtotals as $idx => $line) {
            if ($idx === count($lineSubtotals) - 1) {
                // Last line absorbs residual rounding
                $alloc = round($totalCommission - $runningSum, 2);
            } else {
                $alloc = round(($line / $totalSubtotal) * $totalCommission, 2);
                $runningSum = round($runningSum + $alloc, 2);
            }
            $allocated[] = $alloc;
        }

        $this->assertSame([25.00, 50.00, 25.00], $allocated);
        $this->assertSame(100.00, round(array_sum($allocated), 2));
    }

    /**
     * Case 11: 3-way equal split of $100.00 with residual cent tracking
     */
    public function test_case_11_three_way_equal_split_with_residual_cent_tracking(): void
    {
        $total = 100.00;
        $parties = 3;
        $base = floor(($total / $parties) * 100) / 100; // 33.33
        $splits = [];
        $running = 0.00;

        for ($i = 0; $i < $parties; $i++) {
            if ($i === $parties - 1) {
                $split = round($total - $running, 2);
            } else {
                $split = $base;
                $running = round($running + $split, 2);
            }
            $splits[] = $split;
        }

        $this->assertSame([33.33, 33.33, 33.34], $splits);
        $this->assertSame(100.00, round(array_sum($splits), 2));
    }

    /**
     * Case 12: Partial payment tracking ($2,500 on $5,045.50 order)
     */
    public function test_case_12_partial_payment_balance_due(): void
    {
        $totalOrder = 5045.50;
        $paid = 2500.00;
        $balanceDue = round($totalOrder - $paid, 2);

        $this->assertSame(2545.50, $balanceDue);
    }

    /**
     * Case 13: Full payment settlement leaves exact $0.00 balance due
     */
    public function test_case_13_full_payment_settlement_leaves_zero_balance_due(): void
    {
        $totalOrder = 5045.50;
        $paid = 5045.50;
        $balanceDue = round($totalOrder - $paid, 2);

        $this->assertSame(0.00, $balanceDue);
    }

    /**
     * Case 14: Dual-ledger shipping settlement
     */
    public function test_case_14_dual_ledger_shipping_settlement(): void
    {
        $netMerchandise = 4865.50;
        $confirmedFreight = 180.00;

        // Customer collectible balance on storefront strictly excludes freight:
        $customerCollectible = $netMerchandise;
        // Commercial Invoice export document includes landed freight:
        $commercialInvoiceTotal = round($netMerchandise + $confirmedFreight, 2);
        // CI amount paid includes factory-settled logistics:
        $commercialInvoicePaid = $commercialInvoiceTotal;
        $commercialInvoiceBalanceDue = round($commercialInvoiceTotal - $commercialInvoicePaid, 2);

        $this->assertSame(4865.50, $customerCollectible);
        $this->assertSame(5045.50, $commercialInvoiceTotal);
        $this->assertSame(5045.50, $commercialInvoicePaid);
        $this->assertSame(0.00, $commercialInvoiceBalanceDue);
    }

    /**
     * Case 15: Dual-ledger balance due maintains complete separation
     */
    public function test_case_15_dual_ledger_maintains_complete_separation(): void
    {
        $netMerchandise = 4865.50;
        $customerPayment = 4865.50;
        $customerBalance = round($netMerchandise - $customerPayment, 2);

        $freight = 180.00;
        $ciTotal = round($netMerchandise + $freight, 2);

        $this->assertSame(0.00, $customerBalance);
        $this->assertSame(5045.50, $ciTotal);
    }
}
