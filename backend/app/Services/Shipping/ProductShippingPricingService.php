<?php

namespace App\Services\Shipping;

use App\Models\Product;
use App\Services\Documents\DocumentHelper;
use InvalidArgumentException;

/**
 * Authoritative product-specific USD-per-piece shipping pricing service.
 *
 * Supersedes global $/kg shipping for all new quotes, carts, and storefront orders.
 * Strictly enforces:
 *   1. Only two customer methods: 'door_to_door' and 'fob'.
 *   2. No application-wide default rates (blank/null never treated as $0).
 *   3. Precedence per item: Country override (for that method only) -> Product default -> Unavailable/Blocked.
 *   4. Independent Door-to-Door and FOB rates/overrides.
 *   5. Aggregate order shipping = SUM(applicable_rate_per_piece * quantity), calculated once.
 */
class ProductShippingPricingService
{
    public const MODE_DOOR_TO_DOOR = 'door_to_door';
    public const MODE_FOB = 'fob';

    public const PRICING_MODEL = 'per_piece_product';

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

        $underscored = str_replace(['-', ' '], '_', $clean);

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
     * Parse an explicit monetary rate without coercing blank/null to 0.
     */
    public function parseExplicitRate(mixed $raw): ?float
    {
        if ($raw === null || $raw === '') {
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

        return round($float, 2);
    }

    /**
     * Human-readable labels matching storefront & commercial document conventions.
     */
    public function methodLabel(string $method): string
    {
        return match ($method) {
            self::MODE_DOOR_TO_DOOR => 'DOOR TO DOOR',
            self::MODE_FOB => 'FOB',
            default => strtoupper(str_replace('_', ' ', $method)),
        };
    }

    public function defaultCarrierLabel(string $method): string
    {
        return match ($method) {
            self::MODE_DOOR_TO_DOOR => 'Aramex / UPS (Export Operations Assigned)',
            self::MODE_FOB => 'Buyer Designated Freight Forwarder (FOB)',
            default => 'AYAAN CLOTHING Export Desk',
        };
    }

    /**
     * Resolve applicable USD/piece rate for a single product + method + optional destination country.
     *
     * Precedence:
     *   1. Country-specific override for (product, method, country_code)
     *   2. Product explicit default for (product, method)
     *   3. Unavailable (null rate -> blocks quote/checkout)
     *
     * @return array{
     *   available: bool,
     *   method: string|null,
     *   country_code: string|null,
     *   rate_per_piece_usd: float|null,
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

        $defaultRate = match ($method) {
            self::MODE_DOOR_TO_DOOR => $this->parseExplicitRate($product->shipping_door_to_door_default_usd),
            self::MODE_FOB => $this->parseExplicitRate($product->shipping_fob_default_usd),
            default => null,
        };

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
                'error' => 'Please select a shipping method (Door to Door or FOB).',
            ];
        }

        if ($countryCode === null) {
            return [
                'available' => false,
                'method' => $method,
                'country_code' => null,
                'rate_per_piece_usd' => null,
                'rate_usd' => null,
                'default_rate_usd' => $defaultRate,
                'override_rate_usd' => null,
                'source' => 'missing_country',
                'requires_country' => true,
                'missing_default' => $defaultRate === null,
                'error' => 'Please select a destination country to calculate shipping.',
            ];
        }

        $rates = $product->relationLoaded('shippingCountryRates')
            ? $product->shippingCountryRates
            : ($product->exists ? $product->shippingCountryRates()->get() : collect());

        $countryRow = $rates->first(
            fn ($row) => strtoupper((string) $row->country_code) === $countryCode
        );

        $overrideRate = null;
        if ($countryRow) {
            $rawOverride = $method === self::MODE_DOOR_TO_DOOR
                ? $countryRow->door_to_door_price_usd
                : $countryRow->fob_price_usd;
            $overrideRate = $this->parseExplicitRate($rawOverride);
        }

        if ($overrideRate !== null) {
            return [
                'available' => true,
                'method' => $method,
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
                'method' => $method,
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

        $label = $method === self::MODE_DOOR_TO_DOOR ? 'Door-to-Door' : 'FOB';

        return [
            'available' => false,
            'method' => $method,
            'country_code' => $countryCode,
            'rate_per_piece_usd' => null,
            'rate_usd' => null,
            'default_rate_usd' => null,
            'override_rate_usd' => null,
            'source' => 'unconfigured',
            'requires_country' => false,
            'missing_default' => true,
            'error' => sprintf(
                "%s shipping pricing is not configured for '%s' (SKU: %s). Checkout is unavailable until an administrator sets shipping pricing.",
                $label,
                $product->name ?: ('Product #' . $product->id),
                $product->sku ?: $product->id
            ),
        ];
    }

    /**
     * Evaluate whether a product has both mandatory product-level default shipping charges configured.
     *
     * @return array{
     *   valid: bool,
     *   door_to_door_default_usd: float|null,
     *   fob_default_usd: float|null,
     *   missing_fields: array<int, string>,
     *   errors: array<string, array<int, string>>
     * }
     */
    public function evaluateProductDefaults(Product $product, ?array $incomingProductData = null): array
    {
        $rawDoor = ($incomingProductData !== null && array_key_exists('shipping_door_to_door_default_usd', $incomingProductData))
            ? $incomingProductData['shipping_door_to_door_default_usd']
            : $product->shipping_door_to_door_default_usd;

        $rawFob = ($incomingProductData !== null && array_key_exists('shipping_fob_default_usd', $incomingProductData))
            ? $incomingProductData['shipping_fob_default_usd']
            : $product->shipping_fob_default_usd;

        $door = $this->parseExplicitRate($rawDoor);
        $fob = $this->parseExplicitRate($rawFob);

        $errors = [];
        $missingFields = [];

        if ($door === null) {
            $missingFields[] = 'shipping_door_to_door_default_usd';
            $errors['shipping_door_to_door_default_usd'] = [
                'Default Door-to-Door USD/piece shipping price is required before publishing.',
            ];
        }

        if ($fob === null) {
            $missingFields[] = 'shipping_fob_default_usd';
            $errors['shipping_fob_default_usd'] = [
                'Default FOB USD/piece shipping price is required before publishing.',
            ];
        }

        return [
            'valid' => empty($errors),
            'door_to_door_default_usd' => $door,
            'fob_default_usd' => $fob,
            'missing_fields' => $missingFields,
            'errors' => $errors,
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
            $msg = 'A valid shipping method (Door to Door or FOB) must be selected.';
            if ($throwOnInvalid) {
                throw new InvalidArgumentException($msg);
            }

            return $this->unavailableSummary(null, $countryCode, $lines, $msg);
        }

        if ($countryCode === null) {
            $msg = 'Destination country is required to calculate shipping.';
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
                    'reason' => $resolved['error'] ?? 'Shipping rate is not configured.',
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

            $ratePerPiece = (float) $resolved['rate_per_piece_usd'];
            $lineShippingTotal = round($ratePerPiece * $qty, 2);
            $aggregateShipping = round($aggregateShipping + $lineShippingTotal, 2);

            $lineItems[] = [
                'product_id' => (int) $product->id,
                'product_name' => $product->name,
                'sku' => $product->sku,
                'quantity' => $qty,
                'shipping_method' => $method,
                'shipping_country_code' => $countryCode,
                'rate_per_piece_usd' => $ratePerPiece,
                'shipping_rate_per_piece_usd' => $ratePerPiece,
                'line_shipping_total_usd' => $lineShippingTotal,
                'shipping_line_total_usd' => $lineShippingTotal,
                'rate_source' => $resolved['source'],
                'available' => true,
                'error' => null,
            ];
        }

        if (! empty($unavailable)) {
            $names = implode(', ', array_unique(array_column($unavailable, 'product_name')));
            $methodTitle = $method === self::MODE_DOOR_TO_DOOR ? 'Door-to-Door' : 'FOB';
            $errorMsg = "{$methodTitle} shipping pricing is not configured for: {$names}. Checkout cannot proceed until an administrator completes shipping configuration.";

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
                'shipping_included_in_payable' => true,
                'total_quantity' => $totalQty,
                'line_items' => $lineItems,
                'unavailable_products' => $unavailable,
                'error_message' => $errorMsg,
            ];
        }

        return [
            'pricing_model' => self::PRICING_MODEL,
            'available' => true,
            'delivery_mode' => $method,
            'shipping_method' => $this->methodLabel($method),
            'carrier' => $this->defaultCarrierLabel($method),
            'country_code' => $countryCode,
            'shipping_cost' => round($aggregateShipping, 2),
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
        foreach ([self::MODE_DOOR_TO_DOOR, self::MODE_FOB] as $modeKey) {
            $calc = $this->calculateOrderShipping($lines, $modeKey, $countryCode, throwOnInvalid: false);
            $shippingCost = $calc['available'] ? (float) $calc['shipping_cost'] : null;
            $totalPayable = $shippingCost !== null
                ? round($netMerchandise + $taxAmount + $shippingCost, 2)
                : null;
            $shippingPerPiece = ($shippingCost !== null && $totalQty > 0)
                ? round($shippingCost / $totalQty, 2)
                : null;
            $effectiveUnitPrice = ($totalPayable !== null && $totalQty > 0)
                ? round($totalPayable / $totalQty, 2)
                : null;

            $modes[$modeKey] = [
                'available' => $calc['available'],
                'delivery_mode' => $modeKey,
                'label' => $this->methodLabel($modeKey),
                'description' => $modeKey === self::MODE_DOOR_TO_DOOR
                    ? 'Delivered to your destination through Aramex or UPS using product-specific USD/piece rates.'
                    : 'Free On Board (Buyer arranges freight) with product-specific FOB charge.',
                'country_code' => $countryCode,
                'requires_country' => $countryCode === null,
                'shipping_cost' => $shippingCost,
                'total_payable' => $totalPayable,
                'shipping_per_piece' => $shippingPerPiece,
                'effective_unit_price_with_shipping' => $effectiveUnitPrice,
                'shipping_included_in_payable' => true,
                'error_message' => $calc['error_message'],
                'unavailable_products' => $calc['unavailable_products'],
                'items' => $calc['line_items'],
            ];
        }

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
