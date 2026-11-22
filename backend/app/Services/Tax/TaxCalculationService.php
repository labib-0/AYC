<?php

namespace App\Services\Tax;

use App\Models\SystemSetting;

class TaxCalculationService
{
    public const DEFAULT_TAX_RATE = 0.00;
    public const DEFAULT_TAX_LABEL = 'Tax';

    /**
     * Retrieve currently configured global tax rate percentage (0.00% to 100.00%).
     * Baseline default is strictly 0.00%.
     */
    public function getConfiguredTaxRate(): float
    {
        try {
            $raw = SystemSetting::get('tax_rate_percent', self::DEFAULT_TAX_RATE);
            $rate = is_numeric($raw) ? (float) $raw : self::DEFAULT_TAX_RATE;
            return max(0.0, min(100.0, round($rate, 2)));
        } catch (\Throwable $e) {
            return self::DEFAULT_TAX_RATE;
        }
    }

    /**
     * Retrieve tax display label. Defaults to 'Tax'.
     */
    public function getTaxLabel(): string
    {
        try {
            return (string) SystemSetting::get('tax_display_name', self::DEFAULT_TAX_LABEL);
        } catch (\Throwable $e) {
            return self::DEFAULT_TAX_LABEL;
        }
    }

    /**
     * Determine if tax is enabled.
     * Strictly governed by the 'tax_is_enabled' system setting.
     * If setting has not been configured in database yet, defaults to false if rate is 0.00,
     * or true if a non-zero rate was previously configured without an explicit disable flag.
     */
    public function isTaxEnabled(): bool
    {
        try {
            $setting = SystemSetting::where('key', 'tax_is_enabled')->first();
            if ($setting !== null && $setting->value !== null) {
                return filter_var($setting->value, FILTER_VALIDATE_BOOLEAN);
            }
            $raw = SystemSetting::get('tax_is_enabled', null);
            if ($raw !== null) {
                return filter_var($raw, FILTER_VALIDATE_BOOLEAN);
            }
            return $this->getConfiguredTaxRate() > 0.0;
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Retrieve effective tax rate percentage for new calculations.
     * If tax is disabled, the effective rate is strictly 0.00% regardless
     * of the stored configured tax rate percentage.
     */
    public function getEffectiveTaxRate(): float
    {
        if (!$this->isTaxEnabled()) {
            return 0.00;
        }
        return $this->getConfiguredTaxRate();
    }

    /**
     * Validate an explicit tax rate percentage.
     * Rejects rates < 0.00% or > 100.00% by throwing an InvalidArgumentException.
     *
     * @throws \InvalidArgumentException
     */
    public static function validateTaxRate(float $rate): float
    {
        $rounded = round($rate, 2);
        if ($rounded < 0.0) {
            throw new \InvalidArgumentException('Tax rate cannot be negative.');
        }
        if ($rounded > 100.0) {
            throw new \InvalidArgumentException('Tax rate cannot exceed 100.00%.');
        }
        return $rounded;
    }

    /**
     * Calculate tax on Net Merchandise Value (Subtotal - Discount).
     * Shipping and other logistics charges are strictly EXCLUDED from the taxable base.
     *
     * @param float $subtotal Gross merchandise subtotal
     * @param float $discount Total applicable discounts (coupons + manual)
     * @param float|null $explicitRate If provided, use this frozen rate (for historical orders); otherwise use effective live rate
     * @return array{
     *   rate_percent: float,
     *   rate_multiplier: float,
     *   subtotal: float,
     *   discount_amount: float,
     *   net_merchandise_value: float,
     *   taxable_base: float,
     *   tax_amount: float,
     *   tax_label: string,
     *   formatted_label: string
     * }
     * @throws \InvalidArgumentException If explicit rate is outside [0.00, 100.00]
     */
    public function calculate(float $subtotal, float $discount = 0.0, ?float $explicitRate = null): array
    {
        $ratePercent = $explicitRate !== null
            ? static::validateTaxRate($explicitRate)
            : $this->getEffectiveTaxRate();

        $cleanSubtotal = max(0.0, round($subtotal, 2));
        $cleanDiscount = min($cleanSubtotal, max(0.0, round($discount, 2)));
        $netMerchandiseValue = max(0.0, round($cleanSubtotal - $cleanDiscount, 2));

        $rateMultiplier = round($ratePercent / 100.0, 4);
        $taxAmount = round($netMerchandiseValue * ($ratePercent / 100.0), 2);

        $taxLabel = $this->getTaxLabel();
        $formattedLabel = sprintf('%s (%.2f%%)', $taxLabel, $ratePercent);

        return [
            'rate_percent' => $ratePercent,
            'rate_multiplier' => $rateMultiplier,
            'subtotal' => $cleanSubtotal,
            'discount_amount' => $cleanDiscount,
            'net_merchandise_value' => $netMerchandiseValue,
            'taxable_base' => $netMerchandiseValue,
            'tax_amount' => $taxAmount,
            'tax_label' => $taxLabel,
            'formatted_label' => $formattedLabel,
        ];
    }
}

