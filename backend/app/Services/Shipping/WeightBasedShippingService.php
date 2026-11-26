<?php

namespace App\Services\Shipping;

use App\Models\Order;
use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Models\SystemSetting;
use InvalidArgumentException;

/**
 * Authoritative weight-based international shipping calculator.
 *
 * Centralizes:
 * - Delivery mode normalization (door_to_door, fob, discuss_directly, aramex, pos_handover)
 * - Unit weight resolution without fabricated fallback weights
 * - Linear per-piece weight computation and unrounded multi-line weight aggregation
 * - Per-kilogram USD freight pricing using configurable admin rate
 * - Immutable shipping snapshot construction for order persistence and documents
 */
class WeightBasedShippingService
{
    public const MODE_DOOR_TO_DOOR = 'door_to_door';
    public const MODE_FOB = 'fob';
    public const MODE_DISCUSS_DIRECTLY = 'discuss_directly';
    public const MODE_ARAMEX = 'aramex';
    public const MODE_POS_HANDOVER = 'pos_handover';

    public const CUSTOMER_SELECTABLE_MODES = [
        self::MODE_DOOR_TO_DOOR,
        self::MODE_FOB,
        self::MODE_DISCUSS_DIRECTLY,
        self::MODE_ARAMEX,
    ];

    /**
     * Normalize incoming delivery mode / shipping method strings into a canonical delivery mode.
     * Fails closed to 'discuss_directly' for unrecognized strings so unexpected freight fees are never charged.
     */
    public function normalizeDeliveryMode(
        ?string $shippingMethod = null,
        ?string $explicitMode = null,
        ?string $serviceType = null
    ): string {
        $checkExplicit = strtolower(trim((string) $explicitMode));
        if ($checkExplicit !== '') {
            if (in_array($checkExplicit, ['door_to_door', 'door-to-door', 'door to door', 'weight_based'], true)) {
                return self::MODE_DOOR_TO_DOOR;
            }
            if ($checkExplicit === 'fob' || str_starts_with($checkExplicit, 'fob ') || str_contains($checkExplicit, 'free on board')) {
                return self::MODE_FOB;
            }
            if (in_array($checkExplicit, ['discuss_directly', 'discuss directly', 'manual', 'arrange_later'], true)) {
                return self::MODE_DISCUSS_DIRECTLY;
            }
            if ($checkExplicit === 'aramex') {
                return self::MODE_ARAMEX;
            }
            if (in_array($checkExplicit, ['pos_handover', 'pos', 'handover'], true)) {
                return self::MODE_POS_HANDOVER;
            }
        }

        $method = strtolower(trim((string) $shippingMethod));
        if ($method !== '') {
            if (
                $method === 'door_to_door'
                || $method === 'door-to-door'
                || str_contains($method, 'door to door')
                || str_contains($method, 'door-to-door')
                || str_contains($method, 'door_to_door')
                || str_contains($method, 'weight-based')
                || str_contains($method, 'weight_based')
            ) {
                return self::MODE_DOOR_TO_DOOR;
            }

            if (
                $method === 'fob'
                || preg_match('/\bfob\b/', $method) === 1
                || str_contains($method, 'free on board')
                || str_contains($method, 'buyer arranges')
            ) {
                return self::MODE_FOB;
            }

            if (
                str_contains($method, 'discuss')
                || $method === 'manual'
                || str_contains($method, 'arrange later')
                || str_contains($method, 'separate')
            ) {
                return self::MODE_DISCUSS_DIRECTLY;
            }

            if (str_contains($method, 'aramex')) {
                return self::MODE_ARAMEX;
            }

            if (
                str_contains($method, 'pos')
                || str_contains($method, 'handover')
                || str_contains($method, 'walkin')
                || str_contains($method, 'pickup')
            ) {
                return self::MODE_POS_HANDOVER;
            }

            if (str_contains($method, 'akij') || str_contains($method, 'sea') || str_contains($method, 'ocean')) {
                return self::MODE_DISCUSS_DIRECTLY;
            }
        }

        $svc = strtolower(trim((string) $serviceType));
        if ($svc !== '') {
            if (in_array($svc, ['door_to_door', 'door-to-door', 'weight_based'], true)) {
                return self::MODE_DOOR_TO_DOOR;
            }
            if ($svc === 'fob') {
                return self::MODE_FOB;
            }
            if (in_array($svc, ['discuss_directly', 'manual'], true)) {
                return self::MODE_DISCUSS_DIRECTLY;
            }
        }

        return self::MODE_DISCUSS_DIRECTLY;
    }

    /**
     * Canonical human-readable shipping method label for storage and UI display.
     */
    public function defaultShippingMethodLabel(string $mode): string
    {
        return match ($mode) {
            self::MODE_DOOR_TO_DOOR => 'DOOR TO DOOR',
            self::MODE_FOB => 'FOB (FREE ON BOARD)',
            self::MODE_ARAMEX => 'ARAMEX',
            self::MODE_POS_HANDOVER => 'POS DIRECT HANDOVER',
            default => 'DISCUSS DIRECTLY',
        };
    }

    /**
     * Canonical carrier / arrangement label for storage and UI display.
     */
    public function defaultCarrierLabel(string $mode): string
    {
        return match ($mode) {
            self::MODE_DOOR_TO_DOOR => 'Aramex / UPS (Export Operations Assigned)',
            self::MODE_FOB => 'Buyer Designated Freight Forwarder (FOB)',
            self::MODE_ARAMEX => 'Aramex',
            self::MODE_POS_HANDOVER => 'POS Direct',
            default => 'AYAAN CLOTHING Export Desk',
        };
    }

    /**
     * Resolve authoritative single-piece weight (in kg) for a product without ever fabricating fallback values.
     *
     * Priority:
     * 1. products.unit_weight_kg (> 0)
     * 2. products.weight_grams (> 0, converted g -> kg)
     * 3. Active ProductShippingPackageProfile: (converted gross_weight * carton_count) / package_quantity
     *
     * @return array{
     *     is_available: bool,
     *     unit_weight_kg: ?float,
     *     unit_weight_exact: ?float,
     *     source: string,
     *     error: ?string,
     *     matched_profile: ?ProductShippingPackageProfile
     * }
     */
    public function resolveProductUnitWeight(Product $product, ?int $forQuantity = null): array
    {
        if ($product->unit_weight_kg !== null && (float) $product->unit_weight_kg > 0) {
            $exact = (float) $product->unit_weight_kg;

            return [
                'is_available' => true,
                'unit_weight_kg' => round($exact, 6),
                'unit_weight_exact' => $exact,
                'source' => 'product_unit_weight_kg',
                'error' => null,
                'matched_profile' => $this->resolveProfileForSpecs($product, $forQuantity),
            ];
        }

        if ($product->weight_grams !== null && (int) $product->weight_grams > 0) {
            $exact = PackageCalculatorService::convertWeightToKg((float) $product->weight_grams, 'g', 10);

            return [
                'is_available' => true,
                'unit_weight_kg' => round($exact, 6),
                'unit_weight_exact' => $exact,
                'source' => 'product_weight_grams',
                'error' => null,
                'matched_profile' => $this->resolveProfileForSpecs($product, $forQuantity),
            ];
        }

        $profile = $this->resolveWeightSourceProfile($product, $forQuantity);
        if ($profile) {
            try {
                $rawUnit = $profile->weight_unit === null ? 'kg' : (string) $profile->weight_unit;
                $unit = PackageCalculatorService::normalizeWeightUnit($rawUnit);
                $cartonCount = max(1, (int) $profile->carton_count);
                $totalGrossKg = PackageCalculatorService::convertWeightToKg(
                    (float) $profile->gross_weight * $cartonCount,
                    $unit,
                    10
                );
                $packageQty = (int) $profile->package_quantity;

                if ($packageQty > 0 && $totalGrossKg > 0) {
                    $exact = $totalGrossKg / $packageQty;

                    return [
                        'is_available' => true,
                        'unit_weight_kg' => round($exact, 6),
                        'unit_weight_exact' => $exact,
                        'source' => 'package_profile',
                        'error' => null,
                        'matched_profile' => $this->resolveProfileForSpecs($product, $forQuantity),
                        'weight_source_profile' => $profile,
                    ];
                }
            } catch (InvalidArgumentException $e) {
                return [
                    'is_available' => false,
                    'unit_weight_kg' => null,
                    'unit_weight_exact' => null,
                    'source' => 'invalid_unit',
                    'error' => "Product '{$product->name}' has invalid package weight unit: {$e->getMessage()}",
                    'matched_profile' => null,
                ];
            }
        }

        return [
            'is_available' => false,
            'unit_weight_kg' => null,
            'unit_weight_exact' => null,
            'source' => 'missing',
            'error' => "Product '{$product->name}' (SKU: {$product->sku}) does not have a valid shipping weight configured.",
            'matched_profile' => null,
        ];
    }

    /**
     * Calculate weight-based shipping and physical packaging snapshot for a set of order/cart lines.
     *
     * @param  array<int, array{product: Product, quantity: int}>  $lines
     * @param  bool  $throwOnInvalid  When true, throws InvalidArgumentException if door_to_door is selected but unavailable/missing weights.
     * @return array<string, mixed>
     */
    public function calculateOrderShipping(
        array $lines,
        string $deliveryMode,
        ?float $ratePerKgOverride = null,
        ?bool $weightShippingEnabledOverride = null,
        array $options = [],
        bool $throwOnInvalid = false
    ): array {
        $mode = $this->normalizeDeliveryMode($options['shipping_method'] ?? null, $deliveryMode, $options['service_type'] ?? null);
        $ratePerKg = $ratePerKgOverride !== null
            ? round(max(0.0, $ratePerKgOverride), 2)
            : SystemSetting::getShippingRatePerKgUsd();
        $weightEnabled = $weightShippingEnabledOverride ?? SystemSetting::isWeightShippingEnabled();

        $totalQuantity = 0;
        $totalExactWeightKg = 0.0;
        $hasAnyWeight = false;
        $missingProducts = [];
        $lineResults = [];

        $profileCartons = 0;
        $profileCbm = 0.0;
        $profileGrossKg = 0.0;
        $hasProfileGross = false;
        $profileNetKg = 0.0;
        $hasProfileNetWeight = false;
        $hasProfileDims = false;
        $primaryDims = null;

        foreach ($lines as $idx => $line) {
            /** @var Product $product */
            $product = $line['product'];
            $qty = max(1, (int) ($line['quantity'] ?? 1));
            $totalQuantity += $qty;

            $resolved = $this->resolveProductUnitWeight($product, $qty);
            $lineExactKg = null;
            $lineWeightKg = null;

            if ($resolved['is_available'] && $resolved['unit_weight_exact'] !== null) {
                $hasAnyWeight = true;
                $lineExactKg = (float) $resolved['unit_weight_exact'] * $qty;
                $lineWeightKg = round($lineExactKg, 6);
                $totalExactWeightKg += $lineExactKg;
            } else {
                $missingProducts[] = [
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'sku' => $product->sku,
                    'reason' => $resolved['error'],
                ];
            }

            $pkgSpecs = $this->calculateLinePackagingSpecs($product, $qty);
            if ($pkgSpecs['matched']) {
                $profileCartons += $pkgSpecs['carton_count'];
                if ($pkgSpecs['cbm'] > 0) {
                    $hasProfileDims = true;
                    $profileCbm += $pkgSpecs['cbm'];
                    if ($primaryDims === null && $pkgSpecs['dimensions'] !== null) {
                        $primaryDims = $pkgSpecs['dimensions'];
                    }
                }
                if ($pkgSpecs['gross_weight_kg'] > 0) {
                    $profileGrossKg += $pkgSpecs['gross_weight_kg'];
                    $hasProfileGross = true;
                } elseif ($lineExactKg !== null && $lineExactKg > 0) {
                    $profileGrossKg += $lineExactKg;
                    $hasProfileGross = true;
                }
                if ($pkgSpecs['net_weight_kg'] !== null && $pkgSpecs['net_weight_kg'] > 0) {
                    $profileNetKg += $pkgSpecs['net_weight_kg'];
                    $hasProfileNetWeight = true;
                }
            } elseif ($lineExactKg !== null && $lineExactKg > 0) {
                $profileGrossKg += $lineExactKg;
                $hasProfileGross = true;
            }

            $lineResults[$idx] = [
                'product_id' => $product->id,
                'product_name' => $product->name,
                'sku' => $product->sku,
                'quantity' => $qty,
                'unit_weight_kg' => $resolved['unit_weight_kg'],
                'line_weight_kg' => $lineWeightKg,
                'weight_source' => $resolved['source'],
                'weight_available' => $resolved['is_available'],
                'error' => $resolved['error'],
            ];
        }

        $hasMissingWeights = count($missingProducts) > 0;
        $totalWeightKg = ($hasAnyWeight && ! $hasMissingWeights)
            ? round($totalExactWeightKg, 6)
            : ($hasAnyWeight && $mode !== self::MODE_DOOR_TO_DOOR ? round($totalExactWeightKg, 6) : null);

        $isAvailable = true;
        $errorMessage = null;
        $shippingCost = 0.00;
        $shippingIncludedInPayable = false;
        $appliedRate = null;

        if ($mode === self::MODE_DOOR_TO_DOOR) {
            if (! $weightEnabled) {
                $isAvailable = false;
                $errorMessage = 'Door-to-Door weight-based shipping is currently disabled. Please choose Discuss Directly.';
            } elseif ($hasMissingWeights) {
                $isAvailable = false;
                $names = implode(', ', array_unique(array_map(fn ($m) => (string) $m['product_name'], $missingProducts)));
                $errorMessage = "Door-to-Door weight-based shipping is unavailable because product weight is not configured for: {$names}. Please choose Discuss Directly.";
            } else {
                $appliedRate = $ratePerKg;
                $shippingCost = round(($totalWeightKg ?? 0.0) * $ratePerKg, 2);
                $shippingIncludedInPayable = true;
            }

            if (! $isAvailable && $throwOnInvalid) {
                throw new InvalidArgumentException((string) $errorMessage);
            }
        } elseif ($mode === self::MODE_FOB || $mode === self::MODE_DISCUSS_DIRECTLY) {
            $shippingCost = 0.00;
            $shippingIncludedInPayable = false;
        } elseif ($mode === self::MODE_POS_HANDOVER) {
            $shippingCost = round(max(0.0, (float) ($options['shipping_cost_override'] ?? 0.0)), 2);
            $shippingIncludedInPayable = $shippingCost > 0.0 && (bool) ($options['include_pos_shipping_in_payable'] ?? false);
        } elseif ($mode === self::MODE_ARAMEX) {
            $shippingCost = round(max(0.0, (float) ($options['shipping_cost_override'] ?? 0.0)), 2);
            $shippingIncludedInPayable = (bool) ($options['include_aramex_shipping_in_payable'] ?? false);
        }

        $incomingMethod = trim((string) ($options['shipping_method'] ?? ''));
        $incomingCarrier = trim((string) ($options['carrier'] ?? ''));

        $shippingMethodLabel = $mode === self::MODE_DOOR_TO_DOOR
            ? $this->defaultShippingMethodLabel(self::MODE_DOOR_TO_DOOR)
            : ($mode === self::MODE_FOB && $incomingMethod === ''
                ? $this->defaultShippingMethodLabel(self::MODE_FOB)
                : ($incomingMethod !== '' ? $incomingMethod : $this->defaultShippingMethodLabel($mode)));

        $carrierLabel = $mode === self::MODE_DOOR_TO_DOOR
            ? $this->defaultCarrierLabel(self::MODE_DOOR_TO_DOOR)
            : ($incomingCarrier !== '' ? $incomingCarrier : $this->defaultCarrierLabel($mode));

        $clientSnapshot = is_array($options['client_shipping_snapshot'] ?? null) ? $options['client_shipping_snapshot'] : [];

        $snapshot = [
            'provider' => match ($mode) {
                self::MODE_DOOR_TO_DOOR => 'ayaan_weight_shipping',
                self::MODE_FOB => 'fob_buyer_arranged',
                self::MODE_ARAMEX => 'aramex',
                self::MODE_POS_HANDOVER => 'pos_direct',
                default => 'ayaan_logistics',
            },
            'delivery_mode' => $mode,
            'mode' => $mode === self::MODE_DOOR_TO_DOOR ? 'air' : ($clientSnapshot['mode'] ?? ($mode === self::MODE_FOB ? 'fob' : 'manual')),
            'shipping_method' => $shippingMethodLabel,
            'carrier' => $carrierLabel,
            'currency' => 'USD',
            'rate_per_kg_usd' => $appliedRate,
            'shipping_weight_kg' => $totalWeightKg,
            'shipping_included_in_payable' => $shippingIncludedInPayable,
            'quoted_shipping_charge' => $mode === self::MODE_DOOR_TO_DOOR ? $shippingCost : ($shippingCost > 0 ? $shippingCost : null),
            'package_quantity' => $totalQuantity,
            'gross_weight' => $hasProfileGross ? round($profileGrossKg, 6) : ($totalWeightKg ?? (isset($clientSnapshot['gross_weight']) && $mode !== self::MODE_DOOR_TO_DOOR ? (float) $clientSnapshot['gross_weight'] : null)),
            'net_weight' => $hasProfileNetWeight ? round($profileNetKg, 6) : null,
            'weight_unit' => 'KG',
            'carton_count' => $profileCartons > 0 ? $profileCartons : (isset($clientSnapshot['carton_count']) && $mode !== self::MODE_DOOR_TO_DOOR ? (int) $clientSnapshot['carton_count'] : null),
            'cbm' => $hasProfileDims ? round($profileCbm, 4) : (isset($clientSnapshot['cbm']) && $mode !== self::MODE_DOOR_TO_DOOR ? (float) $clientSnapshot['cbm'] : null),
            'total_cbm' => $hasProfileDims ? round($profileCbm, 4) : (isset($clientSnapshot['total_cbm']) && $mode !== self::MODE_DOOR_TO_DOOR ? (float) $clientSnapshot['total_cbm'] : null),
            'carton_dimensions' => $primaryDims ?? ($mode !== self::MODE_DOOR_TO_DOOR ? ($clientSnapshot['carton_dimensions'] ?? null) : null),
            'packaging_scaled' => true,
            'is_provisional' => false,
            'calculated_at' => now()->toIso8601String(),
            'notes' => match ($mode) {
                self::MODE_DOOR_TO_DOOR => sprintf(
                    'Door-to-Door weight-based air freight calculated at $%s/kg for %s kg.',
                    number_format((float) $appliedRate, 2),
                    rtrim(rtrim(number_format((float) ($totalWeightKg ?? 0), 4, '.', ''), '0'), '.')
                ),
                self::MODE_FOB => 'FOB (Free On Board) — Buyer arranges freight forwarder and international shipping charges separately.',
                self::MODE_DISCUSS_DIRECTLY => $clientSnapshot['notes'] ?? 'Discuss Directly — Shipping and freight terms to be coordinated separately by the AYAAN CLOTHING Export Team.',
                default => $clientSnapshot['notes'] ?? null,
            },
        ];

        return [
            'delivery_mode' => $mode,
            'shipping_method' => $shippingMethodLabel,
            'carrier' => $carrierLabel,
            'weight_shipping_enabled' => $weightEnabled,
            'is_available' => $isAvailable,
            'error_message' => $errorMessage,
            'missing_weight_products' => $missingProducts,
            'has_missing_weights' => $hasMissingWeights,
            'rate_per_kg_usd' => $appliedRate,
            'configured_rate_per_kg_usd' => $ratePerKg,
            'total_quantity' => $totalQuantity,
            'total_weight_kg' => $totalWeightKg,
            'shipping_cost' => $shippingCost,
            'shipping_included_in_payable' => $shippingIncludedInPayable,
            'line_weights' => $lineResults,
            'shipping_snapshot' => $snapshot,
        ];
    }

    /**
     * Build complete mode comparison payload for storefront PDP, cart, and quote preview endpoints.
     *
     * @param  array<int, array{product: Product, quantity: int}>  $lines
     * @return array<string, mixed>
     */
    public function buildShippingQuoteSummary(
        array $lines,
        float $goodsValue = 0.0,
        float $discountAmount = 0.0,
        float $taxAmount = 0.0
    ): array {
        $doorToDoor = $this->calculateOrderShipping($lines, self::MODE_DOOR_TO_DOOR);
        $discussDirectly = $this->calculateOrderShipping($lines, self::MODE_DISCUSS_DIRECTLY);

        $netGoods = max(0.0, round($goodsValue - $discountAmount, 2));
        $basePayable = round($netGoods + $taxAmount, 2);
        $totalQuantity = max(1, (int) $doorToDoor['total_quantity']);

        $doorCost = $doorToDoor['is_available'] ? (float) $doorToDoor['shipping_cost'] : null;
        $doorTotal = $doorCost !== null ? round($basePayable + $doorCost, 2) : null;
        $shippingPerPiece = $doorCost !== null ? round($doorCost / $totalQuantity, 2) : null;
        $effectiveUnitWithShipping = $doorTotal !== null ? round($doorTotal / $totalQuantity, 2) : null;

        return [
            'enabled' => (bool) $doorToDoor['weight_shipping_enabled'],
            'rate_per_kg_usd' => (float) $doorToDoor['configured_rate_per_kg_usd'],
            'currency' => 'USD',
            'total_quantity' => (int) $doorToDoor['total_quantity'],
            'total_weight_kg' => $doorToDoor['total_weight_kg'],
            'goods_value' => round($goodsValue, 2),
            'net_merchandise_value' => $netGoods,
            'tax_amount' => round($taxAmount, 2),
            'missing_weight_products' => $doorToDoor['missing_weight_products'],
            'has_missing_weights' => $doorToDoor['has_missing_weights'],
            'items' => array_values($doorToDoor['line_weights']),
            'modes' => [
                'door_to_door' => [
                    'available' => (bool) $doorToDoor['is_available'],
                    'delivery_mode' => self::MODE_DOOR_TO_DOOR,
                    'label' => 'DOOR TO DOOR',
                    'description' => 'Delivered to your destination through Aramex or UPS. Shipping charges are calculated based on the configured shipment weight.',
                    'shipping_cost' => $doorCost,
                    'total_payable' => $doorTotal,
                    'shipping_per_piece' => $shippingPerPiece,
                    'effective_unit_price_with_shipping' => $effectiveUnitWithShipping,
                    'total_weight_kg' => $doorToDoor['total_weight_kg'],
                    'rate_per_kg_usd' => $doorToDoor['configured_rate_per_kg_usd'],
                    'shipping_included_in_payable' => true,
                    'error_message' => $doorToDoor['error_message'],
                    'missing_weight_products' => $doorToDoor['missing_weight_products'],
                ],
                'discuss_directly' => [
                    'available' => true,
                    'delivery_mode' => self::MODE_DISCUSS_DIRECTLY,
                    'label' => 'DISCUSS DIRECTLY',
                    'shipping_cost' => 0.00,
                    'total_payable' => $basePayable,
                    'shipping_included_in_payable' => false,
                    'total_weight_kg' => $discussDirectly['total_weight_kg'],
                    'description' => 'Our export team will discuss shipping arrangements and freight charges with you after your order is placed.',
                ],
            ],
        ];
    }

    /**
     * Find an active shipping package profile to derive unit piece weight.
     */
    private function resolveWeightSourceProfile(Product $product, ?int $forQuantity = null): ?ProductShippingPackageProfile
    {
        $profiles = $product->relationLoaded('shippingPackageProfiles')
            ? $product->shippingPackageProfiles
            : $product->shippingPackageProfiles()->where('is_active', true)->orderBy('package_quantity', 'asc')->get();

        $active = $profiles->filter(fn ($p) => (bool) ($p->is_active ?? true) && (int) $p->package_quantity > 0 && (float) $p->gross_weight > 0);
        if ($active->isEmpty()) {
            return null;
        }

        if ($forQuantity !== null && $forQuantity > 0) {
            $exact = $active->first(fn ($p) => (int) $p->package_quantity === $forQuantity && $p->quantity_max === null);
            if ($exact) {
                return $exact;
            }
            $range = $active->first(fn ($p) => $p->quantity_max !== null && $forQuantity >= (int) $p->package_quantity && $forQuantity <= (int) $p->quantity_max);
            if ($range) {
                return $range;
            }
        }

        if ($product->moq && (int) $product->moq > 0) {
            $moqMatch = $active->first(fn ($p) => (int) $p->package_quantity === (int) $product->moq);
            if ($moqMatch) {
                return $moqMatch;
            }
        }

        return $active->sortBy('package_quantity')->first();
    }

    /**
     * Resolve exact packaging specs profile if matching the ordered quantity.
     */
    private function resolveProfileForSpecs(Product $product, ?int $forQuantity = null): ?ProductShippingPackageProfile
    {
        if ($forQuantity === null || $forQuantity <= 0) {
            return null;
        }

        return $product->findShippingPackageProfileForQuantity($forQuantity);
    }

    /**
     * Calculate quantity-proportional physical packaging specs (cartons, CBM, gross weight, net weight)
     * for a product line. Prevents unscaled multi-hundred-piece tier profiles from inflating
     * smaller orders (e.g. ordering 32 pcs when the only configured profile is for 967 pcs).
     *
     * @return array{
     *     matched: bool,
     *     profile: ?ProductShippingPackageProfile,
     *     exact_tier: bool,
     *     scale_factor: float,
     *     carton_count: int,
     *     cbm: float,
     *     gross_weight_kg: float,
     *     net_weight_kg: ?float,
     *     dimensions: ?array{length: float, width: float, height: float, unit: string}
     * }
     */
    public function calculateLinePackagingSpecs(
        Product $product,
        int $quantity,
        ?ProductShippingPackageProfile $explicitProfile = null
    ): array {
        $qty = max(1, $quantity);
        $exactProfile = $explicitProfile ?? $this->resolveProfileForSpecs($product, $qty);
        $profile = $exactProfile ?? $this->resolveWeightSourceProfile($product, $qty);

        if (! $profile) {
            return [
                'matched' => false,
                'profile' => null,
                'exact_tier' => false,
                'scale_factor' => 1.0,
                'carton_count' => 0,
                'cbm' => 0.0,
                'gross_weight_kg' => 0.0,
                'net_weight_kg' => null,
                'dimensions' => null,
            ];
        }

        $pkgQty = max(1, (int) ($profile->package_quantity ?: 1));
        $profileCartonCount = max(1, (int) ($profile->carton_count ?: 1));

        // Exact tier / range match uses full configured tier values; fallback tiers scale strictly by qty / package_quantity
        if ($exactProfile !== null) {
            $scaleFactor = 1.0;
            $lineCartons = $profileCartonCount;
        } else {
            $scaleFactor = $qty / $pkgQty;
            $lineCartons = max(1, (int) ceil($scaleFactor * $profileCartonCount));
        }

        $dims = null;
        $cartonCbm = 0.0;
        if ((float) $profile->carton_length > 0 && (float) $profile->carton_width > 0 && (float) $profile->carton_height > 0) {
            $dimUnit = $profile->dimension_unit ?: 'cm';
            $cartonCbm = PackageCalculatorService::calculateCartonCbm(
                (float) $profile->carton_length,
                (float) $profile->carton_width,
                (float) $profile->carton_height,
                $dimUnit
            );
            $dims = [
                'length' => (float) $profile->carton_length,
                'width' => (float) $profile->carton_width,
                'height' => (float) $profile->carton_height,
                'unit' => $dimUnit,
            ];
        }

        $rawUnit = $profile->weight_unit === null ? 'kg' : (string) $profile->weight_unit;
        $weightUnit = PackageCalculatorService::normalizeWeightUnit($rawUnit);

        $lineGrossKg = 0.0;
        if ((float) $profile->gross_weight > 0) {
            try {
                $totalTierGrossKg = PackageCalculatorService::convertWeightToKg(
                    (float) $profile->gross_weight * $profileCartonCount,
                    $weightUnit,
                    10
                );
                $lineGrossKg = round($totalTierGrossKg * $scaleFactor, 6);
            } catch (InvalidArgumentException) {
                $lineGrossKg = 0.0;
            }
        }

        $lineNetKg = null;
        if ($profile->net_weight !== null && (float) $profile->net_weight > 0) {
            try {
                $totalTierNetKg = PackageCalculatorService::convertWeightToKg(
                    (float) $profile->net_weight * $profileCartonCount,
                    $weightUnit,
                    10
                );
                $lineNetKg = round($totalTierNetKg * $scaleFactor, 6);
            } catch (InvalidArgumentException) {
                $lineNetKg = null;
            }
        }

        return [
            'matched' => true,
            'profile' => $profile,
            'exact_tier' => $exactProfile !== null,
            'scale_factor' => $scaleFactor,
            'carton_count' => $lineCartons,
            'cbm' => $lineCartons * $cartonCbm,
            'gross_weight_kg' => $lineGrossKg,
            'net_weight_kg' => $lineNetKg,
            'dimensions' => $dims,
        ];
    }

    /**
     * Authoritative shared shipment summary helper used across Proforma Invoice,
     * Commercial Invoice, and Order document builders.
     *
     * @return array{
     *     total_cbm: ?float,
     *     total_gross_weight: ?float,
     *     total_net_weight: ?float,
     *     carton_count: int,
     *     total_cbm_formatted: string,
     *     total_gross_weight_formatted: string,
     *     has_missing_profile: bool,
     *     missing_product_ids: array<int|string>
     * }
     */
    public function summarizeOrderShipmentTotals(Order $order, string $weightUnitSuffix = 'KG'): array
    {
        $order->loadMissing(['items.product.shippingPackageProfiles']);

        $snapshot = is_array($order->shipping_snapshot) ? $order->shipping_snapshot : [];

        // Preserve scaled immutable historical snapshot if already frozen on the order
        if (
            ! empty($snapshot['packaging_scaled'])
            && isset($snapshot['carton_count'])
            && (int) $snapshot['carton_count'] > 0
            && (isset($snapshot['gross_weight']) || $order->shipping_weight_kg !== null)
        ) {
            $snapCbm = isset($snapshot['total_cbm'])
                ? (float) $snapshot['total_cbm']
                : (isset($snapshot['cbm']) ? (float) $snapshot['cbm'] : null);
            $snapGross = isset($snapshot['gross_weight']) && (float) $snapshot['gross_weight'] > 0
                ? (float) $snapshot['gross_weight']
                : ($order->shipping_weight_kg !== null ? (float) $order->shipping_weight_kg : null);
            $snapNet = isset($snapshot['net_weight']) && (float) $snapshot['net_weight'] > 0
                ? round((float) $snapshot['net_weight'], 2)
                : null;
            $roundedGw = $snapGross !== null ? round($snapGross, 2) : null;

            return [
                'total_cbm' => $snapCbm !== null && $snapCbm > 0 ? round($snapCbm, 4) : null,
                'total_gross_weight' => $roundedGw,
                'total_net_weight' => $snapNet,
                'carton_count' => (int) $snapshot['carton_count'],
                'total_cbm_formatted' => ($snapCbm !== null && $snapCbm > 0)
                    ? number_format(round($snapCbm, 4), 4) . ' m³'
                    : 'Pending Package Profile',
                'total_gross_weight_formatted' => $roundedGw !== null
                    ? ((floor($roundedGw) == $roundedGw)
                        ? number_format($roundedGw, 0) . " {$weightUnitSuffix}"
                        : rtrim(rtrim(number_format($roundedGw, 2, '.', ''), '0'), '.') . " {$weightUnitSuffix}")
                    : 'Pending Package Profile',
                'has_missing_profile' => false,
                'missing_product_ids' => [],
            ];
        }

        $totalCbm = 0.0;
        $totalGrossWeight = 0.0;
        $totalNetWeight = 0.0;
        $hasAnyNetWeight = false;
        $totalCartons = 0;
        $hasMissingProfile = false;
        $missingProductIds = [];
        $fallbackWeightKg = 0.0;
        $hasFallbackWeight = false;

        foreach ($order->items as $item) {
            $product = $item->product ?? ($item->product_id ? Product::with('shippingPackageProfiles')->find($item->product_id) : null);
            $qty = max(1, (int) ($item->quantity ?? 1));

            $lineWeightKg = null;
            if ($item->line_weight_kg !== null && (float) $item->line_weight_kg > 0) {
                $lineWeightKg = (float) $item->line_weight_kg;
                $fallbackWeightKg += $lineWeightKg;
                $hasFallbackWeight = true;
            } elseif ($product) {
                $unitW = $this->resolveProductUnitWeight($product, $qty);
                if ($unitW['is_available'] && $unitW['unit_weight_exact'] !== null) {
                    $lineWeightKg = (float) $unitW['unit_weight_exact'] * $qty;
                    $fallbackWeightKg += $lineWeightKg;
                    $hasFallbackWeight = true;
                }
            }

            if (! $product) {
                $hasMissingProfile = true;
                $missingProductIds[] = $item->product_id ?: $item->id;
                continue;
            }

            $pkgSpecs = $this->calculateLinePackagingSpecs($product, $qty);
            if (! $pkgSpecs['matched']) {
                $hasMissingProfile = true;
                $missingProductIds[] = $product->id;
                if ($lineWeightKg !== null) {
                    $totalGrossWeight += $lineWeightKg;
                }
                continue;
            }

            $totalCartons += $pkgSpecs['carton_count'];
            $totalCbm += $pkgSpecs['cbm'];
            $totalGrossWeight += $pkgSpecs['gross_weight_kg'] > 0
                ? $pkgSpecs['gross_weight_kg']
                : ($lineWeightKg ?? 0.0);

            if ($pkgSpecs['net_weight_kg'] !== null && $pkgSpecs['net_weight_kg'] > 0) {
                $totalNetWeight += $pkgSpecs['net_weight_kg'];
                $hasAnyNetWeight = true;
            }
        }

        if ($totalGrossWeight <= 0.0) {
            if ($order->shipping_weight_kg !== null && (float) $order->shipping_weight_kg > 0) {
                $totalGrossWeight = (float) $order->shipping_weight_kg;
            } elseif ($hasFallbackWeight && $fallbackWeightKg > 0.0) {
                $totalGrossWeight = $fallbackWeightKg;
            }
        }

        if ($totalCartons === 0 && (! empty($snapshot['cbm']) || ! empty($snapshot['total_cbm']) || ! empty($snapshot['gross_weight']))) {
            $totalCbm = (float) ($snapshot['cbm'] ?? $snapshot['total_cbm'] ?? 0);
            $totalGrossWeight = $totalGrossWeight > 0.0 ? $totalGrossWeight : (float) ($snapshot['gross_weight'] ?? 0);
            $totalNetWeight = $hasAnyNetWeight ? $totalNetWeight : (float) ($snapshot['net_weight'] ?? 0);
            $hasAnyNetWeight = $hasAnyNetWeight || ! empty($snapshot['net_weight']);
            $totalCartons = (int) ($snapshot['carton_count'] ?? 0);
            $hasMissingProfile = false;
        }

        if ($hasMissingProfile && $totalCbm <= 0.0 && $totalGrossWeight <= 0.0) {
            return [
                'total_cbm' => null,
                'total_gross_weight' => null,
                'total_net_weight' => null,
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
                ? number_format($roundedGw, 0) . " {$weightUnitSuffix}"
                : rtrim(rtrim(number_format($roundedGw, 2, '.', ''), '0'), '.') . " {$weightUnitSuffix}")
            : 'Pending Package Profile';

        return [
            'total_cbm' => $totalCbm > 0.0 ? round($totalCbm, 4) : null,
            'total_gross_weight' => $roundedGw,
            'total_net_weight' => $hasAnyNetWeight ? round($totalNetWeight, 2) : null,
            'carton_count' => $totalCartons,
            'total_cbm_formatted' => $formattedCbm,
            'total_gross_weight_formatted' => $formattedGw,
            'has_missing_profile' => $hasMissingProfile && $totalCbm <= 0.0,
            'missing_product_ids' => $hasMissingProfile && $totalCbm <= 0.0 ? array_unique($missingProductIds) : [],
        ];
    }
}
