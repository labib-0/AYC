<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\SystemSetting;
use App\Services\Audit\ActivityLogger;
use App\Services\Shipping\PackageCalculatorService;
use App\Services\Shipping\ProductShippingPricingService;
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
    protected ProductShippingPricingService $productShippingPricing;

    public function __construct(
        ShippingManagerService $shippingManager,
        WeightBasedShippingService $weightShipping,
        ProductShippingPricingService $productShippingPricing
    ) {
        $this->shippingManager = $shippingManager;
        $this->weightShipping = $weightShipping;
        $this->productShippingPricing = $productShippingPricing;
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
     * Calculate authoritative product-specific per-piece shipping quotes and physical packaging specs
     * POST /api/v1/shipping/quote
     */
    public function quote(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.pricing_mode' => ['nullable', 'string'],
            'country_code' => ['nullable', 'string', 'max:10'],
            'city' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'address1' => ['nullable', 'string', 'max:255'],
            'shipping_mode' => ['nullable', 'string', 'max:50'],
            'delivery_mode' => ['nullable', 'string', 'max:50'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid shipping quote request parameters.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $rawRequestedMode = $request->input('delivery_mode') ?? $request->input('shipping_mode');
        if ($rawRequestedMode !== null && trim((string) $rawRequestedMode) !== '' && !in_array(strtolower(trim((string) $rawRequestedMode)), ['all', 'per_piece_product'], true)) {
            $normalizedReq = $this->productShippingPricing->normalizeMethod((string) $rawRequestedMode);
            if ($normalizedReq === null) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_SHIPPING_METHOD',
                    'message' => 'Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are supported.',
                ], 422);
            }
        }

        $rawCountry = $request->input('country_code');
        $countryCode = null;
        if ($rawCountry !== null && trim((string) $rawCountry) !== '') {
            $countryCode = $this->productShippingPricing->normalizeCountryCode((string) $rawCountry);
            if ($countryCode === null || !isset(\App\Services\Documents\DocumentHelper::ISO_COUNTRY_NAMES[$countryCode])) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_SHIPPING_COUNTRY',
                    'message' => "Invalid shipping country code '{$rawCountry}'.",
                ], 422);
            }
        }

        $itemsInput = $request->input('items', []);
        $city = trim((string) ($request->input('city') ?: ''));
        $postalCode = trim((string) ($request->input('postal_code') ?: ''));
        $address1 = trim((string) ($request->input('address1') ?: ''));
        $discountAmount = max(0.0, (float) $request->input('discount_amount', 0.0));

        // 1. Authoritative Physical Packaging (logistics only) & Goods Value Calculation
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
        $pricingLines = [];

        foreach ($itemsInput as $rawItem) {
            $productId = $rawItem['product_id'];
            $qty = (int) $rawItem['quantity'];
            $pricingMode = $rawItem['pricing_mode'] ?? null;
            $totalQuantity += $qty;

            $product = is_numeric($productId)
                ? Product::with(['shippingPackageProfiles', 'shippingCountryRates', 'variants', 'pricingTiers'])->find((int) $productId)
                : null;

            if (! $product) {
                $product = Product::with(['shippingPackageProfiles', 'shippingCountryRates', 'variants', 'pricingTiers'])
                    ->where('slug', $productId)
                    ->orWhere('sku', $productId)
                    ->first();
            }

            if (! $product || $product->isScheduledDeletionDue()) {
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

            $pricingLines[] = [
                'product' => $product,
                'quantity' => $qty,
            ];

            $doorResolved = $this->productShippingPricing->resolveProductRate(
                $product,
                ProductShippingPricingService::MODE_DOOR_TO_DOOR,
                $countryCode
            );
            $seaResolved = $this->productShippingPricing->resolveProductRate(
                $product,
                ProductShippingPricingService::MODE_SEA_CARGO,
                $countryCode
            );
            $fobResolved = $this->productShippingPricing->resolveProductRate(
                $product,
                ProductShippingPricingService::MODE_FOB,
                $countryCode
            );

            // Physical packaging metadata only (carton weight / CBM do NOT multiply shipping price)
            $specs = $product->calculateShipmentSpecsForQuantity($qty);
            $pkgSpecs = $this->weightShipping->calculateLinePackagingSpecs($product, $qty);
            $unitWeightResolved = $this->weightShipping->resolveProductUnitWeight($product, $qty);
            $lineWeightKg = $unitWeightResolved['is_available'] && $unitWeightResolved['unit_weight_exact'] !== null
                ? round((float) $unitWeightResolved['unit_weight_exact'] * $qty, 6)
                : null;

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
                if ($pkgSpecs['gross_weight_kg'] > 0) {
                    $totalGrossWeight += $pkgSpecs['gross_weight_kg'];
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
                'door_to_door_rate_usd' => $doorResolved['rate_per_piece_usd'],
                'door_to_door_source' => $doorResolved['source'],
                'door_to_door_available' => $doorResolved['available'],
                'sea_cargo_rate_usd' => $seaResolved['rate_per_piece_usd'],
                'sea_cargo_source' => $seaResolved['source'],
                'sea_cargo_available' => $seaResolved['available'],
                'fob_rate_usd' => null,
                'fob_source' => 'fob_discuss_directly',
                'fob_available' => true,
                'unit_weight_kg' => $unitWeightResolved['unit_weight_kg'],
                'line_weight_kg' => $lineWeightKg,
            ];
        }

        $taxCalc = app(TaxCalculationService::class)->calculate($goodsValue, $discountAmount);
        $pricingSummary = $this->productShippingPricing->buildQuoteSummary(
            $pricingLines,
            $countryCode,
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
            'total_weight_kg' => $hasAnyWeight ? round($totalGrossWeight, 6) : null,
        ];

        $destination = [
            'country_code' => $countryCode,
            'city' => $city,
            'postal_code' => $postalCode,
            'line1' => $address1,
            'state_or_province' => $city,
        ];

        $origin = $this->shippingManager->getOriginAddress();

        $quotes = [];
        foreach (['door_to_door', 'sea_cargo', 'fob'] as $mKey) {
            $mData = $pricingSummary['modes'][$mKey] ?? null;
            if (! $mData) {
                continue;
            }
            $quotes[] = [
                'delivery_mode' => $mKey,
                'label' => $mData['label'] ?? ($mKey === 'fob' ? 'FOB' : ($mKey === 'sea_cargo' ? 'SEA CARGO' : 'DOOR TO DOOR')),
                'carrier' => $this->productShippingPricing->defaultCarrierLabel($mKey),
                'mode' => $mKey === 'fob' ? 'fob_discuss_directly' : 'per_piece',
                'amount' => $mData['shipping_cost'],
                'shipping_per_piece' => $mData['shipping_per_piece'],
                'total_payable' => $mData['total_payable'],
                'shipping_included_in_payable' => (bool) ($mData['shipping_included_in_payable'] ?? ($mKey !== 'fob')),
                'currency' => 'USD',
                'is_available' => (bool) ($mData['available'] ?? false),
                'error_message' => $mData['error_message'] ?? null,
            ];
        }

        return response()->json([
            'success' => true,
            'shipping_pricing_model' => ProductShippingPricingService::PRICING_MODEL,
            'origin' => [
                'name' => $origin['name'] ?? 'Ayaan Clothing Export Division',
                'company' => $origin['company_name'] ?? config('business.name', 'AYAAN CLOTHING'),
                'city' => $origin['city'] ?? 'Dhaka',
                'country_code' => $origin['country_code'] ?? 'BD',
            ],
            'destination' => $destination,
            'goods_value' => round($goodsValue, 2),
            'currency' => 'USD',
            'modes' => $pricingSummary['modes'],
            'door_to_door' => $pricingSummary['modes']['door_to_door'],
            'sea_cargo' => $pricingSummary['modes']['sea_cargo'],
            'fob' => $pricingSummary['modes']['fob'],
            'per_piece_pricing' => $pricingSummary,
            'rate_per_kg_usd' => null,
            'weight_shipping_enabled' => false,
            'total_weight_kg' => $shipmentSpecs['total_weight_kg'],
            'weight_based' => [
                'enabled' => false,
                'deprecated' => true,
                'rate_per_kg_usd' => null,
                'total_weight_kg' => $shipmentSpecs['total_weight_kg'],
                'modes' => $pricingSummary['modes'],
            ],
            'shipment_specs' => $shipmentSpecs,
            'quotes' => $quotes,
            'items' => $itemBreakdowns,
        ]);
    }

    /**
     * GET /api/v1/shipping/rate
     * GET /api/v1/products/{slugOrId}/shipping-rate
     * Resolve effective per-piece shipping rates for a single product and optional destination country.
     */
    public function resolveProductRate(Request $request, int|string|null $slugOrId = null): JsonResponse
    {
        $rawProductId = $slugOrId ?? $request->query('product_id') ?? $request->input('product_id');
        if ($rawProductId === null || trim((string) $rawProductId) === '') {
            return response()->json([
                'success' => false,
                'error_code' => 'PRODUCT_REQUIRED',
                'message' => 'A valid product identifier is required.',
            ], 422);
        }

        $user = $request->user() ?: auth('sanctum')->user();
        $isAdmin = (bool) ($user && $user->isAdmin());

        $product = is_numeric($rawProductId)
            ? Product::with(['shippingCountryRates'])->find((int) $rawProductId)
            : Product::with(['shippingCountryRates'])->where('slug', $rawProductId)->orWhere('sku', $rawProductId)->first();

        if (! $product || ($isAdmin ? ($product->trashed() || $product->isScheduledDeletionDue()) : ! $product->isPubliclyAccessible())) {
            return response()->json([
                'success' => false,
                'error_code' => 'PRODUCT_NOT_FOUND',
                'message' => 'Product not found.',
            ], 404);
        }

        $rawCountry = $request->query('country_code') ?? $request->query('countryCode') ?? $request->input('country_code');
        $countryCode = null;
        if ($rawCountry !== null && trim((string) $rawCountry) !== '') {
            $countryCode = $this->productShippingPricing->normalizeCountryCode((string) $rawCountry);
            if ($countryCode === null || ! isset(\App\Services\Documents\DocumentHelper::ISO_COUNTRY_NAMES[$countryCode])) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_SHIPPING_COUNTRY',
                    'message' => "Invalid shipping country code '{$rawCountry}'.",
                ], 422);
            }
        }

        $rawMethod = $request->query('method') ?? $request->query('shipping_method') ?? $request->query('delivery_mode');
        if ($rawMethod !== null && trim((string) $rawMethod) !== '') {
            $resolved = $this->productShippingPricing->resolveProductRate($product, (string) $rawMethod, $countryCode);
            if ($resolved['method'] === null) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_SHIPPING_METHOD',
                    'message' => 'Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are supported.',
                ], 422);
            }

            return response()->json([
                'success' => true,
                'product_id' => (int) $product->id,
                'country_code' => $countryCode,
                'resolved' => $resolved,
            ]);
        }

        return response()->json([
            'success' => true,
            'product_id' => (int) $product->id,
            'country_code' => $countryCode,
            'modes' => [
                ProductShippingPricingService::MODE_DOOR_TO_DOOR => $this->productShippingPricing->resolveProductRate(
                    $product,
                    ProductShippingPricingService::MODE_DOOR_TO_DOOR,
                    $countryCode
                ),
                ProductShippingPricingService::MODE_SEA_CARGO => $this->productShippingPricing->resolveProductRate(
                    $product,
                    ProductShippingPricingService::MODE_SEA_CARGO,
                    $countryCode
                ),
                ProductShippingPricingService::MODE_FOB => $this->productShippingPricing->resolveProductRate(
                    $product,
                    ProductShippingPricingService::MODE_FOB,
                    $countryCode
                ),
            ],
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
            'shipping_pricing_model' => ProductShippingPricingService::PRICING_MODEL,
            'weight_shipping_deprecated' => true,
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
            'unit' => 'piece',
        ];
    }
}
