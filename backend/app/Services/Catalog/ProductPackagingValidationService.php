<?php

namespace App\Services\Catalog;

use App\Models\Product;
use App\Models\ProductShippingPackageProfile;
use App\Services\Shipping\ProductShippingPricingService;
use Illuminate\Validation\ValidationException;

/**
 * Authoritative validator for mandatory product packaging and per-piece shipping pricing configuration.
 *
 * Enforces the platform invariant that no product may enter or remain in
 * `published` status without:
 *   1. Positive carton count (>= 1 integer) on an active packaging specification.
 *   2. Valid positive packaging weight (carton profile gross_weight or legacy weight).
 *   3. Valid positive master carton dimensions (length > 0, width > 0, height > 0).
 *   4. Explicitly configured default Door-to-Door USD/piece shipping price (non-null >= 0).
 *   5. Explicitly configured default FOB USD/piece shipping price (non-null >= 0).
 */
class ProductPackagingValidationService
{
    public const PUBLISH_BLOCKED_SUMMARY = 'Product cannot be published. Please configure carton count, master carton dimensions, carton weight, and at least one usable shipping rate (Door-to-Door default, FOB default, or country override) before publishing.';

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

        if (! $pricingEval['valid']) {
            foreach ($pricingEval['missing_fields'] as $mf) {
                $missingFields[] = $mf;
            }
            foreach ($pricingEval['errors'] as $field => $msgs) {
                $errors[$field] = $msgs;
            }
        }

        $missingFields = array_values(array_unique($missingFields));
        $valid = empty($errors);

        $message = self::PUBLISH_BLOCKED_SUMMARY;
        if (!$valid) {
            $readable = [];
            if (in_array('shipping_pricing', $missingFields, true)) {
                $readable[] = 'at least one shipping method price (Default Door-to-Door, Default FOB, or country-specific shipping rate)';
            }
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
                'has_shipping_pricing' => (bool) ($pricingEval['has_usable_shipping'] ?? $pricingEval['valid']),
                'has_door_to_door_default' => $pricingEval['door_to_door_default_usd'] !== null,
                'has_fob_default' => $pricingEval['fob_default_usd'] !== null,
                'has_country_door_override' => (bool) ($pricingEval['has_country_door_override'] ?? false),
                'has_country_fob_override' => (bool) ($pricingEval['has_country_fob_override'] ?? false),
                'door_to_door_default_usd' => $pricingEval['door_to_door_default_usd'],
                'fob_default_usd' => $pricingEval['fob_default_usd'],
                'carton_count' => $resolvedCartonCount,
                'unit_weight_kg' => $unitWeightKg,
            ],
        ];
    }

    /**
     * Quick boolean check for existing persisted product.
     */
    public function isComplete(Product $product): bool
    {
        return $this->evaluate($product)['valid'];
    }

    /**
     * Throw Laravel ValidationException if product does not meet publish packaging requirements.
     */
    public function ensureCanPublish(
        Product $product,
        ?array $incomingProductData = null,
        ?array $incomingProfiles = null
    ): void {
        $result = $this->evaluate($product, $incomingProductData, $incomingProfiles);
        if (!$result['valid']) {
            throw ValidationException::withMessages(array_merge(
                $result['errors'],
                ['status' => [$result['message']]]
            ));
        }
    }
}
