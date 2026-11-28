<?php

namespace App\Services\Shipping;

use InvalidArgumentException;

class PackageCalculatorService
{
    /**
     * Standard dimensional unit conversion factors to meters (m)
     */
    public const DIMENSION_TO_METERS = [
        'cm' => 0.01,
        'm' => 1.0,
        'in' => 0.0254,
    ];

    /**
     * Valid dimension units
     */
    public const VALID_DIMENSION_UNITS = ['cm', 'in', 'm'];

    /**
     * Valid weight units
     */
    public const VALID_WEIGHT_UNITS = ['kg', 'lbs', 'g'];

    /**
     * Standard weight unit conversion factors to kilograms (kg)
     */
    public const WEIGHT_TO_KG = [
        'kg' => 1.0,
        'g' => 0.001,
        'lbs' => 0.45359237,
    ];

    /**
     * Validate and normalize a weight unit. Rejects unsupported or empty units.
     */
    public static function normalizeWeightUnit(?string $unit): string
    {
        if ($unit === null || trim($unit) === '') {
            throw new InvalidArgumentException("Invalid weight unit: empty. Allowed: kg, g, lbs");
        }

        $normalized = strtolower(trim($unit));
        if (! isset(self::WEIGHT_TO_KG[$normalized])) {
            throw new InvalidArgumentException("Invalid weight unit: '{$unit}'. Allowed: kg, g, lbs");
        }

        return $normalized;
    }

    /**
     * Convert a weight measurement into kilograms (kg) using exact unit conversion factors.
     */
    public static function convertWeightToKg(float $weight, string $unit = 'kg', int $precision = 6): float
    {
        if (! is_finite($weight) || $weight < 0) {
            throw new InvalidArgumentException("Weight must be a finite non-negative number.");
        }

        $normalized = self::normalizeWeightUnit($unit);
        $factor = self::WEIGHT_TO_KG[$normalized];

        return round($weight * $factor, $precision);
    }

    /**
     * Calculate single carton volume in Cubic Meters (CBM).
     */
    public static function calculateCartonCbm(
        float $length,
        float $width,
        float $height,
        string $unit = 'cm'
    ): float {
        $normalizedUnit = strtolower(trim($unit));
        if (!isset(self::DIMENSION_TO_METERS[$normalizedUnit])) {
            throw new InvalidArgumentException("Invalid dimension unit: '{$unit}'. Allowed: cm, in, m");
        }

        if ($length <= 0 || $width <= 0 || $height <= 0) {
            throw new InvalidArgumentException("Carton dimensions must be strictly positive numbers");
        }

        $factor = self::DIMENSION_TO_METERS[$normalizedUnit];
        $lengthMeters = $length * $factor;
        $widthMeters = $width * $factor;
        $heightMeters = $height * $factor;

        return round($lengthMeters * $widthMeters * $heightMeters, 6);
    }

    /**
     * Calculate total shipment volume in CBM across all cartons.
     * Example: 3 cartons of 60 x 40 x 30 cm = 0.60 * 0.40 * 0.30 * 3 = 0.216 CBM
     */
    public static function calculateTotalCbm(
        float $length,
        float $width,
        float $height,
        int $cartonCount,
        string $unit = 'cm'
    ): float {
        if ($cartonCount < 1) {
            throw new InvalidArgumentException("Carton count must be at least 1");
        }

        $cartonCbm = self::calculateCartonCbm($length, $width, $height, $unit);
        return round($cartonCbm * $cartonCount, 4);
    }

    /**
     * Validate an array of package profiles for consistency, bounds, and duplicates/overlaps.
     *
     * @param  array<int, array<string, mixed>>  $profiles
     * @param  bool  $allowNullGrossWeight  When true, gross_weight may be null/omitted (e.g. when product unit_weight_kg supplies weight),
     *                                      though any explicitly supplied numeric gross_weight must still be > 0.
     */
    public static function validateProfilesList(array $profiles, bool $allowNullGrossWeight = false): void
    {
        $result = self::collectProfileErrors($profiles, $allowNullGrossWeight);
        if (!$result['valid'] && !empty($result['message'])) {
            throw new InvalidArgumentException($result['message']);
        }
    }

    /**
     * Evaluate every package profile independently and return structured field errors
     * (including exact per-profile keys such as packaging_profiles.0.net_weight / gross_weight).
     *
     * @param  array<int, array<string, mixed>|object>  $profiles
     * @return array{
     *   valid: bool,
     *   message: ?string,
     *   profile_index: ?int,
     *   profile_number: ?int,
     *   errors: array<string, array<int, string>>
     * }
     */
    public static function collectProfileErrors(array $profiles, bool $allowNullGrossWeight = false): array
    {
        $seenExactQuantities = [];
        $ranges = [];
        $errors = [];
        $firstMessage = null;
        $firstProfileIndex = null;
        $firstProfileNumber = null;

        $recordError = function (
            string $message,
            int $index,
            int $rowNum,
            array $fieldKeys
        ) use (&$errors, &$firstMessage, &$firstProfileIndex, &$firstProfileNumber): void {
            if ($firstMessage === null) {
                $firstMessage = $message;
                $firstProfileIndex = $index;
                $firstProfileNumber = $rowNum;
            }
            foreach ($fieldKeys as $key) {
                if (!isset($errors[$key])) {
                    $errors[$key] = [];
                }
                if (!in_array($message, $errors[$key], true)) {
                    $errors[$key][] = $message;
                }
            }
        };

        foreach (array_values($profiles) as $index => $rawProfile) {
            $profile = is_object($rawProfile) ? (array) $rawProfile : (array) $rawProfile;
            $rowNum = $index + 1;

            $qtyMin = (int) ($profile['package_quantity'] ?? $profile['min_quantity'] ?? 0);
            $qtyMax = isset($profile['quantity_max']) && $profile['quantity_max'] !== null && $profile['quantity_max'] !== ''
                ? (int) $profile['quantity_max']
                : null;
            $rawCartonCount = $profile['carton_count'] ?? 1;
            if (!is_numeric($rawCartonCount) || (float) $rawCartonCount !== (float) (int) $rawCartonCount || (int) $rawCartonCount < 1) {
                $recordError(
                    "Package profile #{$rowNum}: Carton count must be a positive integer of at least 1",
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.carton_count", 'carton_count']
                );
                $cartonCount = 1;
            } else {
                $cartonCount = (int) $rawCartonCount;
            }

            $length = (float) ($profile['carton_length'] ?? 0);
            $width = (float) ($profile['carton_width'] ?? 0);
            $height = (float) ($profile['carton_height'] ?? 0);
            $dimUnit = strtolower(trim((string) ($profile['dimension_unit'] ?? 'cm')));

            $hasGrossWeightValue = array_key_exists('gross_weight', $profile)
                && $profile['gross_weight'] !== null
                && $profile['gross_weight'] !== '';
            $grossWeight = $hasGrossWeightValue && is_numeric($profile['gross_weight'])
                ? (float) $profile['gross_weight']
                : ($hasGrossWeightValue ? -1.0 : null);

            $hasNetWeightValue = array_key_exists('net_weight', $profile)
                && $profile['net_weight'] !== null
                && $profile['net_weight'] !== '';
            $netWeight = $hasNetWeightValue && is_numeric($profile['net_weight'])
                ? (float) $profile['net_weight']
                : ($hasNetWeightValue ? -1.0 : null);

            $weightUnitRaw = trim((string) ($profile['weight_unit'] ?? 'kg'));
            $weightUnit = strtolower($weightUnitRaw !== '' ? $weightUnitRaw : 'kg');

            if ($qtyMin <= 0) {
                $recordError(
                    "Package profile #{$rowNum}: Quantity must be greater than 0",
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.package_quantity"]
                );
            }

            if ($qtyMax !== null && $qtyMax < $qtyMin) {
                $recordError(
                    "Package profile #{$rowNum}: Maximum quantity ({$qtyMax}) cannot be less than minimum quantity ({$qtyMin})",
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.quantity_max"]
                );
            }

            if ($cartonCount > $qtyMin && $qtyMin > 0) {
                $recordError(
                    "Package profile #{$rowNum}: Carton count ({$cartonCount}) cannot exceed package quantity ({$qtyMin})",
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.carton_count", 'carton_count']
                );
            }

            if ($length <= 0 || $width <= 0 || $height <= 0) {
                $dimKeys = ["packaging_profiles.{$index}.carton_dimensions", 'carton_dimensions'];
                if ($length <= 0) {
                    $dimKeys[] = "packaging_profiles.{$index}.carton_length";
                    $dimKeys[] = 'carton_length';
                }
                if ($width <= 0) {
                    $dimKeys[] = "packaging_profiles.{$index}.carton_width";
                    $dimKeys[] = 'carton_width';
                }
                if ($height <= 0) {
                    $dimKeys[] = "packaging_profiles.{$index}.carton_height";
                    $dimKeys[] = 'carton_height';
                }
                $recordError(
                    "Package profile #{$rowNum}: Carton length, width, and height must be greater than 0",
                    $index,
                    $rowNum,
                    $dimKeys
                );
            }

            if (!in_array($dimUnit, self::VALID_DIMENSION_UNITS, true)) {
                $recordError(
                    "Package profile #{$rowNum}: Invalid dimension unit '{$dimUnit}'. Allowed: " . implode(', ', self::VALID_DIMENSION_UNITS),
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.dimension_unit", 'carton_dimensions']
                );
            }

            if (!$hasGrossWeightValue) {
                if (!$allowNullGrossWeight) {
                    $recordError(
                        "Package profile #{$rowNum}: Gross weight must be greater than 0",
                        $index,
                        $rowNum,
                        ["packaging_profiles.{$index}.gross_weight", 'shipping_weight']
                    );
                }
            } elseif ($grossWeight === null || $grossWeight <= 0) {
                $recordError(
                    "Package profile #{$rowNum}: Gross weight must be greater than 0",
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.gross_weight", 'shipping_weight']
                );
            }

            if ($hasNetWeightValue) {
                if ($netWeight === null || $netWeight <= 0) {
                    $recordError(
                        "Package profile #{$rowNum}: Net weight must be greater than 0 if provided",
                        $index,
                        $rowNum,
                        ["packaging_profiles.{$index}.net_weight", 'shipping_weight']
                    );
                } elseif ($grossWeight !== null && $grossWeight > 0 && $netWeight > $grossWeight) {
                    $recordError(
                        "Package profile #{$rowNum}: Net weight ({$netWeight}) cannot exceed gross weight ({$grossWeight})",
                        $index,
                        $rowNum,
                        [
                            "packaging_profiles.{$index}.net_weight",
                            "packaging_profiles.{$index}.gross_weight",
                            'shipping_weight',
                        ]
                    );
                } elseif (!$hasGrossWeightValue || $grossWeight === null || $grossWeight <= 0) {
                    $recordError(
                        "Package profile #{$rowNum}: Gross weight ({$weightUnit}) must be greater than or equal to net weight ({$netWeight} {$weightUnit})",
                        $index,
                        $rowNum,
                        [
                            "packaging_profiles.{$index}.gross_weight",
                            "packaging_profiles.{$index}.net_weight",
                            'shipping_weight',
                        ]
                    );
                }
            }

            if (!in_array($weightUnit, self::VALID_WEIGHT_UNITS, true)) {
                $recordError(
                    "Package profile #{$rowNum}: Invalid weight unit '{$weightUnit}'. Allowed: " . implode(', ', self::VALID_WEIGHT_UNITS),
                    $index,
                    $rowNum,
                    ["packaging_profiles.{$index}.weight_unit", 'shipping_weight']
                );
            }

            // Duplicate exact quantity check
            if ($qtyMax === null && $qtyMin > 0) {
                if (in_array($qtyMin, $seenExactQuantities, true)) {
                    $recordError(
                        "Duplicate shipping package profile found for exact quantity {$qtyMin} pcs",
                        $index,
                        $rowNum,
                        ["packaging_profiles.{$index}.package_quantity"]
                    );
                }
                $seenExactQuantities[] = $qtyMin;
            }

            // Range overlap check
            if ($qtyMin > 0) {
                $effectiveMax = $qtyMax ?? $qtyMin;
                foreach ($ranges as [$existingMin, $existingMax, $existingRow]) {
                    if ($qtyMin <= $existingMax && $effectiveMax >= $existingMin) {
                        $recordError(
                            "Package profile #{$rowNum} [{$qtyMin}-{$effectiveMax}] overlaps with profile #{$existingRow} [{$existingMin}-{$existingMax}]",
                            $index,
                            $rowNum,
                            ["packaging_profiles.{$index}.package_quantity"]
                        );
                    }
                }
                $ranges[] = [$qtyMin, $effectiveMax, $rowNum];
            }
        }

        return [
            'valid' => $firstMessage === null,
            'message' => $firstMessage,
            'profile_index' => $firstProfileIndex,
            'profile_number' => $firstProfileNumber,
            'errors' => $errors,
        ];
    }
}
