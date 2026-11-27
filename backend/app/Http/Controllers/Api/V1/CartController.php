<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Requests\Cart\AddCartItemRequest;
use App\Http\Requests\Cart\UpdateCartItemRequest;
use App\Http\Resources\Api\V1\CartResource;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CartController extends ApiController
{
    /**
     * Helper to get or create active cart for user or guest
     */
    protected function getActiveCart(Request $request): Cart
    {
        $user = $request->user('sanctum') ?? $request->user();

        if ($user) {
            return Cart::firstOrCreate(
                ['user_id' => $user->id, 'status' => 'active'],
                ['session_id' => null]
            );
        }

        $sessionId = (string) ($request->header('X-Session-Id') ?? $request->input('session_id') ?? session()->getId());
        
        if (empty($sessionId)) {
            $sessionId = 'sess_' . bin2hex(random_bytes(16));
        }

        return Cart::firstOrCreate(
            ['session_id' => $sessionId, 'status' => 'active'],
            ['user_id' => null]
        );
    }

    /**
     * GET /api/v1/cart
     */
    public function index(Request $request): JsonResponse
    {
        $cart = $this->getActiveCart($request);
        $cart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.packageAllocations', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(new CartResource($cart), 'Cart retrieved successfully');
    }

    /**
     * POST /api/v1/cart or POST /api/v1/cart/items
     */
    public function addItem(AddCartItemRequest $request): JsonResponse
    {
        $cart = $this->getActiveCart($request);
        $shippingPricing = app(\App\Services\Shipping\ProductShippingPricingService::class);

        $hasMethodInput = $request->has('shipping_method') || $request->has('shippingMethod');
        $rawShippingMethod = $request->input('shipping_method') ?? $request->input('shippingMethod');
        $shippingMethod = null;
        if ($hasMethodInput && $rawShippingMethod !== null && trim((string) $rawShippingMethod) !== '') {
            $shippingMethod = $shippingPricing->normalizeMethod((string) $rawShippingMethod);
            if ($shippingMethod === null) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_SHIPPING_METHOD',
                    'message' => 'Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are supported.',
                    'errors' => [
                        'shipping_method' => ['Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are supported.'],
                    ],
                ], 422);
            }
        }

        $rawCountryInput = $request->input('shipping_country_code')
            ?? $request->input('shippingCountryCode')
            ?? $request->input('country_code')
            ?? $request->input('countryCode');
        $shippingCountryCode = null;
        if ($rawCountryInput !== null && trim((string) $rawCountryInput) !== '') {
            $resolvedCountry = \App\Services\Documents\DocumentHelper::resolveCountryCode(trim((string) $rawCountryInput))
                ?: $shippingPricing->normalizeCountryCode((string) $rawCountryInput);
            if ($resolvedCountry === null || !isset(\App\Services\Documents\DocumentHelper::ISO_COUNTRY_NAMES[$resolvedCountry])) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_SHIPPING_COUNTRY',
                    'message' => "Invalid shipping country code '{$rawCountryInput}'.",
                    'errors' => [
                        'shipping_country_code' => ["Invalid shipping country code '{$rawCountryInput}'."],
                    ],
                ], 422);
            }
            $shippingCountryCode = $resolvedCountry;
        }

        $rawProductId = $request->input('product_id');
        $product = is_numeric($rawProductId)
            ? Product::with(['variants', 'pricingTiers', 'packageAllocations', 'shippingCountryRates'])->find((int) $rawProductId)
            : Product::with(['variants', 'pricingTiers', 'packageAllocations', 'shippingCountryRates'])->where('slug', $rawProductId)->orWhere('sku', $rawProductId)->first();

        if (!$product) {
            return $this->notFound('Product not found');
        }
        $productId = $product->id;
        $size = trim((string) $request->input('size'));
        $packageCountInput = $request->input('package_count');
        $effectiveMoq = max(1, (int) $product->moq);
        $packageUnits = $product->getPackageUnits();
        $quantity = (int) $request->input('quantity', 0);
        if ($quantity <= 0 && $packageCountInput !== null && (int) $packageCountInput > 0) {
            $quantity = (int) $packageCountInput * $packageUnits;
        } elseif ($quantity <= 0) {
            $quantity = 1;
        }
        $variantId = $request->input('variant_id') ?? $request->input('product_variant_id');
        $rawPricingMode = $request->input('pricing_mode') ?? $request->input('pricingMode');
        $pricingMode = $rawPricingMode;
        $eligibleFullStock = (int) $product->getEligibleFullStockQuantity();
        $totalAvailStock = (int) $product->getTotalAvailableStock();
        $isFullStockQty = ($quantity > 0) && (
            ($eligibleFullStock > 0 && $quantity === $eligibleFullStock) ||
            ($totalAvailStock > 0 && $quantity === $totalAvailStock)
        );
        if ($isFullStockQty && $product->isFullStockEligible()) {
            if ($pricingMode === 'full_stock' || $quantity % $effectiveMoq === 0) {
                $pricingMode = 'full_stock';
            }
        } elseif ($pricingMode !== 'full_stock' && $product->hasValidBulkTier() && $quantity >= (int) $product->bulk_threshold) {
            $pricingMode = 'bulk';
        }

        if ($product->status !== 'published') {
            return $this->error('This product is currently unavailable', 422);
        }

        if ($product->is_sold_out) {
            return response()->json([
                'success' => false,
                'error_code' => 'PRODUCT_SOLD_OUT',
                'message' => "'{$product->name}' is sold out and cannot be purchased.",
                'errors' => [
                    'product' => ["'{$product->name}' is sold out and cannot be purchased."]
                ]
            ], 422);
        }

        $existingCartItems = $cart->items()->with('product')->get();
        if ($existingCartItems->isNotEmpty()) {
            $isIncomingPreorder = (bool) $product->is_preorder;
            $hasPreorderInCart = $existingCartItems->contains(fn($item) => (bool) $item->product?->is_preorder);
            $hasReadyStockInCart = $existingCartItems->contains(fn($item) => !(bool) $item->product?->is_preorder);

            if ($isIncomingPreorder && $hasReadyStockInCart) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INCOMPATIBLE_CART_ITEMS',
                    'message' => 'Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.',
                    'errors' => [
                        'cart' => ['Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.']
                    ]
                ], 422);
            }

            if (!$isIncomingPreorder && $hasPreorderInCart) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INCOMPATIBLE_CART_ITEMS',
                    'message' => 'Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.',
                    'errors' => [
                        'cart' => ['Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.']
                    ]
                ], 422);
            }
        }

        $hasAllocations = $product->packageAllocations->isNotEmpty();

        // Rule: In universal package assortment model, customer CANNOT order individual sizes/variants
        if ($hasAllocations && ($variantId || (!empty($size) && !in_array($size, ['Assorted', 'Standard Assorted', 'Universal Package'])))) {
            return response()->json([
                'success' => false,
                'error_code' => 'VARIANT_ORDERING_NOT_ALLOWED',
                'message' => "Individual size/variant ordering is not allowed for '{$product->name}'. Products must be purchased as complete universal packages.",
                'errors' => [
                    'package' => ["Individual size/variant ordering is not allowed. Products must be purchased as complete universal packages."]
                ]
            ], 422);
        }

        $appliedShippingRateUsd = null;
        if ($shippingMethod !== null) {
            $resolvedShipRate = $shippingPricing->resolveProductRate($product, $shippingMethod, $shippingCountryCode);
            if (! $resolvedShipRate['available']) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'SHIPPING_RATE_UNAVAILABLE',
                    'message' => $resolvedShipRate['error'] ?? 'Shipping rate is not configured for this product.',
                    'errors' => [
                        'shipping_method' => [$resolvedShipRate['error'] ?? 'Shipping rate is not configured for this product.'],
                    ],
                ], 422);
            }
            $appliedShippingRateUsd = $resolvedShipRate['rate_per_piece_usd'] !== null
                ? (float) $resolvedShipRate['rate_per_piece_usd']
                : null;
        }

        // Check if item already exists in cart with the EXACT same variant & shipping configuration
        // Differing (shipping_method, shipping_country_code) selections MUST create distinct cart lines
        // without overwriting existing selections.
        $cartItemQuery = $cart->items()->where('product_id', $productId);
        if (!$hasAllocations && $variantId) {
            $cartItemQuery->where('product_variant_id', $variantId);
        }
        if ($shippingMethod !== null) {
            $cartItemQuery->where('shipping_method', $shippingMethod);
        } else {
            $cartItemQuery->whereNull('shipping_method');
        }
        if ($shippingCountryCode !== null) {
            $cartItemQuery->where('shipping_country_code', $shippingCountryCode);
        } else {
            $cartItemQuery->whereNull('shipping_country_code');
        }
        $cartItem = $cartItemQuery->first();

        $newQuantity = $cartItem ? ($cartItem->quantity + $quantity) : $quantity;

        // Combined existing quantity of this product in cart (across all lines)
        $existingProductQty = (int) $cart->items()
            ->where('product_id', $productId)
            ->when(!$hasAllocations && $variantId, fn($q) => $q->where('product_variant_id', $variantId))
            ->sum('quantity');
        $totalProductRequested = $existingProductQty + $quantity;

        $packageBreakdown = null;
        $variant = null;

        if (!$hasAllocations) {
            if ($variantId) {
                $variant = ProductVariant::where('product_id', $productId)->where('id', (int) $variantId)->first();
            }
            if (!$variant && !empty($size) && $size !== 'Assorted') {
                $variant = ProductVariant::where('product_id', $productId)->where('size', $size)->first();
            }
            if (!$variant && $product->variants->count() === 1) {
                $variant = $product->variants->first();
            }
        }

        $isFullStock = ($pricingMode === 'full_stock');
        $availableStock = $isFullStock
            ? (int) $product->getEligibleFullStockQuantity()
            : ($hasAllocations
                ? (int) ($product->getCompletePackageStock() > 0 ? $product->getCompletePackageStock() : $product->getTotalAvailableStock())
                : ($variant
                    ? $variant->getAvailableStock()
                    : ($product->variants->isNotEmpty()
                        ? (int) $product->getTotalAvailableStock()
                        : (int) ($product->getCompletePackageStock() > 0 ? $product->getCompletePackageStock() : $product->getTotalAvailableStock()))));

        if ($isFullStock) {
            if (!$product->is_preorder && $totalProductRequested > $availableStock) {
                $sizeLabel = $variant ? " size {$variant->size}" : (!empty($size) && $size !== 'Assorted' ? " size {$size}" : "");
                $existingQty = $existingProductQty;
                $stockMsg = ($existingQty > 0)
                    ? "Insufficient stock for '{$product->name}'{$sizeLabel}. Adding {$quantity} pcs to your existing cart quantity of {$existingQty} pcs (total: {$totalProductRequested} pcs) exceeds available stock of {$availableStock} pcs."
                    : "Insufficient stock for '{$product->name}'{$sizeLabel} (Requested: {$totalProductRequested}, Available: {$availableStock}).";
                return response()->json([
                    'success' => false,
                    'error_code' => 'INSUFFICIENT_STOCK',
                    'message' => $stockMsg,
                    'errors' => [
                        'stock' => [$stockMsg]
                    ],
                    'data' => [
                        'product_id' => $product->id,
                        'product_name' => $product->name,
                        'variant_id' => $variant?->id,
                        'size' => $variant?->size ?? ($size ?: 'Assorted'),
                        'color' => $variant?->color ?? $product->color_name,
                        'sku' => $variant?->sku ?? $product->sku,
                        'requested_quantity' => $totalProductRequested,
                        'current_request_quantity' => $quantity,
                        'existing_cart_quantity' => $existingQty,
                        'available_quantity' => $availableStock,
                    ]
                ], 422);
            }
            if (!$product->is_preorder && $newQuantity !== $availableStock) {
                return response()->json([
                    'success' => false,
                    'error_code' => 'INVALID_FULL_STOCK_QUANTITY',
                    'message' => "Full Stock purchase requires purchasing the exact available stock ({$availableStock} units).",
                    'errors' => [
                        'quantity' => ["Full Stock purchase requires purchasing the exact available stock ({$availableStock} units)."]
                    ],
                    'data' => [
                        'code' => 'INVALID_FULL_STOCK_QUANTITY',
                        'product_id' => $product->id,
                        'product_name' => $product->name,
                        'available_quantity' => $availableStock,
                        'requested_quantity' => $newQuantity,
                    ]
                ], 422);
            }
        } else {
            if (!$product->is_preorder && $totalProductRequested > $availableStock) {
                $sizeLabel = $variant ? " size {$variant->size}" : (!empty($size) && $size !== 'Assorted' ? " size {$size}" : "");
                $existingQty = $existingProductQty;
                $stockMsg = ($existingQty > 0)
                    ? "Insufficient stock for '{$product->name}'{$sizeLabel}. Adding {$quantity} pcs to your existing cart quantity of {$existingQty} pcs (total: {$totalProductRequested} pcs) exceeds available stock of {$availableStock} pcs."
                    : "Insufficient stock for '{$product->name}'{$sizeLabel} (Requested: {$totalProductRequested}, Available: {$availableStock}).";
                return response()->json([
                    'success' => false,
                    'error_code' => 'INSUFFICIENT_STOCK',
                    'message' => $stockMsg,
                    'errors' => [
                        'stock' => [$stockMsg]
                    ],
                    'data' => [
                        'product_id' => $product->id,
                        'product_name' => $product->name,
                        'variant_id' => $variant?->id,
                        'size' => $variant?->size ?? ($size ?: 'Assorted'),
                        'color' => $variant?->color ?? $product->color_name,
                        'sku' => $variant?->sku ?? $product->sku,
                        'requested_quantity' => $totalProductRequested,
                        'current_request_quantity' => $quantity,
                        'existing_cart_quantity' => $existingQty,
                        'available_quantity' => $availableStock,
                    ]
                ], 422);
            }

            // Server-Side Authoritative MOQ and Increment Enforcement (for Standard / Bulk)
            if ($effectiveMoq > 1) {
                if ($newQuantity < $effectiveMoq) {
                    return response()->json([
                        'success' => false,
                        'error_code' => 'BELOW_MOQ',
                        'message' => "Minimum order quantity (MOQ) for '{$product->name}' is {$effectiveMoq} units.",
                        'errors' => [
                            'quantity' => ["Minimum order quantity (MOQ) for '{$product->name}' is {$effectiveMoq} units."]
                        ],
                        'data' => [
                            'code' => 'BELOW_MOQ',
                            'product_id' => $product->id,
                            'product_name' => $product->name,
                            'moq' => $effectiveMoq,
                            'requested_quantity' => $newQuantity,
                        ]
                    ], 422);
                }
                if ($newQuantity % $effectiveMoq !== 0) {
                    return response()->json([
                        'success' => false,
                        'error_code' => 'INVALID_MOQ_MULTIPLE',
                        'message' => "Order quantity for '{$product->name}' must be a multiple of {$effectiveMoq} units.",
                        'errors' => [
                            'quantity' => ["Order quantity must be an exact multiple of the MOQ ({$effectiveMoq} units)."]
                        ],
                        'data' => [
                            'code' => 'INVALID_MOQ_MULTIPLE',
                            'product_id' => $product->id,
                            'product_name' => $product->name,
                            'moq' => $effectiveMoq,
                            'requested_quantity' => $newQuantity,
                        ]
                    ], 422);
                }
            }
        }

        if ($rawPricingMode !== null && ($pricingError = $product->validatePricingModeSelection((string) $rawPricingMode, $newQuantity)) !== null) {
            return response()->json([
                'success' => false,
                'error_code' => 'INVALID_PRICING_TIER',
                'message' => $pricingError,
                'errors' => [
                    'pricing_mode' => [$pricingError],
                ],
            ], 422);
        }

        if ($hasAllocations) {
            // Generate automatic package allocation breakdown scaled for ordered packages
            $packageBreakdown = $product->getPackageBreakdownForQuantity($newQuantity);

            // Per-variant inventory verification for complete package requirement
            if (!$product->is_preorder) {
                foreach ($packageBreakdown as $bd) {
                $needed = (int) ($bd['quantity'] ?? 0);
                if ($needed > 0) {
                    $vMatch = $bd['product_variant_id'] ? $product->variants->firstWhere('id', $bd['product_variant_id']) : null;
                    if (!$vMatch) {
                        $vMatch = $product->variants->first(fn($var) =>
                            strtolower(trim($var->color ?? '')) === strtolower(trim($bd['color'] ?? '')) &&
                            strtolower(trim($var->size ?? '')) === strtolower(trim($bd['size'] ?? ''))
                        );
                    }
                    $av = $vMatch ? $vMatch->getAvailableStock() : 0;
                    if ($av < $needed) {
                        $cLabel = $bd['color'] ?? '';
                        $sLabel = $bd['size'] ?? '';
                        return response()->json([
                            'success' => false,
                            'error_code' => 'INSUFFICIENT_STOCK',
                            'message' => "Insufficient stock for variant '{$cLabel} / {$sLabel}' in '{$product->name}' (Requested: {$needed}, Available: {$av}).",
                            'errors' => [
                                'stock' => ["Insufficient stock for variant '{$cLabel} / {$sLabel}' in '{$product->name}' (Requested: {$needed}, Available: {$av})."]
                            ],
                            'data' => [
                                'product_id' => $product->id,
                                'product_name' => $product->name,
                                'variant_id' => $vMatch?->id,
                                'size' => $sLabel,
                                'color' => $cLabel,
                                'sku' => $vMatch?->sku ?? $product->sku,
                                'requested_quantity' => $needed,
                                'available_quantity' => $av,
                                'package_count' => (int) ($newQuantity / max(1, $packageUnits)),
                            ]
                        ], 422);
                    }
                }
            }
        }
        }

        if ($cartItem) {
            $cartItem->update([
                'quantity' => $newQuantity,
                'pricing_mode' => $pricingMode ?? $cartItem->pricing_mode,
                'package_breakdown' => $packageBreakdown,
                'product_variant_id' => $hasAllocations ? null : ($variant ? $variant->id : $cartItem->product_variant_id),
                'size' => $hasAllocations ? 'Assorted' : ($variant ? $variant->size : ($size ?: ($cartItem->size ?: 'Assorted'))),
                'shipping_method' => $shippingMethod,
                'shipping_country_code' => $shippingCountryCode,
                'applied_shipping_rate_usd' => $appliedShippingRateUsd,
            ]);
        } else {
            $cart->items()->create([
                'product_id' => $productId,
                'product_variant_id' => $hasAllocations ? null : ($variant ? $variant->id : null),
                'size' => $hasAllocations ? 'Assorted' : ($variant ? $variant->size : ($size ?: 'Assorted')),
                'quantity' => $newQuantity,
                'pricing_mode' => $pricingMode,
                'package_breakdown' => $packageBreakdown,
                'shipping_method' => $shippingMethod,
                'shipping_country_code' => $shippingCountryCode,
                'applied_shipping_rate_usd' => $appliedShippingRateUsd,
            ]);
        }

        $cart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.packageAllocations', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(new CartResource($cart), 'Item added to cart', 200);
    }

    /**
     * PUT /api/v1/cart/{itemId} or PUT /api/v1/cart/items
     */
    public function updateItem(UpdateCartItemRequest $request, ?string $itemId = null): JsonResponse
    {
        $cart = $this->getActiveCart($request);
        $shippingPricing = app(\App\Services\Shipping\ProductShippingPricingService::class);
        $hasQtyInput = $request->has('quantity') && $request->input('quantity') !== null;
        $pricingMode = $request->input('pricing_mode') ?? $request->input('pricingMode');

        // Locate item
        $cartItem = null;
        if ($itemId && is_numeric($itemId)) {
            $cartItem = $cart->items()->where('id', (int) $itemId)->first();
        } elseif ($request->filled('item_id') && is_numeric($request->input('item_id'))) {
            $cartItem = $cart->items()->where('id', (int) $request->input('item_id'))->first();
        } elseif ($request->filled('product_id') && $request->filled('size')) {
            $cartItem = $cart->items()
                ->where('product_id', (int) $request->input('product_id'))
                ->where('size', (string) $request->input('size'))
                ->first();
        } elseif ($request->filled('product_id')) {
            $cartItem = $cart->items()
                ->where('product_id', (int) $request->input('product_id'))
                ->first();
        }

        if (!$cartItem) {
            return $this->notFound('Cart item not found');
        }

        $quantity = $hasQtyInput ? (int) $request->input('quantity') : (int) $cartItem->quantity;

        $hasMethodUpdate = $request->has('shipping_method') || $request->has('shippingMethod');
        $rawMethodUpdate = $request->input('shipping_method') ?? $request->input('shippingMethod');
        $updatedShippingMethod = $cartItem->shipping_method;
        if ($hasMethodUpdate) {
            if ($rawMethodUpdate === null || trim((string) $rawMethodUpdate) === '') {
                $updatedShippingMethod = null;
            } else {
                $normalizedMethod = $shippingPricing->normalizeMethod((string) $rawMethodUpdate);
                if ($normalizedMethod === null) {
                    return response()->json([
                        'success' => false,
                        'error_code' => 'INVALID_SHIPPING_METHOD',
                        'message' => 'Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are supported.',
                        'errors' => [
                            'shipping_method' => ['Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are supported.'],
                        ],
                    ], 422);
                }
                $updatedShippingMethod = $normalizedMethod;
            }
        }

        $hasCountryUpdate = $request->has('shipping_country_code')
            || $request->has('shippingCountryCode')
            || $request->has('country_code')
            || $request->has('countryCode');
        $rawCountryUpdate = $request->input('shipping_country_code')
            ?? $request->input('shippingCountryCode')
            ?? $request->input('country_code')
            ?? $request->input('countryCode');
        $updatedCountryCode = $cartItem->shipping_country_code;
        if ($hasCountryUpdate) {
            if ($rawCountryUpdate === null || trim((string) $rawCountryUpdate) === '') {
                $updatedCountryCode = null;
            } else {
                $resolvedCountry = \App\Services\Documents\DocumentHelper::resolveCountryCode(trim((string) $rawCountryUpdate))
                    ?: $shippingPricing->normalizeCountryCode((string) $rawCountryUpdate);
                if ($resolvedCountry === null || !isset(\App\Services\Documents\DocumentHelper::ISO_COUNTRY_NAMES[$resolvedCountry])) {
                    return response()->json([
                        'success' => false,
                        'error_code' => 'INVALID_SHIPPING_COUNTRY',
                        'message' => "Invalid shipping country code '{$rawCountryUpdate}'.",
                        'errors' => [
                            'shipping_country_code' => ["Invalid shipping country code '{$rawCountryUpdate}'."],
                        ],
                    ], 422);
                }
                $updatedCountryCode = $resolvedCountry;
            }
        }

        if ($hasQtyInput && $quantity <= 0) {
            $cartItem->delete();
        } else {
            // Stock & MOQ verification
            $product = $cartItem->product()->with(['variants', 'pricingTiers', 'packageAllocations', 'shippingCountryRates'])->first();
            
            if ($product) {
                if ($product->is_sold_out) {
                    return response()->json([
                        'success' => false,
                        'error_code' => 'PRODUCT_SOLD_OUT',
                        'message' => "'{$product->name}' is sold out and cannot be purchased.",
                        'errors' => [
                            'product' => ["'{$product->name}' is sold out and cannot be purchased."]
                        ]
                    ], 422);
                }

                $effectiveMoq = max(1, (int) $product->moq);
                $packageUnits = $product->getPackageUnits();
                if ($quantity <= 0 && $request->has('package_count') && (int) $request->input('package_count') > 0) {
                    $quantity = (int) $request->input('package_count') * $packageUnits;
                }

                $hasAllocations = $product->packageAllocations->isNotEmpty();
                $variant = null;
                if (!$hasAllocations) {
                    $variant = $cartItem->variant;
                    if (!$variant && $cartItem->product_variant_id) {
                        $variant = ProductVariant::find($cartItem->product_variant_id);
                    }
                    if (!$variant && !empty($cartItem->size) && $cartItem->size !== 'Assorted') {
                        $variant = ProductVariant::where('product_id', $product->id)->where('size', $cartItem->size)->first();
                    }
                }

                $otherLinesQty = (int) $cart->items()
                    ->where('id', '!=', $cartItem->id)
                    ->where('product_id', $product->id)
                    ->when(!$hasAllocations && $cartItem->product_variant_id, fn($q) => $q->where('product_variant_id', $cartItem->product_variant_id))
                    ->sum('quantity');
                $totalProductRequested = $otherLinesQty + $quantity;

                $rawPricingMode = $pricingMode;
                $eligibleFullStock = (int) $product->getEligibleFullStockQuantity();
                $totalAvailStock = (int) $product->getTotalAvailableStock();
                $isFullStockQuantity = ($quantity > 0) && (
                    ($eligibleFullStock > 0 && $quantity === $eligibleFullStock) ||
                    ($totalAvailStock > 0 && $quantity === $totalAvailStock)
                );
                if ($isFullStockQuantity && $product->isFullStockEligible()) {
                    if ($pricingMode === 'full_stock' || $quantity % $effectiveMoq === 0) {
                        $pricingMode = 'full_stock';
                    }
                } elseif ($pricingMode !== 'full_stock' && $product->hasValidBulkTier() && $quantity >= (int) $product->bulk_threshold) {
                    $pricingMode = 'bulk';
                }

                if ($rawPricingMode !== null && ($pricingError = $product->validatePricingModeSelection((string) $rawPricingMode, $quantity)) !== null) {
                    return response()->json([
                        'success' => false,
                        'error_code' => 'INVALID_PRICING_TIER',
                        'message' => $pricingError,
                        'errors' => [
                            'pricing_mode' => [$pricingError],
                        ],
                    ], 422);
                }

                $isFullStock = ($pricingMode === 'full_stock');
                $availableStock = $isFullStock
                    ? ($eligibleFullStock > 0 ? $eligibleFullStock : $totalAvailStock)
                    : ($variant
                        ? (int) $variant->stock
                        : (int) ($product->getCompletePackageStock() > 0 ? $product->getCompletePackageStock() : $product->getTotalAvailableStock()));

                if ($isFullStock) {
                    if (!$product->is_preorder && $totalProductRequested > $availableStock) {
                        return response()->json([
                            'success' => false,
                            'error_code' => 'INSUFFICIENT_STOCK',
                            'message' => "Insufficient stock for '{$product->name}' (Requested: {$totalProductRequested}, Available: {$availableStock}).",
                            'errors' => [
                                'stock' => ["Insufficient stock for '{$product->name}' (Requested: {$totalProductRequested}, Available: {$availableStock})."]
                            ],
                            'data' => [
                                'product_id' => $product->id,
                                'product_name' => $product->name,
                                'requested_quantity' => $totalProductRequested,
                                'available_quantity' => $availableStock,
                            ]
                        ], 422);
                    }
                    if (!$product->is_preorder && $quantity !== $availableStock) {
                        return response()->json([
                            'success' => false,
                            'error_code' => 'INVALID_FULL_STOCK_QUANTITY',
                            'message' => "Full Stock purchase requires purchasing the exact available stock ({$availableStock} units).",
                            'errors' => [
                                'quantity' => ["Full Stock purchase requires purchasing the exact available stock ({$availableStock} units)."]
                            ],
                            'data' => [
                                'code' => 'INVALID_FULL_STOCK_QUANTITY',
                                'product_id' => $product->id,
                                'product_name' => $product->name,
                                'available_quantity' => $availableStock,
                                'requested_quantity' => $quantity,
                            ]
                        ], 422);
                    }
                } else {
                    if ($effectiveMoq > 1) {
                        if ($quantity < $effectiveMoq) {
                            return response()->json([
                                'success' => false,
                                'error_code' => 'BELOW_MOQ',
                                'message' => "Minimum order quantity (MOQ) for '{$product->name}' is {$effectiveMoq} units.",
                                'errors' => [
                                    'quantity' => ["Minimum order quantity (MOQ) for '{$product->name}' is {$effectiveMoq} units."]
                                ],
                                'data' => [
                                    'code' => 'BELOW_MOQ',
                                    'product_id' => $product->id,
                                    'product_name' => $product->name,
                                    'moq' => $effectiveMoq,
                                    'requested_quantity' => $quantity,
                                ]
                            ], 422);
                        }
                        if ($quantity % $effectiveMoq !== 0) {
                            return response()->json([
                                'success' => false,
                                'error_code' => 'INVALID_MOQ_MULTIPLE',
                                'message' => "Order quantity for '{$product->name}' must be a multiple of {$effectiveMoq} units.",
                                'errors' => [
                                    'quantity' => ["Order quantity must be an exact multiple of the MOQ ({$effectiveMoq} units)."]
                                ],
                                'data' => [
                                    'code' => 'INVALID_MOQ_MULTIPLE',
                                    'product_id' => $product->id,
                                    'product_name' => $product->name,
                                    'moq' => $effectiveMoq,
                                    'requested_quantity' => $quantity,
                                ]
                            ], 422);
                        }
                    }
                }

                $updatedAppliedRate = null;
                if ($updatedShippingMethod !== null) {
                    $rateRes = $shippingPricing->resolveProductRate($product, $updatedShippingMethod, $updatedCountryCode);
                    if (!$rateRes['available']) {
                        return response()->json([
                            'success' => false,
                            'error_code' => 'SHIPPING_RATE_UNAVAILABLE',
                            'message' => $rateRes['error'] ?? 'Shipping rate unavailable.',
                        ], 422);
                    }
                    $updatedAppliedRate = $rateRes['rate_per_piece_usd'] !== null
                        ? (float) $rateRes['rate_per_piece_usd']
                        : null;
                }

                if ($hasAllocations) {
                    if (!$product->is_preorder && $totalProductRequested > $availableStock) {
                        return response()->json([
                            'success' => false,
                            'error_code' => 'INSUFFICIENT_STOCK',
                            'message' => "Insufficient stock for '{$product->name}' (Requested: {$totalProductRequested}, Available: {$availableStock}).",
                            'errors' => [
                                'stock' => ["Insufficient stock for '{$product->name}' (Requested: {$totalProductRequested}, Available: {$availableStock})."]
                            ],
                            'data' => [
                                'product_id' => $product->id,
                                'product_name' => $product->name,
                                'requested_quantity' => $totalProductRequested,
                                'available_quantity' => $availableStock,
                            ]
                        ], 422);
                    }
                    $packageBreakdown = $product->getPackageBreakdownForQuantity($quantity, $isFullStock);
                    if (!$product->is_preorder) {
                        foreach ($packageBreakdown as $bd) {
                            $needed = (int) ($bd['quantity'] ?? 0);
                            if ($needed > 0) {
                                $vMatch = $bd['product_variant_id'] ? $product->variants->firstWhere('id', $bd['product_variant_id']) : null;
                                if (!$vMatch) {
                                    $vMatch = $product->variants->first(fn($var) =>
                                        strtolower(trim($var->color ?? '')) === strtolower(trim($bd['color'] ?? '')) &&
                                        strtolower(trim($var->size ?? '')) === strtolower(trim($bd['size'] ?? ''))
                                    );
                                }
                                $av = $vMatch ? $vMatch->getAvailableStock() : 0;
                                if ($av < $needed) {
                                    $cLabel = $bd['color'] ?? '';
                                    $sLabel = $bd['size'] ?? '';
                                    return response()->json([
                                        'success' => false,
                                        'error_code' => 'INSUFFICIENT_STOCK',
                                        'message' => "Insufficient stock for variant '{$cLabel} / {$sLabel}' in '{$product->name}' (Requested: {$needed}, Available: {$av}).",
                                        'errors' => [
                                            'stock' => ["Insufficient stock for variant '{$cLabel} / {$sLabel}' in '{$product->name}' (Requested: {$needed}, Available: {$av})."]
                                        ],
                                        'data' => [
                                            'product_id' => $product->id,
                                            'product_name' => $product->name,
                                            'variant_id' => $vMatch?->id,
                                            'size' => $sLabel,
                                            'color' => $cLabel,
                                            'sku' => $vMatch?->sku ?? $product->sku,
                                            'requested_quantity' => $needed,
                                            'available_quantity' => $av,
                                            'package_count' => (int) ($quantity / max(1, $packageUnits)),
                                        ]
                                    ], 422);
                                }
                            }
                        }
                    }

                    $updatePayload = [
                        'quantity' => $quantity,
                        'package_breakdown' => $packageBreakdown,
                        'product_variant_id' => null,
                        'size' => 'Assorted',
                        'shipping_method' => $updatedShippingMethod,
                        'shipping_country_code' => $updatedCountryCode,
                        'applied_shipping_rate_usd' => $updatedAppliedRate,
                    ];
                    if ($pricingMode) {
                        $updatePayload['pricing_mode'] = $pricingMode;
                    } elseif ($isFullStock) {
                        $updatePayload['pricing_mode'] = 'full_stock';
                    } elseif ($product->hasValidBulkTier() && $quantity >= (int) $product->bulk_threshold) {
                        $updatePayload['pricing_mode'] = 'bulk';
                    } else {
                        $updatePayload['pricing_mode'] = 'standard';
                    }
                    $cartItem->update($updatePayload);
                } else {
                    $variant = $cartItem->variant;
                    $availableStock = ($cartItem->pricing_mode === 'full_stock')
                        ? (int) $product->getEligibleFullStockQuantity()
                        : ($variant
                            ? (int) $variant->stock
                            : (int) ($product->getCompletePackageStock() > 0 ? $product->getCompletePackageStock() : $product->getTotalAvailableStock()));
                    
                    if (!$product->is_preorder && $totalProductRequested > $availableStock) {
                        $sizeLabel = $variant ? " size {$variant->size}" : (!empty($cartItem->size) && $cartItem->size !== 'Assorted' ? " size {$cartItem->size}" : "");
                        return response()->json([
                            'success' => false,
                            'error_code' => 'INSUFFICIENT_STOCK',
                            'message' => "Insufficient stock for '{$product->name}'{$sizeLabel} (Requested: {$totalProductRequested}, Available: {$availableStock}).",
                            'errors' => [
                                'stock' => ["Insufficient stock for '{$product->name}'{$sizeLabel} (Requested: {$totalProductRequested}, Available: {$availableStock})."]
                            ],
                            'data' => [
                                'product_id' => $product->id,
                                'product_name' => $product->name,
                                'variant_id' => $variant?->id,
                                'size' => $variant?->size ?? $cartItem->size,
                                'color' => $variant?->color ?? $product->color_name,
                                'sku' => $variant?->sku ?? $product->sku,
                                'requested_quantity' => $totalProductRequested,
                                'available_quantity' => $availableStock,
                            ]
                        ], 422);
                    }

                    $updatePayload = [
                        'quantity' => $quantity,
                        'shipping_method' => $updatedShippingMethod,
                        'shipping_country_code' => $updatedCountryCode,
                        'applied_shipping_rate_usd' => $updatedAppliedRate,
                    ];
                    if ($pricingMode) {
                        $updatePayload['pricing_mode'] = $pricingMode;
                    } elseif ($isFullStock) {
                        $updatePayload['pricing_mode'] = 'full_stock';
                    } elseif ($product->hasValidBulkTier() && $quantity >= (int) $product->bulk_threshold) {
                        $updatePayload['pricing_mode'] = 'bulk';
                    } else {
                        $updatePayload['pricing_mode'] = 'standard';
                    }
                    $cartItem->update($updatePayload);
                }
            } else {
                $updatePayload = [
                    'quantity' => $quantity,
                    'shipping_method' => $updatedShippingMethod,
                    'shipping_country_code' => $updatedCountryCode,
                ];
                if ($updatedShippingMethod === null) {
                    $updatePayload['applied_shipping_rate_usd'] = null;
                }
                if ($request->has('pricing_mode') || $request->has('pricingMode')) {
                    $updatePayload['pricing_mode'] = $pricingMode;
                }
                $cartItem->update($updatePayload);
            }
        }

        $cart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.packageAllocations', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(new CartResource($cart), 'Cart updated successfully');
    }

    /**
     * DELETE /api/v1/cart/items/bulk or POST /api/v1/cart/items/bulk-delete
     * Atomically remove multiple selected items from the customer's active cart.
     */
    public function bulkRemoveItems(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'item_ids' => ['required', 'array', 'min:1'],
            'item_ids.*' => ['required', 'integer'],
        ], [
            'item_ids.required' => 'Please select at least one item to delete.',
            'item_ids.array' => 'Item IDs must be provided as an array.',
            'item_ids.min' => 'Please select at least one item to delete.',
            'item_ids.*.required' => 'Each selected item ID is required.',
            'item_ids.*.integer' => 'Invalid cart item ID provided.',
        ]);

        $cart = $this->getActiveCart($request);
        $itemIds = array_map('intval', $validated['item_ids']);

        // Strictly delete ONLY items belonging to this cart (ownership isolation)
        $deletedCount = $cart->items()->whereIn('id', $itemIds)->delete();

        $cart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(
            new CartResource($cart),
            $deletedCount > 0
                ? "{$deletedCount} " . ($deletedCount === 1 ? 'item' : 'items') . ' removed from cart'
                : 'No matching items found in your cart'
        );
    }

    /**
     * DELETE /api/v1/cart/{itemId} or DELETE /api/v1/cart/items
     */
    public function removeItem(Request $request, ?string $itemId = null): JsonResponse
    {
        // Support array payload on DELETE /cart/items as well
        if ($request->filled('item_ids') && is_array($request->input('item_ids'))) {
            return $this->bulkRemoveItems($request);
        }

        $cart = $this->getActiveCart($request);

        $cartItem = null;
        if ($itemId && is_numeric($itemId)) {
            $cartItem = $cart->items()->where('id', (int) $itemId)->first();
        } elseif ($request->filled('item_id')) {
            $cartItem = $cart->items()->where('id', (int) $request->input('item_id'))->first();
        } else {
            $productId = $request->query('product_id', $request->input('product_id'));
            $size = $request->query('size', $request->input('size'));

            if ($productId && $size) {
                $cartItem = $cart->items()
                    ->where('product_id', (int) $productId)
                    ->where('size', (string) $size)
                    ->first();
            }
        }

        if ($cartItem) {
            $cartItem->delete();
        }

        $cart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(new CartResource($cart), 'Item removed from cart');
    }

    /**
     * DELETE /api/v1/cart
     */
    public function clear(Request $request): JsonResponse
    {
        $cart = $this->getActiveCart($request);
        $cart->items()->delete();
        $cart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(new CartResource($cart), 'Cart cleared successfully');
    }

    /**
     * POST /api/v1/cart/merge
     * Merges guest session cart into authenticated user cart
     */
    public function merge(Request $request): JsonResponse
    {
        $user = $request->user('sanctum') ?? $request->user();
        if (!$user) {
            return $this->unauthorized('Authentication required to merge cart');
        }

        $sessionId = (string) ($request->input('session_id') ?? $request->header('X-Session-Id') ?? '');
        
        $userCart = Cart::firstOrCreate(
            ['user_id' => $user->id, 'status' => 'active']
        );

        if (!empty($sessionId)) {
            $guestCart = Cart::where('session_id', $sessionId)
                ->where('status', 'active')
                ->whereNull('user_id')
                ->with('items.variant', 'items.product.variants', 'items.product.shippingCountryRates')
                ->first();

            if ($guestCart && $guestCart->items->isNotEmpty()) {
                foreach ($guestCart->items as $guestItem) {
                    $isPreorder = (bool) ($guestItem->product?->is_preorder);
                    $availableStock = $guestItem->variant 
                        ? (int) $guestItem->variant->stock 
                        : (int) ($guestItem->product ? ($guestItem->product->variants->isNotEmpty() ? $guestItem->product->variants->sum('stock') : $guestItem->product->getTotalAvailableStock()) : 9999);

                    $existingQuery = $userCart->items()
                        ->where('product_id', $guestItem->product_id)
                        ->where('size', $guestItem->size);
                    if ($guestItem->shipping_method !== null) {
                        $existingQuery->where('shipping_method', $guestItem->shipping_method);
                    } else {
                        $existingQuery->whereNull('shipping_method');
                    }
                    if ($guestItem->shipping_country_code !== null) {
                        $existingQuery->where('shipping_country_code', $guestItem->shipping_country_code);
                    } else {
                        $existingQuery->whereNull('shipping_country_code');
                    }
                    $existing = $existingQuery->first();

                    if ($isPreorder) {
                        $targetQty = $guestItem->quantity;
                        if ($existing) {
                            $existing->update([
                                'quantity' => $existing->quantity + $targetQty,
                                'product_variant_id' => $guestItem->product_variant_id ?: $existing->product_variant_id,
                                'applied_shipping_rate_usd' => $guestItem->applied_shipping_rate_usd ?? $existing->applied_shipping_rate_usd,
                            ]);
                        } else {
                            $userCart->items()->create([
                                'product_id' => $guestItem->product_id,
                                'product_variant_id' => $guestItem->product_variant_id,
                                'size' => $guestItem->size,
                                'quantity' => $targetQty,
                                'pricing_mode' => $guestItem->pricing_mode,
                                'package_breakdown' => $guestItem->package_breakdown,
                                'shipping_method' => $guestItem->shipping_method,
                                'shipping_country_code' => $guestItem->shipping_country_code,
                                'applied_shipping_rate_usd' => $guestItem->applied_shipping_rate_usd,
                            ]);
                        }
                    } else {
                        $combinedQty = $existing 
                            ? min($availableStock, $existing->quantity + $guestItem->quantity)
                            : min($availableStock, $guestItem->quantity);

                        if ($existing) {
                            $existing->update([
                                'quantity' => max(1, $combinedQty),
                                'product_variant_id' => $guestItem->product_variant_id ?: $existing->product_variant_id,
                                'applied_shipping_rate_usd' => $guestItem->applied_shipping_rate_usd ?? $existing->applied_shipping_rate_usd,
                            ]);
                        } else {
                            $userCart->items()->create([
                                'product_id' => $guestItem->product_id,
                                'product_variant_id' => $guestItem->product_variant_id,
                                'size' => $guestItem->size,
                                'quantity' => max(1, $combinedQty),
                                'pricing_mode' => $guestItem->pricing_mode,
                                'package_breakdown' => $guestItem->package_breakdown,
                                'shipping_method' => $guestItem->shipping_method,
                                'shipping_country_code' => $guestItem->shipping_country_code,
                                'applied_shipping_rate_usd' => $guestItem->applied_shipping_rate_usd,
                            ]);
                        }
                    }
                }

                $guestCart->update(['status' => 'merged']);
            }
        }

        $userCart->load(['items.product.images', 'items.product.brand', 'items.variant', 'items.product.pricingTiers', 'items.product.shippingPackageProfiles', 'items.product.shippingCountryRates']);

        return $this->success(new CartResource($userCart), 'Cart merged successfully');
    }

    /**
     * POST /api/v1/cart/revalidate
     * Authoritatively validate all items against live database inventory.
     */
    public function revalidate(Request $request): JsonResponse
    {
        $rawItems = $request->input('items');
        $itemsToValidate = [];

        if (is_array($rawItems) && !empty($rawItems)) {
            foreach ($rawItems as $item) {
                $itemsToValidate[] = [
                    'id' => $item['id'] ?? null,
                    'product_id' => $item['product_id'] ?? $item['productId'] ?? null,
                    'variant_id' => $item['variant_id'] ?? $item['variantId'] ?? $item['product_variant_id'] ?? null,
                    'size' => trim((string) ($item['size'] ?? '')),
                    'quantity' => (int) ($item['quantity'] ?? 1),
                    'pricing_mode' => $item['pricing_mode'] ?? $item['pricingMode'] ?? null,
                ];
            }
        } else {
            $cart = $this->getActiveCart($request);
            $cart->load(['items.product.variants', 'items.variant']);
            foreach ($cart->items as $cartItem) {
                $itemsToValidate[] = [
                    'id' => (string) $cartItem->id,
                    'product_id' => $cartItem->product_id,
                    'variant_id' => $cartItem->product_variant_id,
                    'size' => $cartItem->size,
                    'quantity' => (int) $cartItem->quantity,
                    'pricing_mode' => $cartItem->pricing_mode,
                ];
            }
        }

        $violations = [];
        $validatedList = [];

        foreach ($itemsToValidate as $it) {
            $productId = $it['product_id'];
            $variantId = $it['variant_id'];
            $size = $it['size'];
            $requestedQty = $it['quantity'];

            $product = is_numeric($productId)
                ? Product::with('variants')->find((int) $productId)
                : Product::with('variants')->where('slug', $productId)->orWhere('sku', $productId)->first();

            if (!$product || $product->status !== 'published') {
                $prodName = $product ? $product->name : "Product #{$productId}";
                $violations[] = [
                    'item_id' => $it['id'],
                    'product_id' => $productId,
                    'product_name' => $prodName,
                    'variant_id' => $variantId,
                    'size' => $size,
                    'requested_quantity' => $requestedQty,
                    'available_quantity' => 0,
                    'message' => "'{$prodName}' is currently unavailable or out of stock.",
                ];
                $validatedList[] = [
                    'item_id' => $it['id'],
                    'product_id' => $productId,
                    'variant_id' => $variantId,
                    'size' => $size,
                    'requested_quantity' => $requestedQty,
                    'available_quantity' => 0,
                    'is_valid' => false,
                ];
                continue;
            }

            if ($product->is_sold_out) {
                $violations[] = [
                    'item_id' => $it['id'],
                    'product_id' => $productId,
                    'product_name' => $product->name,
                    'error_code' => 'PRODUCT_SOLD_OUT',
                    'message' => "'{$product->name}' is sold out and cannot be purchased.",
                ];
                $validatedList[] = [
                    'item_id' => $it['id'],
                    'product_id' => $productId,
                    'variant_id' => $variantId,
                    'size' => $size,
                    'requested_quantity' => $requestedQty,
                    'available_quantity' => 0,
                    'is_valid' => false,
                ];
                continue;
            }

            // Resolve variant
            $variant = null;
            if ($variantId) {
                $variant = $product->variants->firstWhere('id', (int) $variantId);
            }
            if (!$variant && !empty($size) && $size !== 'Assorted') {
                $variant = $product->variants->firstWhere('size', $size);
            }

            $effectiveMoq = max(1, (int) $product->moq);
            $pricingMode = $it['pricing_mode'] ?? null;
            $isFullStock = ($pricingMode === 'full_stock');
            $availableStock = $isFullStock
                ? (int) $product->getEligibleFullStockQuantity()
                : ($variant
                    ? (int) $variant->stock
                    : (int) ($product->getCompletePackageStock() > 0 ? $product->getCompletePackageStock() : $product->getTotalAvailableStock()));

            if ($isFullStock) {
                $isOutOfStock = !$product->is_preorder && ($requestedQty > $availableStock);
                $isStaleFullStock = !$product->is_preorder && ($requestedQty !== $availableStock);
                $isBelowMoq = false;
                $isInvalidMultiple = false;
                $isValid = !$isOutOfStock && !$isStaleFullStock && ($product->is_preorder || $availableStock > 0);
            } else {
                $isBelowMoq = $effectiveMoq > 1 && $requestedQty < $effectiveMoq;
                $isInvalidMultiple = $effectiveMoq > 1 && ($requestedQty % $effectiveMoq !== 0);
                $isOutOfStock = !$product->is_preorder && ($requestedQty > $availableStock);
                $isStaleFullStock = false;
                $isValid = !$isOutOfStock && !$isBelowMoq && !$isInvalidMultiple && ($product->is_preorder || $availableStock > 0);
            }

            if ($isOutOfStock || $isStaleFullStock) {
                $sizeLabel = $variant ? " size {$variant->size}" : (!empty($size) && $size !== 'Assorted' ? " size {$size}" : "");
                $violations[] = [
                    'item_id' => $it['id'],
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'variant_id' => $variant?->id,
                    'size' => $variant?->size ?? ($size ?: 'Assorted'),
                    'color' => $variant?->color ?? $product->color_name,
                    'sku' => $variant?->sku ?? $product->sku,
                    'requested_quantity' => $requestedQty,
                    'available_quantity' => $availableStock,
                    'moq' => $effectiveMoq,
                    'pricing_mode' => $pricingMode,
                    'error_code' => $isOutOfStock ? 'INSUFFICIENT_STOCK' : 'STALE_INVENTORY',
                    'message' => $isOutOfStock
                        ? "Only {$availableStock} units are currently available for '{$product->name}'{$sizeLabel}. Please reduce the quantity."
                        : "Available inventory for '{$product->name}' has changed to {$availableStock} units. Please recalculate your Full Stock purchase.",
                ];
            } elseif ($isBelowMoq || $isInvalidMultiple) {
                $violations[] = [
                    'item_id' => $it['id'],
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'variant_id' => $variant?->id,
                    'size' => $variant?->size ?? ($size ?: 'Assorted'),
                    'color' => $variant?->color ?? $product->color_name,
                    'sku' => $variant?->sku ?? $product->sku,
                    'requested_quantity' => $requestedQty,
                    'available_quantity' => $availableStock,
                    'moq' => $effectiveMoq,
                    'pricing_mode' => $pricingMode,
                    'error_code' => $isBelowMoq ? 'BELOW_MOQ' : 'INVALID_MOQ_MULTIPLE',
                    'message' => $isBelowMoq
                        ? "Order quantity for '{$product->name}' ({$requestedQty} pcs) is below the minimum order quantity of {$effectiveMoq} pcs."
                        : "Order quantity for '{$product->name}' ({$requestedQty} pcs) must be an exact multiple of the MOQ ({$effectiveMoq} pcs).",
                ];
            }

            $validatedList[] = [
                'item_id' => $it['id'],
                'product_id' => $product->id,
                'variant_id' => $variant?->id,
                'size' => $variant?->size ?? ($size ?: 'Assorted'),
                'requested_quantity' => $requestedQty,
                'available_quantity' => $availableStock,
                'moq' => $effectiveMoq,
                'is_valid' => $isValid,
            ];
        }

        $hasPreorderInList = false;
        $hasReadyStockInList = false;
        foreach ($itemsToValidate as $it) {
            $pId = $it['product_id'];
            $prod = is_numeric($pId) ? Product::find((int) $pId) : Product::where('slug', $pId)->orWhere('sku', $pId)->first();
            if ($prod && !$prod->is_sold_out && $prod->status === 'published') {
                if ($prod->is_preorder) {
                    $hasPreorderInList = true;
                } else {
                    $hasReadyStockInList = true;
                }
            }
        }
        if ($hasPreorderInList && $hasReadyStockInList) {
            $violations[] = [
                'error_code' => 'INCOMPATIBLE_CART_ITEMS',
                'message' => 'Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.',
            ];
        }

        return response()->json([
            'success' => true,
            'is_valid' => empty($violations),
            'violations' => $violations,
            'items' => $validatedList,
        ], 200);
    }
}
