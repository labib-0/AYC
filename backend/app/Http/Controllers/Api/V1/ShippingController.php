<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\SystemSetting;
use App\Services\Audit\ActivityLogger;
use App\Services\Shipping\PackageCalculatorService;
use App\Services\Shipping\ShippingManagerService;
use App\Services\Shipping\WeightBasedShippingService;
use App\Services\Tax\TaxCalculationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Validator;

class ShippingController extends Controller
{
    protected ShippingManagerService $shippingManager;
    protected WeightBasedShippingService $weightShipping;

    public function __construct(
        ShippingManagerService $shippingManager,
        WeightBasedShippingService $weightShipping
    ) {
        $this->shippingManager = $shippingManager;
        $this->weightShipping = $weightShipping;
    }

    /**
     * GET /api/v1/shipping/settings
     * GET /api/v1/admin/settings/shipping
     * Returns global shipping rate (USD/kg), weight shipping enablement, and Aramex courier toggle.
     */
    public function settings(): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => $this->buildSettingsPayload(),
        ]);
    }

    /**
     * PATCH/POST /api/v1/admin/settings/shipping
     * Admin endpoint to update weight-based shipping rate (USD/kg), toggle, and Aramex carrier status.
     * Changing global rates affects future calculations only and never alters historical orders.
     */
    public function updateSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'aramex_enabled' => ['sometimes', 'boolean'],
            'is_aramex_enabled' => ['sometimes', 'boolean'],
            'shipping_rate_per_kg_usd' => ['sometimes', 'numeric', 'min:0', 'max:10000'],
            'weight_shipping_enabled' => ['sometimes', 'boolean'],
            'default_carton_length_cm' => ['sometimes', 'numeric', 'gt:0', 'max:10000'],
            'default_carton_width_cm' => ['sometimes', 'numeric', 'gt:0', 'max:10000'],
            'default_carton_height_cm' => ['sometimes', 'numeric', 'gt:0', 'max:10000'],
            'default_carton_dimension_unit' => ['sometimes', 'string', 'in:cm,in'],
        ]);

        $before = $this->buildSettingsPayload();

        if ($request->hasAny(['aramex_enabled', 'is_aramex_enabled'])) {
            $enabled = $request->has('is_aramex_enabled')
                ? $request->boolean('is_aramex_enabled')
                : $request->boolean('aramex_enabled');

            SystemSetting::set('aramex_enabled', $enabled, 'boolean', 'shipping');
        }

        if (array_key_exists('shipping_rate_per_kg_usd', $validated)) {
            $formattedRate = number_format(round((float) $validated['shipping_rate_per_kg_usd'], 2), 2, '.', '');
            SystemSetting::set('shipping_rate_per_kg_usd', $formattedRate, 'float', 'shipping');
        }

        if ($request->has('weight_shipping_enabled')) {
            SystemSetting::set(
                'weight_shipping_enabled',
                $request->boolean('weight_shipping_enabled'),
                'boolean',
                'shipping'
            );
        }

        if (array_key_exists('default_carton_length_cm', $validated)) {
            SystemSetting::set(
                'default_carton_length_cm',
                number_format(round((float) $validated['default_carton_length_cm'], 2), 2, '.', ''),
                'float',
                'shipping'
            );
        }

        if (array_key_exists('default_carton_width_cm', $validated)) {
            SystemSetting::set(
                'default_carton_width_cm',
                number_format(round((float) $validated['default_carton_width_cm'], 2), 2, '.', ''),
                'float',
                'shipping'
            );
        }

        if (array_key_exists('default_carton_height_cm', $validated)) {
            SystemSetting::set(
                'default_carton_height_cm',
                number_format(round((float) $validated['default_carton_height_cm'], 2), 2, '.', ''),
                'float',
                'shipping'
            );
        }

        if (array_key_exists('default_carton_dimension_unit', $validated)) {
            SystemSetting::set(
                'default_carton_dimension_unit',
                strtolower(trim((string) $validated['default_carton_dimension_unit'])),
                'string',
                'shipping'
            );
        }

        Cache::forget('site_settings_public');

        $after = $this->buildSettingsPayload();

        ActivityLogger::log('shipping.settings_updated', null, [
            'before' => $before,
            'after' => $after,
            'note' => 'Updated global shipping settings (historical orders remain unchanged).',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Shipping settings updated successfully.',
            'data' => $after,
        ]);
    }

    /**
     * POST /api/v1/admin/settings/shipping/preview
     * Live shipping calculation preview sandbox for admin Settings UI.
     */
    public function previewQuote(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'weight_kg' => ['required', 'numeric', 'min:0.0001', 'max:100000'],
            'rate_per_kg_usd' => ['nullable', 'numeric', 'min:0', 'max:10000'],
            'quantity' => ['nullable', 'integer', 'min:1'],
            'goods_value' => ['nullable', 'numeric', 'min:0'],
        ]);

        $ratePerKg = array_key_exists('rate_per_kg_usd', $validated) && $validated['rate_per_kg_usd'] !== null
            ? round((float) $validated['rate_per_kg_usd'], 2)
            : SystemSetting::getShippingRatePerKgUsd();
        $weightKg = round((float) $validated['weight_kg'], 6);
        $shippingCost = round($weightKg * $ratePerKg, 2);
        $qty = isset($validated['quantity']) ? (int) $validated['quantity'] : null;
        $goodsValue = isset($validated['goods_value']) ? round((float) $validated['goods_value'], 2) : null;

        $totalPayable = $goodsValue !== null ? round($goodsValue + $shippingCost, 2) : null;

        return response()->json([
            'success' => true,
            'data' => [
                'weight_kg' => $weightKg,
                'rate_per_kg_usd' => $ratePerKg,
                'shipping_cost' => $shippingCost,
                'quantity' => $qty,
                'shipping_per_piece' => $qty ? round($shippingCost / $qty, 2) : null,
                'goods_value' => $goodsValue,
                'total_payable' => $totalPayable,
                'effective_unit_price_with_shipping' => ($qty && $totalPayable !== null) ? round($totalPayable / $qty, 2) : null,
                'currency' => 'USD',
            ],
        ]);
    }

    /**
     * Calculate authoritative weight-based shipping & physical packaging quotes
     * POST /api/v1/shipping/quote
     */
    public function quote(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.pricing_mode' => ['nullable', 'string'],
            'country_code' => ['required', 'string', 'size:2'],
            'city' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'address1' => ['nullable', 'string', 'max:255'],
            'shipping_mode' => ['nullable', 'string', 'in:all,air,sea,weight_based,door_to_door,fob,discuss_directly'],
            'delivery_mode' => ['nullable', 'string', 'max:32'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid shipping quote request parameters.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $itemsInput = $request->input('items', []);
        $countryCode = strtoupper(trim($request->input('country_code')));
        $city = trim($request->input('city') ?: 'New York');
        $postalCode = trim($request->input('postal_code') ?: '10001');
        $address1 = trim($request->input('address1') ?: 'Destination Address');
        $shippingMode = $request->input('shipping_mode', 'all');
        $discountAmount = max(0.0, (float) $request->input('discount_amount', 0.0));

        // 1. Authoritative Physical Packaging, Weight & Goods Value Calculation
        $totalCartons = 0;
        $hasProfileCartons = false;
        $totalGrossWeight = 0.0;
        $hasAnyWeight = false;
        $totalNetWeight = 0.0;
        $hasAnyNetWeight = false;
        $totalCbm = 0.0;
        $hasProfileCbm = false;
        $totalQuantity = 0;
        $goodsValue = 0.0;
        $primaryDimensions = null;
        $itemBreakdowns = [];
        $weightLines = [];

        foreach ($itemsInput as $rawItem) {
            $productId = $rawItem['product_id'];
            $qty = (int) $rawItem['quantity'];
            $pricingMode = $rawItem['pricing_mode'] ?? null;
            $totalQuantity += $qty;

            $product = is_numeric($productId)
                ? Product::with(['shippingPackageProfiles', 'variants', 'pricingTiers'])->find((int) $productId)
                : null;

            if (! $product) {
                $product = Product::with(['shippingPackageProfiles', 'variants', 'pricingTiers'])
                    ->where('slug', $productId)
                    ->orWhere('sku', $productId)
                    ->first();
            }

            if (! $product) {
                return response()->json([
                    'success' => false,
                    'message' => "Product ID/slug '{$productId}' not found.",
                ], 404);
            }

            if ($pricingMode !== null && ($pricingError = $product->validatePricingModeSelection((string) $pricingMode, $qty)) !== null) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_PRICING_TIER',
                    'message' => $pricingError,
                    'errors' => [
                        'pricing_mode' => [$pricingError],
                    ],
                ], 422);
            }

            $unitPrice = $product->getUnitPriceForQuantity($qty, $pricingMode);
            $goodsValue += round($unitPrice * $qty, 2);

            $weightLines[] = [
                'product' => $product,
                'quantity' => $qty,
            ];

            // Authoritative profile specs (per carton * carton_count, normalized to kg — ZERO fabricated defaults)
            $specs = $product->calculateShipmentSpecsForQuantity($qty);
            $unitWeightResolved = $this->weightShipping->resolveProductUnitWeight($product, $qty);
            $lineWeightKg = $unitWeightResolved['is_available'] && $unitWeightResolved['unit_weight_exact'] !== null
                ? round((float) $unitWeightResolved['unit_weight_exact'] * $qty, 6)
                : null;

            $pkgSpecs = $this->weightShipping->calculateLinePackagingSpecs($product, $qty);
            if ($specs['status'] === 'available') {
                $hasProfileCartons = true;
                $totalCartons += (int) ($specs['carton_count'] ?? 1);
                $lineGrossKg = (float) ($specs['total_gross_weight_kg'] ?? 0.0);
                if ($lineGrossKg > 0) {
                    $totalGrossWeight += $lineGrossKg;
                    $hasAnyWeight = true;
                } elseif ($lineWeightKg !== null) {
                    $totalGrossWeight += $lineWeightKg;
                    $hasAnyWeight = true;
                }
                if (isset($specs['total_net_weight_kg']) && $specs['total_net_weight_kg'] !== null) {
                    $totalNetWeight += (float) $specs['total_net_weight_kg'];
                    $hasAnyNetWeight = true;
                }
                if ((float) ($specs['total_cbm'] ?? 0) > 0) {
                    $totalCbm += (float) $specs['total_cbm'];
                    $hasProfileCbm = true;
                }
                if ($primaryDimensions === null && isset($specs['carton_dimensions'])) {
                    $primaryDimensions = $specs['carton_dimensions'];
                }
            } elseif ($pkgSpecs['matched']) {
                $hasProfileCartons = true;
                $totalCartons += $pkgSpecs['carton_count'];
                $lineGrossKg = $unitWeightResolved['source'] === 'package_profile' && $pkgSpecs['gross_weight_kg'] > 0
                    ? $pkgSpecs['gross_weight_kg']
                    : ($lineWeightKg ?? $pkgSpecs['gross_weight_kg']);
                if ($lineGrossKg > 0) {
                    $totalGrossWeight += $lineGrossKg;
                    $hasAnyWeight = true;
                }
                if ($pkgSpecs['net_weight_kg'] !== null && $pkgSpecs['net_weight_kg'] > 0) {
                    $totalNetWeight += $pkgSpecs['net_weight_kg'];
                    $hasAnyNetWeight = true;
                }
                if ($pkgSpecs['cbm'] > 0) {
                    $totalCbm += $pkgSpecs['cbm'];
                    $hasProfileCbm = true;
                }
                if ($primaryDimensions === null && $pkgSpecs['dimensions'] !== null) {
                    $primaryDimensions = $pkgSpecs['dimensions'];
                }
            } elseif ($lineWeightKg !== null) {
                $totalGrossWeight += $lineWeightKg;
                $hasAnyWeight = true;
            }

            $itemBreakdowns[] = [
                'product_id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'quantity' => $qty,
                'unit_price' => $unitPrice,
                'line_total' => round($unitPrice * $qty, 2),
                'unit_weight_kg' => $unitWeightResolved['unit_weight_kg'],
                'line_weight_kg' => $lineWeightKg,
                'weight_source' => $unitWeightResolved['source'],
                'weight_available' => $unitWeightResolved['is_available'],
                'weight_error' => $unitWeightResolved['error'],
            ];
        }

        $taxCalc = app(TaxCalculationService::class)->calculate($goodsValue, $discountAmount);
        $weightBased = $this->weightShipping->buildShippingQuoteSummary(
            $weightLines,
            $goodsValue,
            $discountAmount,
            (float) ($taxCalc['tax_amount'] ?? 0.0)
        );

        $shipmentSpecs = [
            'package_quantity' => $totalQuantity,
            'carton_count' => $hasProfileCartons ? $totalCartons : null,
            'carton_dimensions' => $primaryDimensions,
            'gross_weight' => $hasAnyWeight ? round($totalGrossWeight, 6) : null,
            'net_weight' => $hasAnyNetWeight ? round($totalNetWeight, 6) : null,
            'weight_unit' => 'KG',
            'cbm' => $hasProfileCbm ? round($totalCbm, 4) : null,
            'total_cbm' => $hasProfileCbm ? round($totalCbm, 4) : null,
            'total_weight_kg' => $weightBased['total_weight_kg'],
        ];

        $destination = [
            'country_code' => $countryCode,
            'city' => $city,
            'postal_code' => $postalCode,
            'line1' => $address1,
            'state_or_province' => $city,
        ];

        $origin = $this->shippingManager->getOriginAddress();

        $quoteResult = [];
        if (in_array($shippingMode, ['all', 'air', 'sea'], true) && $hasAnyWeight) {
            // Prepare safe carrier specs for external Aramex/Akij APIs only when positive specs exist
            $carrierSpecs = array_merge($shipmentSpecs, [
                'carton_count' => $hasProfileCartons ? max(1, $totalCartons) : 1,
                'gross_weight' => max(0.01, round($totalGrossWeight, 2)),
                'net_weight' => $hasAnyNetWeight ? round($totalNetWeight, 2) : round($totalGrossWeight * 0.9, 2),
                'cbm' => $hasProfileCbm ? round($totalCbm, 4) : 0.001,
                'total_cbm' => $hasProfileCbm ? round($totalCbm, 4) : 0.001,
                'carton_dimensions' => $primaryDimensions ?? ['length' => 60.0, 'width' => 40.0, 'height' => 30.0, 'unit' => 'cm'],
            ]);

            $cacheFingerprint = md5(json_encode([
                'items' => $itemsInput,
                'dest' => $destination,
                'mode' => $shippingMode,
                'specs' => $carrierSpecs,
            ]));
            $cacheKey = "shipping_quote_{$cacheFingerprint}";

            $quoteResult = Cache::remember($cacheKey, 600, function () use ($destination, $carrierSpecs, $goodsValue, $shippingMode) {
                return $this->shippingManager->getQuotes($destination, $carrierSpecs, $goodsValue, $shippingMode);
            });
        }

        return response()->json([
            'success' => true,
            'origin' => [
                'name' => $origin['name'] ?? 'Ayaan Clothing Export Division',
                'company' => $origin['company_name'] ?? config('business.name', 'AYAAN CLOTHING'),
                'city' => $origin['city'] ?? 'Dhaka',
                'country_code' => $origin['country_code'] ?? 'BD',
            ],
            'destination' => $destination,
            'goods_value' => round($goodsValue, 2),
            'currency' => 'USD',
            'rate_per_kg_usd' => $weightBased['rate_per_kg_usd'],
            'weight_shipping_enabled' => $weightBased['enabled'],
            'total_weight_kg' => $weightBased['total_weight_kg'],
            'weight_based' => $weightBased,
            'shipment_specs' => $shipmentSpecs,
            'quotes' => $quoteResult,
            'items' => $itemBreakdowns,
        ]);
    }

    /**
     * Build canonical shipping settings payload.
     */
    private function buildSettingsPayload(): array
    {
        $aramexEnabled = SystemSetting::isAramexEnabled();
        $packagingDefaults = SystemSetting::getPackagingDefaults();

        return [
            'aramex_enabled' => $aramexEnabled,
            'is_aramex_enabled' => $aramexEnabled,
            'aramex_status' => $aramexEnabled ? 'enabled' : 'disabled',
            'shipping_rate_per_kg_usd' => SystemSetting::getShippingRatePerKgUsd(),
            'weight_shipping_enabled' => SystemSetting::isWeightShippingEnabled(),
            'default_carton_length_cm' => $packagingDefaults['default_carton_length_cm'],
            'default_carton_width_cm' => $packagingDefaults['default_carton_width_cm'],
            'default_carton_height_cm' => $packagingDefaults['default_carton_height_cm'],
            'default_carton_dimension_unit' => $packagingDefaults['default_carton_dimension_unit'],
            'packaging_defaults' => $packagingDefaults,
            'currency' => 'USD',
            'unit' => 'kg',
        ];
    }
}
