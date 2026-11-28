<?php

namespace App\Services\Catalog;

use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Services\Shipping\ProductShippingPricingService;
use Illuminate\Validation\ValidationException;

/**
 * Authoritative validator for mandatory product packaging configuration.
 *
 * Enforces the platform invariant that no product may enter or remain in
 * `published` status without:
 *   1. Positive carton count (>= 1 integer) on an active packaging specification.
 *   2. Valid positive packaging weight (carton profile gross_weight or legacy weight).
 *   3. Valid positive master carton dimensions (length > 0, width > 0, height > 0).
 *
 * Door-to-Door shipping pricing is optional during publishing because
 * `FOB — Discuss Directly` is always available for every product.
 */
class ProductPackagingValidationService
{
    public const PUBLISH_BLOCKED_SUMMARY = 'Product cannot be published. Please configure carton count, master carton dimensions, and carton weight before publishing.';

    /**
     * Evaluate whether a product (optionally with pending incoming payload overrides)
     * satisfies all packaging requirements for publication.
     *
     * @param  Product  $product
     * @param  array|null  $incomingProductData
     * @param  array|null  $incomingProfiles  Explicit incoming profile rows (null = evaluate existing relation)
     * @param  array|null  $incomingCountryRates  Explicit incoming country rate rows (null = evaluate existing relation)
     * @return array{
     *   valid: bool,
     *   missing_fields: array<int, string>,
     *   errors: array<string, array<int, string>>,
     *   message: string,
     *   summary: array<string, mixed>
     * }
     */
    public function evaluate(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingProfiles = null,
        ?array $incomingCountryRates = null
    ): array {
        $unitWeightKg = $incomingProductData !== null && array_key_exists('unit_weight_kg', $incomingProductData)
            ? ($incomingProductData['unit_weight_kg'] !== null ? (float) $incomingProductData['unit_weight_kg'] : null)
            : ($product->unit_weight_kg !== null ? (float) $product->unit_weight_kg : null);

        $weightGrams = $incomingProductData !== null && array_key_exists('weight_grams', $incomingProductData)
            ? ($incomingProductData['weight_grams'] !== null ? (int) $incomingProductData['weight_grams'] : null)
            : ($product->weight_grams !== null ? (int) $product->weight_grams : null);

        if ($incomingProfiles !== null) {
            $profiles = collect($incomingProfiles)->map(function ($p) {
                return is_array($p) ? (object) $p : $p;
            });
        } elseif ($product->exists) {
            if (!$product->relationLoaded('shippingPackageProfiles')) {
                $product->load('shippingPackageProfiles');
            }
            $profiles = $product->shippingPackageProfiles;
        } else {
            $profiles = collect();
        }

        $activeProfiles = $profiles->filter(function ($p) {
            return (bool) ($p->is_active ?? true);
        })->values();

        // Check active packaging rows for carton count, carton dimensions, and optional profile gross weight.
        $hasValidCartonCount = false;
        $hasValidDimensions = false;
        $hasPositiveProfileWeight = false;
        $resolvedCartonCount = null;
        $firstActiveProfile = $activeProfiles->first();

        foreach ($activeProfiles as $profile) {
            $cartonCountRaw = $profile->carton_count ?? null;
            $cartonCountValid = $cartonCountRaw !== null
                && is_numeric($cartonCountRaw)
                && (float) $cartonCountRaw === (float) (int) $cartonCountRaw
                && (int) $cartonCountRaw >= 1;

            $length = $profile->carton_length ?? null;
            $width = $profile->carton_width ?? null;
            $height = $profile->carton_height ?? null;
            $dimsValid = is_numeric($length) && (float) $length > 0
                && is_numeric($width) && (float) $width > 0
                && is_numeric($height) && (float) $height > 0;

            $grossWeight = $profile->gross_weight ?? null;
            $profileWeightValid = is_numeric($grossWeight) && (float) $grossWeight > 0;

            if ($cartonCountValid && !$hasValidCartonCount) {
                $hasValidCartonCount = true;
                $resolvedCartonCount = (int) $cartonCountRaw;
            }
            if ($dimsValid) {
                $hasValidDimensions = true;
            }
            if ($profileWeightValid) {
                $hasPositiveProfileWeight = true;
            }
        }

        $hasPositiveUnitWeight = ($unitWeightKg !== null && is_finite($unitWeightKg) && $unitWeightKg > 0)
            || ($weightGrams !== null && $weightGrams > 0);

        // Guard against explicitly negative or zero weight values even if another source exists
        $explicitInvalidUnitWeight = $unitWeightKg !== null && $unitWeightKg <= 0;
        $explicitInvalidGrams = $weightGrams !== null && $weightGrams <= 0;

        $hasValidWeight = ($hasPositiveUnitWeight || $hasPositiveProfileWeight)
            && !$explicitInvalidUnitWeight
            && !$explicitInvalidGrams;

        $errors = [];
        $missingFields = [];

        if ($activeProfiles->isEmpty()) {
            $missingFields[] = 'carton_count';
            $missingFields[] = 'carton_dimensions';
            $errors['carton_count'] = ['Carton count is required and must be a positive whole number (at least 1 carton).'];
            $errors['carton_length'] = ['Carton length must be greater than 0.'];
            $errors['carton_width'] = ['Carton width must be greater than 0.'];
            $errors['carton_height'] = ['Carton height must be greater than 0.'];
        } else {
            if (!$hasValidCartonCount) {
                $missingFields[] = 'carton_count';
                $errors['carton_count'] = ['Carton count must be a positive integer of at least 1.'];
            }
            if (!$hasValidDimensions) {
                $length = $firstActiveProfile->carton_length ?? null;
                $width = $firstActiveProfile->carton_width ?? null;
                $height = $firstActiveProfile->carton_height ?? null;

                if (!is_numeric($length) || (float) $length <= 0) {
                    $missingFields[] = 'carton_length';
                    $errors['carton_length'] = ['Carton length must be a positive number greater than 0.'];
                }
                if (!is_numeric($width) || (float) $width <= 0) {
                    $missingFields[] = 'carton_width';
                    $errors['carton_width'] = ['Carton width must be a positive number greater than 0.'];
                }
                if (!is_numeric($height) || (float) $height <= 0) {
                    $missingFields[] = 'carton_height';
                    $errors['carton_height'] = ['Carton height must be a positive number greater than 0.'];
                }
                $missingFields[] = 'carton_dimensions';
            }

            // Enforce per-profile physical Net Weight <= Gross Weight constraint across all active profiles
            foreach ($activeProfiles as $idx => $prof) {
                $hasNet = isset($prof->net_weight) && $prof->net_weight !== '' && $prof->net_weight !== null;
                if (!$hasNet || !is_numeric($prof->net_weight)) {
                    continue;
                }
                $netWt = (float) $prof->net_weight;
                $hasGross = isset($prof->gross_weight) && $prof->gross_weight !== '' && $prof->gross_weight !== null && is_numeric($prof->gross_weight);
                $grossWt = $hasGross ? (float) $prof->gross_weight : null;
                $rowNum = $idx + 1;
                if ($netWt <= 0) {
                    $missingFields[] = 'shipping_weight';
                    $msg = "Package profile #{$rowNum}: Net weight must be greater than 0 if provided";
                    $errors["packaging_profiles.{$idx}.net_weight"] = [$msg];
                    $errors['shipping_weight'] = [$msg];
                } elseif ($grossWt !== null && $grossWt > 0 && $netWt > $grossWt) {
                    $missingFields[] = 'shipping_weight';
                    $msg = "Package profile #{$rowNum}: Net weight ({$netWt}) cannot exceed gross weight ({$grossWt})";
                    $errors["packaging_profiles.{$idx}.net_weight"] = [$msg];
                    $errors["packaging_profiles.{$idx}.gross_weight"] = [$msg];
                    $errors['shipping_weight'] = [$msg];
                }
            }
        }

        if (!$hasValidWeight) {
            $missingFields[] = 'shipping_weight';
            $weightMsg = $explicitInvalidUnitWeight || $explicitInvalidGrams
                ? 'Carton gross weight must be strictly greater than 0 kg.'
                : 'A valid positive Gross Weight per Carton (> 0 kg) is required before publishing.';
            $errors['shipping_weight'] = [$weightMsg];
        }

        $pricingEval = app(ProductShippingPricingService::class)
            ->evaluateProductDefaults($product, $incomingProductData, $incomingCountryRates);

        $missingFields = array_values(array_unique($missingFields));
        $valid = empty($errors);

        $message = self::PUBLISH_BLOCKED_SUMMARY;
        if (!$valid) {
            $readable = [];
            if (in_array('carton_count', $missingFields, true)) {
                $readable[] = 'carton count (>= 1)';
            }
            if (in_array('shipping_weight', $missingFields, true)) {
                $readable[] = 'positive carton weight (> 0 kg)';
            }
            if (
                in_array('carton_dimensions', $missingFields, true)
                || in_array('carton_length', $missingFields, true)
                || in_array('carton_width', $missingFields, true)
                || in_array('carton_height', $missingFields, true)
            ) {
                $readable[] = 'master carton dimensions (L x W x H > 0)';
            }
            $message = 'Product cannot be published. Please configure ' . implode(', ', $readable) . ' before publishing.';
        }

        return [
            'valid' => $valid,
            'missing_fields' => $missingFields,
            'errors' => $errors,
            'message' => $message,
            'summary' => [
                'has_weight' => $hasValidWeight,
                'has_carton_count' => $hasValidCartonCount,
                'has_dimensions' => $hasValidDimensions,
                'has_shipping_pricing' => true,
                'has_door_to_door_pricing' => (bool) ($pricingEval['has_door_to_door_pricing'] ?? false),
                'has_door_to_door_default' => $pricingEval['door_to_door_default_usd'] !== null,
                'has_sea_cargo_pricing' => (bool) ($pricingEval['has_sea_cargo_pricing'] ?? false),
                'has_sea_cargo_default' => ($pricingEval['sea_cargo_default_usd'] ?? null) !== null,
                'has_fob_default' => false,
                'has_country_door_override' => (bool) ($pricingEval['has_country_door_override'] ?? false),
                'has_country_sea_cargo_override' => (bool) ($pricingEval['has_country_sea_cargo_override'] ?? false),
                'has_country_fob_override' => false,
                'door_to_door_default_usd' => $pricingEval['door_to_door_default_usd'],
                'sea_cargo_default_usd' => $pricingEval['sea_cargo_default_usd'] ?? null,
                'fob_default_usd' => null,
                'carton_count' => $resolvedCartonCount,
                'unit_weight_kg' => $unitWeightKg,
            ],
        ];
    }

    /**
     * Evaluate full publish readiness across prioritized product, packaging,
     * pricing/MOQ, and authoritative available-to-sell inventory vs MOQ checks.
     *
     * Priority order:
     *   1. Missing mandatory product information
     *   2. Missing mandatory packaging
     *   3. Missing customer pricing or valid MOQ configuration
     *   4. Available-to-sell stock below configured MOQ
     *   5. Conflicting availability states (e.g. Pre-Order + Sold Out)
     *
     * Note: Missing Door-to-Door shipping rate NEVER blocks publishing because
     * FOB is always available.
     *
     * @param  Product  $product
     * @param  array|null  $incomingProductData
     * @param  array|null  $incomingProfiles
     * @param  array|null  $incomingCountryRates
     * @param  array|null  $incomingVariants
     * @param  array|null  $incomingPricingTiers
     * @param  int|null  $explicitProspectiveStock  Authoritative override (e.g. initial creation stock)
     */
    public function evaluatePublishReadiness(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingProfiles = null,
        ?array $incomingCountryRates = null,
        ?array $incomingVariants = null,
        ?array $incomingPricingTiers = null,
        ?int $explicitProspectiveStock = null
    ): array {
        $packaging = $this->evaluate($product, $incomingProductData, $incomingProfiles, $incomingCountryRates);

        $errors = [];
        $missingFields = [];
        $blockers = [];

        // 1. Mandatory product information
        $productIdVal = trim((string) ($incomingProductData['product_id'] ?? $product->product_id ?? ''));
        $nameVal = trim((string) ($incomingProductData['name'] ?? $product->name ?? ''));
        $infoMissing = [];
        if ($productIdVal === '') {
            $infoMissing[] = 'product_id';
            $errors['product_id'] = ['Product ID is required before publishing.'];
        }
        if ($nameVal === '' || mb_strlen($nameVal) < 3) {
            $infoMissing[] = 'name';
            $errors['name'] = ['Product name (at least 3 characters) is required before publishing.'];
        }
        if (!empty($infoMissing)) {
            $missingFields = array_merge($missingFields, $infoMissing);
            $blockers[] = [
                'code' => 'missing_product_info',
                'severity' => 'error',
                'label' => 'Missing Info',
                'message' => 'Product ID and valid Product Name are required before publishing.',
            ];
        }

        // 2. Mandatory packaging configuration
        if (!$packaging['valid']) {
            $missingFields = array_merge($missingFields, $packaging['missing_fields']);
            $errors = array_merge($errors, $packaging['errors']);
            $blockers[] = [
                'code' => 'missing_packaging',
                'severity' => 'error',
                'label' => 'Missing Packaging',
                'message' => $packaging['message'],
            ];
        }

        // 3. Pricing & MOQ configuration (+ Pre-Order required date)
        $moqRaw = $incomingProductData !== null && array_key_exists('moq', $incomingProductData)
            ? $incomingProductData['moq']
            : $product->moq;
        $effectiveMoq = is_numeric($moqRaw) ? (int) $moqRaw : 0;

        $wholesaleRaw = $incomingProductData !== null && array_key_exists('wholesale_price', $incomingProductData)
            ? $incomingProductData['wholesale_price']
            : $product->wholesale_price;
        $wholesaleVal = is_numeric($wholesaleRaw) ? (float) $wholesaleRaw : 0.0;

        $tiers = $incomingPricingTiers !== null
            ? collect($incomingPricingTiers)
            : ($product->exists
                ? ($product->relationLoaded('pricingTiers') ? $product->pricingTiers : $product->pricingTiers()->get())
                : collect());

        $hasPositiveTierPrice = $tiers->contains(function ($tier) {
            $price = is_array($tier) ? ($tier['unit_price'] ?? null) : ($tier->unit_price ?? null);
            return is_numeric($price) && (float) $price > 0;
        });

        $pricingMissing = [];
        if ($wholesaleVal <= 0 && !$hasPositiveTierPrice) {
            $pricingMissing[] = 'standard_price';
            $errors['wholesale_price'] = ['Standard unit price must be greater than $0.00 to publish.'];
        }
        if ($effectiveMoq < 1) {
            $pricingMissing[] = 'moq';
            $errors['moq'] = ['Minimum order quantity (MOQ) must be at least 1 piece to publish.'];
        }

        $isPreorder = $incomingProductData !== null && array_key_exists('is_preorder', $incomingProductData)
            ? (bool) $incomingProductData['is_preorder']
            : (bool) $product->is_preorder;
        $isSoldOut = $incomingProductData !== null && array_key_exists('is_sold_out', $incomingProductData)
            ? (bool) $incomingProductData['is_sold_out']
            : (bool) $product->is_sold_out;
        $estDelivery = $incomingProductData !== null && array_key_exists('estimated_delivery_date', $incomingProductData)
            ? $incomingProductData['estimated_delivery_date']
            : $product->estimated_delivery_date;

        if ($isPreorder && empty($estDelivery)) {
            $pricingMissing[] = 'estimated_delivery_date';
            $errors['estimated_delivery_date'] = ['Estimated delivery date is required when publishing a Pre-Order product.'];
        }

        if (!empty($pricingMissing)) {
            $missingFields = array_merge($missingFields, $pricingMissing);
            $firstPricingError = $errors[$pricingMissing[0]][0]
                ?? $errors['wholesale_price'][0]
                ?? 'Valid customer unit pricing and MOQ (>= 1) are required before publishing.';
            $blockers[] = [
                'code' => 'missing_pricing_or_moq',
                'severity' => 'error',
                'label' => 'Pricing / MOQ Required',
                'message' => $firstPricingError,
            ];
        }

        // 4. Authoritative available-to-sell inventory vs configured MOQ
        $availableStock = $this->resolveAuthoritativeAvailableStock(
            $product,
            $incomingProductData,
            $incomingVariants,
            $explicitProspectiveStock
        );

        $isBelowMoq = $effectiveMoq >= 1 && $availableStock < $effectiveMoq;
        $belowMoqMessage = null;
        if ($isBelowMoq) {
            $belowMoqMessage = "Cannot publish this product: available stock ({$availableStock} pcs) is below the minimum order quantity ({$effectiveMoq} pcs).";
            $missingFields[] = 'available_stock';
            $errors['stock'] = [$belowMoqMessage];
            $errors['available_stock'] = [$belowMoqMessage];
            if (!isset($errors['moq'])) {
                $errors['moq'] = [$belowMoqMessage];
            }
            $blockers[] = [
                'code' => 'below_moq',
                'severity' => 'warning',
                'label' => 'BELOW MOQ',
                'message' => $belowMoqMessage,
            ];
        }

        // 5. Other availability / configuration blockers
        if ($isPreorder && $isSoldOut) {
            $missingFields[] = 'is_sold_out';
            $conflictMsg = 'A product cannot be marked as both Pre-Order and Sold Out. Please choose either Pre-Order or Sold Out.';
            $errors['is_sold_out'] = [$conflictMsg];
            $blockers[] = [
                'code' => 'conflicting_availability',
                'severity' => 'error',
                'label' => 'Availability Conflict',
                'message' => $conflictMsg,
            ];
        }

        $missingFields = array_values(array_unique($missingFields));
        $valid = empty($errors);
        $primaryBlocker = $blockers[0] ?? null;
        $message = $valid
            ? 'Ready to publish.'
            : ($primaryBlocker['message'] ?? self::PUBLISH_BLOCKED_SUMMARY);

        return [
            'valid' => $valid,
            'is_ready_to_publish' => $valid,
            'packaging_valid' => (bool) $packaging['valid'],
            'is_below_moq' => $isBelowMoq,
            'stock_meets_moq' => !$isBelowMoq,
            'available_stock' => $availableStock,
            'moq' => $effectiveMoq,
            'missing_fields' => $missingFields,
            'blockers' => $blockers,
            'primary_blocker' => $primaryBlocker,
            'errors' => $errors,
            'message' => $message,
            'summary' => array_merge($packaging['summary'], [
                'is_below_moq' => $isBelowMoq,
                'stock_meets_moq' => !$isBelowMoq,
                'available_stock' => $availableStock,
                'moq' => $effectiveMoq,
            ]),
        ];
    }

    /**
     * Resolve authoritative available-to-sell inventory for publish checks.
     * Never trusts stale `products.stock` on existing products that track inventory records.
     */
    private function resolveAuthoritativeAvailableStock(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingVariants = null,
        ?int $explicitProspectiveStock = null
    ): int {
        if ($explicitProspectiveStock !== null) {
            return max(0, $explicitProspectiveStock);
        }

        if (!$product->exists) {
            if (is_array($incomingVariants) && count($incomingVariants) > 0) {
                $sum = 0;
                foreach ($incomingVariants as $variant) {
                    $qty = is_array($variant) ? ($variant['stock'] ?? 0) : ($variant->stock ?? 0);
                    $sum += max(0, (int) $qty);
                }
                return $sum;
            }

            if ($incomingProductData !== null) {
                if (array_key_exists('initial_stock', $incomingProductData) && $incomingProductData['initial_stock'] !== null) {
                    return max(0, (int) $incomingProductData['initial_stock']);
                }
                if (array_key_exists('stock', $incomingProductData) && $incomingProductData['stock'] !== null) {
                    return max(0, (int) $incomingProductData['stock']);
                }
            }

            return 0;
        }

        return max(0, (int) $product->getTotalAvailableStock());
    }

    /**
     * Quick boolean check for existing persisted product publish readiness.
     */
    public function isComplete(Product $product): bool
    {
        return $this->evaluate($product)['valid'];
    }

    /**
     * Throw Laravel ValidationException if product does not meet packaging requirements.
     */
    public function ensurePackagingValid(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingProfiles = null,
        ?array $incomingCountryRates = null
    ): void {
        $result = $this->evaluate($product, $incomingProductData, $incomingProfiles, $incomingCountryRates);
        if (!$result['valid']) {
            throw ValidationException::withMessages(array_merge(
                $result['errors'],
                ['status' => [$result['message']]]
            ));
        }
    }

    /**
     * Throw Laravel ValidationException if product does not meet full publish requirements
     * (mandatory info, packaging, pricing/MOQ, and available stock >= MOQ).
     */
    public function ensureCanPublish(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingProfiles = null,
        ?array $incomingCountryRates = null,
        ?array $incomingVariants = null,
        ?array $incomingPricingTiers = null,
        ?int $explicitProspectiveStock = null
    ): void {
        $result = $this->evaluatePublishReadiness(
            $product,
            $incomingProductData,
            $incomingProfiles,
            $incomingCountryRates,
            $incomingVariants,
            $incomingPricingTiers,
            $explicitProspectiveStock
        );
        if (!$result['valid']) {
            throw ValidationException::withMessages(array_merge(
                $result['errors'],
                ['status' => [$result['message']]]
            ));
        }
    }
}
