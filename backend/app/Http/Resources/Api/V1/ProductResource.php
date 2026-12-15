<?php

namespace App\Http\Resources\Api\V1;

use App\Models\Product;
use App\Services\Catalog\ProductPackagingValidationService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProductResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $imagesList = $this->images && $this->images->isNotEmpty()
            ? $this->images->pluck('image_url')->filter()->values()->all()
            : [];

        $variantsCollection = $this->relationLoaded('variants')
            ? ($this->variants ?? collect())
            : ($this->exists ? ($this->variants ?? collect()) : collect());

        $packageAllocationsCollection = $this->relationLoaded('packageAllocations')
            ? ($this->packageAllocations ?? collect())
            : ($this->exists ? ($this->packageAllocations ?? collect()) : collect());
        
        $sizes = $variantsCollection->pluck('size')->filter()->unique()->values()->all();

        $colors = $variantsCollection->pluck('color')->filter()->unique()->values()->all();
        if (empty($colors) && !empty($this->color_name)) {
            $colors = [$this->color_name];
        }

        $firstCategory = $this->categories && $this->categories->isNotEmpty() ? $this->categories->first() : null;

        $user = $request->user() ?: auth('sanctum')->user();
        $isAdmin = $user && $user->isAdmin();
        $isB2b = $user && ($user->isCustomer() || $user->isAdmin());
        $effectivePrice = $this->getEffectiveCustomerPrice();
        $lowestCustomerPrice = $this->getLowestCustomerUnitPrice();
        $hasValidPrice = ($lowestCustomerPrice !== null && $lowestCustomerPrice > 0) || ($effectivePrice !== null && $effectivePrice > 0);

        $warehouseBreakdown = [];
        $primaryWarehouseId = null;
        $totalAvailableStock = (int) $this->getTotalAvailableStock();
        $onHandStock = (int) $this->getOnHandStock();
        $availableMoqs = (int) $this->getAvailableMoqs();

        return array_merge([
            'id' => (int) $this->id,
            'scheduled_deletion_date' => $this->when($isAdmin, $this->scheduled_deletion_date?->toDateString()),
            'scheduled_deletion_at' => $this->scheduled_deletion_at?->toISOString(),
            'trash_expires_at' => $this->when($isAdmin, $this->trashRetentionDeadline()?->toISOString()),
            'name' => $this->name,
            'slug' => $this->slug,
            'previous_slugs' => $this->previous_slugs ?: [],
            'sku' => $this->sku,
            'brand' => $this->brand ? $this->brand->name : null,
            'brand_id' => $this->brand_id ? (string) $this->brand_id : null,
            'brand_logo' => $this->brand ? ($this->brand->logo_url ?: ($this->brand->slug ? "/brands/{$this->brand->slug}.svg" : null)) : null,
            'brandLogo' => $this->brand ? ($this->brand->logo_url ?: ($this->brand->slug ? "/brands/{$this->brand->slug}.svg" : null)) : null,
            'brand_data' => $this->brand ? (new BrandResource($this->brand))->resolve() : null,
            'supplier_id' => $this->when($isAdmin, $this->supplier_id ? (int) $this->supplier_id : null),
            'supplierId' => $this->when($isAdmin, $this->supplier_id ? (int) $this->supplier_id : null),
            'supplier_name' => $this->when($isAdmin, function () {
                return Product::normalizeSupplierName($this->supplier_name ?: ($this->supplier ? $this->supplier->name : null));
            }),
            'supplierName' => $this->when($isAdmin, function () {
                return Product::normalizeSupplierName($this->supplier_name ?: ($this->supplier ? $this->supplier->name : null));
            }),
            'supplier' => $this->when($isAdmin, function () {
                if ($this->supplier) {
                    return [
                        'id' => (int) $this->supplier->id,
                        'code' => $this->supplier->code,
                        'name' => $this->supplier->name,
                        'is_active' => (bool) $this->supplier->is_active,
                    ];
                }

                return [
                    'id' => null,
                    'code' => '',
                    'name' => Product::normalizeSupplierName($this->supplier_name),
                    'is_active' => true,
                ];
            }),
            'categoryId' => $firstCategory ? (string) $firstCategory->id : null,
            'categoryName' => $firstCategory ? $firstCategory->name : null,
            'categories' => $this->relationLoaded('categories') ? CategoryResource::collection($this->categories)->resolve() : [],
            'audience' => $this->audience ?: 'UNISEX',
            'design_type' => $this->design_type ?: 'ORIGINAL',
            'designType' => $this->design_type ?: 'ORIGINAL',
            'productType' => $this->product_type ?: 'Apparel',
            'shortDescription' => $this->short_description ?: '',
            'description' => $this->description ?: '',
            'seoTitle' => $this->seo_title,
            'seo_title' => $this->seo_title,
            'seoDescription' => $this->seo_description,
            'seo_description' => $this->seo_description,
            'keywords' => $this->keywords ?: [],
            'seo_keywords' => $this->keywords ?: [],
            'material' => $this->material ?: '100% Cotton',
            'material_configured' => trim((string) ($this->material ?? '')) !== '',
            'size_description' => $this->size_description,
            'sizeDescription' => $this->size_description,
            'colour_description' => $this->colour_description,
            'colourDescription' => $this->colour_description,
            'package_assortment_visible' => (bool) ($this->package_assortment_visible ?? true),
            'packageAssortmentVisible' => (bool) ($this->package_assortment_visible ?? true),
            'package_assortment_message' => trim($this->package_assortment_message ?? '') !== '' ? $this->package_assortment_message : Product::DEFAULT_PACKAGE_ASSORTMENT_MESSAGE,
            'packageAssortmentMessage' => trim($this->package_assortment_message ?? '') !== '' ? $this->package_assortment_message : Product::DEFAULT_PACKAGE_ASSORTMENT_MESSAGE,
            'colorName' => $this->color_name ?: null,
            'videoUrl' => $this->video_url ?: '',
            'videoProvider' => $this->getVideoProvider(),
            'videoEmbedUrl' => $this->getVideoEmbedUrl(),
            'images' => !empty($imagesList) ? $imagesList : ['/placeholder.jpg'],
            'primary_image_url' => $this->primary_image_url ?: (!empty($imagesList) ? $imagesList[0] : null),
            'primaryImageUrl' => $this->primary_image_url ?: (!empty($imagesList) ? $imagesList[0] : null),
            'price' => $effectivePrice ?? $lowestCustomerPrice,
            'default_eligible_moq_unit_price' => $effectivePrice,
            'defaultEligibleMoqUnitPrice' => $effectivePrice,
            'moq_unit_price' => $effectivePrice,
            'moqUnitPrice' => $effectivePrice,
            'effective_customer_unit_price' => $effectivePrice,
            'effectiveCustomerUnitPrice' => $effectivePrice,
            'lowest_customer_unit_price' => $lowestCustomerPrice,
            'lowestCustomerUnitPrice' => $lowestCustomerPrice,
            'has_valid_price' => $hasValidPrice,
            'hasValidPrice' => $hasValidPrice,
            'wholesalePrice' => $effectivePrice,
            'standardPrice' => $effectivePrice,
            'standard_price' => $effectivePrice,
            'raw_wholesale_price' => $this->wholesale_price !== null ? (float) $this->wholesale_price : null,
            'rawWholesalePrice' => $this->wholesale_price !== null ? (float) $this->wholesale_price : null,
            'raw_standard_price' => $this->wholesale_price !== null ? (float) $this->wholesale_price : null,
            'rawStandardPrice' => $this->wholesale_price !== null ? (float) $this->wholesale_price : null,
            'bulkPricingEnabled' => (bool) ($this->bulk_pricing_enabled ?? false),
            'bulk_pricing_enabled' => (bool) ($this->bulk_pricing_enabled ?? false),
            'bulkThreshold' => ($this->bulk_pricing_enabled || $isAdmin) && $this->bulk_threshold !== null ? (int) $this->bulk_threshold : null,
            'bulkPrice' => ($this->bulk_pricing_enabled || $isAdmin) && $this->bulk_price !== null ? (float) $this->bulk_price : null,
            'bulk_minimum_quantity' => ($this->bulk_pricing_enabled || $isAdmin) && $this->bulk_threshold !== null ? (int) $this->bulk_threshold : null,
            'bulk_unit_price' => ($this->bulk_pricing_enabled || $isAdmin) && $this->bulk_price !== null ? (float) $this->bulk_price : null,
            'fullStockPrice' => (float) $this->getResolvedFullStockPrice(),
            'configuredFullStockPrice' => $this->full_stock_price !== null ? (float) $this->full_stock_price : null,
            'isFullStockEligible' => (bool) $this->isFullStockEligible(),
            'is_full_stock_eligible' => (bool) $this->isFullStockEligible(),
            'fullStockQuantity' => (int) $this->getEligibleFullStockQuantity(),
            'full_stock_quantity' => (int) $this->getEligibleFullStockQuantity(),
            'fullStockTotal' => (float) $this->getEligibleFullStockTotal(),
            'full_stock_total' => (float) $this->getEligibleFullStockTotal(),
            'isB2bTier' => $isB2b,
            'moq' => (int) ($this->moq ?? 1),
            'stock' => $totalAvailableStock,
            'initial_stock' => $totalAvailableStock,
            'initialStock' => $totalAvailableStock,
            'on_hand_stock' => $onHandStock,
            'onHandStock' => $onHandStock,
            'available_stock' => $totalAvailableStock,
            'availableStock' => $totalAvailableStock,
            'available_moqs' => $availableMoqs,
            'availableMoqs' => $availableMoqs,
            'warehouse_breakdown' => $warehouseBreakdown,
            'warehouseBreakdown' => $warehouseBreakdown,
            'warehouse_id' => $primaryWarehouseId,
            'warehouseId' => $primaryWarehouseId,
            'max_complete_packages' => $this->getMaxCompletePackages(),
            'maxCompletePackages' => $this->getMaxCompletePackages(),
            'complete_package_stock' => $this->getCompletePackageStock(),
            'completePackageStock' => $this->getCompletePackageStock(),
            'package_units' => $this->getPackageUnits(),
            'packageUnits' => $this->getPackageUnits(),
            'in_stock' => $packageAllocationsCollection->isNotEmpty()
                ? $this->getMaxCompletePackages() > 0
                : $totalAvailableStock > 0,
            'youtubeVideoId' => $this->getYoutubeVideoId(),
            'youtubeEmbedUrl' => $this->getYoutubeEmbedUrl(),
            'facebookVideoUrl' => $this->getFacebookVideoUrl(),
            'facebookEmbedUrl' => $this->getFacebookEmbedUrl(),
            'vimeoVideoId' => $this->getVimeoVideoId(),

            'status' => $this->status ?: 'published',
            'sort_order' => (int) ($this->sort_order ?? 0),
            'sortOrder' => (int) ($this->sort_order ?? 0),
            'catalog_position' => (int) ($this->catalog_position ?? $this->sort_order ?? 0),
            'catalogPosition' => (int) ($this->catalog_position ?? $this->sort_order ?? 0),
            'position' => (int) ($this->catalog_position ?? $this->sort_order ?? 0),
            'isFeatured' => (bool) $this->isFeaturedActive(),
            'is_featured' => (bool) $this->isFeaturedActive(),
            'isPinned' => (bool) $this->isPinnedActive(),
            'is_pinned' => (bool) $this->isPinnedActive(),
            'featured_sort_order' => (int) ($this->featured_sort_order ?? $this->pinned_order ?? 0),
            'featuredSortOrder' => (int) ($this->featured_sort_order ?? $this->pinned_order ?? 0),
            'pinned_order' => (int) ($this->pinned_order ?? $this->featured_sort_order ?? 0),
            'pinnedOrder' => (int) ($this->pinned_order ?? $this->featured_sort_order ?? 0),
            'isHot' => (bool) $this->isHotActive(),
            'is_hot' => (bool) $this->isHotActive(),
            'isNew' => (bool) $this->isNewActive(),
            'is_new' => (bool) $this->isNewActive(),
            'featuredUntil' => $this->featured_until?->toISOString(),
            'hotUntil' => $this->hot_until?->toISOString(),
            'newUntil' => $this->new_until?->toISOString(),
            'isFeaturedConfigured' => (bool) $this->is_featured,
            'isPinnedConfigured' => (bool) $this->is_pinned,
            'isHotConfigured' => (bool) $this->is_hot,
            'isNewConfigured' => (bool) $this->is_new,
            'isLimitedDeal' => (bool) $this->is_limited_deal,
            'isBestDeal' => (bool) $this->is_best_deal,
            'isPreorder' => (bool) $this->is_preorder,
            'is_preorder' => (bool) $this->is_preorder,
            'isSoldOut' => (bool) $this->is_sold_out,
            'is_sold_out' => (bool) $this->is_sold_out,
            'estimatedDeliveryDate' => $this->estimated_delivery_date?->format('Y-m-d'),
            'estimated_delivery_date' => $this->estimated_delivery_date?->format('Y-m-d'),
            'sizes' => $sizes,
            'colors' => $colors,
            'variants' => $variantsCollection->isNotEmpty()
                ? ProductVariantResource::collection($variantsCollection)->resolve()
                : [],
            'pricing_tiers' => $this->whenLoaded('pricingTiers', function () {
                return $this->pricingTiers->map(fn($t) => [
                    'min_quantity' => $t->min_quantity,
                    'max_quantity' => $t->max_quantity,
                    'unit_price' => (float) $t->unit_price,
                ]);
            }),
            'package_allocations' => $this->whenLoaded('packageAllocations', function () use ($isAdmin) {
                if (!$isAdmin && !($this->package_assortment_visible ?? true)) {
                    return [];
                }
                return $this->packageAllocations->map(fn($pa) => [
                    'id' => $pa->id,
                    'package_name' => $pa->package_name ?? 'Universal Package',
                    'product_variant_id' => $pa->product_variant_id,
                    'quantity' => (int) $pa->quantity,
                    'color' => $pa->color ?? ($pa->variant ? $pa->variant->color : null),
                    'size' => $pa->size ?? ($pa->variant ? $pa->variant->size : null),
                ]);
            }),
            'packageAllocations' => $this->whenLoaded('packageAllocations', function () use ($isAdmin) {
                if (!$isAdmin && !($this->package_assortment_visible ?? true)) {
                    return [];
                }
                return $this->packageAllocations->map(fn($pa) => [
                    'id' => $pa->id,
                    'package_name' => $pa->package_name ?? 'Universal Package',
                    'product_variant_id' => $pa->product_variant_id,
                    'quantity' => (int) $pa->quantity,
                    'color' => $pa->color ?? ($pa->variant ? $pa->variant->color : null),
                    'size' => $pa->size ?? ($pa->variant ? $pa->variant->size : null),
                ]);
            }),
            'is_package_assortment' => $this->relationLoaded('packageAllocations')
                ? ($this->packageAllocations && $this->packageAllocations->isNotEmpty())
                : ($this->exists && $this->packageAllocations()->exists()),
            'shipping_package_profiles' => $this->whenLoaded('shippingPackageProfiles', function () {
                return $this->shippingPackageProfiles->map(fn($p) => [
                    'id' => (string) $p->id,
                    'product_id' => (string) $p->product_id,
                    'package_quantity' => (int) $p->package_quantity,
                    'quantity_max' => $p->quantity_max !== null ? (int) $p->quantity_max : null,
                    'carton_count' => (int) $p->carton_count,
                    'carton_length' => (float) $p->carton_length,
                    'carton_width' => (float) $p->carton_width,
                    'carton_height' => (float) $p->carton_height,
                    'dimension_unit' => $p->dimension_unit ?: 'cm',
                    'gross_weight' => $p->gross_weight !== null ? (float) $p->gross_weight : null,
                    'total_gross_weight' => $p->gross_weight !== null ? round((float) $p->gross_weight * (int) $p->carton_count, 2) : null,
                    'net_weight' => $p->net_weight !== null ? (float) $p->net_weight : null,
                    'weight_unit' => $p->weight_unit ?: 'kg',
                    'total_cbm' => $p->calculateTotalCbm(),
                    'notes' => $p->notes,
                    'is_active' => (bool) $p->is_active,
                ])->values()->all();
            }),
            'unit_weight_kg' => $this->unit_weight_kg !== null ? (float) $this->unit_weight_kg : null,
            'unitWeightKg' => $this->unit_weight_kg !== null ? (float) $this->unit_weight_kg : null,
            'weight_grams' => $this->weight_grams !== null ? (int) $this->weight_grams : null,
            'effective_unit_weight_kg' => app(\App\Services\Shipping\WeightBasedShippingService::class)
                ->resolveProductUnitWeight($this->resource)['unit_weight_kg'],
            'shipping_door_to_door_default_usd' => $this->shipping_door_to_door_default_usd !== null ? (float) $this->shipping_door_to_door_default_usd : null,
            'shippingDoorToDoorDefaultUsd' => $this->shipping_door_to_door_default_usd !== null ? (float) $this->shipping_door_to_door_default_usd : null,
            'shipping_sea_cargo_default_usd' => ($this->shipping_sea_cargo_default_usd !== null && (float) $this->shipping_sea_cargo_default_usd > 0) ? (float) $this->shipping_sea_cargo_default_usd : null,
            'shippingSeaCargoDefaultUsd' => ($this->shipping_sea_cargo_default_usd !== null && (float) $this->shipping_sea_cargo_default_usd > 0) ? (float) $this->shipping_sea_cargo_default_usd : null,
            'shipping_fob_default_usd' => null,
            'shippingFobDefaultUsd' => null,
            'shipping_country_rates' => ($this->relationLoaded('shippingCountryRates')
                ? $this->shippingCountryRates
                : $this->shippingCountryRates()->orderBy('country_code')->get()
            )->filter(function ($r) {
                if (! ((bool) ($r->is_active ?? true))) {
                    return false;
                }
                return $r->door_to_door_price_usd !== null
                    || ($r->sea_cargo_price_usd !== null && (float) $r->sea_cargo_price_usd > 0);
            })->values()->map(fn ($r) => [
                'id' => (string) $r->id,
                'country_code' => strtoupper((string) $r->country_code),
                'country_name' => \App\Services\Documents\DocumentHelper::resolveCountryName((string) $r->country_code),
                'door_to_door_price_usd' => $r->door_to_door_price_usd !== null ? (float) $r->door_to_door_price_usd : null,
                'doorToDoorPriceUsd' => $r->door_to_door_price_usd !== null ? (float) $r->door_to_door_price_usd : null,
                'sea_cargo_price_usd' => ($r->sea_cargo_price_usd !== null && (float) $r->sea_cargo_price_usd > 0) ? (float) $r->sea_cargo_price_usd : null,
                'seaCargoPriceUsd' => ($r->sea_cargo_price_usd !== null && (float) $r->sea_cargo_price_usd > 0) ? (float) $r->sea_cargo_price_usd : null,
                'fob_price_usd' => null,
                'currency' => $r->currency ?: 'USD',
                'is_active' => (bool) ($r->is_active ?? true),
            ])->all(),
            ...($publishEval = app(ProductPackagingValidationService::class)->evaluatePublishReadiness($this->resource)) ? [
                'is_packaging_complete' => $publishEval['packaging_valid'],
                'isPackagingComplete' => $publishEval['packaging_valid'],
                'is_below_moq' => $publishEval['is_below_moq'],
                'isBelowMoq' => $publishEval['is_below_moq'],
                'is_ready_to_publish' => $publishEval['valid'],
                'isReadyToPublish' => $publishEval['valid'],
                'shipping_pricing_complete' => true,
                'shippingPricingComplete' => true,
                'has_door_to_door_pricing' => (bool) ($publishEval['summary']['has_door_to_door_pricing'] ?? false),
                'hasDoorToDoorPricing' => (bool) ($publishEval['summary']['has_door_to_door_pricing'] ?? false),
                'has_sea_cargo_pricing' => (bool) ($publishEval['summary']['has_sea_cargo_pricing'] ?? false),
                'hasSeaCargoPricing' => (bool) ($publishEval['summary']['has_sea_cargo_pricing'] ?? false),
                'packaging_missing_fields' => $publishEval['missing_fields'],
                'packagingMissingFields' => $publishEval['missing_fields'],
                'packaging_summary' => $publishEval['summary'],
                'publish_readiness' => [
                    'valid' => $publishEval['valid'],
                    'is_ready_to_publish' => $publishEval['valid'],
                    'packaging_valid' => $publishEval['packaging_valid'],
                    'is_below_moq' => $publishEval['is_below_moq'],
                    'stock_meets_moq' => $publishEval['stock_meets_moq'],
                    'available_stock' => $publishEval['available_stock'],
                    'moq' => $publishEval['moq'],
                    'missing_fields' => $publishEval['missing_fields'],
                    'blockers' => $publishEval['blockers'],
                    'primary_blocker' => $publishEval['primary_blocker'],
                    'message' => $publishEval['message'],
                    'summary' => $publishEval['summary'],
                ],
                'publishReadiness' => [
                    'valid' => $publishEval['valid'],
                    'is_ready_to_publish' => $publishEval['valid'],
                    'packaging_valid' => $publishEval['packaging_valid'],
                    'is_below_moq' => $publishEval['is_below_moq'],
                    'stock_meets_moq' => $publishEval['stock_meets_moq'],
                    'available_stock' => $publishEval['available_stock'],
                    'moq' => $publishEval['moq'],
                    'missing_fields' => $publishEval['missing_fields'],
                    'blockers' => $publishEval['blockers'],
                    'primary_blocker' => $publishEval['primary_blocker'],
                    'message' => $publishEval['message'],
                    'summary' => $publishEval['summary'],
                ],
            ] : [],
            'created_at' => $this->created_at?->toISOString(),
            'updated_at' => $this->updated_at?->toISOString(),
        ], $isAdmin ? [
            'costPrice' => ($user && ($user->isSuperAdmin() || app(\App\Services\Rbac\AdminAuthorizationService::class)->can($user, 'product.pricing.manage') || app(\App\Services\Rbac\AdminAuthorizationService::class)->can($user, 'analytics.cogs.view')) && $this->cost_price !== null) ? (float) $this->cost_price : null,
            'cost_price' => ($user && ($user->isSuperAdmin() || app(\App\Services\Rbac\AdminAuthorizationService::class)->can($user, 'product.pricing.manage') || app(\App\Services\Rbac\AdminAuthorizationService::class)->can($user, 'analytics.cogs.view')) && $this->cost_price !== null) ? (float) $this->cost_price : null,
            'purchasePriceUpdated' => $this->purchase_price_updated_at !== null,
            'purchasePriceUpdatedAt' => $this->purchase_price_updated_at?->toISOString(),
            'isHiddenFromStorefront' => (bool) ($this->is_hidden_from_storefront ?? false),
            'is_hidden_from_storefront' => (bool) ($this->is_hidden_from_storefront ?? false),
            'offer_sheet_status' => $this->whenLoaded('offerSheet', fn() => $this->offerSheet?->status ?? 'missing'),
            'offer_sheet_generated_at' => $this->whenLoaded('offerSheet', fn() => $this->offerSheet?->generated_at?->toISOString()),
            'offer_sheet_error' => $this->whenLoaded('offerSheet', fn() => $this->offerSheet?->error_message),
        ] : []);
    }
}
