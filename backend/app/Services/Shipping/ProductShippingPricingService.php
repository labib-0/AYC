<?php

namespace App\Services\Shipping;

use App\Models\Product;
use App\Services\Documents\DocumentHelper;
use InvalidArgumentException;

/**
 * Authoritative product-specific USD-per-piece shipping pricing service.
 *
 * Strictly enforces:
 *   1. Only two customer options: 'door_to_door' (AYAAN-priced via Aramex / UPS) and 'fob' (FOB — Discuss Directly).
 *   2. FOB — Discuss Directly is ALWAYS available with $0.00 / excluded AYAAN shipping (buyer arranges international freight).
 *   3. Door-to-Door resolution per item: Country override (door_to_door_price_usd) -> Product default -> Unavailable for Door-to-Door.
 *   4. Missing Door-to-Door rates NEVER block product publishing or fabricate $0.00 shipping.
 *   5. Aggregate Door-to-Door order shipping = SUM(applicable_rate_per_piece * quantity), calculated once.
 */
class ProductShippingPricingService
{
    public const MODE_DOOR_TO_DOOR = 'door_to_door';
    public const MODE_FOB = 'fob';

    public const PRICING_MODEL = 'per_piece_product';
    public const PRICING_MODEL_FOB = 'fob_discuss_directly';

    /**
     * Strictly normalize new customer-facing shipping method selections.
     * Legacy 'discuss_directly', 'manual', and 'aramex' are intentionally NOT accepted.
     */
    public function normalizeMethod(?string $raw): ?string
    {
        if ($raw === null) {
            return null;
        }

        $clean = strtolower(trim($raw));
        if ($clean === '') {
            return null;
        }

        $underscored = str_replace(['-', '—', '–', ' '], '_', $clean);

        if (
            $underscored === 'door_to_door'
            || str_contains($underscored, 'door_to_door')
        ) {
            return self::MODE_DOOR_TO_DOOR;
        }

        if (
            $underscored === 'fob'
            || $underscored === 'fob_(free_on_board)'
            || str_starts_with($underscored, 'fob_')
            || preg_match('/^fob(\b|_)/i', $clean) === 1
        ) {
            return self::MODE_FOB;
        }

        return null;
    }

    /**
     * Strict ISO-3166 alpha-2 normalization. Accepts alpha-2 codes cleanly.
     */
    public function normalizeCountryCode(?string $raw): ?string
    {
        if ($raw === null) {
            return null;
        }

        $trimmed = strtoupper(trim($raw));
        if ($trimmed === '') {
            return null;
        }

        if (preg_match('/^[A-Z]{2}$/', $trimmed)) {
            return $trimmed;
        }

        $resolved = DocumentHelper::resolveCountryCode($raw);
        if ($resolved && preg_match('/^[A-Z]{2}$/', strtoupper($resolved))) {
            return strtoupper($resolved);
        }

        return null;
    }

    /**
     * Parse an explicit monetary rate preserving up to 8 decimal places without coercing blank/null to 0.
     */
    public function parseExplicitRate(mixed $raw): ?float
    {
        if ($raw === null || $raw === '' || is_bool($raw)) {
            return null;
        }
        if (is_string($raw)) {
            $raw = trim($raw);
            if ($raw === '') {
                return null;
            }
        }
        if (! is_numeric($raw)) {
            return null;
        }
        $float = (float) $raw;
        if (! is_finite($float) || $float < 0) {
            return null;
        }

        return round($float, 8);
    }

    /**
     * Human-readable labels matching storefront & commercial document conventions.
     */
    public function methodLabel(string $method): string
    {
        return match ($method) {
            self::MODE_DOOR_TO_DOOR => 'DOOR TO DOOR',
            self::MODE_FOB => 'FOB — DISCUSS DIRECTLY',
            default => strtoupper(str_replace('_', ' ', $method)),
        };
    }

    public function defaultCarrierLabel(string $method): string
    {
        return match ($method) {
            self::MODE_DOOR_TO_DOOR => 'Aramex / UPS (Export Operations Assigned)',
            self::MODE_FOB => 'Buyer Arranged International Freight (FOB — Discuss Directly)',
            default => 'AYAAN CLOTHING Export Desk',
        };
    }

    /**
     * Resolve applicable USD/piece shipping availability for a single product + method + optional destination country.
     *
     * For DOOR TO DOOR:
     *   1. Active country-specific override (`door_to_door_price_usd`)
     *   2. Product explicit default (`shipping_door_to_door_default_usd`)
     *   3. Unavailable (never fabricated as $0)
     *
     * For FOB — DISCUSS DIRECTLY:
     *   Always available for every product and destination with $0.00 / excluded AYC freight fee.
     *
     * @return array{
     *   available: bool,
     *   method: string|null,
     *   country_code: string|null,
     *   rate_per_piece_usd: float|null,
     *   rate_usd?: float|null,
     *   default_rate_usd: float|null,
     *   override_rate_usd: float|null,
     *   source: string,
     *   requires_country: bool,
     *   missing_default: bool,
     *   error: string|null
     * }
     */
    public function resolveProductRate(Product $product, ?string $rawMethod, ?string $rawCountryCode = null): array
    {
        $method = $this->normalizeMethod($rawMethod);
        $countryCode = $this->normalizeCountryCode($rawCountryCode);

        if ($method === null) {
            return [
                'available' => false,
                'method' => null,
                'country_code' => $countryCode,
                'rate_per_piece_usd' => null,
                'rate_usd' => null,
                'default_rate_usd' => null,
                'override_rate_usd' => null,
                'source' => 'missing_method',
                'requires_country' => false,
                'missing_default' => false,
                'error' => 'Please select a shipping method (Door to Door or FOB — Discuss Directly).',
            ];
        }

        if ($method === self::MODE_FOB) {
            return [
                'available' => true,
                'method' => self::MODE_FOB,
                'country_code' => $countryCode,
                'rate_per_piece_usd' => null,
                'rate_usd' => null,
                'default_rate_usd' => null,
                'override_rate_usd' => null,
                'source' => 'fob_discuss_directly',
                'requires_country' => false,
                'missing_default' => false,
                'error' => null,
            ];
        }

        $defaultRate = $this->parseExplicitRate($product->shipping_door_to_door_default_usd);

        if ($countryCode === null) {
            return [
                'available' => false,
                'method' => self::MODE_DOOR_TO_DOOR,
                'country_code' => null,
                'rate_per_piece_usd' => null,
                'rate_usd' => null,
                'default_rate_usd' => $defaultRate,
                'override_rate_usd' => null,
                'source' => 'missing_country',
                'requires_country' => true,
                'missing_default' => $defaultRate === null,
                'error' => 'Please select a destination country to calculate Door-to-Door shipping.',
            ];
        }

        $rates = $product->relationLoaded('shippingCountryRates')
            ? $product->shippingCountryRates
            : ($product->exists ? $product->shippingCountryRates()->get() : collect());

        $countryRow = $rates->first(
            fn ($row) => ((bool) ($row->is_active ?? true)) && strtoupper((string) $row->country_code) === $countryCode
        );

        $overrideRate = $countryRow ? $this->parseExplicitRate($countryRow->door_to_door_price_usd) : null;

        if ($overrideRate !== null) {
            return [
                'available' => true,
                'method' => self::MODE_DOOR_TO_DOOR,
                'country_code' => $countryCode,
                'rate_per_piece_usd' => $overrideRate,
                'rate_usd' => $overrideRate,
                'default_rate_usd' => $defaultRate,
                'override_rate_usd' => $overrideRate,
                'source' => 'country_override',
                'requires_country' => false,
                'missing_default' => $defaultRate === null,
                'error' => null,
            ];
        }

        if ($defaultRate !== null) {
            return [
                'available' => true,
                'method' => self::MODE_DOOR_TO_DOOR,
                'country_code' => $countryCode,
                'rate_per_piece_usd' => $defaultRate,
                'rate_usd' => $defaultRate,
                'default_rate_usd' => $defaultRate,
                'override_rate_usd' => null,
                'source' => 'product_default',
                'requires_country' => false,
                'missing_default' => false,
                'error' => null,
            ];
        }

        return [
            'available' => false,
            'method' => self::MODE_DOOR_TO_DOOR,
            'country_code' => $countryCode,
            'rate_per_piece_usd' => null,
            'rate_usd' => null,
            'default_rate_usd' => null,
            'override_rate_usd' => null,
            'source' => 'unconfigured',
            'requires_country' => false,
            'missing_default' => true,
            'error' => "Door-to-Door delivery is not currently available for '{$product->name}'. Choose FOB to discuss shipping arrangements with our export team.",
        ];
    }

    /**
     * Summarize optional Door-to-Door configuration on a product.
     *
     * Missing Door-to-Door pricing NEVER blocks publishing because FOB — Discuss Directly
     * is always available for every product.
     *
     * @return array{
     *   valid: bool,
     *   door_to_door_default_usd: float|null,
     *   fob_default_usd: float|null,
     *   has_country_door_override: bool,
     *   has_country_fob_override: bool,
     *   has_door_to_door_pricing: bool,
     *   has_usable_shipping: bool,
     *   missing_fields: array<int, string>,
     *   errors: array<string, array<int, string>>
     * }
     */
    public function evaluateProductDefaults(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingCountryRates = null
    ): array {
        $rawDoor = ($incomingProductData !== null && array_key_exists('shipping_door_to_door_default_usd', $incomingProductData))
            ? $incomingProductData['shipping_door_to_door_default_usd']
            : (($incomingProductData !== null && array_key_exists('shippingDoorToDoorDefaultUsd', $incomingProductData))
                ? $incomingProductData['shippingDoorToDoorDefaultUsd']
                : $product->shipping_door_to_door_default_usd);

        $door = $this->parseExplicitRate($rawDoor);

        if ($incomingCountryRates !== null) {
            $rates = collect($incomingCountryRates)->map(fn ($r) => is_array($r) ? (object) $r : $r);
        } elseif ($product->relationLoaded('shippingCountryRates')) {
            $rates = $product->shippingCountryRates;
        } elseif ($product->exists) {
            $rates = $product->shippingCountryRates()->get();
        } else {
            $rates = collect();
        }

        $hasCountryDoor = false;
        foreach ($rates as $rateRow) {
            $isActive = property_exists($rateRow, 'is_active') ? (bool) $rateRow->is_active : ($rateRow->is_active ?? true);
            if (! $isActive) {
                continue;
            }
            $rowDoor = $this->parseExplicitRate($rateRow->door_to_door_price_usd ?? ($rateRow->doorToDoorPriceUsd ?? null));
            if ($rowDoor !== null) {
                $hasCountryDoor = true;
                break;
            }
        }

        $hasDoorPricing = $door !== null || $hasCountryDoor;

        return [
            'valid' => true,
            'door_to_door_default_usd' => $door,
            'fob_default_usd' => null,
            'has_country_door_override' => $hasCountryDoor,
            'has_country_fob_override' => false,
            'has_door_to_door_pricing' => $hasDoorPricing,
            'has_usable_shipping' => true,
            'missing_fields' => [],
            'errors' => [],
        ];
    }

    /**
     * Authoritatively calculate per-line and aggregate per-piece shipping for an order or preview.
     *
     * @param  array<int, array{product: Product, quantity: int, unit_price?: float|null}>  $lines
     * @return array{
     *   pricing_model: string,
     *   available: bool,
     *   delivery_mode: string|null,
     *   shipping_method: string|null,
     *   carrier: string|null,
     *   country_code: string|null,
     *   shipping_cost: float,
     *   shipping_included_in_payable: bool,
     *   total_quantity: int,
     *   line_items: array<int, array<string, mixed>>,
     *   unavailable_products: array<int, array<string, mixed>>,
     *   error_message: string|null
     * }
     *
     * @throws InvalidArgumentException
     */
    public function calculateOrderShipping(
        array $lines,
        ?string $rawMethod,
        ?string $rawCountryCode,
        bool $throwOnInvalid = true
    ): array {
        $method = $this->normalizeMethod($rawMethod);
        $countryCode = $this->normalizeCountryCode($rawCountryCode);

        if ($method === null) {
            $msg = 'A valid shipping method (Door to Door or FOB — Discuss Directly) must be selected.';
            if ($throwOnInvalid) {
                throw new InvalidArgumentException($msg);
            }

            return $this->unavailableSummary(null, $countryCode, $lines, $msg);
        }

        if ($method === self::MODE_FOB) {
            if ($throwOnInvalid && $countryCode === null) {
                throw new InvalidArgumentException('Destination country is required to confirm your order.');
            }

            $lineItems = [];
            $totalQty = 0;
            foreach ($lines as $line) {
                /** @var Product $product */
                $product = $line['product'];
                $qty = max(1, (int) ($line['quantity'] ?? 1));
                $totalQty += $qty;
                $lineItems[] = [
                    'product_id' => (int) $product->id,
                    'product_name' => $product->name,
                    'sku' => $product->sku,
                    'quantity' => $qty,
                    'shipping_method' => self::MODE_FOB,
                    'shipping_country_code' => $countryCode,
                    'rate_per_piece_usd' => null,
                    'shipping_rate_per_piece_usd' => null,
                    'line_shipping_total_usd' => null,
                    'shipping_line_total_usd' => null,
                    'line_shipping_total_currency_usd' => null,
                    'rate_source' => 'fob_discuss_directly',
                    'available' => true,
                    'error' => null,
                ];
            }

            return [
                'pricing_model' => self::PRICING_MODEL_FOB,
                'available' => true,
                'delivery_mode' => self::MODE_FOB,
                'shipping_method' => $this->methodLabel(self::MODE_FOB),
                'carrier' => $this->defaultCarrierLabel(self::MODE_FOB),
                'country_code' => $countryCode,
                'shipping_cost' => 0.0,
                'shipping_cost_unrounded' => 0.0,
                'shipping_included_in_payable' => false,
                'total_quantity' => $totalQty,
                'line_items' => $lineItems,
                'unavailable_products' => [],
                'error_message' => null,
            ];
        }

        if ($countryCode === null) {
            $msg = 'Destination country is required to calculate Door-to-Door shipping.';
            if ($throwOnInvalid) {
                throw new InvalidArgumentException($msg);
            }

            return $this->unavailableSummary($method, null, $lines, $msg);
        }

        $lineItems = [];
        $unavailable = [];
        $aggregateShipping = 0.0;
        $totalQty = 0;

        foreach ($lines as $line) {
            /** @var Product $product */
            $product = $line['product'];
            $qty = max(1, (int) ($line['quantity'] ?? 1));
            $totalQty += $qty;

            $resolved = $this->resolveProductRate($product, $method, $countryCode);
            if (! $resolved['available'] || $resolved['rate_per_piece_usd'] === null) {
                $unavailable[] = [
                    'product_id' => (int) $product->id,
                    'product_name' => $product->name,
                    'sku' => $product->sku,
                    'reason' => $resolved['error'] ?? 'Door-to-Door shipping rate is not configured.',
                ];
                $lineItems[] = [
                    'product_id' => (int) $product->id,
                    'product_name' => $product->name,
                    'sku' => $product->sku,
                    'quantity' => $qty,
                    'shipping_method' => $method,
                    'shipping_country_code' => $countryCode,
                    'rate_per_piece_usd' => null,
                    'line_shipping_total_usd' => null,
                    'rate_source' => $resolved['source'],
                    'available' => false,
                    'error' => $resolved['error'],
                ];
                continue;
            }

            $ratePerPiece = round((float) $resolved['rate_per_piece_usd'], 8);
            $lineShippingTotalExact = round($ratePerPiece * $qty, 8);
            $aggregateShipping = round($aggregateShipping + $lineShippingTotalExact, 8);

            $lineItems[] = [
                'product_id' => (int) $product->id,
                'product_name' => $product->name,
                'sku' => $product->sku,
                'quantity' => $qty,
                'shipping_method' => $method,
                'shipping_country_code' => $countryCode,
                'rate_per_piece_usd' => $ratePerPiece,
                'shipping_rate_per_piece_usd' => $ratePerPiece,
                'line_shipping_total_usd' => $lineShippingTotalExact,
                'shipping_line_total_usd' => $lineShippingTotalExact,
                'line_shipping_total_currency_usd' => round($lineShippingTotalExact, 2),
                'rate_source' => $resolved['source'],
                'available' => true,
                'error' => null,
            ];
        }

        if (! empty($unavailable)) {
            $names = implode(', ', array_unique(array_column($unavailable, 'product_name')));
            $errorMsg = "Door-to-Door delivery is not currently available for: {$names}. Choose FOB to discuss shipping arrangements with our export team.";

            if ($throwOnInvalid) {
                throw new InvalidArgumentException($errorMsg);
            }

            return [
                'pricing_model' => self::PRICING_MODEL,
                'available' => false,
                'delivery_mode' => $method,
                'shipping_method' => $this->methodLabel($method),
                'carrier' => $this->defaultCarrierLabel($method),
                'country_code' => $countryCode,
                'shipping_cost' => 0.0,
                'shipping_cost_unrounded' => 0.0,
                'shipping_included_in_payable' => true,
                'total_quantity' => $totalQty,
                'line_items' => $lineItems,
                'unavailable_products' => $unavailable,
                'error_message' => $errorMsg,
            ];
        }

        $roundedShippingCost = round($aggregateShipping, 2);

        return [
            'pricing_model' => self::PRICING_MODEL,
            'available' => true,
            'delivery_mode' => $method,
            'shipping_method' => $this->methodLabel($method),
            'carrier' => $this->defaultCarrierLabel($method),
            'country_code' => $countryCode,
            'shipping_cost' => $roundedShippingCost,
            'shipping_cost_unrounded' => round($aggregateShipping, 8),
            'shipping_included_in_payable' => true,
            'total_quantity' => $totalQty,
            'line_items' => $lineItems,
            'unavailable_products' => [],
            'error_message' => null,
        ];
    }

    /**
     * Build dual-mode summary payload for PDP / Cart / Checkout preview.
     *
     * @param  array<int, array{product: Product, quantity: int, unit_price?: float|null}>  $lines
     * @return array<string, mixed>
     */
    public function buildQuoteSummary(
        array $lines,
        ?string $rawCountryCode,
        float $goodsValue,
        float $discountAmount = 0.0,
        float $taxAmount = 0.0
    ): array {
        $countryCode = $this->normalizeCountryCode($rawCountryCode);
        $netMerchandise = max(0.0, round($goodsValue - $discountAmount, 2));
        $totalQty = array_sum(array_map(fn ($l) => max(1, (int) ($l['quantity'] ?? 1)), $lines));

        $modes = [];

        $doorCalc = $this->calculateOrderShipping($lines, self::MODE_DOOR_TO_DOOR, $countryCode, throwOnInvalid: false);
        $doorCost = $doorCalc['available'] ? (float) $doorCalc['shipping_cost'] : null;
        $doorCostUnrounded = $doorCalc['available']
            ? (float) ($doorCalc['shipping_cost_unrounded'] ?? $doorCalc['shipping_cost'])
            : null;
        $doorTotalPayable = $doorCost !== null
            ? round($netMerchandise + $taxAmount + $doorCost, 2)
            : null;
        $doorPerPiece = ($doorCostUnrounded !== null && $totalQty > 0)
            ? round($doorCostUnrounded / $totalQty, 8)
            : null;
        $doorEffectiveUnit = ($doorCostUnrounded !== null && $totalQty > 0)
            ? round(($netMerchandise + $taxAmount + $doorCostUnrounded) / $totalQty, 8)
            : null;

        $modes[self::MODE_DOOR_TO_DOOR] = [
            'available' => $doorCalc['available'],
            'delivery_mode' => self::MODE_DOOR_TO_DOOR,
            'label' => $this->methodLabel(self::MODE_DOOR_TO_DOOR),
            'description' => 'Delivered to your destination by Aramex or UPS.',
            'country_code' => $countryCode,
            'requires_country' => $countryCode === null,
            'shipping_cost' => $doorCost,
            'shipping_cost_unrounded' => $doorCostUnrounded,
            'total_payable' => $doorTotalPayable,
            'shipping_per_piece' => $doorPerPiece,
            'effective_unit_price_with_shipping' => $doorEffectiveUnit,
            'shipping_included_in_payable' => true,
            'error_message' => $doorCalc['error_message'],
            'unavailable_products' => $doorCalc['unavailable_products'],
            'items' => $doorCalc['line_items'],
        ];

        $fobCalc = $this->calculateOrderShipping($lines, self::MODE_FOB, $countryCode, throwOnInvalid: false);
        $fobTotalPayable = round($netMerchandise + $taxAmount, 2);
        $fobEffectiveUnit = $totalQty > 0
            ? round(($netMerchandise + $taxAmount) / $totalQty, 8)
            : null;

        $modes[self::MODE_FOB] = [
            'available' => true,
            'delivery_mode' => self::MODE_FOB,
            'label' => $this->methodLabel(self::MODE_FOB),
            'description' => 'International shipping is arranged by the buyer. Contact our export team to discuss shipping arrangements.',
            'country_code' => $countryCode,
            'requires_country' => false,
            'shipping_cost' => 0.0,
            'shipping_cost_unrounded' => 0.0,
            'total_payable' => $fobTotalPayable,
            'shipping_per_piece' => null,
            'effective_unit_price_with_shipping' => $fobEffectiveUnit,
            'shipping_included_in_payable' => false,
            'error_message' => null,
            'unavailable_products' => [],
            'items' => $fobCalc['line_items'],
        ];

        return [
            'pricing_model' => self::PRICING_MODEL,
            'currency' => 'USD',
            'country_code' => $countryCode,
            'requires_country' => $countryCode === null,
            'total_quantity' => $totalQty,
            'goods_value' => round($goodsValue, 2),
            'net_merchandise_value' => $netMerchandise,
            'tax_amount' => round($taxAmount, 2),
            'modes' => $modes,
        ];
    }

    /**
     * Analyze cart line shipping snapshots for Checkout Cases A / B / C.
     *
     * @param  iterable<int, mixed>  $cartItems
     * @return array{
     *   status: string,
     *   requires_consolidated_selection: bool,
     *   derived_method: string|null,
     *   derived_country_code: string|null,
     *   methods: array<int, string>,
     *   countries: array<int, string>,
     *   missing_count: int
     * }
     */
    public function summarizeCartReconciliation(iterable $cartItems): array
    {
        $methods = [];
        $countries = [];
        $missingCount = 0;
        $totalCount = 0;

        foreach ($cartItems as $item) {
            $totalCount++;
            $m = $this->normalizeMethod(is_array($item) ? ($item['shipping_method'] ?? null) : ($item->shipping_method ?? null));
            $c = $this->normalizeCountryCode(is_array($item) ? ($item['shipping_country_code'] ?? null) : ($item->shipping_country_code ?? null));

            if ($m === null || $c === null) {
                $missingCount++;
            } else {
                $methods[$m] = true;
                $countries[$c] = true;
            }
        }

        $uniqueMethods = array_keys($methods);
        $uniqueCountries = array_keys($countries);

        if ($totalCount === 0 || $missingCount > 0) {
            return [
                'status' => 'missing_selection',
                'requires_consolidated_selection' => true,
                'derived_method' => count($uniqueMethods) === 1 ? $uniqueMethods[0] : null,
                'derived_country_code' => count($uniqueCountries) === 1 ? $uniqueCountries[0] : null,
                'methods' => $uniqueMethods,
                'countries' => $uniqueCountries,
                'missing_count' => $missingCount,
            ];
        }

        if (count($uniqueMethods) > 1 && count($uniqueCountries) > 1) {
            return [
                'status' => 'conflict_method_and_country',
                'requires_consolidated_selection' => true,
                'derived_method' => null,
                'derived_country_code' => null,
                'methods' => $uniqueMethods,
                'countries' => $uniqueCountries,
                'missing_count' => 0,
            ];
        }

        if (count($uniqueMethods) > 1) {
            return [
                'status' => 'conflict_mixed_methods',
                'requires_consolidated_selection' => true,
                'derived_method' => null,
                'derived_country_code' => $uniqueCountries[0] ?? null,
                'methods' => $uniqueMethods,
                'countries' => $uniqueCountries,
                'missing_count' => 0,
            ];
        }

        if (count($uniqueCountries) > 1) {
            return [
                'status' => 'conflict_mixed_countries',
                'requires_consolidated_selection' => true,
                'derived_method' => $uniqueMethods[0] ?? null,
                'derived_country_code' => null,
                'methods' => $uniqueMethods,
                'countries' => $uniqueCountries,
                'missing_count' => 0,
            ];
        }

        return [
            'status' => 'auto_derived',
            'requires_consolidated_selection' => false,
            'derived_method' => $uniqueMethods[0] ?? null,
            'derived_country_code' => $uniqueCountries[0] ?? null,
            'methods' => $uniqueMethods,
            'countries' => $uniqueCountries,
            'missing_count' => 0,
        ];
    }

    private function unavailableSummary(
        ?string $method,
        ?string $countryCode,
        array $lines,
        string $msg
    ): array {
        $totalQty = array_sum(array_map(fn ($l) => max(1, (int) ($l['quantity'] ?? 1)), $lines));

        return [
            'pricing_model' => self::PRICING_MODEL,
            'available' => false,
            'delivery_mode' => $method,
            'shipping_method' => $method ? $this->methodLabel($method) : null,
            'carrier' => $method ? $this->defaultCarrierLabel($method) : null,
            'country_code' => $countryCode,
            'shipping_cost' => 0.0,
            'shipping_included_in_payable' => true,
            'total_quantity' => $totalQty,
            'line_items' => [],
            'unavailable_products' => [],
            'error_message' => $msg,
        ];
    }
}
