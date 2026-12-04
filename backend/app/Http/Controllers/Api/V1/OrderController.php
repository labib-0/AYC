<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Requests\Order\CreateOrderRequest;
use App\Http\Resources\Api\V1\OrderResource;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Inventory;
use App\Models\Order;
use App\Models\OrderIdempotencyKey;
use App\Models\OrderItem;
use App\Models\OrderStatusEvent;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Quotation;
use App\Exceptions\InsufficientStockException;
use App\Exceptions\InvalidMoqMultipleException;
use App\Services\Order\OrderCalculationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class OrderController extends ApiController
{
    /**
     * GET /api/v1/orders
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return $this->unauthorized();
        }

        $orders = $user->orders()
            ->with(['items.product.variants', 'items.variant', 'items.deliveredByAdmin', 'statusEvents', 'payments', 'refunds'])
            ->orderBy('created_at', 'desc')
            ->get();

        return $this->success(OrderResource::collection($orders), 'Orders retrieved');
    }

    /**
     * GET /api/v1/orders/{id}
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();

        $query = Order::with(['items.product.variants', 'items.variant', 'items.deliveredByAdmin', 'statusEvents', 'payments', 'refunds']);

        if (is_numeric($id)) {
            $order = $query->where('id', (int) $id)->first();
        } else {
            $order = $query->where('order_number', $id)->first();
        }

        if (!$order) {
            return $this->notFound('Order not found');
        }

        // Enforce customer ownership: unauthenticated users cannot view customer orders, and customers cannot view other customers' orders
        if ($order->user_id !== null) {
            if (!$user) {
                return $this->unauthorized('Authentication required to view this order');
            }
            if ($order->user_id !== $user->id && !$user->isAdmin()) {
                return $this->forbidden('You are not authorized to view this order');
            }
        } else {
            // Guest order: only allowed for admin or matching email
            if (!$user || !$user->isAdmin()) {
                $guestEmail = $request->query('email') ?? $request->input('email');
                if (!$guestEmail || strtolower(trim($guestEmail)) !== strtolower(trim($order->email ?? ''))) {
                    if (!$user || strtolower(trim($user->email)) !== strtolower(trim($order->email ?? ''))) {
                        return $this->forbidden('You are not authorized to view this guest order');
                    }
                }
            }
        }

        return $this->success(new OrderResource($order), 'Order details retrieved');

    }

    /**
     * POST /api/v1/checkout/validate
     * Pre-validates checkout items, promo code, and shipping without placing the order.
     */
    public function validateCheckout(Request $request, OrderCalculationService $calculationService): JsonResponse
    {
        $user = $request->user('sanctum') ?? $request->user();

        if ($user && ($user->isAdmin() || !$user->isCustomer())) {
            return $this->forbidden('Only customer accounts may perform checkout.');
        }

        // Resolve Items to Process (from request items or active cart)
        $itemsToProcess = [];
        if ($request->filled('items') && is_array($request->input('items'))) {
            $itemsToProcess = $request->input('items');
        } else {
            $activeCart = null;
            if ($user) {
                $activeCart = Cart::where('user_id', $user->id)
                    ->where('status', 'active')
                    ->with(['items.product', 'items.variant'])
                    ->first();
            } else {
                $sessionId = (string) ($request->header('X-Session-Id') ?? $request->input('session_id') ?? session()->getId());
                if (!empty($sessionId)) {
                    $activeCart = Cart::where('session_id', $sessionId)
                        ->where('status', 'active')
                        ->with(['items.product', 'items.variant'])
                        ->first();
                }
            }

            if ($activeCart && $activeCart->items->isNotEmpty()) {
                foreach ($activeCart->items as $cartItem) {
                    $itemsToProcess[] = [
                        'product_id' => $cartItem->product_id,
                        'variant_id' => $cartItem->product_variant_id,
                        'size' => $cartItem->size,
                        'quantity' => (int) $cartItem->quantity,
                        'pricing_mode' => $cartItem->pricing_mode,
                        'package_breakdown' => $cartItem->package_breakdown,
                    ];
                }
            }
        }

        if (empty($itemsToProcess)) {
            return $this->error('No items provided for checkout validation.', 422);
        }

        // Verify sold out and incompatible cart mixing
        $hasPreorder = false;
        $hasReadyStock = false;
        foreach ($itemsToProcess as $item) {
            $pId = $item['product_id'] ?? null;
            $prod = is_numeric($pId) ? Product::find((int) $pId) : Product::where('slug', $pId)->orWhere('sku', $pId)->first();
            if ($prod) {
                if ($prod->is_sold_out) {
                    return $this->error("Product '{$prod->name}' is sold out and cannot be purchased.", 422);
                }
                if ($prod->is_preorder) {
                    $hasPreorder = true;
                } else {
                    $hasReadyStock = true;
                }
            }
        }
        if ($hasPreorder && $hasReadyStock) {
            return $this->error("Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.", 422);
        }

        try {
            $calc = $calculationService->calculate(
                itemsInput: $itemsToProcess,
                couponCode: $request->input('coupon_code'),
                shippingMethod: $request->input('shipping_method'),
                carrier: $request->input('carrier'),
                shippingCostOverride: $request->filled('shipping_cost') ? (float) $request->input('shipping_cost') : null,
                shippingSnapshotReq: $request->input('shipping_snapshot'),
                otherCharges: (float) $request->input('other_charges', 0.0),
                user: $user,
                shippingDeliveryMode: $request->input('shipping_delivery_mode') ?? $request->input('shippingDeliveryMode'),
                shippingServiceType: $request->input('shipping_service_type'),
                shippingCountryCode: $request->input('shipping_country_code') ?? $request->input('shippingCountryCode') ?? $request->input('country_code')
            );

            return $this->success($calc, 'Checkout preview calculated successfully');
        } catch (\InvalidArgumentException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /**
     * POST /api/v1/orders
     */
    public function store(CreateOrderRequest $request): JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        if (!$user) {
            return $this->unauthorized('Please log in to continue to checkout.');
        }

        if ($user->isAdmin() || !$user->isCustomer()) {
            return $this->forbidden('Only customer accounts may perform checkout.');
        }

        $botError = app(\App\Services\Security\NativeBotProtectionService::class)
            ->validateSubmission($request, 'order-checkout', minSeconds: 1, requireToken: true);
        if ($botError !== null) {
            return $this->error($botError, 422);
        }

        // 1. Resolve Items to Purchase (from active cart or request payload)
        $itemsToProcess = [];
        $activeCart = Cart::where('user_id', $user->id)
            ->where('status', 'active')
            ->with(['items.product', 'items.variant'])
            ->first();

        if ($activeCart && $activeCart->items->isNotEmpty()) {
            foreach ($activeCart->items as $cartItem) {
                $itemsToProcess[] = [
                    'product_id' => $cartItem->product_id,
                    'variant_id' => $cartItem->product_variant_id,
                    'size' => $cartItem->size,
                    'quantity' => (int) $cartItem->quantity,
                    'pricing_mode' => $cartItem->pricing_mode,
                    'package_breakdown' => $cartItem->package_breakdown,
                ];
            }
        } elseif ($request->filled('items') && is_array($request->input('items'))) {
            foreach ($request->input('items') as $rawItem) {
                $itemsToProcess[] = [
                    'product_id' => $rawItem['product_id'] ?? $rawItem['productId'] ?? null,
                    'variant_id' => $rawItem['variant_id'] ?? $rawItem['variantId'] ?? null,
                    'size' => $rawItem['size'] ?? null,
                    'quantity' => (int) ($rawItem['quantity'] ?? 1),
                    'pricing_mode' => $rawItem['pricing_mode'] ?? $rawItem['pricingMode'] ?? null,
                    'package_breakdown' => $rawItem['package_breakdown'] ?? $rawItem['packageBreakdown'] ?? null,
                ];
            }
        }

        if (empty($itemsToProcess)) {
            return $this->error('Your cart is empty. Please add items before placing an order.', 422);
        }

        // Verify sold out and incompatible cart mixing
        $hasPreorder = false;
        $hasReadyStock = false;
        foreach ($itemsToProcess as $item) {
            $pId = $item['product_id'] ?? null;
            $prod = is_numeric($pId) ? Product::find((int) $pId) : Product::where('slug', $pId)->orWhere('sku', $pId)->first();
            if ($prod) {
                if ($prod->is_sold_out) {
                    return $this->error("Product '{$prod->name}' is sold out and cannot be purchased.", 422);
                }
                if ($prod->is_preorder) {
                    $hasPreorder = true;
                } else {
                    $hasReadyStock = true;
                }
            }
        }
        if ($hasPreorder && $hasReadyStock) {
            return $this->error("Ready Stock and Pre-Order products cannot be ordered together. Please place them as separate orders.", 422);
        }

        $paymentMethod = $request->input('payment_method', 'card');

        // B2B Payment Terms Verification (Net 30 / Net 60 / Terms)
        $isTerms = in_array($paymentMethod, ['net_30', 'net_60', 'terms']);
        if ($isTerms) {
            if (!$user || !$user->isCustomer() || $user->b2b_approval_status !== 'approved' || empty($user->b2b_payment_terms) || $user->b2b_payment_terms === 'none') {
                return $this->forbidden('Commercial payment terms (Net 30 / Net 60) are restricted to approved B2B wholesale accounts.');
            }
        }

        $email = $request->input('email', $user->email);
        if (empty($email)) {
            $email = $user->email;
        }
        $shippingName = $request->input('shipping_name');
        $shippingPhone = $request->input('shipping_phone');
        $shippingAddress1 = $request->input('shipping_address1');
        $shippingAddress2 = $request->input('shipping_address2');
        $shippingCity = $request->input('shipping_city');
        $shippingRegion = $request->input('shipping_region');
        $shippingPostalCode = $request->input('shipping_postal_code');
        $rawCountryInput = $request->input('shipping_country_code')
            ?: ($request->input('shipping_country')
            ?: ($request->input('country_code')
            ?: ($request->input('country') ?: null)));

        // If country is omitted but customer has an existing saved address with a valid country, restore and use that value
        if ((empty($rawCountryInput) || trim((string) $rawCountryInput) === '') && $user) {
            $userAddr = \App\Models\Address::where('user_id', $user->id)
                ->whereNotNull('country_code')
                ->where('country_code', '!=', '')
                ->orderByDesc('is_default')
                ->first();
            if ($userAddr && !empty($userAddr->country_code)) {
                $rawCountryInput = $userAddr->country_code;
            }
        }

        if (empty($rawCountryInput) || trim((string) $rawCountryInput) === '') {
            return response()->json([
                'success' => false,
                'message' => 'A valid shipping destination country is required.',
                'error_code' => 'SHIPPING_COUNTRY_REQUIRED',
            ], 422);
        }

        $resolvedCountryCode = \App\Services\Documents\DocumentHelper::resolveCountryCode(trim((string) $rawCountryInput));
        if (!$resolvedCountryCode || !isset(\App\Services\Documents\DocumentHelper::ISO_COUNTRY_NAMES[$resolvedCountryCode])) {
            return response()->json([
                'success' => false,
                'message' => "The selected country '{$rawCountryInput}' is invalid.",
                'error_code' => 'INVALID_SHIPPING_COUNTRY',
            ], 422);
        }

        $shippingCountryCode = $resolvedCountryCode;
        $notes = $request->input('notes');

        $shippingMethodReq = $request->input('shipping_method');
        $shippingDeliveryModeReq = $request->input('shipping_delivery_mode');
        $shippingServiceTypeReq = $request->input('shipping_service_type');
        $carrierReq = $request->input('carrier');
        $shippingCostReq = $request->input('shipping_cost');
        $shippingQuoteIdReq = $request->input('shipping_quote_id');
        $shippingSnapshotReq = $request->input('shipping_snapshot');
        $otherChargesReq = (float) $request->input('other_charges', 0.0);
        $couponCodeReq = $request->input('coupon_code');
        $discountAmountReq = $request->input('discount_amount');

        // Idempotency Protection:
        // Support client-supplied idempotency key (via X-Idempotency-Key header or idempotency_key parameter)
        // to prevent duplicate order submissions and double inventory deductions upon connection retries.
        $idempotencyKey = $request->header('X-Idempotency-Key') ?: $request->input('idempotency_key');
        $idempotencyRecord = null;

        if (!empty($idempotencyKey)) {
            $payloadHash = OrderIdempotencyKey::computePayloadHash(
                userId: $user->id,
                items: $itemsToProcess,
                shipping: [
                    'country_code' => $shippingCountryCode,
                    'postal_code' => $shippingPostalCode,
                    'address1' => $shippingAddress1,
                ],
                paymentMethod: $paymentMethod,
                couponCode: $couponCodeReq,
            );

            $existing = OrderIdempotencyKey::where('key', $idempotencyKey)->first();

            if ($existing) {
                if ((int) $existing->user_id !== (int) $user->id) {
                    return $this->forbidden('Idempotency key does not belong to the authenticated user.');
                }

                if ($existing->request_hash !== $payloadHash) {
                    return $this->error('Idempotency key was already used with a different order payload.', 422);
                }

                if ($existing->status === OrderIdempotencyKey::STATUS_COMPLETED) {
                    return response()->json($existing->response_payload, $existing->response_code ?: 200);
                }

                if ($existing->status === OrderIdempotencyKey::STATUS_PROCESSING) {
                    if ($existing->locked_at && $existing->locked_at->gt(now()->subSeconds(60))) {
                        return response()->json([
                            'success' => false,
                            'message' => 'An order submission with this idempotency key is currently being processed. Please wait.',
                        ], 409, ['Retry-After' => '3']);
                    }
                    $existing->update(['locked_at' => now()]);
                } else {
                    $existing->update([
                        'status' => OrderIdempotencyKey::STATUS_PROCESSING,
                        'locked_at' => now(),
                        'error_message' => null,
                    ]);
                }
                $idempotencyRecord = $existing;
            } else {
                try {
                    $idempotencyRecord = OrderIdempotencyKey::create([
                        'key' => $idempotencyKey,
                        'user_id' => $user->id,
                        'request_hash' => $payloadHash,
                        'status' => OrderIdempotencyKey::STATUS_PROCESSING,
                        'locked_at' => now(),
                        'expires_at' => now()->addHours(24),
                    ]);
                } catch (\Illuminate\Database\UniqueConstraintViolationException|\Illuminate\Database\QueryException $e) {
                    $idempotencyRecord = OrderIdempotencyKey::where('key', $idempotencyKey)->first();
                    if ($idempotencyRecord && (int) $idempotencyRecord->user_id !== (int) $user->id) {
                        return $this->forbidden('Idempotency key does not belong to the authenticated user.');
                    }
                    if ($idempotencyRecord && $idempotencyRecord->request_hash !== $payloadHash) {
                        return $this->error('Idempotency key was already used with a different order payload.', 422);
                    }
                    if ($idempotencyRecord && $idempotencyRecord->status === OrderIdempotencyKey::STATUS_COMPLETED) {
                        return response()->json($idempotencyRecord->response_payload, $idempotencyRecord->response_code ?: 200);
                    }
                    return response()->json([
                        'success' => false,
                        'message' => 'An order submission with this idempotency key is currently being processed. Please wait.',
                    ], 409, ['Retry-After' => '3']);
                }
            }
        }

        // 2. Execute Order Creation in a Database Transaction
        try {
            $order = DB::transaction(function () use (
                $itemsToProcess,
                $user,
                $activeCart,
                $paymentMethod,
                $isTerms,
                $email,
                $shippingName,
                $shippingPhone,
                $shippingAddress1,
                $shippingAddress2,
                $shippingCity,
                $shippingRegion,
                $shippingPostalCode,
                $shippingCountryCode,
                $notes,
                $shippingMethodReq,
                $shippingDeliveryModeReq,
                $shippingServiceTypeReq,
                $carrierReq,
                $shippingCostReq,
                $shippingQuoteIdReq,
                $shippingSnapshotReq,
                $otherChargesReq,
                $couponCodeReq,
                $discountAmountReq
            ) {
                $validatedLines = [];
                $subtotal = 0.0;
                $isB2b = $user && ($user->isCustomer() || $user->isAdmin());

                // Re-validate and lock stock for each item
                foreach ($itemsToProcess as $item) {
                    $productId = $item['product_id'];
                    $variantId = $item['variant_id'];
                    $size = $item['size'];
                    $quantity = $item['quantity'];
                    $pricingMode = $item['pricing_mode'] ?? null;
                    $packageBreakdown = $item['package_breakdown'];

                    $product = is_numeric($productId)
                        ? Product::with(['images', 'brand', 'pricingTiers', 'packageAllocations', 'variants', 'shippingPackageProfiles', 'shippingCountryRates'])->find((int) $productId)
                        : null;

                    if (!$product && !empty($productId)) {
                        $product = Product::with(['images', 'brand', 'pricingTiers', 'packageAllocations', 'variants', 'shippingPackageProfiles', 'shippingCountryRates'])
                            ->where('slug', $productId)
                            ->orWhere('sku', $productId)
                            ->first();
                    }
                    if (!$product) {
                        throw new \Exception("Product '{$productId}' was not found.", 422);
                    }
                    if ($product->status !== 'published') {
                        throw new \Exception("Product '{$product->name}' is currently unavailable.", 422);
                    }
                    if ($product->is_sold_out) {
                        throw new \Exception("Product '{$product->name}' is sold out and cannot be purchased.", 422);
                    }

                    $totalStock = (int) $product->getTotalAvailableStock();

                    // Server-Side Authoritative MOQ, Increment, and Pricing Tier Enforcement
                    if ($pricingMode !== null && ($pricingError = $product->validatePricingModeSelection((string) $pricingMode, $quantity)) !== null) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'pricing_mode' => [$pricingError]
                        ]);
                    }
                    $isFullStock = ($pricingMode === 'full_stock');
                    $effectiveMoq = max(1, (int) $product->moq);
                    if ($isFullStock) {
                        if ($quantity > $totalStock) {
                            throw new InsufficientStockException(
                                "Requested Full Stock quantity ({$quantity} pcs) exceeds current available stock ({$totalStock} pcs) for '{$product->name}'.",
                                [
                                    'product_id' => $product->id,
                                    'product_name' => $product->name,
                                    'requested_quantity' => $quantity,
                                    'available_quantity' => $totalStock,
                                ]
                            );
                        }
                        if ($quantity !== $totalStock && (!$product->packageAllocations()->exists() || $quantity !== $product->getCompletePackageStock())) {
                            throw new InsufficientStockException(
                                "Available inventory has changed ({$totalStock} pcs). Please recalculate Full Stock for '{$product->name}'.",
                                [
                                    'product_id' => $product->id,
                                    'product_name' => $product->name,
                                    'requested_quantity' => $quantity,
                                    'available_quantity' => $totalStock,
                                ]
                            );
                        }
                    } elseif ($effectiveMoq > 1) {
                        if ($quantity < $effectiveMoq) {
                            throw new InvalidMoqMultipleException(
                                "Minimum order quantity (MOQ) for '{$product->name}' is {$effectiveMoq} pcs.",
                                [
                                    'code' => 'BELOW_MOQ',
                                    'product_id' => $product->id,
                                    'product_name' => $product->name,
                                    'moq' => $effectiveMoq,
                                    'requested_quantity' => $quantity,
                                ]
                            );
                        }
                        if ($quantity % $effectiveMoq !== 0) {
                            throw new InvalidMoqMultipleException(
                                "Order quantity for '{$product->name}' must be a multiple of {$effectiveMoq} pcs.",
                                [
                                    'code' => 'INVALID_MOQ_MULTIPLE',
                                    'product_id' => $product->id,
                                    'product_name' => $product->name,
                                    'moq' => $effectiveMoq,
                                    'requested_quantity' => $quantity,
                                ]
                            );
                        }
                    }

                    $hasAllocations = $product->packageAllocations()->exists();

                    // Reject customer-selected variant bypass when package allocations exist
                    if ($hasAllocations && ($variantId || (!empty($size) && !in_array($size, ['Assorted', 'Standard Assorted', 'Universal Package'])))) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'package' => ["Individual size/variant ordering is not allowed for '{$product->name}'. Products must be purchased as complete universal packages."]
                        ]);
                    }

                    $packageBreakdown = null;
                    $lockedVariants = [];

                    if ($hasAllocations) {
                        // Wholesale Universal Package Assortment Purchase
                        $isFullStock = ($pricingMode === 'full_stock' || $quantity === $product->getCompletePackageStock());
                        $packageBreakdown = $product->getPackageBreakdownForQuantity($quantity, $isFullStock);

                        if (is_array($packageBreakdown) && count($packageBreakdown) > 0) {
                            foreach ($packageBreakdown as $bd) {
                                $vId = $bd['product_variant_id'] ?? null;
                                $qtyToDeduct = (int) ($bd['quantity'] ?? 0);
                                
                                if ($qtyToDeduct > 0) {
                                    $variant = null;
                                    if ($vId) {
                                        $variant = ProductVariant::where('id', $vId)->lockForUpdate()->first();
                                    }
                                    if (!$variant) {
                                        $variant = ProductVariant::where('product_id', $product->id)
                                            ->where('color', $bd['color'] ?? '')
                                            ->where('size', $bd['size'] ?? '')
                                            ->lockForUpdate()
                                            ->first();
                                    }
                                    if (!$variant || $variant->stock < $qtyToDeduct) {
                                        if (!$product->is_preorder) {
                                            $av = $variant ? (int) $variant->stock : 0;
                                            $cLabel = $bd['color'] ?? '';
                                            $sizeLabel = $bd['size'] ?? '';
                                            throw new InsufficientStockException(
                                                "Insufficient stock for '{$product->name}' variant '{$cLabel} / {$sizeLabel}' (Requested: {$qtyToDeduct}, Available: {$av}).",
                                                [
                                                    'product_id' => $product->id,
                                                    'product_name' => $product->name,
                                                    'variant_id' => $variant?->id,
                                                    'size' => $sizeLabel,
                                                    'color' => $cLabel,
                                                    'sku' => $variant?->sku ?? $product->sku,
                                                    'requested_quantity' => $qtyToDeduct,
                                                    'available_quantity' => $av,
                                                ]
                                            );
                                        }
                                    }
                                    if ($variant) {
                                        $lockedVariants[] = [
                                            'variant' => $variant,
                                            'deduct_qty' => $qtyToDeduct
                                        ];
                                    }
                                }
                            }
                        }
                    } else {
                        // Fallback for non-package legacy products
                        if (!$variantId && !empty($size) && $size !== 'Assorted') {
                            $vMatch = ProductVariant::where('product_id', $product->id)->where('size', $size)->first();
                            if ($vMatch) {
                                $variantId = $vMatch->id;
                            }
                        }

                        if ($variantId) {
                            $variant = ProductVariant::where('id', $variantId)->lockForUpdate()->first();
                            $av = $variant ? (int) $variant->stock : 0;
                            if (!$variant || $av < $quantity) {
                                if (!$product->is_preorder) {
                                    throw new InsufficientStockException(
                                        "Insufficient stock for '{$product->name}' size {$size} (Requested: {$quantity}, Available: {$av}).",
                                        [
                                            'product_id' => $product->id,
                                            'product_name' => $product->name,
                                            'variant_id' => $variant?->id,
                                            'size' => $variant?->size ?? $size,
                                            'color' => $variant?->color ?? $product->color_name,
                                            'sku' => $variant?->sku ?? $product->sku,
                                            'requested_quantity' => $quantity,
                                            'available_quantity' => $av,
                                        ]
                                    );
                                }
                            }
                            if ($variant) {
                                $lockedVariants[] = [
                                    'variant' => $variant,
                                    'deduct_qty' => $quantity,
                                ];
                            }
                        } else {
                            if ($quantity > $totalStock) {
                                if (!$product->is_preorder) {
                                    throw new InsufficientStockException(
                                        "Insufficient stock for '{$product->name}' (Requested: {$quantity}, Available: {$totalStock}).",
                                        [
                                            'product_id' => $product->id,
                                            'product_name' => $product->name,
                                            'variant_id' => null,
                                            'size' => $size ?: 'Assorted',
                                            'color' => $product->color_name,
                                            'sku' => $product->sku,
                                            'requested_quantity' => $quantity,
                                            'available_quantity' => $totalStock,
                                        ]
                                    );
                                }
                            }
                        }
                    }

                    // Strict Server-Side Tiered Pricing Resolution (USD)
                    $unitPrice = $product->getUnitPriceForQuantity($quantity, $pricingMode);

                    // Reject client-manipulated or stale frontend unit prices
                    $claimedPrice = $item['unit_price'] ?? $item['unitPrice'] ?? $item['price'] ?? null;
                    if ($claimedPrice !== null && is_numeric($claimedPrice)) {
                        $clientPrice = (float) $claimedPrice;
                        if (abs($clientPrice - $unitPrice) > 0.01) {
                            $authFormatted = number_format($unitPrice, 2);
                            $clientFormatted = number_format($clientPrice, 2);
                            throw new \Exception(
                                "Price mismatch for '{$product->name}'. Authoritative price for {$quantity} pcs is \${$authFormatted}, but received \${$clientFormatted}. Please refresh your cart.",
                                422
                            );
                        }
                    }

                    $lineTotal = round($unitPrice * $quantity, 2);
                    $subtotal += $lineTotal;

                    $image = $product->images->first()?->image_url ?: '/placeholder.jpg';

                    $validatedLines[] = [
                        'product_id' => $product->id,
                        'product' => $product,
                        'product_variant_id' => $hasAllocations ? null : $variantId,
                        'product_name' => $product->name,
                        'product_slug' => $product->slug,
                        'sku' => $product->sku,
                        'variant_title' => $hasAllocations ? 'Assorted Package' : ($size ? "Size: {$size}" : null),
                        'size' => $hasAllocations ? 'Assorted' : $size,
                        'color' => $product->color_name,
                        'product_image_url' => $image,
                        'unit_price' => $unitPrice,
                        'buying_price_at_sale' => $product->cost_price !== null ? (float) $product->cost_price : null,
                        'quantity' => $quantity,
                        'line_total' => $lineTotal,
                        'package_breakdown' => $packageBreakdown,
                        'locked_variants' => $lockedVariants,
                    ];
                }

                // Process Coupon / Discounts (Authoritative Server-Side Only; ignore arbitrary client discount_amount)
                $discountAmount = 0.00;
                $couponDiscountAmount = 0.00;
                $appliedCoupon = null;
                if (!empty($couponCodeReq)) {
                    $coupon = Coupon::where('code', strtoupper(trim((string) $couponCodeReq)))
                        ->lockForUpdate()
                        ->first();
                    if ($coupon && $coupon->isValid()) {
                        if (!$coupon->min_spend || $subtotal >= (float) $coupon->min_spend) {
                            if ($coupon->discount_type === 'percentage') {
                                $couponDiscountAmount = round(($subtotal * (float) $coupon->discount_value) / 100, 2);
                                if ($coupon->max_discount && $couponDiscountAmount > (float) $coupon->max_discount) {
                                    $couponDiscountAmount = (float) $coupon->max_discount;
                                }
                            } else {
                                $couponDiscountAmount = min($subtotal, (float) $coupon->discount_value);
                            }
                            $couponDiscountAmount = min($subtotal, max(0.0, round($couponDiscountAmount, 2)));
                            $discountAmount = $couponDiscountAmount;
                            $coupon->increment('usage_count');
                            $appliedCoupon = $coupon;
                        }
                    }
                }

                // Authoritative Manager Commission Snapshot
                $commissionService = new \App\Services\Coupon\CouponManagerCommissionService();
                $manualDiscountAmount = $appliedCoupon ? max(0.0, round($discountAmount - $couponDiscountAmount, 2)) : $discountAmount;
                $totalPieceQuantity = (int) array_sum(array_column($validatedLines, 'quantity'));
                $commissionSnapshot = $commissionService->calculate(
                    coupon: $appliedCoupon,
                    subtotal: $subtotal,
                    customerCouponDiscount: $couponDiscountAmount,
                    manualCustomerDiscount: $manualDiscountAmount,
                    totalQuantity: $totalPieceQuantity,
                    totalQuantityOrItems: $validatedLines
                );

                // Authoritative Product-Specific Per-Piece Shipping & Physical Logistics Calculation (USD)
                $weightShipping = app(\App\Services\Shipping\WeightBasedShippingService::class);
                $productShippingPricing = app(\App\Services\Shipping\ProductShippingPricingService::class);
                $rawDeliveryMode = $shippingDeliveryModeReq ?: ($shippingServiceTypeReq ?: $shippingMethodReq);
                $deliveryMode = $productShippingPricing->normalizeMethod($rawDeliveryMode);

                if ($deliveryMode === null) {
                    throw new \InvalidArgumentException('Only DOOR TO DOOR, SEA CARGO, and FOB shipping methods are available for customer checkout.');
                }

                $pricingLines = array_map(
                    fn ($vl) => ['product' => $vl['product'], 'quantity' => $vl['quantity']],
                    $validatedLines
                );

                $shippingCalc = $productShippingPricing->calculateOrderShipping(
                    lines: $pricingLines,
                    rawMethod: $deliveryMode,
                    rawCountryCode: $shippingCountryCode,
                    throwOnInvalid: true
                );

                // Packaging/weight retained purely as physical export logistics metadata
                $physicalLogistics = $weightShipping->calculateOrderShipping(
                    lines: $pricingLines,
                    deliveryMode: 'fob',
                    options: [
                        'client_shipping_snapshot' => is_array($shippingSnapshotReq) ? $shippingSnapshotReq : null,
                    ],
                    throwOnInvalid: false
                );

                $shippingCost = (float) $shippingCalc['shipping_cost'];
                $carrierName = $carrierReq ?: $shippingCalc['carrier'];
                $shippingMethodName = $shippingCalc['shipping_method'];
                $shippingRatePerKgUsd = null;
                $shippingWeightKg = $physicalLogistics['total_weight_kg'];
                $shippingIncludedInPayable = (bool) ($shippingCalc['shipping_included_in_payable'] ?? ($deliveryMode === \App\Services\Shipping\ProductShippingPricingService::MODE_DOOR_TO_DOOR));
                $shippingPricingModel = $shippingCalc['pricing_model'] ?? (
                    $deliveryMode === \App\Services\Shipping\ProductShippingPricingService::MODE_DOOR_TO_DOOR
                        ? \App\Services\Shipping\ProductShippingPricingService::PRICING_MODEL
                        : \App\Services\Shipping\ProductShippingPricingService::PRICING_MODEL_FOB
                );

                $taxService = app(\App\Services\Tax\TaxCalculationService::class);
                $taxCalc = $taxService->calculate($subtotal, $discountAmount);
                $taxRatePercent = $taxCalc['rate_percent'];
                $taxAmount = $taxCalc['tax_amount'];
                $otherCharges = max(0.0, (float) $otherChargesReq);
                $totalAmount = round($taxCalc['net_merchandise_value'] + ($shippingIncludedInPayable ? $shippingCost : 0.0) + $taxAmount + $otherCharges, 2);

                $physicalSnap = is_array($physicalLogistics['shipping_snapshot'] ?? null)
                    ? $physicalLogistics['shipping_snapshot']
                    : [];
                $clientSnap = is_array($shippingSnapshotReq) ? $shippingSnapshotReq : [];

                $immutableShippingSnapshot = array_merge(
                    $clientSnap,
                    $physicalSnap,
                    [
                        'pricing_model' => $shippingPricingModel,
                        'delivery_mode' => $shippingCalc['delivery_mode'] ?? $shippingDeliveryModeReq,
                        'shipping_method' => $shippingMethodName,
                        'country_code' => $shippingCountryCode,
                        'shipping_included_in_payable' => $shippingIncludedInPayable,
                        'quoted_shipping_charge' => $shippingIncludedInPayable ? $shippingCost : null,
                        'gross_weight' => $physicalSnap['gross_weight'] ?? $shippingWeightKg,
                        'net_weight' => $physicalSnap['net_weight'] ?? null,
                        'total_cbm' => $physicalSnap['total_cbm'] ?? null,
                        'cbm' => $physicalSnap['cbm'] ?? null,
                        'carton_count' => $physicalSnap['carton_count'] ?? null,
                        'carrier' => $carrierName,
                        'per_piece_lines' => $shippingCalc['line_items'] ?? [],
                        'notes' => $deliveryMode === \App\Services\Shipping\ProductShippingPricingService::MODE_FOB
                            ? ($clientSnap['notes'] ?? 'FOB — International shipping arranged by buyer.')
                            : ($clientSnap['notes'] ?? null),
                        'destination' => [
                            'name' => $shippingName,
                            'phone' => $shippingPhone,
                            'email' => $email,
                            'address1' => $shippingAddress1,
                            'address2' => $shippingAddress2,
                            'city' => $shippingCity,
                            'region' => $shippingRegion,
                            'postal_code' => $shippingPostalCode,
                            'country_code' => $shippingCountryCode,
                        ],
                        'quote_reference_id' => $shippingQuoteIdReq ?? ($shippingSnapshotReq['quote_reference_id'] ?? null),
                        'chargeable_weight' => $shippingWeightKg ?? ($shippingSnapshotReq['gross_weight'] ?? null),
                    ]
                );

                // Generate Unique Order Number
                do {
                    $orderNumber = 'AYN-' . date('Ymd') . '-' . strtoupper(Str::random(6));
                } while (Order::where('order_number', $orderNumber)->exists());

                // Determine initial payment status
                $isPaid = $paymentMethod === 'card';
                $paymentStatus = $isPaid ? 'paid' : 'pending';
                $orderStatus = ($isPaid || $isTerms) ? 'processing' : 'pending';

                // Create Order
                $createdOrder = Order::create([
                    'order_number' => $orderNumber,
                    'user_id' => $user->id,
                    'coupon_id' => $appliedCoupon?->id,
                    'coupon_code' => $appliedCoupon?->code,
                    'status' => $orderStatus,
                    'payment_status' => $paymentStatus,
                    'fulfillment_status' => 'unfulfilled',
                    'currency' => 'USD',
                    'subtotal' => $subtotal,
                    'shipping_cost' => $shippingCost,
                    'shipping_delivery_mode' => $deliveryMode,
                    'shipping_pricing_model' => $shippingPricingModel,
                    'shipping_rate_per_kg_usd' => $shippingRatePerKgUsd,
                    'shipping_weight_kg' => $shippingWeightKg,
                    'shipping_included_in_payable' => $shippingIncludedInPayable,
                    'tax_rate' => $taxRatePercent,
                    'tax_amount' => $taxAmount,
                    'other_charges' => $otherCharges,
                    'discount_amount' => $discountAmount,
                    'coupon_discount_amount' => $appliedCoupon ? $couponDiscountAmount : null,
                    'coupon_manager_user_id' => $commissionSnapshot['owner_user_id'] ?? null,
                    'coupon_manager_name' => $commissionSnapshot['owner_name'] ?? null,
                    'coupon_manager_email' => $commissionSnapshot['owner_email'] ?? null,
                    'coupon_manager_commission_type' => $commissionSnapshot['commission_type'] ?? null,
                    'coupon_manager_commission_value' => $commissionSnapshot['commission_value'] ?? null,
                    'coupon_manager_commission_piece_quantity' => $commissionSnapshot['piece_quantity'] ?? null,
                    'coupon_commissionable_amount' => $commissionSnapshot['commissionable_amount'] ?? null,
                    'coupon_manager_commission_amount' => $commissionSnapshot['commission_amount'] ?? null,
                    'total_amount' => $totalAmount,
                    'email' => $email,
                    'shipping_name' => $shippingName,
                    'shipping_phone' => $shippingPhone,
                    'shipping_address1' => $shippingAddress1,
                    'shipping_address2' => $shippingAddress2,
                    'shipping_city' => $shippingCity,
                    'shipping_region' => $shippingRegion,
                    'shipping_postal_code' => $shippingPostalCode,
                    'shipping_country_code' => $shippingCountryCode,
                    'shipping_method' => $shippingMethodName,
                    'carrier' => $carrierName,
                    'shipping_quote_id' => $shippingQuoteIdReq,
                    'shipping_snapshot' => $immutableShippingSnapshot,
                    'document_snapshot' => \App\Services\Documents\DocumentHelper::captureSnapshotData(
                        taxRate: $taxRatePercent,
                        taxAmount: $taxAmount,
                        subtotal: $subtotal,
                        discount: $discountAmount,
                        currency: 'USD',
                        freezeIdentity: false
                    ),
                    'payment_method' => $paymentMethod,
                    'notes' => $notes,
                    'placed_at' => now(),
                ]);


                // Create Order Items and Decrement Inventory
                foreach ($validatedLines as $idx => $line) {
                    $wInfo = $physicalLogistics['line_weights'][$idx] ?? null;
                    $shipLine = $shippingCalc['line_items'][$idx] ?? null;
                    OrderItem::create([
                        'order_id' => $createdOrder->id,
                        'product_id' => $line['product_id'],
                        'product_variant_id' => $line['product_variant_id'],
                        'product_name' => $line['product_name'],
                        'product_slug' => $line['product_slug'],
                        'sku' => $line['sku'],
                        'variant_title' => $line['variant_title'],
                        'size' => $line['size'],
                        'color' => $line['color'],
                        'product_image_url' => $line['product_image_url'],
                        'unit_price' => $line['unit_price'],
                        'buying_price_at_sale' => $line['buying_price_at_sale'],
                        'quantity' => $line['quantity'],
                        'unit_weight_kg' => $wInfo['unit_weight_kg'] ?? null,
                        'line_weight_kg' => $wInfo['line_weight_kg'] ?? null,
                        'shipping_method' => $shipLine['shipping_method'] ?? $deliveryMode,
                        'shipping_country_code' => $shipLine['shipping_country_code'] ?? $shippingCountryCode,
                        'shipping_rate_per_piece_usd' => $shipLine['rate_per_piece_usd'] ?? ($shipLine['shipping_rate_per_piece_usd'] ?? null),
                        'shipping_line_total_usd' => $shipLine['line_shipping_total_usd'] ?? ($shipLine['shipping_line_total_usd'] ?? null),
                        'line_total' => $line['line_total'],
                        'package_breakdown' => $line['package_breakdown'],
                    ]);
                }

                // Inventory is strictly decremented ONLY when payment is approved.
                // If payment is already approved at placement (e.g. instant card capture or approved trade terms), decrement immediately.
                if ($isPaid || $isTerms) {
                    $createdOrder->decrementInventory();
                }

                // Create Payment Record
                Payment::create([
                    'order_id' => $createdOrder->id,
                    'transaction_id' => 'txn_' . strtolower(Str::random(16)),
                    'provider' => $paymentMethod,
                    'amount' => $totalAmount,
                    'currency' => 'USD',
                    'status' => $isPaid ? 'succeeded' : 'pending',
                ]);

                // Record Timeline Events
                OrderStatusEvent::create([
                    'order_id' => $createdOrder->id,
                    'user_id' => $user->id,
                    'event_type' => 'order_placed',
                    'message' => "Order #{$orderNumber} placed successfully.",
                ]);

                if ($isPaid) {
                    OrderStatusEvent::create([
                        'order_id' => $createdOrder->id,
                        'user_id' => $user->id,
                        'event_type' => 'payment_succeeded',
                        'message' => "Payment of \${$totalAmount} processed successfully.",
                    ]);
                } elseif ($isTerms) {
                    OrderStatusEvent::create([
                        'order_id' => $createdOrder->id,
                        'user_id' => $user->id,
                        'event_type' => 'payment_terms_approved',
                        'message' => "Commercial credit terms ({$paymentMethod}) approved for B2B order. Processing initiated.",
                    ]);
                }


                // Clear Active Cart
                if ($activeCart) {
                    $activeCart->items()->delete();
                }

                return $createdOrder;
            });

            $order->load(['items', 'statusEvents', 'payments', 'refunds']);

            // Requirement 8: Dispatch canonical lifecycle notifications
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_ORDER_PLACED);
            if ($order->payment_status !== 'paid' && !in_array($order->payment_method, ['net_30', 'net_60', 'terms'])) {
                $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_PAYMENT_PENDING);
            }

            // Step 3: Transactional Order Confirmation Email with PI & Offer Sheet attachments
            try {
                app(\App\Services\Mail\OrderEmailService::class)->queueOrderConfirmation($order);
            } catch (\Throwable $e) {
                // Critical Safety: Mail dispatch failure must NEVER roll back or disrupt a committed order
                \Illuminate\Support\Facades\Log::error("Failed to queue order confirmation email for Order #{$order->order_number}: " . $e->getMessage());
            }

            // Invalidate Coupon Sales cache when an order using a coupon is placed
            if ($order->coupon_id) {
                try {
                    \App\Services\Cache\CouponSalesCacheService::invalidateGlobal();
                    if ($order->coupon_manager_user_id) {
                        \App\Services\Cache\CouponSalesCacheService::invalidateAdmin((int) $order->coupon_manager_user_id);
                    }
                } catch (\Throwable $cacheEx) {
                    \Illuminate\Support\Facades\Log::warning('CouponSalesCacheService::invalidate failed on order placement: ' . $cacheEx->getMessage());
                }
            }

            $responseData = [
                'success' => true,
                'message' => 'Order placed successfully',
                'data' => (new OrderResource($order))->resolve($request),
            ];

            if ($idempotencyRecord) {
                try {
                    $idempotencyRecord->update([
                        'order_id' => $order->id,
                        'status' => OrderIdempotencyKey::STATUS_COMPLETED,
                        'response_code' => 201,
                        'response_payload' => $responseData,
                        'completed_at' => now(),
                    ]);
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::warning("Failed to record idempotency completion for Order #{$order->order_number}: " . $e->getMessage());
                }
            }

            return response()->json($responseData, 201);
        } catch (InsufficientStockException $e) {
            $idempotencyRecord?->update([
                'status' => OrderIdempotencyKey::STATUS_FAILED,
                'error_message' => $e->getMessage(),
            ]);
            return response()->json([
                'success' => false,
                'error_code' => 'INSUFFICIENT_STOCK',
                'message' => $e->getMessage(),
                'errors' => [
                    'stock' => [$e->getMessage()]
                ],
                'data' => $e->getData(),
            ], 422);
        } catch (InvalidMoqMultipleException $e) {
            $idempotencyRecord?->update([
                'status' => OrderIdempotencyKey::STATUS_FAILED,
                'error_message' => $e->getMessage(),
            ]);
            return response()->json([
                'success' => false,
                'error_code' => $e->getData()['code'] ?? 'INVALID_MOQ_MULTIPLE',
                'message' => $e->getMessage(),
                'errors' => [
                    'quantity' => [$e->getMessage()]
                ],
                'data' => $e->getData(),
            ], 422);
        } catch (\Throwable $e) {
            $idempotencyRecord?->update([
                'status' => OrderIdempotencyKey::STATUS_FAILED,
                'error_message' => $e->getMessage(),
            ]);
            $status = $e->getCode() >= 400 && $e->getCode() < 500 ? $e->getCode() : 422;
            return $this->error($e->getMessage(), $status);
        }
    }

    /**
     * POST /api/v1/orders/{id}/cancel
     */
    public function cancel(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return $this->unauthorized();
        }

        $order = Order::with('items')->where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->first();

        if (!$order) {
            return $this->notFound('Order not found');
        }

        if ($order->user_id !== $user->id && $user->role !== 'admin') {
            return $this->forbidden('You cannot cancel this order');
        }

        if (in_array($order->status, ['cancelled', 'delivered', 'shipped', 'returned'])) {
            return $this->error("Cannot cancel an order with status '{$order->status}'", 422);
        }

        $reason = $request->input('reason', 'Buyer requested cancellation');

        DB::transaction(function () use ($order, $user, $reason) {
            $order->update(['status' => 'cancelled']);

            // Authoritative, idempotent inventory restoration:
            // Restores stock ONLY if it was previously decremented (e.g. paid/terms),
            // safely no-ops on unpaid orders to prevent phantom stock inflation.
            $order->restoreInventory($user->id, "Customer cancellation: {$reason}");

            OrderStatusEvent::create([
                'order_id' => $order->id,
                'user_id' => $user->id,
                'event_type' => 'order_cancelled',
                'message' => "Order cancelled: {$reason}",
            ]);
        });

        // Dispatch canonical lifecycle notification
        $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_CANCELLED, "Order cancelled: {$reason}");

        $order->load(['items', 'statusEvents', 'payments', 'refunds']);

        return $this->success(new OrderResource($order), 'Order cancelled successfully');
    }

    /**
     * POST /api/v1/orders/{id}/payment-proof
     */
    public function uploadPaymentProof(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return $this->unauthorized();
        }

        $order = Order::where(function ($q) use ($id) {
            if (is_numeric($id)) {
                $q->where('id', (int) $id);
            } else {
                $q->where('order_number', $id);
            }
        })->first();

        if (!$order) {
            return $this->notFound('Order not found');
        }

        $isAdmin = $user->isAdmin() || $user->role === 'admin';
        if ($order->user_id !== $user->id && !$isAdmin) {
            return $this->forbidden('You are not authorized to update payment proof for this order.');
        }

        if ($isAdmin) {
            $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
            if (!$user->isSuperAdmin() && !$authorization->can($user, 'payment.receipt.verify') && !$authorization->can($user, 'order.edit')) {
                return $this->forbidden("Forbidden: you do not have permission to update payment receipts.");
            }
        }

        if (in_array(strtolower((string) $order->status), ['cancelled', 'refunded'], true)) {
            return $this->error("Order #{$order->order_number} is {$order->status} and payment receipt cannot be updated.", 422);
        }

        if (!$isAdmin && (strtolower((string) $order->payment_status) === 'paid' || $order->payment_confirmed_at !== null)) {
            return $this->error('Order payment has already been approved and confirmed. Resubmission is not permitted.', 422);
        }

        $request->validate([
            'receipt'         => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,gif,bmp,avif,tiff,heic,heif', 'max:10240'],
            'payment_details' => ['nullable', 'string', 'max:2000'],
            'transaction_id'  => ['nullable', 'string', 'max:100'],
            'payment_method'  => ['nullable', 'string', 'max:50'],
            'payer_name'      => ['nullable', 'string', 'max:255'],
            'bank_name'       => ['nullable', 'string', 'max:255'],
            'account_number'  => ['nullable', 'string', 'max:100'],
            'payment_amount'  => ['nullable', 'numeric', 'min:0'],
            'payment_date'    => ['nullable', 'date'],
            'notes'           => ['nullable', 'string', 'max:1000'],
        ]);

        $hasFile = $request->hasFile('receipt');
        $rawPaymentDetails = $request->input('payment_details');
        $existingDetails = is_array($order->payment_details) ? $order->payment_details : (json_decode($order->payment_details, true) ?: []);

        // ─── Resolve payment_details safely ──────────────────────────────────
        if ($rawPaymentDetails !== null && trim((string) $rawPaymentDetails) !== '') {
            $resolvedPaymentDetails = trim((string) $rawPaymentDetails);
        } elseif ($rawPaymentDetails !== null && trim((string) $rawPaymentDetails) === '' && !$hasFile) {
            return $this->error('Please enter your payment details before submitting.', 422);
        } else {
            $legacyTxn  = trim((string) ($request->input('transaction_id') ?? ($existingDetails['transaction_id'] ?? '')));
            $legacyNotes = trim((string) ($request->input('notes') ?? ($existingDetails['notes'] ?? '')));
            $legacyBank  = trim((string) ($request->input('bank_name') ?? ($existingDetails['bank_name'] ?? '')));

            if ($legacyTxn !== '' || $legacyNotes !== '' || $legacyBank !== '') {
                $parts = array_filter([
                    $legacyTxn  ? "Transaction Ref: {$legacyTxn}"  : null,
                    $legacyBank ? "Bank: {$legacyBank}"            : null,
                    $legacyNotes ?: null,
                ]);
                $resolvedPaymentDetails = implode(' | ', $parts);
            } elseif ($hasFile) {
                $resolvedPaymentDetails = $existingDetails['payment_details'] ?? 'Payment receipt attached.';
            } elseif (!empty($existingDetails['payment_details'])) {
                $resolvedPaymentDetails = $existingDetails['payment_details'];
            } else {
                return $this->error('Please enter your payment details before submitting.', 422);
            }
        }

        $path = null;
        $url = null;
        $originalName = null;
        $mimeType = null;
        $newStoredPath = null;
        $oldUrl = $order->payment_proof_url;

        // Convert receipt image to WebP before storing permanently
        if ($hasFile) {
            $file = $request->file('receipt');
            $receiptService = app(\App\Services\ReceiptImageService::class);
            $processed = $receiptService->convertAndStore($file, $order->order_number, $order->id);
            $path = $processed['path'];
            $url = $processed['url'];
            $originalName = $processed['original_name'];
            $mimeType = $processed['mime_type'];
            $newStoredPath = $path;
        }

        $paymentMethod = $request->input('payment_method') ?: ($order->payment_method ?: ($existingDetails['payment_method'] ?? 'bank_transfer'));
        $transactionId = $request->input('transaction_id') ?: ($existingDetails['transaction_id'] ?? ($order->order_number . '_PAY_' . strtoupper(Str::random(6))));
        $paymentAmount = $request->filled('payment_amount') ? (float) $request->input('payment_amount') : (float) ($existingDetails['payment_amount'] ?? $order->total_amount);
        $paymentDate = $request->input('payment_date') ?: ($existingDetails['payment_date'] ?? now()->toDateString());
        $payerName = $request->input('payer_name') ?: ($existingDetails['payer_name'] ?? ($order->shipping_name ?: ($order->user?->name ?: 'Customer')));
        $bankName = $request->input('bank_name') ?: ($existingDetails['bank_name'] ?? null);
        $accountNumber = $request->input('account_number') ?: ($existingDetails['account_number'] ?? null);
        $notes = $request->input('notes') ?: ($existingDetails['notes'] ?? $resolvedPaymentDetails);

        try {
            DB::beginTransaction();

            // Update or create Payment attempt record
            $payment = $order->payments()->where('status', 'submitted')->latest()->first();
            if ($payment) {
                $paymentUpdates = [
                    'provider' => $paymentMethod,
                    'payment_method' => $paymentMethod,
                    'amount' => $paymentAmount,
                    'payer_name' => $payerName,
                    'bank_name' => $bankName,
                    'account_number' => $accountNumber,
                    'payment_date' => $paymentDate,
                    'notes' => $notes,
                    'submitted_at' => now(),
                ];
                if ($url) {
                    $paymentUpdates['receipt_path'] = $path;
                    $paymentUpdates['receipt_url'] = $url;
                    $paymentUpdates['receipt_original_name'] = $originalName;
                    $paymentUpdates['receipt_mime_type'] = $mimeType;
                }
                $payment->update($paymentUpdates);
            } else {
                $payment = Payment::create([
                    'order_id' => $order->id,
                    'customer_id' => $order->user_id,
                    'transaction_id' => $transactionId,
                    'provider' => $paymentMethod,
                    'payment_method' => $paymentMethod,
                    'amount' => $paymentAmount,
                    'currency' => $order->currency ?: 'USD',
                    'status' => 'submitted',
                    'receipt_path' => $path,
                    'receipt_url' => $url,
                    'receipt_original_name' => $originalName,
                    'receipt_mime_type' => $mimeType,
                    'payer_name' => $payerName,
                    'bank_name' => $bankName,
                    'account_number' => $accountNumber,
                    'payment_date' => $paymentDate,
                    'notes' => $notes,
                    'submitted_at' => now(),
                ]);
            }

            // Merge snapshot into order's payment_details JSON
            $updatedDetails = array_merge($existingDetails, [
                'payment_method' => $paymentMethod,
                'transaction_id' => $transactionId,
                'payer_name' => $payerName,
                'bank_name' => $bankName,
                'account_number' => $accountNumber,
                'payment_amount' => $paymentAmount,
                'currency' => $order->currency ?: 'USD',
                'payment_date' => $paymentDate,
                'notes' => $notes,
                'payment_details' => $resolvedPaymentDetails,
                'submitted_at' => now()->toIso8601String(),
            ]);
            if ($url) {
                $updatedDetails['receipt_url'] = $url;
                $updatedDetails['receipt_original_name'] = $originalName;
                $updatedDetails['receipt_path'] = $path;
                if (!empty($processed['original_path'])) {
                    $updatedDetails['receipt_original_path'] = $processed['original_path'];
                }
            }

            $orderUpdate = [
                'payment_details' => $updatedDetails,
            ];
            if (strtolower((string) $order->payment_status) !== 'paid') {
                $orderUpdate['payment_status'] = 'payment_submitted';
            }
            if ($url) {
                $orderUpdate['payment_proof_url'] = $url;
            }
            if ($paymentMethod) {
                $orderUpdate['payment_method'] = $paymentMethod;
            }
            $order->update($orderUpdate);

            $actorLabel = $isAdmin ? "Administrator ({$user->name})" : "Customer";
            $eventMessage = $originalName
                ? "{$actorLabel} updated payment receipt ('{$originalName}') & details. Awaiting admin verification."
                : "{$actorLabel} updated payment details. Awaiting admin verification.";

            OrderStatusEvent::create([
                'order_id' => $order->id,
                'user_id' => $user->id,
                'event_type' => 'payment_proof_uploaded',
                'message' => $eventMessage,
            ]);

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            // Transactional rollback: Clean up any newly created orphan file on disk
            if ($newStoredPath) {
                Storage::disk('local')->delete($newStoredPath);
                Storage::disk('public')->delete($newStoredPath);
            }
            if (!empty($processed['original_path']) && $processed['original_path'] !== $newStoredPath) {
                Storage::disk('local')->delete($processed['original_path']);
            }
            throw $e;
        }

        // Safe cleanup: Only AFTER successful DB commit, remove old receipt file if not referenced elsewhere
        if ($newStoredPath && $oldUrl && $oldUrl !== $url) {
            $oldRelativePath = null;
            $parsedQuery = [];
            parse_str((string) parse_url($oldUrl, PHP_URL_QUERY), $parsedQuery);
            if (!empty($parsedQuery['path']) && is_string($parsedQuery['path'])) {
                $oldRelativePath = ltrim($parsedQuery['path'], '/');
            } elseif (str_contains($oldUrl, 'storage/order-receipts/')) {
                $oldRelativePath = 'order-receipts/' . basename((string) parse_url($oldUrl, PHP_URL_PATH));
            } elseif (str_contains($oldUrl, 'storage/receipts/')) {
                $oldRelativePath = 'receipts/' . basename((string) parse_url($oldUrl, PHP_URL_PATH));
            }
            if ($oldRelativePath && !str_contains($oldRelativePath, '..')) {
                $otherOrder = Order::where('id', '!=', $order->id)->where('payment_proof_url', $oldUrl)->exists();
                $otherPayment = Payment::where('order_id', '!=', $order->id)
                    ->where(function ($q) use ($oldRelativePath, $oldUrl) {
                        $q->where('receipt_path', $oldRelativePath)->orWhere('receipt_url', $oldUrl);
                    })->exists();
                if (!$otherOrder && !$otherPayment) {
                    Storage::disk('local')->delete($oldRelativePath);
                    Storage::disk('public')->delete($oldRelativePath);
                }
            }
        }

        if (strtolower((string) $order->payment_status) !== 'paid') {
            $order->notifyCustomerOfLifecycleTransition(Order::CUSTOMER_STATUS_WAITING_FOR_APPROVAL);

            // Transactional Email: Queue payment proof received notification (safely post-commit)
            try {
                app(\App\Services\Mail\OrderEmailService::class)->queuePaymentProofReceived(
                    $order,
                    $originalName,
                    $paymentMethod
                );
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::error("Failed to queue payment proof received email for Order #{$order->order_number}: " . $e->getMessage());
            }
        }

        $order->load(['items', 'statusEvents', 'payments', 'refunds']);

        return $this->success(new OrderResource($order), 'Payment receipt and details updated successfully.');
    }

    /**
     * GET /api/v1/orders/{id}/documents/{docType}
     * Generate official commercial document (Invoice, PI, Order Sheet, Commercial Invoice, Packing List)
     * strictly from the immutable order and historical pricing snapshot.
     */
    public function document(Request $request, int|string $id, string $docType): Response|JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return $this->unauthorized('Unauthenticated.');
        }

        $query = Order::with(['items', 'user', 'payments']);
        if (is_numeric($id)) {
            $order = $query->where('id', (int) $id)->first();
        } else {
            $order = $query->where('order_number', $id)->first();
        }

        if (!$order) {
            return $this->notFound('Order not found');
        }

        $normalizedType = strtoupper(str_replace('-', '_', trim($docType)));

        // Enforce access control: customer owner or admin with required permissions
        if ($user->role === 'admin') {
            $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
            $hasGeneralAccess = $authorization->can($user, 'document.view') || $authorization->can($user, 'document.download');
            $hasSpecificAccess = match ($normalizedType) {
                'OFFER_SHEET', 'ORDER_SHEET' => $authorization->can($user, 'document.view') || $authorization->can($user, 'document.proforma.generate'),
                'INVOICE', 'SALES_INVOICE', 'TAX_INVOICE' => $authorization->can($user, 'document.invoice.generate'),
                'PROFORMA_INVOICE' => $authorization->can($user, 'document.proforma.generate'),
                'COMMERCIAL_INVOICE' => $authorization->can($user, 'document.commercial_invoice.generate'),
                default => false,
            };
            if (!$hasGeneralAccess && !$hasSpecificAccess) {
                return $this->forbidden("Forbidden: you do not have permission to view or generate commercial documents.");
            }
        } else {
            $isOwner = false;
            if ($order->user_id !== null && (int) $order->user_id === (int) $user->id) {
                $isOwner = true;
            } elseif (
                $order->user_id === null
                && $user->hasVerifiedEmail()
                && !empty($order->email)
                && strtolower(trim($order->email)) === strtolower(trim((string) $user->email))
            ) {
                $isOwner = true;
            }
            if (!$isOwner) {
                return $this->forbidden('You are not authorized to view commercial documents for this order');
            }
        }

        // Payment Gating: Commercial Invoice and Packing List require verified payment for non-admins
        $isPaid = in_array($order->payment_status, ['paid'])
            || in_array($order->status, ['processing', 'shipped', 'delivered', 'confirmed'])
            || in_array($order->payment_method, ['net_30', 'net_60', 'terms']);

        $isAdmin = $user && $user->role === 'admin';

        if (in_array($normalizedType, ['COMMERCIAL_INVOICE', 'PACKING_LIST']) && !$isPaid && !$isAdmin) {
            return response()->json([
                'success' => false,
                'is_gated' => true,
                'message' => "Commercial Invoice is generated exclusively upon payment confirmation. Please complete payment or view your Offer Sheet / Proforma Invoice (PI).",
                'data' => [
                    'order_id' => (string) $order->id,
                    'order_number' => $order->order_number,
                    'payment_status' => $order->payment_status,
                    'available_documents' => ['OFFER_SHEET', 'PROFORMA_INVOICE'],
                ],
            ], 403);
        }

        if (in_array($normalizedType, ['OFFER_SHEET', 'ORDER_SHEET'])) {
            $offerSheetService = app(\App\Services\Documents\OfferSheetService::class);
            $docPayload = $offerSheetService->generateForOrder($order, $normalizedType);
        } elseif (in_array($normalizedType, ['PROFORMA_INVOICE', 'PI'])) {
            $piService = app(\App\Services\Documents\ProformaInvoiceService::class);
            $docPayload = $piService->generateForOrder($order);
        } elseif (in_array($normalizedType, ['INVOICE', 'SALES_INVOICE', 'TAX_INVOICE'])) {
            $invoiceService = app(\App\Services\Documents\InvoiceService::class);
            $docPayload = $invoiceService->generateForOrder($order, $isAdmin);
        } elseif ($normalizedType === 'COMMERCIAL_INVOICE') {
            $ciService = app(\App\Services\Documents\CommercialInvoiceService::class);
            $docPayload = $ciService->generateForOrder($order);
        } else {
            $docPayload = $order->getCommercialDocument($docType);
        }

        // Privacy protection: Mask internal admin notes and operator reasons for customers
        if (!$isAdmin && isset($docPayload['financials']['manual_discount_reason'])) {
            $docPayload['financials']['manual_discount_reason'] = null;
        }

        // Direct PDF binary streaming if format=pdf requested
        if ($request->query('format') === 'pdf' || $request->has('pdf')) {
            if (in_array($normalizedType, ['OFFER_SHEET', 'ORDER_SHEET'])) {
                $productOfferService = app(\App\Services\Documents\ProductOfferSheetService::class);
                $artifact = $productOfferService->getOrGenerateForOrder($order);
            } else {
                $artifactService = app(\App\Services\Documents\CommercialPdfArtifactService::class);
                $artifact = $artifactService->getOrGenerateForOrder($order, $normalizedType, $docPayload, $isAdmin);
            }

            return response($artifact['content'], 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => ($request->query('download') ? 'attachment' : 'inline') . "; filename=\"{$artifact['filename']}\"",
                'Cache-Control' => 'private, no-cache, no-store, must-revalidate',
                'Pragma' => 'no-cache',
                'Expires' => '0',
                'X-PDF-Cache' => $artifact['is_hit'] ? 'HIT' : 'MISS',
                'X-PDF-Hash' => $artifact['hash'],
            ]);
        }

        return $this->success($docPayload, "Commercial document '{$docType}' generated successfully");
    }

    /**
     * GET /api/v1/orders/{id}/documents/{docType}/pdf
     * Direct binary PDF download endpoint.
     */
    public function downloadDocumentPdf(Request $request, int|string $id, string $docType): Response|JsonResponse
    {
        $request->query->set('format', 'pdf');
        $request->query->set('download', '1');
        return $this->document($request, $id, $docType);
    }

    /**
     * GET /api/v1/orders/{id}/tracking
     * Get live carrier tracking status from Aramex or stored tracking timeline.
     */
    public function tracking(Request $request, int|string $id, \App\Services\Shipping\AramexShippingService $aramexService): JsonResponse
    {
        $user = $request->user();

        $query = Order::with(['statusEvents']);
        if (is_numeric($id)) {
            $order = $query->where('id', (int) $id)->first();
        } else {
            $order = $query->where('order_number', $id)->first();
        }

        if (!$order) {
            return $this->notFound('Order not found');
        }

        if ($user && $user->role === 'admin') {
            // Admin tracking access allowed
        } else {
            $isOwner = false;
            if ($user && $order->user_id !== null && (int) $order->user_id === (int) $user->id) {
                $isOwner = true;
            } elseif ($order->user_id === null) {
                $checkEmail = $request->query('email') ?? ($user?->hasVerifiedEmail() ? $user->email : null);
                if ($checkEmail && strtolower(trim($checkEmail)) === strtolower(trim($order->email ?? ''))) {
                    $isOwner = true;
                }
            }
            if (!$isOwner) {
                return $this->forbidden('You are not authorized to view tracking for this order');
            }
        }

        if (empty($order->tracking_number)) {
            return $this->success([
                'order_number' => $order->order_number,
                'carrier' => $order->carrier ?: 'Aramex',
                'fulfillment_status' => $order->fulfillment_status ?: 'unfulfilled',
                'tracking_number' => null,
                'carrier_status' => 'Pending Dispatch',
                'events' => [],
                'direct_tracking_url' => null,
            ], 'Order has not been shipped yet');
        }

        // Try live Aramex tracking if AWB exists
        try {
            $liveData = $aramexService->trackShipment($order->tracking_number, $order);
            return $this->success($liveData, 'Live carrier tracking retrieved');
        } catch (\Throwable $e) {
            // Fallback to order snapshot status
            return $this->success([
                'order_number' => $order->order_number,
                'carrier' => $order->carrier ?: 'Aramex',
                'tracking_number' => $order->tracking_number,
                'carrier_status' => $order->carrier_status ?: 'Shipment Created',
                'direct_tracking_url' => $order->getDirectTrackingUrl(),
                'events' => [
                    [
                        'status' => $order->carrier_status ?: 'Shipment Created',
                        'location' => 'Dhaka Hub, Bangladesh',
                        'timestamp' => $order->last_carrier_update?->toISOString() ?: $order->updated_at?->toISOString(),
                        'comments' => 'Shipment registered with Aramex.',
                    ],
                ],
                'notice' => 'Carrier live update currently unavailable; showing last recorded milestone.',
            ], 'Recorded tracking status retrieved');
        }
    }

    /**
     * GET /api/v1/orders/documents
     * Customer Document Center: Order-wise Document Grouping + Smart Search
     */
    public function documentCenter(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return $this->unauthorized('Unauthenticated.');
        }

        $isAdmin = $user->isAdmin();
        $targetUserId = $user->id;

        if ($isAdmin && $request->has('user_id')) {
            $targetUserId = (int) $request->query('user_id');
        }

        // Authenticated customer can STRICTLY only query their own orders
        $ordersQuery = Order::with(['items', 'payments', 'user']);
        if (!$isAdmin || ($isAdmin && $request->has('user_id'))) {
            $ordersQuery->where('user_id', $targetUserId);
        }

        $search = trim((string) $request->query('search', ''));
        if ($search !== '') {
            $isPgsql = config('database.default') === 'pgsql';
            $likeOp = $isPgsql ? 'ILIKE' : 'LIKE';

            // Clean prefixes like PI-2026-1007 -> 1007, CI-2026-CZPIV -> CZPIV
            $strippedSearch = trim(preg_replace('/^(PI|CI|INV|ORD|PL|QT)[-_ ]+/i', '', $search));
            $cleanSuffix = preg_replace('/^(202[4-9])[-_ ]+/i', '', $strippedSearch);

            $ordersQuery->where(function ($q) use ($search, $strippedSearch, $cleanSuffix, $likeOp) {
                $q->where('order_number', $likeOp, "%{$search}%")
                  ->orWhere('shipping_name', $likeOp, "%{$search}%")
                  ->orWhere('email', $likeOp, "%{$search}%");

                if ($strippedSearch !== '' && $strippedSearch !== $search) {
                    $q->orWhere('order_number', $likeOp, "%{$strippedSearch}%");
                }
                if ($cleanSuffix !== '' && $cleanSuffix !== $search && $cleanSuffix !== $strippedSearch) {
                    $q->orWhere('order_number', $likeOp, "%{$cleanSuffix}%");
                }

                $q->orWhereHas('user', function ($uq) use ($search, $likeOp) {
                    $uq->where('name', $likeOp, "%{$search}%")
                       ->orWhere('company_name', $likeOp, "%{$search}%");
                });
            });
        }

        $docFilter = strtoupper(trim((string) $request->query('filter', 'ALL')));
        if ($docFilter === 'PACKING') {
            $ordersQuery->where(function ($pq) {
                $pq->whereIn('payment_status', ['paid'])
                   ->orWhereIn('status', ['processing', 'shipped', 'delivered', 'confirmed'])
                   ->orWhereIn('payment_method', ['net_30', 'net_60', 'terms']);
            });
        }

        $perPage = max(1, min(50, (int) $request->query('per_page', 10)));
        $paginated = $ordersQuery->orderBy('created_at', 'desc')->paginate($perPage);

        $orderGroups = [];

        foreach ($paginated->items() as $order) {
            if (preg_match('/(\d{4})(\d{4})/', $order->order_number, $m)) {
                $year = $m[1];
                $orderNumClean = $m[2];
            } else {
                $orderNumClean = preg_replace('/\D/', '', $order->order_number);
                $orderNumClean = substr($orderNumClean, -4) ?: (string) $order->id;
                $year = date('Y', strtotime($order->created_at ?: now()));
            }

            $isPaid = in_array($order->payment_status, ['paid'])
                || in_array($order->status, ['processing', 'shipped', 'delivered', 'confirmed'])
                || in_array($order->payment_method, ['net_30', 'net_60', 'terms']);

            $allDocs = [];

            // 1. Offer Sheet (canonical commercial offer) - always available
            $allDocs[] = [
                'id' => "doc_OFFER_{$order->id}",
                'doc_type' => 'OFFER_SHEET',
                'type_name' => 'Offer Sheet',
                'badge_code' => 'OFFER',
                'reference' => "ORD-{$year}-{$orderNumClean}",
                'date' => $order->created_at ? $order->created_at->format('Y-m-d') : date('Y-m-d'),
                'date_formatted' => $order->created_at ? $order->created_at->format('d M Y') : date('d M Y'),
                'amount' => (float) ($order->subtotal ?: $order->total_amount),
                'currency' => $order->currency ?: 'USD',
                'source_id' => (string) $order->id,
                'is_gated' => false,
            ];

            // 2. Proforma Invoice (PI) - always available
            $allDocs[] = [
                'id' => "doc_PI_{$order->id}",
                'doc_type' => 'PROFORMA_INVOICE',
                'type_name' => 'Proforma Invoice',
                'badge_code' => 'PI',
                'reference' => "PI-{$year}-{$orderNumClean}",
                'date' => $order->created_at ? $order->created_at->format('Y-m-d') : date('Y-m-d'),
                'date_formatted' => $order->created_at ? $order->created_at->format('d M Y') : date('d M Y'),
                'amount' => (float) $order->total_amount,
                'currency' => $order->currency ?: 'USD',
                'source_id' => (string) $order->id,
                'is_gated' => false,
            ];

            // 3. Commercial Invoice (CI) - available upon payment / order confirmation
            if ($isPaid) {
                $allDocs[] = [
                    'id' => "doc_CI_{$order->id}",
                    'doc_type' => 'COMMERCIAL_INVOICE',
                    'type_name' => 'Commercial Invoice',
                    'badge_code' => 'CI',
                    'reference' => "CI-{$year}-{$orderNumClean}",
                    'date' => $order->created_at ? $order->created_at->format('Y-m-d') : date('Y-m-d'),
                    'date_formatted' => $order->created_at ? $order->created_at->format('d M Y') : date('d M Y'),
                    'amount' => (float) $order->total_amount,
                    'currency' => $order->currency ?: 'USD',
                    'source_id' => (string) $order->id,
                    'is_gated' => false,
                ];
            }

            // Apply document filter inside the order group (preserves whole order entity)
            $visibleDocs = $allDocs;
            if ($docFilter !== 'ALL') {
                $visibleDocs = array_values(array_filter($allDocs, function ($d) use ($docFilter) {
                    return match ($docFilter) {
                        'OFFER_SHEET', 'OFFERS', 'ORDER_SHEET', 'QUOTATIONS' => in_array($d['doc_type'], ['OFFER_SHEET', 'ORDER_SHEET', 'QUOTATION']),
                        'PROFORMA_INVOICE', 'PI' => $d['doc_type'] === 'PROFORMA_INVOICE',
                        'COMMERCIAL_INVOICE', 'CI' => $d['doc_type'] === 'COMMERCIAL_INVOICE',
                        'INVOICES' => in_array($d['doc_type'], ['PROFORMA_INVOICE', 'COMMERCIAL_INVOICE']),
                        'PACKING' => false,
                        default => true,
                    };
                }));
            }

            if (!empty($visibleDocs)) {
                $customerName = $order->shipping_name ?: ($order->user?->name ?: 'Customer');
                $companyName = $order->user?->company_name ?: ($order->shipping_snapshot['company_name'] ?? $customerName);

                $orderGroups[] = [
                    'order' => [
                        'id' => (string) $order->id,
                        'order_number' => $order->order_number,
                        'customer_name' => $customerName,
                        'company_name' => $companyName,
                        'order_date' => $order->created_at ? $order->created_at->format('Y-m-d') : date('Y-m-d'),
                        'order_date_formatted' => $order->created_at ? $order->created_at->format('d M Y') : date('d M Y'),
                        'total' => (float) $order->total_amount,
                        'currency' => $order->currency ?: 'USD',
                        'status' => $order->status ?: 'pending',
                        'payment_status' => $order->payment_status ?: 'pending',
                        'total_documents' => count($allDocs),
                        'visible_documents' => count($visibleDocs),
                        'is_quote' => false,
                    ],
                    'documents' => $visibleDocs,
                ];
            }
        }

        // Include customer standalone/unconverted quotations if page 1 and filter includes quotes
        if ($paginated->currentPage() === 1 && in_array($docFilter, ['ALL', 'QUOTATIONS'])) {
            try {
                $quotesQuery = Quotation::whereNull('converted_order_id');
                if (!$isAdmin || ($isAdmin && $request->has('user_id'))) {
                    $quotesQuery->where(function ($qq) use ($targetUserId, $user) {
                        $qq->where('user_id', $targetUserId);
                        if (!empty($user->email) && $user->hasVerifiedEmail()) {
                            $qq->orWhere(function ($unclaimed) use ($user) {
                                $unclaimed->whereNull('user_id')
                                    ->whereRaw('LOWER(buyer_email) = ?', [strtolower((string) $user->email)]);
                            });
                        }
                    });
                }

                if ($search !== '') {
                    $isPgsql = config('database.default') === 'pgsql';
                    $likeOp = $isPgsql ? 'ILIKE' : 'LIKE';
                    $quotesQuery->where(function ($qq) use ($search, $likeOp) {
                        $qq->where('quotation_number', $likeOp, "%{$search}%")
                           ->orWhere('buyer_name', $likeOp, "%{$search}%")
                           ->orWhere('company_name', $likeOp, "%{$search}%")
                           ->orWhere('buyer_email', $likeOp, "%{$search}%");
                    });
                }

                $quotes = $quotesQuery->orderBy('created_at', 'desc')->limit(10)->get();

                foreach ($quotes as $quote) {
                    $quoteDocs = [
                        [
                            'id' => "doc_QT_{$quote->id}",
                            'doc_type' => 'QUOTATION',
                            'type_name' => 'Commercial Quotation',
                            'badge_code' => 'QT',
                            'reference' => $quote->quotation_number,
                            'date' => $quote->created_at ? $quote->created_at->format('Y-m-d') : date('Y-m-d'),
                            'date_formatted' => $quote->created_at ? $quote->created_at->format('d M Y') : date('d M Y'),
                            'amount' => (float) $quote->grand_total,
                            'currency' => $quote->currency ?: 'USD',
                            'source_id' => (string) $quote->id,
                            'is_gated' => false,
                        ],
                    ];

                    if ($quote->status === 'ACCEPTED' || !empty($quote->proforma_invoice_id)) {
                        $quoteDocs[] = [
                            'id' => "doc_PI_Q_{$quote->id}",
                            'doc_type' => 'PROFORMA_INVOICE',
                            'type_name' => 'Proforma Invoice',
                            'badge_code' => 'PI',
                            'reference' => $quote->proforma_invoice_id ?: "PI-2026-" . substr($quote->quotation_number, -4),
                            'date' => $quote->created_at ? $quote->created_at->format('Y-m-d') : date('Y-m-d'),
                            'date_formatted' => $quote->created_at ? $quote->created_at->format('d M Y') : date('d M Y'),
                            'amount' => (float) $quote->grand_total,
                            'currency' => $quote->currency ?: 'USD',
                            'source_id' => (string) $quote->id,
                            'is_gated' => false,
                        ];
                    }

                    $orderGroups[] = [
                        'order' => [
                            'id' => (string) $quote->id,
                            'order_number' => $quote->quotation_number,
                            'customer_name' => $quote->buyer_name ?: ($quote->company_name ?: 'Valued Buyer'),
                            'company_name' => $quote->company_name ?: ($quote->buyer_name ?: 'Buyer'),
                            'order_date' => $quote->created_at ? $quote->created_at->format('Y-m-d') : date('Y-m-d'),
                            'order_date_formatted' => $quote->created_at ? $quote->created_at->format('d M Y') : date('d M Y'),
                            'total' => (float) $quote->grand_total,
                            'currency' => $quote->currency ?: 'USD',
                            'status' => strtolower($quote->status ?: 'ready'),
                            'payment_status' => 'pending',
                            'total_documents' => count($quoteDocs),
                            'visible_documents' => count($quoteDocs),
                            'is_quote' => true,
                        ],
                        'documents' => $quoteDocs,
                    ];
                }
            } catch (\Throwable $e) {
                // Quotations table optional fallback
            }
        }

        return response()->json([
            'success' => true,
            'data' => $orderGroups,
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total_orders' => $paginated->total(),
            ],
            'message' => 'Customer document groups retrieved successfully',
        ]);
    }

    /**
     * GET /api/v1/orders/{id}/payment-proof/file
     * Serve privately stored payment receipt files via valid signed URL or authorized owner/admin session.
     */
    public function downloadPaymentProofFile(Request $request, int|string $id): \Symfony\Component\HttpFoundation\Response
    {
        $order = Order::with(['payments'])
            ->where(function ($q) use ($id) {
                if (is_numeric($id)) {
                    $q->where('id', (int) $id);
                } else {
                    $q->where('order_number', $id);
                }
            })
            ->first();

        if (!$order) {
            return $this->notFound('Order not found');
        }

        $hasValidSignature = $request->hasValidSignature();
        if (!$hasValidSignature) {
            $user = $request->user() ?: auth('sanctum')->user();
            if (!$user) {
                return $this->unauthorized('Authentication or a valid signed URL is required to access payment receipts.');
            }

            if ($user->isAdmin()) {
                $authorization = app(\App\Services\Rbac\AdminAuthorizationService::class);
                if (!$user->isSuperAdmin() && !$authorization->can($user, 'payment.receipt.view') && !$authorization->can($user, 'order.view')) {
                    return $this->forbidden('Forbidden: you do not have permission to view payment receipts.');
                }
            } else {
                $isOwner = ($order->user_id !== null && (int) $order->user_id === (int) $user->id)
                    || ($order->user_id === null && $user->hasVerifiedEmail() && strtolower(trim((string) $order->email)) === strtolower(trim((string) $user->email)));
                if (!$isOwner) {
                    return $this->forbidden('You are not authorized to access this order receipt.');
                }
            }
        }

        $details = is_array($order->payment_details) ? $order->payment_details : (json_decode((string) $order->payment_details, true) ?: []);
        $requestedPath = trim((string) $request->query('path', ''));

        if ($requestedPath === '') {
            if (!empty($details['receipt_path']) && is_string($details['receipt_path'])) {
                $requestedPath = $details['receipt_path'];
            } else {
                $latestWithPath = $order->payments->filter(fn ($p) => !empty($p->receipt_path))->last();
                if ($latestWithPath) {
                    $requestedPath = (string) $latestWithPath->receipt_path;
                }
            }
        }

        $relativePath = ltrim($requestedPath, '/');
        if (
            $relativePath === ''
            || str_contains($relativePath, '..')
            || str_contains($relativePath, '\\')
            || str_contains($relativePath, "\0")
            || preg_match('#^(order-receipts(/originals)?|receipts)/[A-Za-z0-9._-]+$#', $relativePath) !== 1
        ) {
            return $this->forbidden('Invalid payment receipt path.');
        }

        // Verify the requested file is genuinely associated with this order
        $basename = basename($relativePath);
        $knownPaths = array_filter([
            $details['receipt_path'] ?? null,
            $details['receipt_url'] ?? null,
            $order->payment_proof_url,
            ...$order->payments->pluck('receipt_path')->all(),
            ...$order->payments->pluck('receipt_url')->all(),
        ], fn ($val) => is_string($val) && $val !== '');

        $belongsToOrder = false;
        foreach ($knownPaths as $known) {
            if ($known === $relativePath || str_contains($known, $relativePath) || str_contains($known, rawurlencode($relativePath)) || basename((string) parse_url($known, PHP_URL_PATH)) === $basename) {
                $belongsToOrder = true;
                break;
            }
        }

        if (!$belongsToOrder && str_starts_with($relativePath, 'order-receipts/originals/')) {
            // Allow matching original evidence derivative uploaded alongside a WebP receipt on the same order
            $stem = preg_replace('/^orig_(.+)\.[a-z0-9]+$/i', 'receipt_$1.webp', $basename);
            foreach ($knownPaths as $known) {
                if ($stem && str_contains($known, $stem)) {
                    $belongsToOrder = true;
                    break;
                }
            }
        }

        if (!$belongsToOrder) {
            return $this->forbidden('The requested receipt file does not belong to this order.');
        }

        $resolvedFullPath = null;
        foreach (['local', 'public'] as $diskName) {
            $disk = \Illuminate\Support\Facades\Storage::disk($diskName);
            if ($disk->exists($relativePath)) {
                $candidate = realpath($disk->path($relativePath));
                $root = realpath($disk->path(''));
                if ($candidate !== false && $root !== false && str_starts_with($candidate, rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR)) {
                    $resolvedFullPath = $candidate;
                    break;
                }
            }
        }

        if ($resolvedFullPath === null) {
            return $this->notFound('Payment receipt file not found on storage disk.');
        }

        $mime = strtolower((string) (@mime_content_type($resolvedFullPath) ?: ''));
        if ($mime === '' || $mime === 'application/octet-stream') {
            $mime = str_ends_with(strtolower($basename), '.pdf') ? 'application/pdf' : 'image/webp';
        }
        if (str_contains($mime, 'svg') || str_contains($mime, 'html') || str_contains($mime, 'xml') || str_contains($mime, 'php') || str_contains($mime, 'javascript')) {
            return $this->forbidden('Disallowed payment receipt media type.');
        }

        $safeFilename = str_replace(['"', "\r", "\n"], '', $basename);
        $disposition = ($request->boolean('download') || $request->query('download') === '1') ? 'attachment' : 'inline';

        $response = response()->file($resolvedFullPath, [
            'Content-Type' => $mime,
            'Content-Disposition' => "{$disposition}; filename=\"{$safeFilename}\"",
            'X-Content-Type-Options' => 'nosniff',
        ]);
        $response->setPrivate();
        $response->headers->set('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
        $response->headers->set('Pragma', 'no-cache');
        $response->headers->set('Expires', '0');

        return $response;
    }
}
